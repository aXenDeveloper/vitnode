"""VitNode's dedicated Ubuntu host controller. Run through vitnode server."""
import base64
import datetime
import fcntl
import grp
import ipaddress
import json
import os
from pathlib import Path
import platform
import pwd
import re
import secrets
import shutil
import subprocess
import sys
import tempfile

ETC = Path("/etc/vitnode-server")
DATA = Path("/var/lib/vitnode-server")
BIN = Path("/opt/vitnode-server/host.py")
CADDY = Path("/etc/caddy/Caddyfile")
UNITS = Path("/etc/systemd/system")
PROJECT = "vitnode-server"
STATE = DATA / "state.json"
ENV = ETC / "production.env"
REPO = DATA / "repo"
NAME = "docker-compose.prod.yml"


class Stop(Exception):
    """Only operator-facing messages. Do not echo command lines or secrets."""


def need(condition, message):
    if not condition:
        raise Stop(message)


def run(*args, cwd=None, stdin=None, output=None, env=None, label=None):
    result = subprocess.run(args, cwd=cwd, env=env,
                            input=stdin if isinstance(stdin, bytes) else None,
                            stdin=None if isinstance(stdin, bytes) else stdin,
                            stdout=output or subprocess.PIPE, stderr=subprocess.PIPE)
    need(result.returncode == 0, (label or str(args[0])) + " failed. Check the server and available disk space.")
    return "" if output else result.stdout.decode().strip()


def atomic(path, content, caddy=False):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        tmp = Path(file.name)
        file.write(content.encode() if isinstance(content, str) else content)
    try:
        if caddy:
            os.chown(tmp, 0, grp.getgrnam("caddy").gr_gid)
            tmp.chmod(0o640)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def save(state):
    atomic(STATE, json.dumps(state, indent=2) + "\n")


def ask(prompt, default=""):
    return input(prompt + (f" [{default}]" if default else "") + ": ").strip() or default


def yes(prompt):
    answer = ask(prompt + " (y/n)", "n").lower()
    need(answer in ("y", "yes", "n", "no"), "Choose y or n.")
    return answer in ("y", "yes")


def domain(value):
    name = value.lower()
    label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    need(len(name) <= 253 and re.fullmatch(rf"(?:{label}\.)+[a-z]{{2,63}}", name),
         "Enter a DNS hostname without a scheme, port or path.")
    return name


def browser_ip(value):
    address = ipaddress.ip_address(value)
    need(address.is_global and not address.is_multicast and "%" not in value,
         "Use one public browser IP with direct DNS during registration.")
    return str(address)


def settings():
    repo = ask("GitHub repository (owner/repo)")
    need(re.fullmatch(r"[a-zA-Z0-9][\w-]*/[a-zA-Z0-9][\w.-]*", repo, re.ASCII),
         "Enter a GitHub owner and repository without credentials.")
    branch = ask("Trusted branch", "main")
    need(re.fullmatch(r"[A-Za-z0-9][\w./-]*", branch, re.ASCII) and ".." not in branch,
         "Choose a valid branch name.")
    private = yes("Use a read-only SSH deploy key for a private repository?")
    web = domain(ask("Site hostname"))
    api = domain(ask("API hostname")) if yes("Separate API? Choose n for Single App") else None
    if api:
        need(web != api and web.split(".")[-2:] == api.split(".")[-2:],
             "Use distinct hosts under the same parent domain.")
    ip = browser_ip(ask("Public browser IP for first registration (direct DNS)"))
    cloud = yes("Prepare a Cloudflare origin header for after registration?")
    auto = yes("Deploy new commits automatically every five minutes after opening?")
    schedule = ask("Backup schedule (daily/weekly/off)", "daily")
    need(schedule in ("daily", "weekly", "off"), "Choose daily, weekly or off.")
    vpn = ""
    if yes("Add a WireGuard management peer on 10.77.0.1/32, UDP 51820?"):
        vpn = ask("Client WireGuard public key")
        need(len(base64.b64decode(vpn, validate=True)) == 32, "Invalid WireGuard public key.")
    return dict(repo=repo, branch=branch, private=private, web=web, api=api, ip=ip,
                cloud=cloud, auto=auto, schedule=schedule, vpn=vpn)


def environment(cfg):
    values = ["VITNODE_WEB_URL=https://" + cfg["web"], "VITNODE_TRUSTED_PROXY_HOPS=1",
              "APP_BIND=127.0.0.1", "APP_PORT=3000", "API_BIND=127.0.0.1", "API_PORT=8000"]
    if cfg["api"]:
        values.append("VITNODE_API_URL=https://" + cfg["api"])
    for key in ("POSTGRES_PASSWORD", "REDIS_PASSWORD", "CRON_SECRET"):
        values.append(key + "=" + secrets.token_hex(32))
    return "\n".join(values) + "\n"


def site_config(cfg, opened, token=""):
    blocks = []
    for host, port in ((cfg["web"], 3000), (cfg["api"], 8000)):
        if not host:
            continue
        lines = [domain(host) + " {"]
        if not opened:
            lines += ["  @blocked not remote_ip " + browser_ip(cfg["ip"]), "  respond @blocked 403"]
        if opened and cfg["cloud"]:
            need(re.fullmatch("[a-f0-9]{64}", token), "Missing Cloudflare header value.")
            lines += ["  @direct not header X-VitNode-Origin " + token,
                      "  respond @direct 403",
                      f"  reverse_proxy 127.0.0.1:{port} {{",
                      "    header_up -X-VitNode-Origin",
                      "    header_up X-Forwarded-For {http.request.header.CF-Connecting-IP}",
                      "  }"]
        else:
            lines.append(f"  reverse_proxy 127.0.0.1:{port}")
        blocks.append("\n".join(lines + ["}", ""]))
    return "\n".join(blocks)


def proxy(cfg, opened):
    old = CADDY.read_bytes()
    if opened:
        need(old == site_config(cfg, False).encode(), "Caddyfile changed. Review it before opening.")
    else:
        need(old == (ETC / "Caddyfile.original").read_bytes() or old == site_config(cfg, False).encode(),
             "Caddyfile changed during setup.")
    token = (ETC / "origin.key").read_text().strip() if cfg["cloud"] else ""
    candidate = ETC / "candidate"
    atomic(candidate, site_config(cfg, opened, token))
    run("caddy", "validate", "--config", candidate, "--adapter", "caddyfile", label="Caddy validation")
    atomic(CADDY, candidate.read_bytes(), caddy=True)
    try:
        run("systemctl", "reload", "caddy", label="Caddy reload")
    except BaseException:
        atomic(CADDY, old, caddy=True)
        run("systemctl", "reload", "caddy", label="Caddy recovery")
        raise


def dependencies(cfg, install):
    packages = {"git": "git", "curl": "curl", "ssh-keygen": "openssh-client",
                "caddy": "caddy", "ss": "iproute2"}
    if cfg["vpn"]:
        packages["wg"] = "wireguard-tools"
    missing = [pkg for exe, pkg in packages.items() if not shutil.which(exe)]
    if not shutil.which("docker"):
        missing += ["docker.io", "docker-compose-v2", "docker-buildx"]
    else:
        for plugin, package in (("compose", "docker-compose-v2"), ("buildx", "docker-buildx")):
            if subprocess.run(["docker", plugin, "version"], capture_output=True).returncode:
                missing.append(package)
    if missing:
        need(install, "Install these Ubuntu packages first: " + ", ".join(missing))
        print("Installing missing Ubuntu packages:", ", ".join(missing))
        run("apt-get", "update", label="Updating package lists")
        run("apt-get", "-y", "--no-remove", "install", *missing,
            env={**os.environ, "DEBIAN_FRONTEND": "noninteractive"}, label="Package installation")
    if install:
        run("systemctl", "enable", "--now", "docker", "caddy")
    run("systemctl", "is-active", "caddy")
    version = run("docker", "version", "--format", "{{.Server.Version}}")
    need(int(version.split(".")[0]) >= 28, "Install Docker Engine 28+ before continuing.")
    need("--wait" in run("docker", "compose", "up", "--help"), "Install Docker Compose v2 with --wait.")
    run("docker", "buildx", "version", label="Docker Buildx check")


def wireguard(peer):
    conf = Path("/etc/wireguard/vnadmin.conf")
    need(not os.path.lexists(conf), "Existing WireGuard configuration.")
    for route in json.loads(run("ip", "-j", "route")):
        dest = route.get("dst", "default")
        if dest != "default":
            need(not ipaddress.ip_network(dest, strict=False).overlaps(ipaddress.ip_network("10.77.0.0/30")),
                 "Management subnet overlaps an existing route.")
    need(":51820 " not in run("ss", "-H", "-lun"), "UDP 51820 is busy.")
    private = run("wg", "genkey")
    public = run("wg", "pubkey", stdin=(private + "\n").encode())
    atomic(conf, f"[Interface]\nAddress = 10.77.0.1/32\nListenPort = 51820\nPrivateKey = {private}\n\n"
                 f"[Peer]\nPublicKey = {peer}\nAllowedIPs = 10.77.0.2/32\n")
    run("systemctl", "enable", "--now", "wg-quick@vnadmin", label="WireGuard start")
    print("WireGuard server public key:", public)
    print("Use client 10.77.0.2/32, AllowedIPs 10.77.0.1/32 and UDP 51820. Test a second SSH session.")


def units(cfg):
    for action, schedule in (("backup", cfg["schedule"]), ("deploy", "5min" if cfg["auto"] else "off")):
        if schedule == "off":
            continue
        name = "vitnode-server-" + action
        timing = ("OnBootSec=5min\nOnUnitInactiveSec=5min" if action == "deploy" else
                  f"OnCalendar={schedule}\nPersistent=true")
        atomic(UNITS / (name + ".service"),
               "[Unit]\nAfter=docker.service network-online.target\nRequires=docker.service\n"
               "[Service]\nType=oneshot\nUMask=0077\nTimeoutStartSec=1h\n"
               f"ExecStart=/usr/bin/python3 -I {BIN} {action} --timer\n")
        atomic(UNITS / (name + ".timer"), f"[Timer]\n{timing}\n[Install]\nWantedBy=timers.target\n")
    run("systemctl", "daemon-reload")


def checkout(cfg):
    remote = ("git@github.com:" if cfg["private"] else "https://github.com/") + cfg["repo"] + ".git"
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    if cfg["private"]:
        key = ETC / "deploy"
        if not key.exists():
            run("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", PROJECT, "-f", key)
            print("Add this public key under GitHub Settings > Deploy keys with write access off:")
            print(key.with_suffix(".pub").read_text().strip())
            need(yes("Key installed and GitHub SSH host key verified for root?"), "Retry with server deploy.")
        env["GIT_SSH_COMMAND"] = f"ssh -i {key} -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o BatchMode=yes"
    if not REPO.exists():
        run("git", "init", "--bare", REPO)
    run("git", "fetch", "--no-tags", "--no-recurse-submodules", remote, "refs/heads/" + cfg["branch"],
        env=env, cwd=REPO, label="Git fetch (check the branch, deploy key and root's known_hosts)")
    revision = run("git", "rev-parse", "--verify", "FETCH_HEAD^{commit}", cwd=REPO)
    need(re.fullmatch("[a-f0-9]{40}", revision), "Expected a Git commit.")
    return revision


def release_dir(rev):
    need(re.fullmatch("[a-f0-9]{40}", rev), "Invalid release identifier.")
    return DATA / "releases" / rev


def apps(cfg):
    return ["app", "api"] if cfg["api"] else ["app"]


def compose(rev, *args, output=None, stdin=None):
    folder = release_dir(rev)
    return run("docker", "compose", "-p", PROJECT, "--env-file", ENV, "-f", folder / NAME,
               "-f", folder.parent / (rev + ".json"), *args, cwd=folder, output=output, stdin=stdin,
               env={"PATH": os.environ["PATH"], "HOME": pwd.getpwuid(os.geteuid()).pw_dir},
               label="Compose " + args[0])


def validate(cfg, model):
    services = model["services"]
    need(set(services) == {"database", "cache", "migrate", *apps(cfg)},
         "The generated Compose layout does not match your Single App or split selection.")
    need(model["volumes"]["uploads"]["name"] == PROJECT + "_uploads"
         and model["volumes"]["database"]["name"] == PROJECT + "_database",
         "Expected the generated uploads and database volumes.")
    for name, service in services.items():
        need(not any(service.get(key) for key in ("privileged", "network_mode", "devices", "cap_add", "pid")),
             "Expected unprivileged services on the project network.")
        for volume in service.get("volumes", []):
            need(volume["type"] == "volume" and volume["source"] in ("uploads", "database"),
                 "Use the generated named volumes.")
        ports = service.get("ports", [])
        if name in apps(cfg):
            port = 3000 if name == "app" else 8000
            need(len(ports) == 1 and ports[0].get("host_ip") == "127.0.0.1"
                 and str(ports[0].get("published")) == str(port) and ports[0]["target"] == port,
                 "App and API ports must use the generated loopback bindings.")
        else:
            need(not ports, "Data services and migrations must have no host ports.")


def build(cfg, rev):
    folder = release_dir(rev)
    if not folder.exists():
        run("git", "worktree", "add", "--detach", folder, rev, cwd=REPO)
    for name in (NAME, "Dockerfile"):
        path = folder / name
        need(path.is_file() and not path.is_symlink(), "Missing generated " + name)
    targets = [*apps(cfg), "migrate"]
    override = {"services": {s: {"image": f"{PROJECT}-{s}:{rev}"} for s in targets}}
    atomic(folder.parent / (rev + ".json"), json.dumps(override))
    validate(cfg, json.loads(compose(rev, "config", "--format", "json")))
    print("Building", rev, flush=True)
    compose(rev, "build", *targets, output=subprocess.DEVNULL)


def ready(cfg):
    port = 8000 if cfg["api"] else 3000
    data = run("curl", "--noproxy", "*", "--max-time", "10", "-fsS",
               f"http://127.0.0.1:{port}/api/health/ready", label="API readiness")
    need(json.loads(data).get("status") == "ok", "API not ready.")
    run("curl", "--noproxy", "*", "--max-time", "10", "-fsS", "-o", "/dev/null",
        "http://127.0.0.1:3000/", label="Web readiness")


def switch(cfg, rev):
    compose(rev, "up", "-d", "--no-build", "--pull", "never", "--no-deps",
            "--wait", "--wait-timeout", "180", *apps(cfg))
    ready(cfg)


def backup(rev):
    parent = DATA / "backups"
    name = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
    with tempfile.TemporaryDirectory(dir=parent) as tmp:
        path = Path(tmp)
        dump = path / "database.dump"
        with dump.open("wb") as file:
            compose(rev, "exec", "-T", "database", "sh", "-ec",
                    'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"', output=file)
        with dump.open("rb") as file:
            compose(rev, "exec", "-T", "database", "pg_restore", "--list",
                    stdin=file, output=subprocess.DEVNULL)
        image = compose(rev, "images", "-q", "database").splitlines()
        need(len(image) == 1, "Cannot identify database image.")
        archive = path / "uploads.tar"
        with archive.open("wb") as file:
            run("docker", "run", "--rm", "--network", "none", "--mount",
                f"type=volume,source={PROJECT}_uploads,target=/data,readonly",
                "--entrypoint", "tar", image[0], "-C", "/data", "-cf", "-", ".",
                output=file, label="Archiving uploads")
        run("tar", "-tf", archive, output=subprocess.DEVNULL, label="Checking uploads archive")
        (path / "revision").write_text(rev + "\n")
        path.rename(parent / name)
    print("Backup ready at", parent / name)
    for old in sorted(parent.glob("????????T??????.??????Z"))[:-7]:
        if re.fullmatch(r"\d{8}T\d{6}\.\d{6}Z", old.name) and (old / "revision").is_file():
            shutil.rmtree(old)


def retire(cfg, state):
    # Only remove worktrees and local image tags owned by this controller.
    for folder in (DATA / "releases").iterdir():
        rev = folder.name
        if not folder.is_dir() or not re.fullmatch("[a-f0-9]{40}", rev):
            continue
        if rev in (state["active"], state["previous"], state.get("pending")):
            continue
        try:
            run("git", "worktree", "remove", folder, cwd=REPO)
            (folder.parent / (rev + ".json")).unlink(missing_ok=True)
            for service in [*apps(cfg), "migrate"]:
                tag = f"{PROJECT}-{service}:{rev}"
                if run("docker", "image", "ls", "-q", tag):
                    run("docker", "image", "rm", "--no-prune", tag)
        except (OSError, Stop):
            print("Release cleanup incomplete. Check free space.")


def deploy(cfg, state, timer):
    if timer and (state.get("paused") or not state.get("opened")):
        print("Automatic deployments are paused.")
        return
    active = state.get("active")
    rev = checkout(cfg)
    if active == rev and not state.get("pending"):
        ready(cfg)
        print("Already running", rev)
        return
    if state.get("pending"):
        need(not timer and yes("An earlier attempt stopped. Have you reconciled migrations and reviewed this retry?"),
             "Review the interrupted release before retrying.")
    if active:
        run("git", "merge-base", "--is-ancestor", active, rev, cwd=REPO, label="Fast-forward check")
    if not timer:
        print("Target commit:", rev)
        need(yes("Build this trusted commit and run its migrations?"), "Cancelled.")
    build(cfg, rev)
    compose(rev, "up", "-d", "--no-recreate", "--wait", "--wait-timeout", "120", "database", "cache")
    if active:
        backup(active)
    state["pending"] = rev
    save(state)
    try:
        compose(rev, "run", "--rm", "--no-deps", "migrate", output=subprocess.DEVNULL)
        switch(cfg, rev)
        if not active:
            proxy(cfg, False)
    except BaseException:
        state["paused"] = True
        save(state)
        if active:
            print("Attempting to restore application images. Review the database before retrying.")
            switch(cfg, active)
        raise
    state.update(active=rev, previous=active, pending=None)
    save(state)
    if cfg["schedule"] != "off" and not active:
        run("systemctl", "enable", "--now", "vitnode-server-backup.timer")
    if state.get("previous"):
        retire(cfg, state)
    print("Ready:", rev)
    if not state.get("opened"):
        print("Verify the IP gate, register the first admin, then run vitnode server open.")
        if cfg["cloud"]:
            print("Prepare the X-VitNode-Origin rule using /etc/vitnode-server/origin.key before opening.")


def rollback(cfg, state):
    active = state.get("active")
    previous = active if state.get("pending") else state.get("previous")
    need(previous and active, "No earlier release available.")
    need(yes("Confirm database compatibility. Restore images only and pause automatic releases?"), "Cancelled.")
    state["paused"] = True
    save(state)
    backup(active)
    if not state.get("pending"):
        state["pending"] = previous
        save(state)
    try:
        switch(cfg, previous)
    except BaseException:
        switch(cfg, active)
        raise
    if previous != active:
        state.update(active=previous, previous=active)
    state["pending"] = None
    save(state)
    print("Running", previous, "with automatic deployment paused.")


def fresh():
    for path in (BIN.parent, ETC, DATA, Path("/etc/vitnode"), Path("/opt/vitnode"),
                 Path("/srv/vitnode"), Path("/var/lib/vitnode")):
        need(not os.path.lexists(path), "Existing VitNode files. Do not initialize over another installation.")
    need(not list(UNITS.glob("vitnode-server-*")), "Existing VitNode systemd units.")
    if os.path.lexists(CADDY):
        need(CADDY.is_file() and not CADDY.is_symlink(), "Expected a regular Caddyfile.")
        active = " ".join(re.sub(r"#.*", "", CADDY.read_text()).split())
        need(active in ("", ":80 { root * /usr/share/caddy file_server }", ":80 { root /usr/share/caddy file_server }"),
             "Custom Caddyfile detected. Use a fresh dedicated host.")


def setup():
    system = platform.freedesktop_os_release()
    need(system["ID"] == "ubuntu" and system["VERSION_ID"] in ("24.04", "26.04"),
         "Use a dedicated Ubuntu 24.04 or 26.04 LTS server.")
    fresh()
    cfg = settings()
    install = yes("Install missing dependencies from Ubuntu packages and enable Docker and Caddy?")
    print("Keep inbound web traffic closed. The selected Git branch controls this server.")
    print("GitHub", cfg["repo"], cfg["branch"], "->", cfg["web"], cfg["api"] or "(Single App)")
    need(ask("Type SETUP to continue") == "SETUP", "Cancelled.")
    dependencies(cfg, install)
    fresh()
    need(not run("docker", "ps", "-aq", "--filter", "label=com.docker.compose.project=" + PROJECT),
         "Existing server containers.")
    need(not any(v.startswith(PROJECT + "_") for v in run("docker", "volume", "ls", "-q").splitlines()),
         "Existing server volumes.")
    for row in run("ss", "-H", "-lnt").splitlines():
        need(row.split()[3].rsplit(":", 1)[-1] not in ("3000", "8000"), "App or API port already occupied.")
    original = CADDY.read_bytes()
    for folder in (ETC, DATA, DATA / "releases", DATA / "backups", BIN.parent):
        folder.mkdir(mode=0o700)
    atomic(BIN, Path(__file__).read_bytes())
    atomic(ETC / "Caddyfile.original", original)
    atomic(ETC / "config.json", json.dumps(cfg))
    atomic(ENV, environment(cfg))
    if cfg["cloud"]:
        atomic(ETC / "origin.key", secrets.token_hex(32) + "\n")
    save({})
    units(cfg)
    print("Controller installed. Back up /etc/vitnode-server securely. Retry a failed release with server deploy.")
    if cfg["vpn"]:
        wireguard(cfg["vpn"])
    deploy(cfg, {}, False)


def manage(task, timer):
    need(BIN.is_file() and STATE.is_file(), "No managed installation. Run vitnode server setup first.")
    cfg = json.loads((ETC / "config.json").read_text())
    state = json.loads(STATE.read_text())
    active = state.get("active")
    if task == "update":
        need(yes("Replace the installed controller with the copy from this CLI?"), "Cancelled.")
        atomic(BIN.with_suffix(".previous"), BIN.read_bytes())
        atomic(BIN, Path(__file__).read_bytes())
        print("Controller updated. Application and settings unchanged.")
    elif task == "status":
        print(json.dumps(state, indent=2))
        for name in ("deploy", "backup"):
            unit = "vitnode-server-" + name + ".timer"
            if (UNITS / unit).exists():
                print(unit, run("systemctl", "show", "-p", "ActiveState", "--value", unit))
        need(active, "No active release. Run vitnode server deploy.")
        ready(cfg)
        print("Web and API ready. Free GiB:", shutil.disk_usage(DATA).free // 2**30)
        need(not state.get("pending"), "Interrupted deployment. Inspect the database before retrying.")
    elif task == "deploy":
        deploy(cfg, state, timer)
    elif task == "backup":
        need(active, "Deploy the first release before backing up.")
        backup(active)
    elif task == "rollback":
        rollback(cfg, state)
    elif task in ("open", "resume"):
        need(active and not state.get("pending"), "Resolve the pending deployment first.")
        ready(cfg)
        if task == "open":
            need(not state.get("opened"), "Already open.")
            if cfg["cloud"]:
                print("Configure the origin header for both hosts and Full (strict) before switching DNS.")
            need(ask("Confirm first admin sign-in and the IP gate. Type OPEN to remove it") == "OPEN",
                 "Cancelled.")
            proxy(cfg, True)
            state["opened"] = True
        else:
            need(state.get("opened") and cfg["auto"], "Automatic deployment is not configured or site is private.")
            need(yes("Allow automatic deployment of the tracked branch again?"), "Cancelled.")
            state["paused"] = False
        save(state)
        if cfg["auto"] and not state.get("paused"):
            run("systemctl", "enable", "--now", "vitnode-server-deploy.timer")
        print("Check both public endpoints and verify the timer with vitnode server status.")
    else:
        raise Stop("Unknown task.")


def main():
    need(os.geteuid() == 0, "Use sudo.")
    os.umask(0o077)
    task = sys.argv[1]
    timer = sys.argv[2:] == ["--timer"]
    with open("/run/vitnode-server.lock", "a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Stop("Another server operation is running. Retry after it completes.") from None
        if task == "setup":
            setup()
        else:
            manage(task, timer)


if __name__ == "__main__":
    try:
        main()
    except Stop as error:
        sys.exit(str(error))
    except (ValueError, KeyError, TypeError, IndexError, OSError, EOFError):
        sys.exit("Invalid input, host files or service response. Check vitnode server status and the deployment guide.")

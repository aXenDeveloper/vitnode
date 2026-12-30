"""Integration seams for the packaged server command. No live host or daemon."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

API = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(API / "server"))
import host

REAL_RUN = host.run


class ServerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.cfg = dict(api=None, web="club.example.org", ip="1.1.1.1",
                        schedule="off", cloud=False, auto=True)
        for key, path in dict(DATA=self.root, STATE=self.root / "state.json",
                              ETC=self.root, CADDY=self.root / "Caddyfile",
                              REPO=self.root / "repo", ENV=self.root / "production.env",
                              UNITS=self.root, BIN=self.root / "host.py").items():
            self.replace(key, path)
        self.commands = []
        self.failure = None
        self.replace("run", self.command)
        self.old = "a" * 40
        self.new = "b" * 40
        self.state = {"active": self.old, "opened": True}
        (self.root / "releases").mkdir()

    def replace(self, name, value):
        change = patch.object(host, name, value)
        change.start()
        self.addCleanup(change.stop)

    def command(self, *args, **kwargs):
        self.commands.append(args)
        if self.failure and self.failure in args:
            raise host.Stop("failed")
        if "rev-parse" in args:
            return self.new
        if "config" in args:
            return json.dumps(self.model())
        if "images" in args:
            return "db-image"
        return '{"status":"ok"}'

    def model(self):
        services = {s: {} for s in ["database", "cache", "migrate"]}
        for name in host.apps(self.cfg):
            port = 3000 if name == "app" else 8000
            services[name] = {"ports": [{"host_ip": "127.0.0.1", "target": port, "published": str(port)}]}
        return {"services": services, "volumes": {s: {"name": "vitnode-server_" + s}
                                                 for s in ["uploads", "database"]}}

    def test_setup_strings(self):
        for bad in ("a.org/path", "example.org\nrespond 200", "-bad.org", "localhost", "https://a.org"):
            with self.assertRaises(host.Stop):
                host.domain(bad)
        for bad in ("0.0.0.0/0", "127.0.0.1", "10.1.1.1", "::", "1.1.1.1\nrespond 200"):
            with self.assertRaises((host.Stop, ValueError)):
                host.browser_ip(bad)
        env = host.environment(self.cfg)
        self.assertNotIn("VITNODE_API_URL", env)
        values = dict(line.split("=", 1) for line in env.splitlines())
        self.assertEqual(len({values[k] for k in ("REDIS_PASSWORD", "POSTGRES_PASSWORD", "CRON_SECRET")}), 3)
        self.cfg.update(api="api.example.org", cloud=True)
        self.assertIn("VITNODE_API_URL=https://api.example.org", host.environment(self.cfg))
        self.assertEqual(host.site_config(self.cfg, False).count("not remote_ip 1.1.1.1"), 2)
        with self.assertRaises(host.Stop):
            host.site_config(self.cfg, True)
        public = host.site_config(self.cfg, True, "a" * 64)
        self.assertEqual(public.count("header_up -X-VitNode-Origin"), 2)
        self.assertNotIn("remote_ip", public)

    def test_compose_guards(self):
        for api in (None, "api.example.org"):
            self.cfg["api"] = api
            model = self.model()
            host.validate(self.cfg, model)
            model["services"]["app"]["ports"][0]["host_ip"] = "0.0.0.0"
            with self.assertRaises(host.Stop):
                host.validate(self.cfg, model)
            model = self.model()
            model["services"]["database"]["ports"] = [{"target": 5432}]
            with self.assertRaises(host.Stop):
                host.validate(self.cfg, model)
        self.cfg["api"] = None
        with self.assertRaises(host.Stop):
            host.validate(self.cfg, model)

    def test_automatic_deployment(self):
        self.cfg.update(repo="acme/demo", private=False, branch="main")
        folder = host.release_dir(self.new)
        folder.mkdir()
        (folder / host.NAME).touch()
        (folder / "Dockerfile").touch()
        (self.root / "backups").mkdir()
        host.deploy(self.cfg, self.state, True)
        self.assertEqual(self.state["previous"], self.old)
        self.assertEqual(self.state["active"], self.new)
        ordered = [next(i for i, cmd in enumerate(self.commands) if token in cmd)
                   for token in ("build", "pg_restore", "tar", "--no-build", "curl")]
        self.assertEqual(ordered, sorted(ordered))
        migration = next(i for i, cmd in enumerate(self.commands) if cmd[-1] == "migrate" and "run" in cmd)
        self.assertLess(ordered[2], migration)
        self.assertLess(migration, ordered[3])
        self.assertEqual(len(list((self.root / "backups").iterdir())), 1)
        self.commands.clear()
        host.deploy(self.cfg, self.state, True)
        self.assertFalse(any("build" in cmd for cmd in self.commands))

    def test_failed_release_pauses_and_restores_images(self):
        self.replace("checkout", lambda cfg: self.new)
        self.replace("build", lambda cfg, rev: None)
        self.replace("backup", lambda rev: None)
        calls = []

        def switch(cfg, rev):
            calls.append(rev)
            if rev == self.new:
                raise host.Stop("not ready")

        self.replace("switch", switch)
        with self.assertRaises(host.Stop):
            host.deploy(self.cfg, self.state, True)
        self.assertEqual(calls, [self.new, self.old])
        saved = json.loads(host.STATE.read_text())
        self.assertTrue(saved["paused"])
        self.assertEqual(saved["pending"], self.new)
        host.deploy(self.cfg, saved, True)
        self.assertEqual(len(calls), 2)

    def test_backup_failure_blocks_migration(self):
        self.replace("checkout", lambda cfg: self.new)
        self.replace("build", lambda cfg, rev: None)
        (self.root / "backups").mkdir()
        self.failure = "pg_restore"
        with self.assertRaises(host.Stop):
            host.deploy(self.cfg, self.state, True)
        self.assertFalse(any("migrate" in cmd for cmd in self.commands))
        self.assertEqual(list((self.root / "backups").iterdir()), [])

    def test_rollback_skips_migration(self):
        self.replace("yes", lambda prompt: True)
        self.replace("backup", lambda rev: None)
        self.state["previous"] = self.new
        host.rollback(self.cfg, self.state)
        self.assertEqual(self.state["active"], self.new)
        self.assertTrue(self.state["paused"])
        self.assertFalse(any("migrate" in cmd for cmd in self.commands))

    def test_open_requires_admin_and_successful_reload(self):
        self.state["opened"] = False
        host.save(self.state)
        (self.root / "config.json").write_text(json.dumps(self.cfg))
        host.BIN.touch()
        initial = host.site_config(self.cfg, False)
        host.CADDY.write_text(initial)
        self.replace("ask", lambda prompt: "no")
        with self.assertRaises(host.Stop):
            host.manage("open", False)
        self.assertEqual(host.CADDY.read_text(), initial)
        self.replace("ask", lambda prompt: "OPEN")
        with patch("host.os.chown"), patch("host.grp.getgrnam"):
            self.failure = "reload"
            with self.assertRaises(host.Stop):
                host.manage("open", False)
            self.assertEqual(host.CADDY.read_text(), initial)
            self.assertFalse(json.loads(host.STATE.read_text())["opened"])
            self.failure = None
            host.manage("open", False)
        self.assertNotIn("remote_ip", host.CADDY.read_text())
        self.assertTrue(json.loads(host.STATE.read_text())["opened"])
        self.assertTrue(any("vitnode-server-deploy.timer" in cmd for cmd in self.commands))

    def test_generated_compose_layouts(self):
        # Resolve real generated Compose files offline without starting containers.
        generator = API.parent / "create-vitnode-app/dist/src/create/create-docker.js"
        if not generator.exists() or not shutil.which("docker"):
            self.skipTest("Requires built generator and Docker Compose")
        if subprocess.run(["docker", "compose", "version"], capture_output=True).returncode:
            self.skipTest("Compose unavailable")
        folder = host.release_dir(self.new)
        folder.mkdir()
        (folder / "Dockerfile").touch()
        generate = """
import {dockerLayout, dockerComposeProd} from './create-docker.js'
const layout = dockerLayout(process.argv[1], true)
process.stdout.write(dockerComposeProd({appName: 'example', layout}))
"""
        def config_only(*args, **kw):
            if "build" in args:
                return ""
            self.assertIn("config", args)
            result = subprocess.run(args, cwd=kw["cwd"], env=kw["env"], text=True, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            return result.stdout

        self.replace("run", config_only)
        for api, mode in ((None, "singleApp"), ("api.example.org", "apiMonorepo")):
            self.cfg["api"] = api
            host.ENV.write_text(host.environment(self.cfg))
            model = REAL_RUN("node", "--input-type=module", "-e", generate, mode, cwd=generator.parent)
            (folder / host.NAME).write_text(model + "\n")
            host.build(self.cfg, self.new)
            config = json.loads(host.compose(self.new, "config", "--format", "json"))
            for name in host.apps(self.cfg):
                self.assertEqual(config["services"][name]["image"], f"vitnode-server-{name}:{self.new}")

    def test_package_includes_controller(self):
        subprocess.run(["bun", "pm", "pack", "--destination", str(self.root), "--quiet"],
                       cwd=API, check=True, capture_output=True)
        with tarfile.open(next(self.root.glob("*.tgz"))) as package:
            self.assertIn("package/server/host.py", package.getnames())
            self.assertNotIn("package/scripts/cli/commands/test_server.py", package.getnames())

    def test_cli_transport(self):
        # Exercise the real compiled CLI through an offline SSH stand-in.
        ssh = self.root / "ssh"
        ssh.write_text("""#!/bin/sh
set -eu
test "$2" = operator@demo
if test "$1" = -T; then
  cat > "$TEST_ROOT/upload"
  echo /tmp/vitnode.test123456
else
  printf '%s' "$3" > "$TEST_ROOT/command"
fi
""")
        ssh.chmod(0o700)
        env = {**os.environ, "PATH": str(self.root) + ":" + os.environ["PATH"], "TEST_ROOT": str(self.root)}
        for task in ("setup", "update", "status", "backup", "deploy", "rollback", "resume", "open"):
            subprocess.run(["node", str(API / "cli.mjs"), "server", task, "--host", "operator@demo"],
                           check=True, env=env, capture_output=True)
            command = (self.root / "command").read_text()
            self.assertIn("host.py " + task, command)
            if task in ("setup", "update"):
                self.assertEqual((self.root / "upload").read_bytes(), Path(host.__file__).read_bytes())
                subprocess.run(["bash", "-n", "-c", command], check=True)


if __name__ == "__main__":
    unittest.main()

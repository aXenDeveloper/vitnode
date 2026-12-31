"""A second, constrained task: bind native services or compose named SQL operators."""
from dataclasses import dataclass

BRIEFS = {
    "booking": "Appointment booking. All members see future slots. Only staff add slots. Book a free slot atomically. Only its holder can cancel.",
    "listings": "Classified listings. Members post ads. Pending ads are visible only to staff and owner. Staff approve. Only owners remove.",
    "courses": "Courses. Staff add lessons. Reveal bodies only to enrolled members and staff. Enroll yourself and complete your enrolled course.",
    "tickets": "Private support tickets. Members create tickets. Only requester and staff see them and append replies until staff close them.",
    "social": "Social feed. Members post, like only once and append comments. Staff hide posts. Never expose hidden posts.",
}
BINDINGS = {
    "booking": "bookings", "listings": "classifieds", "courses": "courses",
    "tickets": "support", "social": "feed",
}


@dataclass(frozen=True)
class Table:
    name: str
    columns: str
    inputs: str
    operators: dict
    visible: dict


# Projections and available column-level operations belong to the starter.
# The model must select an access policy and assign each mutation.
TABLES = {
    "booking": Table("slots", "id,slot,holder IS NOT NULL booked,coalesce(holder={uid},false) mine",
                     "slot", {
                         "claim free slot": "UPDATE slots SET holder={uid} WHERE holder IS NULL AND slot>now()",
                         "release own slot": "UPDATE slots SET holder=NULL WHERE holder={uid}",
                     }, {"everyone": "slot>now()", "holder only": "holder={uid}"}),
    "listings": Table("ads", "id,title,price,approved,owner={uid} mine", "owner,title,price", {
        "staff approve": "UPDATE ads SET approved=true WHERE {staff}",
        "owner delete": "DELETE FROM ads WHERE owner={uid}",
        "staff delete": "DELETE FROM ads WHERE {staff}",
    }, {"approved or staff or owner": "approved OR {staff} OR owner={uid}", "everyone": "true"}),
    "courses": Table("courses", "id,title,CASE WHEN ({visibility}) THEN body END body,"
                     "member IS NOT NULL enrolled,coalesce(done,false) completed", "title,body", {
                         "join as self": "INSERT INTO progress(course,member) SELECT id,{uid} FROM courses WHERE true",
                         "complete own enrollment": "UPDATE progress SET done=true WHERE member={uid}",
                     }, {"enrolled or staff": "{staff} OR member IS NOT NULL", "everyone": "true"}),
    "tickets": Table("tickets", "id,title,closed,replies", "owner,title", {
        "owner or staff reply if open": "UPDATE tickets SET replies=replies || jsonb_build_array({body}::text) WHERE NOT closed AND (owner={uid} OR {staff})",
        "staff close": "UPDATE tickets SET closed=true WHERE {staff}",
        "owner close": "UPDATE tickets SET closed=true WHERE owner={uid}",
    }, {"owner or staff": "{staff} OR owner={uid}", "everyone": "true"}),
    "social": Table("posts", "id,body,comments,cardinality(fans) likes,{uid}=ANY(fans) liked", "body", {
        "staff hide": "UPDATE posts SET hidden=true WHERE {staff}",
        "like once": "UPDATE posts SET fans=array_append(fans,{uid}::text) WHERE NOT hidden AND NOT ({uid}=ANY(fans))",
        "append comment": "UPDATE posts SET comments=comments || jsonb_build_array({body}::text) WHERE NOT hidden",
    }, {"exclude hidden posts": "NOT hidden", "include hidden posts": "true"}),
}


def options(stack, task, actions):
    if stack == "vit":
        return {"workflow": sorted(BINDINGS.values())}
    table = TABLES[task]
    return {"read": sorted(table.visible), "add": ["members", "staff"],
            **{name: sorted(table.operators) for name in actions if name != "add"}}


def compile_plan(stack, task, actions, plan):
    allowed = options(stack, task, actions)
    if not isinstance(plan, dict) or set(plan) != set(allowed):
        raise ValueError("Invalid generated fields")
    if any(v not in allowed[k] for k, v in plan.items()):
        raise ValueError("Unsupported generated choice")
    if stack == "vit":
        return plan
    table = TABLES[task]
    guard = table.visible[plan["read"]]
    if table.name == "courses":
        projection = table.columns.replace("{visibility}", guard)
        read = "SELECT " + projection + " FROM courses LEFT JOIN progress ON course=id AND member={uid}"
    else:
        read = f"SELECT {table.columns} FROM {table.name} WHERE {guard}"
    add_guard = "{staff}" if plan["add"] == "staff" else "true"
    if table.name == "slots":
        add_guard += " AND {slot}::timestamptz>now()"
    columns = table.inputs.split(",")
    values = ",".join("{uid}" if col == "owner" else "{" + col + "}" for col in columns)
    add = f"INSERT INTO {table.name}({table.inputs}) SELECT {values} WHERE {add_guard} ON CONFLICT DO NOTHING RETURNING id"
    result = {"list": read, "add": add}
    for action in actions:
        if action == "add":
            continue
        command = table.operators[plan[action]]
        if command.startswith("INSERT"):
            command += " AND id={id} ON CONFLICT DO NOTHING RETURNING course"
        elif command.startswith("UPDATE progress"):
            command += " AND course={id} RETURNING course"
        else:
            command += " AND id={id} RETURNING id"
        result[action] = command
    return result

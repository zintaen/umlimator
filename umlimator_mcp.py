#!/usr/bin/env python3
"""umlimator.py mcp MODEL.json [--port N]: a Model Context Protocol server over stdio, for one map model (#91).

Read tools answer from the model file as it is at each call, with the module's own functions run in Node (as `diff` and
`drift` run theirs). Page tools drive the model's page, which the server serves on http://127.0.0.1:<port>: the CLI's
own rendered page, plus a script, added only here. The server folds the page tools' commands into what the page should
show ({view, highlight, tour, story}) and sends that over Server-Sent Events; the script shows it on the page's map
handle (window.umlimatorMap) and posts back what the page then shows (map.state), with the command's id. So a tool says
"shown" only once a page did, and page_state() reads what each page shows (0.14.0). Standard library only, and nothing
is fetched (UMLIMATOR_OFFLINE).

The protocol: JSON-RPC 2.0, one message per line on stdin and stdout; logs go to stderr. Both eras of MCP: 2026-07-28,
the current specification (per-request `_meta`, server/discover), and the `initialize` handshake of the versions before
it, which a client sends that predates 2026-07-28 or falls back to it.
"""
import codecs, errno, hashlib, hmac, html, http.server, itertools, json, math, os, queue, re, secrets, signal, stat, subprocess, sys, tempfile, threading, time, traceback, urllib.parse
from pathlib import Path

import umlimator as cli

VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]  # the current one, then those that open with initialize
SERVER = {"name": "umlimator", "version": json.loads((cli.HERE / "package.json").read_text(encoding="utf-8"))["version"]}
CACHED = {"ttlMs": 3600000, "cacheScope": "private"}  # 2026-07-28: how long a client may keep the answer (the tools never change)


def tool(name, description, props=None, *required):
    return {"name": name, "description": description,
            "inputSchema": {"type": "object", "properties": props or {}, "required": list(required), "additionalProperties": False}}


VIEW = {"type": "string", "description": "a view's id (list_views gives them)"}
CARD = {"type": "string", "description": "a card's id on that view (describe_view gives them)"}
PAGE = (" It answers once a page has shown it, or says why none did (a hidden tab, an error, the model no longer rendering);"
        " with no page open, it gives the URL to open, and a page that opens later shows it.")
TOOLS = [
    tool("list_views", "The model's views (id, title, parent view, number of cards) and stories (id, title, number of steps)."),
    tool("describe_view", "A view in plain sentences: its cards and their kinds, its boxes, what each card's lines do; then each card's id (and drawn box, member, port, parameter or element ids).",
         {"view": VIEW}, "view"),
    tool("paths", "Every card and line on a path from one card to another on a view, following lines forward, as Refs that highlight "
         "takes ([] when no path joins them).", {"view": VIEW, "from": CARD, "to": CARD}, "view", "from", "to"),
    tool("reach", "What a card's lines lead to on a view or, with backward, what leads to it (for calls: who depends on it), as Refs that "
         "highlight takes, each with its distance in lines. depth stops the walk that many lines out.",
         {"view": VIEW, "card": CARD, "backward": {"type": "boolean"}, "depth": {"type": "integer", "minimum": 1}}, "view", "card"),
    tool("broken_rules", "Each break of the model's own rules (its `rules`), view by view: {rule, view, message, targets}. [] when every rule holds."),
    tool("validate", "The model's own problems, found before anything is drawn (ids that name nothing or are used twice, unknown kinds): "
         "{level, path, message}. [] when there are none."),
    tool("diff", "What changed from another model file to this one: the changes in words, and the views that show them.",
         {"other_model_path": {"type": "string", "description": "the other model's JSON file: absolute, or relative to the model's folder (else to where the server runs)"}},
         "other_model_path"),
    tool("story_from_flow", "A story told from a view's main flow, returned and not saved (the model file is not written): one step per "
         "card on the main flow, each with select, highlight (the card and the main line into it), tour (the two cards that line joins) "
         "and a caption from the line's what or label, naming the stores it reads or writes; and `chapters`, each branch off the main "
         "flow as a story of its own, with `at`, the step it leaves from (0-based). A sequence view gives its messages in order, a BPMN "
         "view its path from the start event, a communication view its numbered messages. play_story plays it as it is, unsaved; to keep "
         "it, add it to the model's stories with set_field or apply.",
         {"view": VIEW, "id": {"type": "string", "description": "the story's id (default flow-<view>)"},
          "title": {"type": "string"}, "chapters": {"type": "boolean", "description": "false: no chapters"},
          "audience": {"type": "string", "description": "who it is told to, kept on the story; business: the captions leave out the stores a step reads or writes"}}, "view"),
    tool("story_from_diff", "A story of what changed on a view from another model file to this one (a pull request's base, say), returned "
         "and not saved: a step per card, box and line the change adds, changes or removes, along the view's main flow (else in its order), "
         "each captioned Added, Changed or Removed. It plays on this model as it is now (play_story with story): a removed card, box or "
         "line is named in its caption, and the cards or boxes it was joined to are lit.",
         {"other_model_path": {"type": "string", "description": "the model before the change: absolute, or relative to the model's folder (else to where the server runs)"},
          "view": VIEW, "id": {"type": "string", "description": "the story's id (default diff-<view>)"}, "title": {"type": "string"},
          "audience": {"type": "string"}}, "other_model_path", "view"),
    tool("show_view", "Shows a view on the map's page." + PAGE, {"view": VIEW}, "view"),
    tool("highlight", "Lights cards and lines on the map's page and dims the rest. view: the view to show first." + PAGE,
         {"refs": {"type": "array", "items": {"anyOf": [{"type": "string"}, {"type": "object"}]},
                   "description": "card, box or line ids, or the Refs paths and reach give"}, "view": VIEW}, "refs"),
    tool("tour", "A dot rides the lines through these cards or boxes in turn, on the map's page: each stop must share a line with the next "
         "on the view, and each must be drawn on it. view: the view to show first; with none, "
         "the view shown now if it draws the stops and those lines, else the first view that does." + PAGE,
         {"cards": {"type": "array", "items": {"type": "string"}, "description": "card or box ids, in order"}, "view": VIEW}, "cards"),
    tool("play_story", "Plays a story on the map's page, step by step, with its captions: one of the model's, by its id, or one given "
         "as it is (story), such as story_from_flow's, which is played and not saved (the model file is not written). A story's "
         "chapters are offered in the page's caption bar at their steps. Give id or story." + PAGE,
         {"id": {"type": "string", "description": "a story's id (list_views gives them)"},
          "story": {"type": "object", "description": "a story to play as it is: {id, title?, steps: [{view, caption?, select?, highlight?, tour?, camera?, duration?}], "
                    "chapters?}, as story_from_flow returns it; its steps are checked as validate() checks the model's stories"}}),
    tool("clear", "Takes the assistant's highlight, tour and story off the map's page (a story the reader started is the reader's)." + PAGE),
    tool("page_state", "What the map's page shows now, as each open page reports it: its view, selection, layers ('mcp' is the "
         "assistant's highlight), story, tour and camera (the map's MapState); whether it shows the model's latest version, and "
         "whether that version renders; and what the assistant last asked it to show. Needs no page: with none open, it says so."),
]
# The edit tools: each is the page's own gesture on a typed view (the type's hooks: its rules on lines and owners), and the
# apply() commands a host's would be on a map view; it writes the model file as one undo step (undo() takes it back), only
# when validate() finds no new error, and an open page reloads with it. dry_run: what it would do, and nothing written.
WRITES = (" It writes the model file only when validate() finds no new error, as one step undo() takes back, and an open page"
          " reloads with it. It answers with the apply() commands, diff()'s summary in words, and the problems, rule breaks"
          " and layout issues it adds. dry_run: the same answer, and nothing written.")
DRY = {"type": "boolean", "description": "preview only: nothing is written"}
CHOOSE = {"anyOf": [{"type": "string"}, {"type": "integer", "minimum": 0}],
          "description": "where the page would ask (a picker the type opens): the choice, by its label or its place from 0"}
ANY = {"description": "any JSON value"}
EDITS = [
    tool("add_card", "Adds a card (an element) to a view, as the page's palette and N do: on a typed view, of `type` (the view's "
         "first kind when none is given), by the type's own rules; on a map view, a card of `kind`. label: its name (optional "
         "for an unnamed element such as a gateway, event, initial, fork, region, container instance, or a sequence-view use "
         "named from its view). box: the box to put it in (move_to_box's box). id: its id, else one made as the page makes it "
         "(class1)." + WRITES,
         {"view": VIEW, "label": {"type": "string"}, "type": {"type": "string", "description": "a typed view's element type (uml.Class) or its name in the palette (User task)"},
          "kind": {"type": "string", "description": "a map card's kind (database, service ...)"}, "box": {"type": "string"},
          "id": {"type": "string"}, "choose": CHOOSE, "dry_run": DRY}, "view"),
    tool("connect", "Draws a line from one element to another on a view, as the page's L does: on a typed view, of `type` (needed "
         "when the view draws more than one kind), by the type's own rules (a reply pairs with its call, a flow into a gateway); "
         "on internal block, parametric and composite structure views, a port on a part or a parameter on a constraint property "
         "is `<part>-><port>` (or the member id when only one part draws it); on a map view, a line of `kind`. label: its text." + WRITES,
         {"view": VIEW, "from": CARD, "to": CARD, "label": {"type": "string"}, "type": {"type": "string", "description": "a typed view's line type (uml.Association) or its name in the palette (Reply)"},
          "kind": {"type": "string", "description": "a map line's kind"}, "id": {"type": "string"}, "choose": CHOOSE, "dry_run": DRY}, "view", "from", "to"),
    tool("rename", "Renames an element, as F2 does: on a typed view by the type's own rules (a message's text, a transition's trigger); "
         "a map view's box too. view: the view to rename it on, else the first that shows it." + WRITES,
         {"id": {"type": "string"}, "label": {"type": "string"}, "view": VIEW, "choose": CHOOSE, "dry_run": DRY}, "id", "label"),
    tool("move_to_box", "Puts an element into another box (its owner: a package, a group, a lane ...) or, with box null, out of every "
         "box, as the properties panel's Owner field does: by the type's rules on owners; on a map view, into one of the view's boxes." + WRITES,
         {"view": VIEW, "id": {"type": "string"}, "box": {"anyOf": [{"type": "string"}, {"type": "null"}]}, "choose": CHOOSE, "dry_run": DRY}, "view", "id", "box"),
    tool("remove", "Takes elements out of a view (Delete on the page), or with from_model out of the model, with their lines and every "
         "place that names them (Shift + Delete), by the type's own rules." + WRITES,
         {"ids": {"anyOf": [{"type": "string"}, {"type": "array", "items": {"type": "string"}}]}, "view": VIEW,
          "from_model": {"type": "boolean"}, "choose": CHOOSE, "dry_run": DRY}, "ids"),
    tool("set_field", "Sets a field of an element (id) or of a view (view, no id), as the properties panel does: path 'label', "
         "'props.visibility', or a list of keys; no value takes the field off. On a typed view the type's own rules come first." + WRITES,
         {"path": {"anyOf": [{"type": "string"}, {"type": "array", "items": {"type": "string"}}]}, "value": ANY, "id": {"type": "string"},
          "view": VIEW, "choose": CHOOSE, "dry_run": DRY}, "path"),
    tool("pin", "Pins a card to a column and row of a view's layout, as a drag in its box does; neither: takes its pin off." + WRITES,
         {"view": VIEW, "id": {"type": "string"}, "col": {"type": "integer", "minimum": 0},
          "row": {"type": "number", "minimum": 0, "description": "a row, or half one between two (as Alt + arrows place a card)"}, "dry_run": DRY}, "view", "id"),
]
STEP = {"type": "array", "items": {"type": "object"}, "description": "the steps, in order: an edit tool's call ({tool: 'connect', view, from, "
        "to, ...}, no dry_run) or an apply() command as it is ({op: 'set', id, path, value})"}
TOOLS += EDITS + [
    tool("preview", "What the steps would do, run on a copy, one after the other: the apply() commands, diff()'s summary in words, the "
         "problems (validate()), rule breaks and layout issues (check(), on the views it changes) the change adds. Nothing is written.",
         {"edits": STEP}, "edits"),
    tool("apply", "Runs the steps as one change and writes the model file, atomically, only when validate() finds no new error: one "
         "step undo() takes back. An open page reloads with it. The answer is preview's, and what the page did.", {"edits": STEP}, "edits"),
    tool("undo", "Takes the model file back to before the last change the edit tools wrote, when nothing else has written it since; redo() puts it back."),
    tool("redo", "Writes again the last change undo() took back."),
]
# Each tool's annotations (MCP 2025-03-26 on; an older client ignores them), all four hints said outright, as the handler
# does it: read-only when it writes nothing and leaves the page as it was; destructive when a write can take away or
# overwrite what the model held; idempotent when the same call again changes nothing more (an edit that changes nothing
# is refused, "nothing to change"; a tour or a story starts again from its first step). The world is closed: the model's
# file, the other model file diff reads, and the page on 127.0.0.1; nothing is fetched (UMLIMATOR_OFFLINE).
def hints(read_only, destructive, idempotent):
    return {"readOnlyHint": read_only, "destructiveHint": destructive, "idempotentHint": idempotent, "openWorldHint": False}


READS, SHOWS, RESTARTS, ADDS, SETS, CHANGES = hints(True, False, True), hints(False, False, True), hints(False, False, False), \
    hints(False, False, False), hints(False, True, True), hints(False, True, False)
HINTS = {**dict.fromkeys(["list_views", "describe_view", "paths", "reach", "broken_rules", "validate", "diff", "story_from_flow",
                          "story_from_diff", "page_state", "preview"], READS),
         **dict.fromkeys(["show_view", "highlight", "clear"], SHOWS), **dict.fromkeys(["tour", "play_story"], RESTARTS),
         **dict.fromkeys(["add_card", "connect"], ADDS), **dict.fromkeys(["rename", "move_to_box", "set_field", "pin", "remove"], SETS),
         **dict.fromkeys(["apply", "undo", "redo"], CHANGES)}
for t in TOOLS:
    t["annotations"] = dict(HINTS[t["name"]])  # a tool with none is a KeyError here, at import
TOOL = {t["name"]: t for t in TOOLS}
PAGE_TOOLS = {"show_view", "highlight", "tour", "play_story", "clear"}
EDIT_TOOLS = {t["name"] for t in EDITS}


class Fail(Exception):
    """A tool's error, said to the assistant (isError), which can fix its call."""


class Late(Fail):
    """A Node run of a tool that took longer than its limit, and was stopped (run())."""


class Cancelled(Fail):
    """A call the client cancelled (notifications/cancelled), its child stopped: it gets no answer."""


class RpcError(Exception):
    """A JSON-RPC error: code, message, data."""


# One Node run of a tool takes a second or less on a model of a few hundred cards, but laying out a large one grows fast
# (a 44 KB model of 200 classes in three views took four minutes): each run is stopped after LIMIT s, and the call says
# so in one line (audit bh1 6). The element counts list_views adds are a nicety: COUNTING s, then the views' cards.
LIMIT, COUNTING = 30, 10
here = threading.local()  # here.call: the request this thread answers now, {"proc", "cancelled"}, which the client may cancel
calls = {}                # each tools/call request waiting or running, by its id as JSON: notifications/cancelled stops it
calls_lock = threading.Lock()


def run(cmd, input, limit=None):
    """cli.run's child (Node) for a tool: stopped after limit (LIMIT) s, a Late; and stopped when the client cancels the
    request it answers (notifications/cancelled), so neither a hung run nor a cancelled one holds the server."""
    return bounded(lambda **kw: cli.run(cmd, input=input, **kw), limit)


def bounded(go, limit=None):
    """go(timeout=, started=), a call that runs one child through cli.run (a Node run, the engine's render), bounded as
    run() says: past limit (LIMIT) s a Late, cancelled by the client a Cancelled, the child stopped either way."""
    limit, call = limit or LIMIT, getattr(here, "call", None)
    def started(p):
        with calls_lock:
            if call is not None:
                call["proc"] = p
                if call["cancelled"]:
                    stop(p)
    try:
        r = go(timeout=limit, started=started)
    except subprocess.TimeoutExpired:
        raise Late(f"stopped after {limit} s: the model is too large for this tool to answer in time") from None
    except (Exception, SystemExit):  # a stopped child's run ends as a failed one (the engine's render exits): it was cancelled
        if call is not None and call["cancelled"]:
            raise Cancelled("cancelled by the client") from None
        raise
    finally:
        with calls_lock:
            if call is not None:
                call["proc"] = None
    if call is not None and call["cancelled"]:
        raise Cancelled("cancelled by the client")
    return r


def stop(p):
    """A child and whatever it started, ended (cli.run starts each in a session of its own)."""
    try:
        os.killpg(p.pid, signal.SIGKILL) if hasattr(os, "killpg") else p.kill()
    except OSError:
        pass


def cancel(rid):
    """notifications/cancelled: the request rid, waiting or running, is not answered, and its Node run is stopped."""
    if not valid_id(rid):
        return
    with calls_lock:
        call = calls.get(json.dumps(rid))
        if call is not None:
            call["cancelled"] = True
            if call["proc"] is not None:
                stop(call["proc"])


MODEL = URL = HELLO = MAPID = None  # MAPID: the model file's own id, which its pages carry
# a secret of this run, in the page it serves only: /events and /state need it, so a request another site's page makes
# (an image, a script, a frame), which cannot read the page, is no page, whatever headers its browser sends (audit 24)
TOKEN = secrets.token_urlsafe(24)
HOSTS, ORIGINS = set(), set()
# KEY: the page's own, in the URL the tools and the log hand out (URL = BASE/?k=KEY) and nowhere the server serves: GET /
# needs it, so a process on this machine that was not given the URL (another account's) reads neither the model nor the
# TOKEN, and posts nothing (audit cf1). The same for one model on each run, so an open page follows its server's restarts
BASE = KEY = None
NAMED = bool(os.environ.get("UMLIMATOR_MCP_KEYS"))  # the user named the key file: it is never written over (audit 78)
KEYS = Path(os.environ.get("UMLIMATOR_MCP_KEYS") or Path.home() / ".cache" / "umlimator" / "mcp-key")  # the secret each model's KEY is made from
SHORTEST, LONGEST = 16, 65536  # bytes: the secret a named file holds, stripped


def page_key(model):
    """The model's page KEY: an HMAC of its path under a secret kept in KEYS (made on first use, readable by its owner
    only), so it is the same on each run; a secret of this run's when that file cannot be kept or is not private. The
    file this tool keeps (~/.cache/umlimator/mcp-key) that holds no key of its own making (empty or cut short: a first run
    stopped between making it and writing it, or a full disk) is written again, whole, never trusted as a secret of none
    (audit 77). A file the user named (UMLIMATOR_MCP_KEYS) is made when it is not there and never written after: its text,
    stripped, is the secret (their own hex or base64 secret), and one too short to be one is said and left as it is (audit 78)."""
    class Loose(Exception):
        """KEYS is a link, no plain file, or others can read it: not trusted, and left as it is."""

    def kept():  # the secret KEYS holds, or None: a private file (not a link) holding one; ours holds one as stash writes it
        st = os.lstat(KEYS)
        if stat.S_ISLNK(st.st_mode) or not stat.S_ISREG(st.st_mode) or (os.name != "nt" and (st.st_uid != os.getuid() or st.st_mode & 0o077)):
            raise Loose()
        fd = os.open(KEYS, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        with os.fdopen(fd, "rb") as f:
            text = f.read(LONGEST + 1).strip() if NAMED else f.read(257).strip()
        if NAMED:
            return text if SHORTEST <= len(text) <= LONGEST else None
        return text if re.fullmatch(rb"[A-Za-z0-9_-]{43,256}", text) else None

    def stash(replace):  # a new secret, written whole into a private file beside KEYS, then put in its place in one step
        fd, tmp = tempfile.mkstemp(dir=KEYS.parent, prefix=".mcp-key.")
        try:
            with os.fdopen(fd, "w", encoding="ascii") as f:
                f.write(secrets.token_urlsafe(32))
            if replace:
                os.replace(tmp, KEYS)  # the file (or a link put there since) is replaced, never written through
            else:
                try:
                    os.link(tmp, KEYS)  # only where none is: two first runs at once keep the one made first
                except FileExistsError:
                    pass
                except OSError:  # a file system with no hard links
                    if not os.path.lexists(KEYS):
                        os.replace(tmp, KEYS)
        finally:
            if os.path.lexists(tmp):
                os.unlink(tmp)

    secret = None
    try:
        KEYS.parent.mkdir(parents=True, exist_ok=True)
        if not os.path.lexists(KEYS):
            stash(replace=False)
        secret = kept()
        if secret is None and NAMED:  # the user's file: never replaced, whatever it holds
            raise ValueError(f"it holds no secret of {SHORTEST} to {LONGEST} bytes, and a file UMLIMATOR_MCP_KEYS names is left as it is: "
                             f"put a longer secret in it, or name a file that is not there yet")
        if secret is None:
            stash(replace=True)
            secret = kept()
        if secret is None:
            raise ValueError("it holds no key")
    except Loose:
        print(f"{KEYS} is not a private file of yours: the page's URL holds a key of this run's only", file=sys.stderr)
    except (OSError, ValueError) as e:
        print(f"cannot keep the page's key in {KEYS} ({getattr(e, 'strerror', None) or e}): the page's URL holds a key of this run's only", file=sys.stderr)
    return hmac.new(secret or secrets.token_urlsafe(32).encode(), str(model).encode(), hashlib.sha256).hexdigest()[:32]


lock, rendering = threading.Lock(), threading.Lock()
told = threading.Condition(lock)  # a page reported what it shows
# What the assistant asked the page to show, the latest of each, folded from the page tools' commands. view: a view's id;
# highlight: {refs, view}; tour: {n, cards}; story: {n, story}. n: the command that started a tour or story, so a page
# starts each once, and a tour or story that ended (a page says so) is not played again for a page that opens later.
want = {"view": None, "highlight": None, "tour": None, "story": None}
view_n = 0               # the command that last changed want["view"]: a page that has shown it reports the view shown now
latest = None            # the latest command's event id: a page that connects after it is sent `want`
pages = {}               # each page by the id it gives itself: q (its event queue while it is open), state, model, ack, seen
drawn = [None, "", None] # the page as served: the model's version it shows (the last that rendered), its HTML, and that model
tried, why = None, None  # the model's version last rendered, and why it did not render (None: it did)
ids = itertools.count(1)
RUN = os.urandom(4).hex()  # event ids differ from one run of the server to the next, so a page that reconnects is not taken as up to date
WAIT, BEAT = 6, 2        # s: how long a page tool waits for a page to show its command; how often an open page is pinged


def regular(path, cap=None, link=True):
    """path's bytes, read only when it is a regular file, and of at most cap bytes: a FIFO, /dev/stdin or /dev/zero hung the
    one thread that answers, or filled the server's memory by gigabytes a second (audit bh1 5), so each is an OSError, as a
    file that is not there is. link False: never through a symbolic link (a pull request can commit one). Opened without
    blocking, so even a FIFO with no writer is only looked at."""
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0) | (0 if link else getattr(os, "O_NOFOLLOW", 0)))
    with os.fdopen(fd, "rb") as f:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode):
            raise OSError(errno.EINVAL, "not a regular file (a device, a pipe or a socket)")
        data = f.read() if cap is None else f.read(cap + 1)
        if cap is not None and len(data) > cap:
            raise OSError(errno.EFBIG, f"larger than {cap >> 20} MB")
        return data


def model_bytes():
    """The model file's bytes, read only when it is a regular file (regular()), else the tool's error."""
    try:
        return regular(MODEL)
    except OSError as e:
        raise Fail(f"cannot read the model {MODEL.name}: {e.strerror or e}")


def load():
    data = model_bytes()
    try:  # as render reads it (cli.read_json): a BOM too, an object
        m = cli.load_json(data, MODEL)
    except ValueError as e:
        raise Fail(f"cannot read the model {MODEL.name}: {MODEL} is not valid JSON ({e})")
    except RecursionError:
        raise Fail(f"cannot read the model {MODEL.name}: {MODEL} nests too deep to read")
    if not isinstance(m, dict):
        raise Fail(f"cannot read the model {MODEL.name}: {MODEL} is not a model: its JSON is not an object")
    if bad := cli.not_objects(m):  # as render refuses it; an id that is a list ended in an internal error (audit 8)
        raise Fail(f"the model {MODEL.name}: {'; '.join(bad)}")
    return m


def version():
    return hashlib.sha256(model_bytes()).hexdigest()[:16]


def views(m):
    return {v.get("id"): v for v in m.get("views") or [] if isinstance(v, dict)}


def view(m, vid):
    vs = views(m)
    if vid not in vs:
        raise Fail(f"no view {vid!r}; the views: {', '.join(map(str, vs))}")
    return vs[vid]


def on(v, card, extra=()):
    listed = v.get("nodeIds") or []
    if card not in listed and card not in extra:
        cards = [*listed, *(i for i in extra if i not in listed)]
        raise Fail(f"no card {card!r} on view {v['id']!r}; its cards: {', '.join(cards)}")
    return card


def is_typed(m, v):
    return m.get("schemaVersion") == 2 and v.get("diagram") not in (None, "map")


typed_cache = [None, {}]  # sha256(m) -> per-typed-view layout inventory (members, nodes, boxes, drawn edges)


def typed_drawn(m):
    """Per-typed-view layout inventory: drawn members, node ids, family box ids and drawn edges."""
    vs = views(m)
    typed_vids = [i for i, v in vs.items() if isinstance(i, str) and is_typed(m, v)]
    if not typed_vids or not cli.shutil.which("node"):
        return {}
    at = hashlib.sha256(json.dumps(m, sort_keys=True).encode()).hexdigest()
    if typed_cache[0] == at:
        return typed_cache[1]
    try:
        got = script(
            "const [m, vids] = a, out = Object.create(null); "
            "for (const vid of vids) { try { const g = u.layout(m, vid), mem = [], nodes = [], boxes = [], "
            "edges = Object.create(null), seen = Object.create(null); "
            "for (const n of g.nodes || []) { if (n && typeof n.id === 'string') { "
            "if (n.shape === 'part' || n.shape === 'sysml-constraint') mem.push(n.id); nodes.push(n.id); } } "
            "for (const f of g.families || []) { if (f && typeof f.id === 'string' && !f.id.includes('->')) boxes.push(f.id); } "
            "for (const e of g.edges || []) { if (!e || typeof e !== 'object') continue; "
            "const k = String(e.from ?? '') + '->' + String(e.to ?? ''); "
            "const idx = seen[k] = (seen[k] === undefined ? -1 : seen[k]) + 1; "
            "const rec = { from: typeof e.from === 'string' ? e.from : null, to: typeof e.to === 'string' ? e.to : null }; "
            "const ids = []; if (typeof e._id === 'string') ids.push(e._id); "
            "if (typeof e.id === 'string' && !ids.includes(e.id)) ids.push(e.id); "
            "for (const x of e.all || []) { if (x && typeof x._id === 'string' && !ids.includes(x._id)) ids.push(x._id); "
            "if (x && typeof x.id === 'string' && !ids.includes(x.id)) ids.push(x.id); } "
            "if (!ids.length) ids.push(k + '#' + idx); "
            "for (const id of ids) if (edges[id] === undefined) edges[id] = rec; } "
            "out[vid] = { ok: true, members: mem, nodes, boxes, edges }; } "
            "catch { out[vid] = { ok: false, members: [], nodes: [], boxes: [], edges: {} }; } } return out;",
            m, typed_vids,
        )
    except Fail:
        got = {}
    if not isinstance(got, dict):
        got = {}
    typed_cache[:] = [at, got]
    return got


def drawn_members(m, vids):
    """Drawn member cards (parts, constraint properties) on typed views: what the view's layout draws as cards."""
    td = typed_drawn(m)
    return {vid: td[vid]["members"] for vid in vids if isinstance(vid, str) and vid in td}


def local_items(v, edge_by_id=None):
    """Sequence/timing local item ids on one view (fragments, recursive operands/members, changes, constraints, InteractionUse)."""
    nodes, uses = set(), set()

    def walk_frags(fs):
        for f in fs if isinstance(fs, list) else ():
            if isinstance(f, dict):
                if isinstance(f.get("id"), str):
                    if f.get("type") == "uml.InteractionUse":
                        uses.add(f["id"])
                    nodes.add(f["id"])
                for key in ("members", "operands"):
                    walk_frags(f.get(key))
            elif isinstance(f, str) and edge_by_id and isinstance(edge_by_id.get(f), dict):
                if edge_by_id[f].get("type") == "uml.InteractionUse":
                    uses.add(f)
                    nodes.add(f)

    walk_frags(v.get("fragments"))
    tl = v.get("timeline")
    if isinstance(tl, dict):
        for key in ("changes", "constraints"):
            for item in tl.get(key) or []:
                if isinstance(item, dict) and isinstance(item.get("id"), str):
                    nodes.add(item["id"])
    for e in v.get("edges") or []:
        if isinstance(e, dict) and e.get("type") == "uml.InteractionUse" and isinstance(e.get("id"), str):
            uses.add(e["id"])
            nodes.add(e["id"])
        elif isinstance(e, str) and edge_by_id and isinstance(edge_by_id.get(e), dict) and edge_by_id[e].get("type") == "uml.InteractionUse":
            uses.add(e)
            nodes.add(e)
    return nodes, uses


def model_node_ids(m, vs):
    """All card ids declared on the model or any view's own `nodes` list."""
    return {
        n["id"]
        for src in [m.get("nodes"), *(vv.get("nodes") for vv in vs.values())]
        for n in (src if isinstance(src, list) else ())
        if isinstance(n, dict) and isinstance(n.get("id"), str)
    }


def map_boxes(v, drawn_cards):
    """Map-view container index (by, at) and drawn box ids (boxes holding >= 1 drawn card directly or via child boxes)."""
    by, at = {}, {}
    for c in v.get("containers") if isinstance(v.get("containers"), list) else ():
        cid = c.get("id") if isinstance(c, dict) else None
        if isinstance(cid, str) and cid and cid not in by:
            by[cid] = c
            for nid in c.get("nodeIds") if isinstance(c.get("nodeIds"), list) else ():
                if isinstance(nid, str):
                    at.setdefault(nid, []).append(cid)
    drawn = set()
    for cid, c in by.items():
        c_nids = c.get("nodeIds") if isinstance(c.get("nodeIds"), list) else ()
        if any(isinstance(nid, str) and nid in drawn_cards for nid in c_nids):
            cur = cid
            while isinstance(cur, str) and cur in by and cur not in drawn:
                drawn.add(cur)
                cur = by[cur].get("parent")
    return by, at, drawn


def view_inventory(m):
    """Per-view sets of drawn nodes/boxes and raw edges, shared by known(), view_for(), and tour()."""
    vs = views(m)
    by_id = {}
    for e in m.get("edges") or []:
        if isinstance(e, dict) and isinstance(e.get("id"), str):
            by_id.setdefault(e["id"], e)
    raw_lines = {}
    for es in [m.get("edges"), *(v.get("edges") for v in vs.values())]:
        seen = {}
        for e in es if isinstance(es, list) else []:
            if isinstance(e, dict) and e.get("type") != "uml.InteractionUse":
                k = f"{e.get('from')}->{e.get('to')}"; seen[k] = seen.get(k, -1) + 1
                raw_lines.setdefault(str(e["id"]) if e.get("id") is not None else f"{k}#{seen[k]}", e)
    td = typed_drawn(m)
    all_nodes = model_node_ids(m, vs)
    v_nodes, v_boxes = {}, {}
    for vid, v in vs.items():
        nids = v.get("nodeIds") if isinstance(v.get("nodeIds"), list) else ()
        drawn_cards = {x for x in nids if isinstance(x, str) and x in all_nodes}
        d = td.get(vid) or {}
        if is_typed(m, v):
            lnodes, _ = local_items(v, by_id)
            if d.get("ok"):
                v_nodes[vid] = lnodes | set(d.get("nodes") or ())
            else:
                v_nodes[vid] = drawn_cards | lnodes
            v_boxes[vid] = set(d.get("boxes") or ())
        else:
            v_nodes[vid] = drawn_cards
            v_boxes[vid] = map_boxes(v, drawn_cards)[2]
    return vs, by_id, raw_lines, td, v_nodes, v_boxes


def member_owners(m):
    """Map each nested member id to its owning top-level card id (first owner wins)."""
    owner, todo = {}, [(x, n["id"]) for n in every(m, "nodes") for x in n.get("members") or []]
    while todo:
        x, card = todo.pop()
        if isinstance(x, dict):
            if isinstance(x.get("id"), str):
                owner.setdefault(x["id"], card)
            todo += [(y, card) for y in x.get("members") or []]
    return owner


def map_edges_by_view(m, vs=None, drawn_anywhere=None, owner=None):
    """Per-view drawn edge ids for map views, matching context.js viewEdges()/boxHolds() and layered.js endpoint/self-loop rules."""
    vs = views(m) if vs is None else vs
    if owner is None and any(is_typed(m, v) for v in vs.values()):
        owner = member_owners(m)
    all_nodes = model_node_ids(m, vs)
    seen_m, m_edges, m_by_id = {}, [], {}
    for e in m.get("edges") if isinstance(m.get("edges"), list) else ():
        if not isinstance(e, dict):
            continue
        k = f"{e.get('from')}->{e.get('to')}"
        seen_m[k] = seen_m.get(k, -1) + 1
        eid = str(e["id"]) if e.get("id") is not None else f"{k}#{seen_m[k]}"
        m_edges.append((e, eid))
        if isinstance(e.get("id"), str):
            m_by_id.setdefault(e["id"], (e, eid))
    out = {}
    for vid, v in vs.items():
        nids = v.get("nodeIds") if isinstance(v.get("nodeIds"), list) else ()
        drawn_cards = {i for i in nids if isinstance(i, str) and i in all_nodes}
        by, at, drawn_boxes = map_boxes(v, drawn_cards)

        def inside(b, x):
            if b not in by or is_typed(m, v):
                return False
            stack = [by[x].get("parent")] if x in by else list(at.get(x, ()))
            seen = set()
            while stack:
                p = stack.pop()
                if p == b:
                    return True
                if isinstance(p, str) and p in by and p not in seen:
                    seen.add(p)
                    stack.append(by[p].get("parent"))
            return False

        if isinstance(v.get("edges"), list):
            seen_v, raw_list, once = {}, [], set()
            for item in v["edges"]:
                if isinstance(item, dict):
                    k = f"{item.get('from')}->{item.get('to')}"
                    seen_v[k] = seen_v.get(k, -1) + 1
                    eid = str(item["id"]) if item.get("id") is not None else f"{k}#{seen_v[k]}"
                    raw_list.append((item, eid))
                elif isinstance(item, str) and item not in once:
                    once.add(item)
                    if item in m_by_id:
                        raw_list.append(m_by_id[item])
        else:
            raw_list = m_edges
        valid_ends = drawn_cards | drawn_boxes
        typed = is_typed(m, v)

        def resolve_end(e, k):
            if not typed:
                return e.get(k)
            x = end(e, k)
            return x if x in valid_ends else owner.get(x, x)

        out[vid] = {
            eid
            for e, eid in raw_list
            if e.get("type") != "uml.InteractionUse"
            and (ef := resolve_end(e, "from")) in valid_ends
            and (et := resolve_end(e, "to")) in valid_ends
            and (typed or ef != et)
            and not inside(ef, et)
            and not inside(et, ef)
        }
    return out


counted = [None, {}]  # the model's version last counted, and each typed view's element count in it


def element_counts(m):
    """Each typed view's element count, as the page's view pill, About box and views list count it (audit 37): the page's own
    elementCount (src/canvas/pieces.js) over the module's layout() of the view, in one Node run per version of the model
    (audit 38: list_views gave len(nodeIds), which leaves out regions, parts and lanes). A map view, a view whose layout
    throws, or a copy without src/ or Node: none, and list_views counts its nodeIds."""
    typed = [i for i, v in views(m).items() if m.get("schemaVersion") == 2 and v.get("diagram") not in (None, "map") and isinstance(i, str)]
    pieces, node_bin = cli.HERE / "src" / "canvas" / "pieces.js", cli.shutil.which("node")
    if not typed or not pieces.is_file() or not node_bin:
        return {}
    at = hashlib.sha256(json.dumps(m, sort_keys=True).encode()).hexdigest()
    if counted[0] == at:
        return counted[1]
    code = (f"import {{ layout }} from {json.dumps(cli.LIB.as_uri())}; import {{ elementCount }} from {json.dumps(pieces.as_uri())};"
            "let s = ''; process.stdin.setEncoding('utf8'); for await (const c of process.stdin) s += c; const [m, ids] = JSON.parse(s), out = Object.create(null);"
            "for (const id of ids) { try { out[id] = elementCount(m.views.find(v => v && v.id === id), layout(m, id)); } catch { out[id] = null; } }"
            "process.stdout.write(JSON.stringify(out));")
    try:  # too long (a large model): the views' cards are counted, and so on each call for this version (audit bh1 6)
        r = run([node_bin, "--input-type=module", "-e", code], json.dumps([m, typed]), COUNTING)
    except Late:
        counted[:] = [at, {}]
        return {}
    try:
        got = {k: v for k, v in json.loads(r.stdout).items() if isinstance(v, int)} if not r.returncode else {}
    except ValueError:
        got = {}
    counted[:] = [at, got]
    return got


def every(m, key):
    """Every card ("nodes") or line ("edges") with an id: the model's own, and each view's."""
    return [x for x in [*(m.get(key) or []), *(x for v in views(m).values() for x in v.get(key) or [])] if isinstance(x, dict) and "id" in x]


def node(fn, *args):
    """One of the module's functions, run in Node as the CLI's js() runs it, its error the tool's; stopped as run() stops it."""
    if not cli.shutil.which("node"):
        raise Fail(f"{fn} needs Node.js 18 or later: it runs the module's own {fn}()")
    return script(f"return u[{json.dumps(fn)}](...a);", *args)


def known(m):
    """The ids a Ref may name: cards (including local sequence/timing items and drawn members), lines (excluding
    uml.InteractionUse, including derived typed edges, and those with no id as "<from>-><to>#<n>"), boxes and
    members at any depth; and the cards and lines apart."""
    vs, by_id, raw_lines, td, _, v_boxes = view_inventory(m)
    cards = {n["id"] for n in every(m, "nodes")}
    lines = dict(raw_lines)
    for e in every(m, "edges"):
        if e.get("type") == "uml.InteractionUse":
            cards.add(e["id"])
        else:
            lines.setdefault(e["id"], e)
    for vid, v in vs.items():
        cards.update(local_items(v, by_id)[0])
        d = td.get(vid) or {}
        if d.get("ok"):
            cards.update(d.get("nodes") or ())
            for eid, erec in (d.get("edges") or {}).items():
                lines.setdefault(eid, erec)
        elif v.get("diagram") == "sysml.requirement":  # offline/no-Node fallback for derived requirement containment edges
            listed = set(v.get("nodeIds") or [])
            for n in every(m, "nodes"):
                nid, par = n.get("id"), n.get("parent")
                if isinstance(nid, str) and isinstance(par, str) and (not listed or (nid in listed and par in listed)):
                    lines.setdefault(f"{par}->{nid}", {"from": nid, "to": par})
    boxes = {b for bs in v_boxes.values() for b in bs}
    members = set(member_owners(m))  # a member (a port, a constraint property) at any depth: a Ref may name one
    return cards | set(lines) | boxes | members, cards, lines


def member_owners_for(m, vs, v_nodes, v_boxes, vid):
    """Map non-drawn member ids to their nearest enclosing drawn card on view vid, matching src/canvas/render.js memberOwnersFor()."""
    nodes_here = v_nodes[vid]
    boxes_here = v_boxes[vid]
    list_of = lambda x: x if isinstance(x, list) else ()
    roots = [
        *list_of(vs[vid].get("nodes")),
        *list_of(m.get("nodes")),
        *(n for v_id, v in vs.items() if v_id and v_id != vid for n in list_of(v.get("nodes"))),
    ]
    owners, seen = {}, set()
    for root in roots:
        stack = [(root, None)]
        while stack:
            cur_x, cur_card = stack.pop()
            if not isinstance(cur_x, dict) or id(cur_x) in seen:
                continue
            seen.add(id(cur_x))
            xid = cur_x.get("id") if isinstance(cur_x.get("id"), str) else None
            if xid and xid in nodes_here:
                next_card = xid
            elif xid and xid in boxes_here:
                next_card = None
            else:
                next_card = cur_card
            if xid and cur_card is not None and xid not in nodes_here and xid not in boxes_here:
                owners.setdefault(xid, cur_card)
            ms = cur_x.get("members")
            if isinstance(ms, list):
                for j in range(len(ms) - 1, -1, -1):
                    stack.append((ms[j], next_card))
    return owners


def _owners_for(m, vs, v_nodes, v_boxes, vid, owners_cache=None):
    if owners_cache is not None and vid in owners_cache:
        return owners_cache[vid]
    owners = member_owners_for(m, vs, v_nodes, v_boxes, vid)
    if owners_cache is not None:
        owners_cache[vid] = owners
    return owners


def _member_ids(m, vs=None):
    """Every id appearing inside any node's .members tree at depth >= 1."""
    vs = views(m) if vs is None else vs
    out, todo = set(), [
        x for src in [m.get("nodes"), *(v.get("nodes") for v in vs.values())]
        for n in (src if isinstance(src, list) else ()) if isinstance(n, dict)
        for x in (n.get("members") if isinstance(n.get("members"), list) else ())
    ]
    while todo:
        x = todo.pop()
        if isinstance(x, dict):
            if isinstance(x.get("id"), str):
                out.add(x["id"])
            ms = x.get("members")
            if isinstance(ms, list):
                todo.extend(ms)
    return out


def view_has_node(m, vs, v_nodes, v_boxes, vid, nid, owners_cache=None, members=None):
    if nid in v_nodes[vid]:
        return True
    if nid in v_boxes[vid] or (members is not None and nid not in members):
        return False
    resolved = _owners_for(m, vs, v_nodes, v_boxes, vid, owners_cache).get(nid)
    return resolved is not None and resolved in v_nodes[vid]


def view_has_edges(m, vs, td, lines, owner, v_nodes, v_boxes, vid, eids, map_edges=None, owners_cache=None):
    if not eids:
        return True
    if is_typed(m, vs[vid]):
        if td.get(vid, {}).get("ok"):
            return eids <= set(td[vid].get("edges") or {})
        if vid in td:
            return False
        here = v_nodes[vid] | v_boxes[vid]
        owners = _owners_for(m, vs, v_nodes, v_boxes, vid, owners_cache)
        ends = {x if x in here else owners.get(x, owner.get(x, x)) for i in eids
                for x in (end(lines.get(i, {}), "from"), end(lines.get(i, {}), "to")) if x} - {None}
        return all(i in lines for i in eids) and ends <= here
    if map_edges is None:
        map_edges = map_edges_by_view(m, vs, None, owner)
    return eids <= map_edges[vid]


def refs(m, items, view_id=None):
    """highlight's refs: a validated Ref dict, or a bare card, drawn-box or line id resolved (per view when view_id is given) to its Ref."""
    vs, _, _, td, v_nodes, v_boxes = view_inventory(m)
    _, cards, lines = known(m)
    owner = member_owners(m)
    members = _member_ids(m, vs)
    drawn_nodes = {x for ns in v_nodes.values() for x in ns}
    drawn_boxes = {b for bs in v_boxes.values() for b in bs}
    raw_box_only = drawn_boxes - drawn_nodes
    owners_cache = {}
    box_only_memo = {}

    def is_box_only(x):
        if x not in raw_box_only:
            return False
        if x not in members:
            return True
        if x not in box_only_memo:
            box_only_memo[x] = not any(
                view_has_node(m, vs, v_nodes, v_boxes, vid, x, owners_cache, members)
                for vid in vs
            )
        return box_only_memo[x]

    maybe_node_targets = cards | members | drawn_nodes
    map_edges = None
    if view_id is not None:
        view(m, view_id)

    def check_node(nid, tv, idx, what):
        if not isinstance(nid, str) or not nid:
            raise Fail(f"refs[{idx}] is not a Ref: {what}")
        if tv is not None and nid in v_boxes[tv] and nid not in v_nodes[tv]:
            raise Fail(f"refs[{idx}] {nid!r} is a box on view {tv!r}, not a card")
        if is_box_only(nid):
            raise Fail(f"refs[{idx}] {nid!r} is a box, not a card")
        if nid not in maybe_node_targets:
            raise Fail(f"refs[{idx}] names {nid!r}: no card, line or box in the model")
        if tv is not None and not view_has_node(m, vs, v_nodes, v_boxes, tv, nid, owners_cache, members):
            raise Fail(f"refs[{idx}] {nid!r} is not drawn on view {tv!r}")

    def check_box(bid, tv, idx, what):
        if not isinstance(bid, str) or not bid:
            raise Fail(f"refs[{idx}] is not a Ref: {what}")
        if bid not in drawn_boxes:
            raise Fail(f"refs[{idx}] names {bid!r}: no card, line or box in the model")
        if tv is not None and bid not in v_boxes[tv]:
            raise Fail(f"refs[{idx}] {bid!r} is not a drawn box on view {tv!r}")

    out = []
    for i, x in enumerate(items if isinstance(items, list) else [items]):
        if isinstance(x, dict):
            t = x.get("type")
            if t not in ("node", "edge", "container", "chip", "badge"):
                raise Fail(f"refs[{i}] is not a Ref: type must be node, edge, container, chip or badge")
            if "view" in x:
                if not isinstance(x["view"], str) or not x["view"]:
                    raise Fail(f"refs[{i}].view must be a view id string")
                view(m, x["view"])  # a Ref's view is shown: one the model has, as show_view asks (audit 13)
                if view_id is not None and x["view"] != view_id:
                    raise Fail(f"refs[{i}] names view {x['view']!r}, not {view_id!r}")
            if "value" in x and not isinstance(x["value"], str):
                raise Fail(f"refs[{i}].value must be a string")
            if "index" in x and (isinstance(x["index"], bool) or not isinstance(x["index"], int) or x["index"] < 0):
                raise Fail(f"refs[{i}].index must be a non-negative integer")
            for k in ("level", "distance"):
                if k in x and (isinstance(x[k], bool) or not isinstance(x[k], (int, float))):
                    raise Fail(f"refs[{i}].{k} must be a number")
            tv = x.get("view") or view_id
            if t == "node":
                if any(k in x for k in ("node", "container", "ids")):
                    raise Fail(f"refs[{i}] is not a Ref: node Ref uses id, not node, container or ids")
                check_node(x.get("id"), tv, i, "node Ref needs an id string")
            elif t == "container":
                if any(k in x for k in ("node", "container", "ids")):
                    raise Fail(f"refs[{i}] is not a Ref: container Ref uses id, not node, container or ids")
                check_box(x.get("id"), tv, i, "container Ref needs an id string")
            elif t == "edge":
                if any(k in x for k in ("id", "node", "container")):
                    raise Fail(f"refs[{i}] is not a Ref: edge Ref uses ids, not id, node or container")
                eids = x.get("ids")
                if not isinstance(eids, list) or not eids or not all(isinstance(j, str) and j for j in eids):
                    raise Fail(f"refs[{i}] is not a Ref: edge Ref needs a non-empty list of line id strings in ids")
                if gone := [j for j in eids if j not in lines]:
                    raise Fail(f"refs[{i}] names {', '.join(map(repr, gone))}: no card, line or box in the model")
                if tv is not None:
                    if not is_typed(m, vs[tv]) and map_edges is None:
                        map_edges = map_edges_by_view(m, vs, None, owner)
                    if off := [j for j in eids if not view_has_edges(m, vs, td, lines, owner, v_nodes, v_boxes, tv, {j}, map_edges, owners_cache)]:
                        raise Fail(f"refs[{i}] {', '.join(map(repr, off))} is not drawn on view {tv!r}")
            elif t == "chip":
                if any(k in x for k in ("id", "container", "ids")):
                    raise Fail(f"refs[{i}] is not a Ref: chip Ref uses node, not id, container or ids")
                check_node(x.get("node"), tv, i, "chip Ref needs a node string")
            else:  # badge
                if any(k in x for k in ("id", "ids")):
                    raise Fail(f"refs[{i}] is not a Ref: badge Ref uses node or container, not id or ids")
                if ("node" in x) == ("container" in x):
                    raise Fail(f"refs[{i}] is not a Ref: badge Ref needs either node or container, not neither or both")
                if "container" in x:
                    check_box(x["container"], tv, i, "badge Ref needs a non-empty container string")
                else:
                    check_node(x["node"], tv, i, "badge Ref needs a non-empty node string")
            out.append(x)
        elif isinstance(x, str):
            if view_id is not None and x in v_boxes[view_id] and x not in v_nodes[view_id]:
                out.append({"type": "container", "id": x})
            elif view_id is not None and view_has_node(m, vs, v_nodes, v_boxes, view_id, x, owners_cache, members):
                out.append({"type": "node", "id": x})
            elif is_box_only(x):
                out.append({"type": "container", "id": x})
            elif x in maybe_node_targets:
                out.append({"type": "node", "id": x})
            elif x in drawn_boxes:
                out.append({"type": "container", "id": x})
            elif x in lines:
                out.append({"type": "edge", "ids": [x]})
            else:
                raise Fail(f"no card or line {x!r} in the model")
        else:
            raise Fail(f"refs[{i}] is not a Ref or id string")
    return out


EDITOR = cli.HERE / "umlimator_edit.mjs"  # the edit tools' Node half: the page's own editor on the model (its header says how)
KEEP, ROOM = 50, 16 << 20                  # changes the undo history keeps, and the most text it holds (16 MB)
SHELF = 8 * ROOM  # the largest undo history read: kept() writes far less (its text, escaped as JSON, in two lists)


def base_of():
    """The model before the last change the edit tools wrote, from the undo history, while the file is still what that change
    wrote: the page draws the model against it (stableFrom), so the cards the change left alone keep their places. None when
    there is no such change, or the file has been written since (layout-flow.md section 8)."""
    h = history()
    c = h["done"][-1] if h["done"] and isinstance(h["done"][-1], dict) else None
    if not c or not isinstance(c.get("before"), str):
        return None
    try:
        now, _ = model_file()
        if sha(now) != c.get("after_sha"):
            return None
        b = cli.load_json(c["before"], MODEL.name)
    except (Fail, ValueError, RecursionError, SystemExit):
        return None
    return b if isinstance(b, dict) and not cli.not_objects(b) else None


def history_file():
    """The undo history, next to the model: MODEL.json.undo (not *.json, so a folder of models never takes it for one)."""
    return MODEL.with_name(MODEL.name + ".undo")


def history():
    """{done: [...], undone: [...]}: each change written, {before, form, after_sha, summary, at}, the model file's text
    before it (and its encoding and BOM) and a hash of its text after; each change undo() took back, {after, form,
    before_sha, ...}, the other way round. A
    history that is missing or unreadable is an empty one."""
    try:  # only a regular file the size kept() writes, never through a link: a link to /dev/zero or /dev/stdin, which a
        # pull request can commit beside the model, filled the memory or hung the server on every page tool (audit bh1 5)
        h = json.loads(regular(history_file(), SHELF, link=False).decode("utf-8"))
        if isinstance(h, dict) and all(isinstance(h.get(k), list) for k in ("done", "undone")):
            return h
    except (OSError, ValueError, RecursionError):
        pass
    return {"done": [], "undone": []}


def kept_history():
    """history(), for a tool that writes: refused (Fail) before anything is written when a change in it is not an object, or
    holds a text that is not a string, which kept() and undo() could not read, so no write is left half done (audit 72)."""
    try:  # one there that history() will not read (a link, a device, a pipe, too large) is not written over either
        regular(history_file(), SHELF, link=False)
    except FileNotFoundError:
        pass
    except OSError as e:
        raise Fail(f"the undo history {history_file().name} cannot be read: it is a symbolic link, not a regular file, or too large "
                   f"({e.strerror or e}); nothing written. Remove it to start a new undo history")
    h = history()
    for k in ("done", "undone"):
        for i, c in enumerate(h[k]):
            why = "is not an object" if not isinstance(c, dict) else next(
                (f'its "{f}" is not text' for f in ("before", "after") if c.get(f) is not None and not isinstance(c.get(f), str)), None)
            if why:
                raise Fail(f"the undo history {history_file().name} cannot be read: change {i + 1} of its {k!r} list {why}; "
                           f"nothing written. Mend that file, or remove it to start a new undo history")
    return h


def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def kept(h):
    """The history as it is written: the last KEEP changes, and no more than ROOM of text (the oldest go first)."""
    for k in ("done", "undone"):
        h[k] = h[k][-KEEP:]
        while len(h[k]) > 1 and sum(len(c.get("before") or c.get("after") or "") for c in h[k]) > ROOM:
            h[k].pop(0)
    return json.dumps(h)


BOMS = ((codecs.BOM_UTF32_LE, "utf-32-le"), (codecs.BOM_UTF32_BE, "utf-32-be"), (codecs.BOM_UTF8, "utf-8"),
        (codecs.BOM_UTF16_LE, "utf-16-le"), (codecs.BOM_UTF16_BE, "utf-16-be"))  # UTF-32 LE's BOM starts as UTF-16 LE's


def encoded(text, form=None):
    """text as the bytes of a file in form, {"codec", "bom"} as model_file() gives it (UTF-8 with no BOM when none)."""
    form = form if isinstance(form, dict) and form.get("codec") in {c for _, c in BOMS} else {"codec": "utf-8"}
    bom = form.get("bom")
    return ("\ufeff" * (bom if type(bom) is int and 0 < bom < 64 else 0) + text).encode(form["codec"])


def write(path, text, form=None):
    """path's text, replaced atomically: written to a file beside it, then renamed over it, so a reader (the page, an
    editor, a build) sees the old file or the new one, never half of one. Written in form, the encoding and BOM
    model_file() found (UTF-8 with no BOM when none)."""
    data = encoded(text, form)
    fd, tmp = tempfile.mkstemp(prefix="." + path.name + ".", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        if path.exists():
            os.chmod(tmp, path.stat().st_mode & 0o7777)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def model_file():
    """The model file's text, as the CLI reads it: UTF-8 (a BOM too), UTF-16 or UTF-32; and its form, {"codec", "bom"},
    which write() keeps, so an edit and undo() leave the file in its own encoding, byte for byte (audit 65)."""
    try:
        data = regular(MODEL)
        codec = next((c for b, c in BOMS if data.startswith(b)), None) or json.detect_encoding(data)
        text = data.decode(codec)
    except (OSError, UnicodeDecodeError) as e:
        raise Fail(f"cannot read the model {MODEL.name}: {getattr(e, 'strerror', None) or e}")
    bare = text.lstrip("\ufeff")
    return bare, {"codec": codec, **({"bom": len(text) - len(bare)} if len(text) > len(bare) else {})}


def model_text():
    return model_file()[0]


def checked(name, a, where=""):
    """An edit tool's arguments checked against its inputSchema, as tools/call checks them: the same words for a step of
    preview() or apply()."""
    t = TOOL[name]
    props = t["inputSchema"]["properties"]
    if missing := [k for k in t["inputSchema"]["required"] if k not in a]:
        raise Fail(f"{where}{name} needs {', '.join(missing)}")
    if extra := [k for k in a if k not in props]:
        raise Fail(f"{where}{name}: no argument {', '.join(map(str, extra))}; its arguments: {', '.join(props) or 'none'}")
    if wrong := refused(a, props):
        raise Fail(f"{where}{name}: {'; '.join(wrong)}")
    return {k: whole(v) if props[k].get("type") == "integer" else v for k, v in a.items()}


def steps_of(edits):
    """preview()'s and apply()'s steps, each an edit tool's call (its arguments checked, no dry_run) or an apply() command."""
    out = []
    for i, x in enumerate(edits):
        where = f"edits[{i}]: "
        if not isinstance(x, dict):
            raise Fail(f"{where}a step is an object: an edit tool's call ({{tool, ...}}) or an apply() command ({{op, ...}})")
        if "op" in x:
            if "tool" in x:
                raise Fail(f"{where}a step is an edit tool's call or an apply() command, not both (tool and op)")
            out.append(x)
            continue
        name, a = x.get("tool"), {k: v for k, v in x.items() if k != "tool"}
        if name not in EDIT_TOOLS:
            raise Fail(f"{where}{json.dumps(name)} is not an edit tool ({', '.join(t['name'] for t in EDITS)}), and no op makes it an apply() command")
        if "dry_run" in a:
            raise Fail(f"{where}a step has no dry_run: preview() writes nothing, apply() writes the whole change")
        out.append({"tool": name, **checked(name, a, where)})
    return out


def change(steps):
    """The steps, run on the model by the page's own editor in Node (umlimator_edit.mjs): the commands, the model after
    them as text written as the file is, and what the change adds. A step the page would refuse is the tool's error."""
    nodejs = cli.shutil.which("node")
    if not nodejs:
        raise Fail("the edit tools need Node.js 18 or later: they run the page's own editor")
    text, form = model_file()
    try:
        m = cli.load_json(text, MODEL.name)
    except (ValueError, RecursionError) as e:
        raise Fail(f"cannot edit the model {MODEL.name}: it is not JSON ({e})" if isinstance(e, ValueError) else f"cannot edit the model {MODEL.name}: it nests too deep to read")
    if not isinstance(m, dict) or (bad := cli.not_objects(m)):
        raise Fail(f"cannot edit the model {MODEL.name}: " + ("its JSON is not an object" if not isinstance(m, dict) else "; ".join(bad)))
    r = run([nodejs, str(EDITOR)], json.dumps({"model": m, "steps": steps, "source": text}))
    try:
        out = json.loads(r.stdout) if not r.returncode else None
    except ValueError:
        out = None
    if out is None:
        raise Fail(cli.node_error(r.stderr, r.returncode) if r.stderr.strip() else "the editor ended with no answer")  # in one line, as the CLI says it (audit 76)
    if "error" in out:
        raise Fail((f"step {out['step'] + 1} of {len(steps)}: " if len(steps) > 1 else "") + out["error"] + "; nothing written")
    out["before"], out["form"] = text, form
    return out


def said_of(out, written=None):
    """What a change answers: its commands, diff()'s summary, what it adds (problems, rule breaks, layout issues), what
    the type said, the ids it adds; and whether it was written, and what the pages did."""
    added = [c["element"]["id"] for c in out["commands"] if isinstance(c, dict) and c.get("op") == "add" and isinstance(c.get("element"), dict) and "id" in c["element"]]
    for st in out.get("steps") or ():
        if st.get("step") in ("add_card", "connect") and isinstance(st.get("id"), str) and st["id"] not in added:
            added.append(st["id"])
    return {**({"written": written} if written is not None else {}), "commands": out["commands"], "summary": out["summary"], "views": out["views"],
            "problems": out["problems"], "rules": out["rules"], "layout": out["layout"],
            **({"said": s} if (s := [x for st in out["steps"] for x in st.get("said") or []]) else {}), **({"added": added} if added else {})}


def errors_in(problems):
    return [p for p in problems if isinstance(p, dict) and p.get("level") == "error"]


def commit(out):
    """The change written: the model file atomically, only when validate() finds no error the change adds and nothing
    else wrote the file meanwhile; then the undo history, and the pages told."""
    if bad := errors_in(out["problems"]):
        raise Fail(f"nothing written: the change adds {len(bad)} error{'' if len(bad) == 1 else 's'} validate() finds: "
                   + "; ".join(f"{p.get('path')}: {p.get('message')}" for p in bad[:8]) + ". preview() shows the whole change.")
    if not out["commands"]:
        raise Fail("nothing to change; nothing written")
    h = kept_history()  # read before the model is written: a history it cannot keep refuses the change whole
    with rendering:  # one writer at a time, and the page is not drawn from a file half written
        now, form = model_file()
        if now != out["before"]:
            raise Fail("the model file changed while the change was made (another editor wrote it); nothing written: call it again")
        write(MODEL, out["text"], form)
    h["done"].append({"before": out["before"], "form": form, "after_sha": sha(out["text"]), "summary": out["summary"], "at": time.strftime("%Y-%m-%dT%H:%M:%S%z")})
    h["undone"] = []
    try:
        write(history_file(), kept(h))
        lost = ""
    except OSError as e:
        lost = f" (no undo: cannot write {history_file().name}: {e.strerror or e})"
    return said_of(out, True) | {"page": tell_pages() + lost}


def undo(redo=False):
    """undo(): the model file as it was before the last change the edit tools wrote; redo(): that change again. Each only
    when the file is as that change left it, so a change another editor wrote since is never lost."""
    h = kept_history()
    stack, other = (h["undone"], h["done"]) if redo else (h["done"], h["undone"])
    if not stack:
        raise Fail(f"nothing to {'redo' if redo else 'undo'}: " + ("undo() has taken back no change since the last one written" if redo else "the edit tools have written no change to this model"))
    c = stack[-1]
    want_now, put = (c.get("before_sha"), c.get("after")) if redo else (c.get("after_sha"), c.get("before"))
    if not isinstance(put, str):
        raise Fail(f"the undo history {history_file().name} does not hold that change's text; nothing written")
    with rendering:
        now, form = model_file()
        if sha(now) != want_now:
            raise Fail(f"the model file changed since that change was {'taken back' if redo else 'written'} (another editor wrote it): "
                       f"{'redo' if redo else 'undo'} would lose that; nothing written")
        write(MODEL, put, c.get("form") or form)  # put's own encoding and BOM; a history from before audit 65 has none: the file's
    stack.pop()
    keep = {k: v for k, v in c.items() if k not in ("before", "after", "before_sha", "after_sha", "form")}
    other.append({**keep, "before": now, "form": form, "after_sha": sha(put)} if redo else {**keep, "after": now, "form": form, "before_sha": sha(put)})
    try:
        write(history_file(), kept(h))
    except OSError:
        pass
    return {"written": True, "undone" if not redo else "redone": c.get("summary"), "left": len(stack), "page": tell_pages()}


def tell_pages():
    """Each open page told the model has a new version: it reloads and draws it (the page script's own reload on a newer
    version), then reports it. Waits for a page to report the new version, up to WAIT s."""
    global latest
    shown, broken = page()
    t0 = time.time()
    with lock:
        open_ = [p for p in pages.values() if p.get("q")]
        if not open_:
            return f"No page is open: {URL} shows the new version."
        latest = f"{RUN}-{next(ids)}"
        data = event()
        for p in open_:
            p["q"].put(data)
        start = time.monotonic()
        while time.monotonic() - start < WAIT:
            if any(p.get("model") == shown and p.get("seen", 0) >= t0 for p in pages.values()):
                break
            told.wait(0.2)
        back = sum(1 for p in pages.values() if p.get("model") == shown and p.get("seen", 0) >= t0)
    if broken:
        return f"The new version does not render ({broken}), so the page at {URL} keeps the last version that did."
    if back:
        return f"The page at {URL} reloaded with it."
    return f"Sent to the open page at {URL}, which had not reloaded within {WAIT} s (a tab in the background?): page_state() says what it shows."


def call(name, a):
    if name in EDIT_TOOLS or name in ("preview", "apply"):  # the edit tools: a preview, or a change written
        steps = steps_of(a["edits"]) if name in ("preview", "apply") else [{"tool": name, **{k: v for k, v in a.items() if k != "dry_run"}}]
        if not steps:
            raise Fail(f"{name}: edits is empty")
        out = change(steps)
        return said_of(out) if name == "preview" or a.get("dry_run") else commit(out)
    if name in ("undo", "redo"):
        return undo(name == "redo")
    if name == "page_state":  # reads the model's bytes only: a version that is not JSON is said in it
        return page_state()
    try:
        m = load()
    except Fail:  # a page tool on a version that is not JSON (mid-edit): checked against the version the page shows, and says why
        if name not in PAGE_TOOLS or not page()[0]:
            raise
        m = drawn[2]
    if name == "list_views":
        n = element_counts(m)  # a typed view: the elements it draws, as the page counts them (audit 38)
        return {"views": [{"id": i, "title": v.get("title"), "parent": v.get("parent"), "cards": n.get(i, len(v.get("nodeIds") or []))} for i, v in views(m).items()],
                "stories": [{"id": s.get("id"), "title": s.get("title"), "steps": len(s.get("steps") or [])} for s in m.get("stories") or [] if isinstance(s, dict)]}
    if name == "describe_view":
        v, label = view(m, a["view"]), {n["id"]: cli.label_of(n.get("label"), n["id"]) for n in every(m, "nodes")}  # 0 is a label (audit 34)
        cards = ", ".join(f"{i} ({label.get(i, i)})" for i in v.get("nodeIds") or [])
        if is_typed(m, v):
            seen = set(v.get("nodeIds") or [])
            res = script(
                "const [m, vid] = a; const text = u.describe(m, vid); let mem = [], el = [], box = []; "
                "try { const g = u.layout(m, vid), ns = (g.nodes || []).filter(n => n && typeof n.id === 'string'); "
                "box = (g.families || []).filter(f => f && typeof f.id === 'string' && !f.id.includes('->'))"
                ".map(f => [f.id, f.label != null && f.label !== '' ? String(f.label) : f.id, f.parent || null]); "
                "mem = ns.filter(n => n.shape === 'port' || n.shape === 'part' || n.shape === 'sysml-constraint')"
                ".map(n => [n.id, n.label != null && n.label !== '' ? String(n.label) : n.id, n.shape === 'port' ? n.owner : null]); "
                "el = ns.filter(n => n.shape === 'frame' || n.shape === 'operand' || n.shape === 'use' || n.shape === 'tm-change' || n.shape === 'tm-mark' || n.shape === 'message-row' || n.shape === 'bpmn-lane')"
                ".map(n => [n.id, n.shape, n.label != null && n.label !== '' ? String(n.label) : n.id]); } catch {} "
                "return { text, box, mem, el };",
                m, v["id"],
            )
            boxes = [f"{i} ({label.get(i, lbl) + (' in ' + par if par else '')})" for i, lbl, par in res["box"]]
            extra = [f"{i} ({lbl + ' of ' + own if own else lbl})" for i, lbl, own in res["mem"] if i not in seen]
            elems = [f"{i} ({'lane ' + lbl if shp == 'bpmn-lane' else lbl})" for i, shp, lbl in res["el"] if i not in seen]
            return (res["text"] + "\nCard ids: " + cards
                    + ("\nBox ids: " + ", ".join(boxes) if boxes else "")
                    + ("\nMember, port and parameter ids: " + ", ".join(extra) if extra else "")
                    + ("\nElement ids: " + ", ".join(elems) if elems else ""))
        drawn_cards = {i for i in (v.get("nodeIds") or []) if isinstance(i, str) and i in label}
        _, _, drawn_boxes = map_boxes(v, drawn_cards)
        boxes = [f"{c['id']} ({cli.label_of(c.get('label'), c['id'])})" for c in (v.get("containers") or [])
                 if isinstance(c, dict) and c.get("id") in drawn_boxes]
        return node("describe", m, v["id"]) + "\nCard ids: " + cards + ("\nBox ids: " + ", ".join(boxes) if boxes else "")
    def _insight_extra(v, need):
        listed = set(v.get("nodeIds") or [])
        if all(x in listed for x in need):
            return ()
        extra = list(drawn_members(m, [v["id"]]).get(v["id"], ())) if is_typed(m, v) else []
        for b in sorted(view_inventory(m)[5].get(v["id"], ())):
            if b not in extra:
                extra.append(b)
        return extra

    if name == "paths":
        v = view(m, a["view"])
        extra = _insight_extra(v, (a["from"], a["to"]))
        return node("paths", m, v["id"], on(v, a["from"], extra), on(v, a["to"], extra))
    if name == "reach":
        v = view(m, a["view"])
        extra = _insight_extra(v, (a["card"],))
        return node("reach", m, v["id"], on(v, a["card"], extra), {"backward": bool(a.get("backward")), "depth": a.get("depth")})
    if name == "story_from_flow":  # the module's own storyFromFlow(), nothing written
        v, o = view(m, a["view"]), {k: a[k] for k in ("id", "title", "chapters", "audience") if k in a}
        return node("storyFromFlow", m, v["id"], o)
    if name == "broken_rules":
        return node("rules", m)
    if name == "validate":
        return node("validate", m)
    if name in ("diff", "story_from_diff"):
        try:
            given = Path(a["other_model_path"]).expanduser()
        except RuntimeError:  # ~name for no user of that name: an Internal error, and a traceback in the log (audit 27)
            raise Fail(f"cannot read {a['other_model_path']}: no such user, so no home folder to look in") from None
        tried = list(dict.fromkeys([given] if given.is_absolute() else [MODEL.parent / given, Path.cwd() / given]))
        try:  # a name too long for the disk raises (ENAMETOOLONG) where a missing one is only not there (audit 27)
            other = next((p for p in tried if p.is_file()), None)
            said = "" if other else "no such file" if not any(p.exists() for p in tried) else "not a file"
        except OSError as e:
            other, said = None, e.strerror or str(e)
        if other is None:  # a FIFO, /dev/stdin or /dev/zero, read on the one thread that answers, blocked every call after it (audit 26)
            raise Fail(f"cannot read {a['other_model_path']} (looked for {' and '.join(map(str, tried))}): {said}")
        try:
            before = cli.read_json(other, read=regular)  # a regular file still when read: swapped for a FIFO since, it is refused
        except SystemExit as e:
            raise Fail(f"cannot read {a['other_model_path']} (looked for {' and '.join(map(str, tried))}): {e.code}")
        if bad := cli.not_objects(before) or ([] if "views" in before else ["no views: not a map model"]):  # as render reads it (audit 11, 14)
            raise Fail(f"{a['other_model_path']}: {'; '.join(bad)}")
        if name == "story_from_diff":  # the module's own storyFromDiff(), on the model as it is now; nothing written
            v, o = view(m, a["view"]), {k: a[k] for k in ("id", "title", "audience") if k in a}
            return node("storyFromDiff", before, m, v["id"], o)
        d = node("diff", before, m)
        return {"summary": d["summary"], "views": d["views"]}
    # the page's tools: a command for the page, checked against the model first, then folded into `want`
    asked = view(m, a["view"])["id"] if "view" in a else None  # view "" is a view asked for, and none has that id (audit 15)
    if name == "show_view":
        def fold(w, n):
            w.update(view=asked, tour=None, story=None, highlight=w["highlight"] if w["highlight"] and w["highlight"]["view"] == asked else None)
    elif name == "highlight":
        raw_refs = a["refs"]
        if asked is not None:
            lit = refs(m, raw_refs, view_id=asked)
            at = asked if asked in (view_for(m, lit, asked, every_view=True) or []) else None
        else:
            lit = refs(m, raw_refs)
            vs, _, _, _, v_nodes, v_boxes = view_inventory(m)
            bare = {x for x in (raw_refs if isinstance(raw_refs, list) else [raw_refs]) if isinstance(x, str)}
            drawn_nodes = {x for ns in v_nodes.values() for x in ns}
            all_boxes = {b for bs in v_boxes.values() for b in bs}
            members = _member_ids(m, vs)
            owners_cache = {}
            dual = {
                x for x in (bare & all_boxes)
                if x in drawn_nodes or (x in members and any(view_has_node(m, vs, v_nodes, v_boxes, vid, x, owners_cache, members) for vid in vs))
            }
            if dual:
                at = None
                for vid in dict.fromkeys([shown_view(m), *vs]):
                    if vid not in vs:
                        continue
                    try:
                        cand = refs(m, raw_refs, view_id=vid)
                    except Fail:
                        continue
                    if view_for(m, cand, vid) == vid:
                        at, lit = vid, cand
                        break
            else:
                at = view_for(m, lit, shown_view(m))
        if at is None:
            raise Fail("no view shows all these cards and lines; describe_view lists each view's cards")
        def fold(w, n):
            w.update(view=at, highlight={"refs": lit, "view": at}, story=None)
    elif name == "tour":
        cards = a["cards"] if isinstance(a["cards"], list) else [a["cards"]]
        vs, _, _, _, v_nodes, v_boxes = view_inventory(m)
        if asked:
            onview = v_nodes[asked] | v_boxes[asked]
            if bad := [c for c in cards if c not in onview]:
                raise Fail(f"no card {', '.join(map(repr, bad))} on view {asked!r}")
            at = rides(m, cards, [asked])
        else:
            all_onview = {n["id"] for n in every(m, "nodes")} | {x for vid in vs for x in (v_nodes[vid] | v_boxes[vid])}
            if bad := [c for c in cards if c not in all_onview]:
                raise Fail(f"no card {', '.join(map(repr, bad))} in the model")
            order = list(dict.fromkeys([shown_view(m), *vs]))
            cand = [vid for vid in order if vid in vs and set(cards) <= (v_nodes[vid] | v_boxes[vid])]
            at = rides(m, cards, cand)
        def fold(w, n):
            w.update(view=at or w["view"], tour={"n": n, "cards": cards}, story=None)
    elif name == "play_story":
        if ("id" in a) == ("story" in a):
            raise Fail("play_story: give id (one of the model's stories) or story (a story to play as it is, as story_from_flow returns it), not both")
        if "story" in a:  # a story played as given: checked as validate() checks the model's stories, and never written
            played = given_story(m, a["story"])
        else:
            told = [s.get("id") for s in m.get("stories") or [] if isinstance(s, dict) and s.get("steps")]
            if a["id"] not in told:
                raise Fail(f"no story {a['id']!r}; the stories: {', '.join(map(str, told)) or 'none'}")
            played = a["id"]
        def fold(w, n):  # the story sets its own views and lights
            w.update(view=None, highlight=None, tour=None, story={"n": n, "story": played})
    else:
        def fold(w, n):
            w.update(highlight=None, tour=None, story=None)
    return command(fold)


def given_story(m, s):
    """play_story's story, as it is given: an object with an id and steps, each step on one of the model's views; the
    model's validate() of it in place of the model's stories says what it names that the views do not have (an error
    refuses it; a warning plays)."""
    if not isinstance(s, dict) or not isinstance(s.get("id"), str) or not s["id"]:
        raise Fail("story is a story: an object with an id (a string) and steps")
    if not isinstance(s.get("steps"), list) or not s["steps"] or not all(isinstance(x, dict) for x in s["steps"]):
        raise Fail("story.steps is a list of steps, each an object with a view")
    bad = [p for p in node("validate", {**m, "stories": [s]}) if p.get("level") == "error" and str(p.get("path", "")).startswith("stories[0]")]
    if bad:
        raise Fail("story: " + "; ".join(f"{p['path'].replace('stories[0]', 'story', 1)}: {p['message']}" for p in bad[:5])
                   + (f" (and {len(bad) - 5} more)" if len(bad) > 5 else ""))
    return s


# for each view asked, in turn until one rides: why the page's tour() would not ride it there, or null. The page lays the
# view out and rides geo.edges between cards or boxes (geo.byId and geo.families), so the view is laid out here as the
# page does, and two stops in turn ride only a line drawn between them, either way, a stop and itself only its own
# self-line (audit 52, audit 85)
RIDES = ("const [m, vs, cards] = a, out = new Map(); for (const v of vs) { const geo = u.layout(m, v), by = geo.byId || {}, near = new Set(), "
         "fam = new Set((geo.families || []).map(f => f && f.id).filter(Boolean)); "
         "const key = (x, y) => JSON.stringify([x, y]); for (const e of geo.edges || []) { near.add(key(e.from, e.to)); near.add(key(e.to, e.from)); } "
         "const miss = cards.find(c => !Object.hasOwn(by, c) && !fam.has(c)); let bad = miss != null ? { miss } : null; "
         "for (let k = 0; !bad && k + 1 < cards.length; k++) { const x = cards[k], y = cards[k + 1]; "
         "if (!near.has(key(x, y))) bad = { gap: [x, y] }; } out.set(v, bad); if (!bad) break; } return Object.fromEntries(out);")


def unridden(v, g, alone):
    """Why the page would not ride a tour on view v, from RIDES; alone: the only view tried, said as before (audit 47)."""
    if "miss" in g:
        return f"view {v!r} does not draw {g['miss']!r}"
    x, y = g["gap"]
    if x == y:
        return f"{x!r} follows itself, and no line on view {v!r} joins it to itself" if alone else f"on view {v!r} no line joins {x!r} to itself"
    return f"no line joins {x!r} and {y!r} on view {v!r}, so a tour cannot ride from one to the other" if alone else f"on view {v!r} no line joins {x!r} and {y!r}"


def rides(m, cards, at):
    """A tour's dot rides a line the view draws between each stop (card or box) and the next, either way, as the page's
    tour() does: it lays the view out and rides the lines it draws between the cards or boxes it draws (a port's between
    the cards it is on). at: the views that may show the tour, in the order to try them; the first that rides it is
    returned. Fewer than two stops, or two in turn that no line joins on any of them, is a tour the page would not ride,
    or would skip, so the tool says why and draws nothing."""
    if len(cards) < 2:
        raise Fail(f"a tour rides the lines between cards in turn, so it needs two cards or more (it was given {len(cards)})")
    at = [at] if isinstance(at, str) else list(at or [])
    if not at:
        raise Fail("no view shows all these cards; describe_view lists a view's cards")
    gaps = script(RIDES, m, at, cards)
    if ok := next((v for v in at if v in gaps and not gaps[v]), None):
        return ok
    if len(at) == 1:
        raise Fail(unridden(at[0], gaps[at[0]], True) + "; paths() gives a route of lines between two cards")
    raise Fail("no view that shows these cards draws a line between each and the next, so a tour cannot ride them: "
               + "; ".join(unridden(v, gaps[v], False) for v in at) + "; paths() gives a route of lines between two cards")


def script(body, *args):
    """body, JavaScript run in Node with the module as u and the arguments as a, its return value the answer: a few of the
    module's functions in one Node run. An error is the tool's, as node()'s."""
    nodejs = cli.shutil.which("node")
    if not nodejs:
        raise Fail("this tool needs Node.js 18 or later: it runs the module's own functions")
    code = (f"import * as u from {json.dumps(cli.LIB.as_uri())}; let s = ''; process.stdin.setEncoding('utf8'); for await (const c of process.stdin) s += c;"
            f"const a = JSON.parse(s); process.stdout.write(JSON.stringify((() => {{ {body} }})()));")
    r = run([nodejs, "--input-type=module", "-e", code], json.dumps(args))
    if r.returncode:
        raise Fail(cli.node_error(r.stderr, r.returncode))  # in one line, no stack, banner or path, as the CLI says it (audit 76)
    return json.loads(r.stdout)


def end(e, k):
    """A line's end as drawn: a port on a part's type is drawn on the part (props.ends.<from|to>.part), else the end itself."""
    props = e.get("props")
    ends = props.get("ends") if isinstance(props, dict) else None
    part = ends.get(k) if isinstance(ends, dict) else None  # props.ends of another shape: the end itself (audit 22)
    return part.get("part") if isinstance(part, dict) and isinstance(part.get("part"), str) else e.get(k)


def shown_view(m):
    """The view shown now: the one the page that reported last says it shows, once it has shown the view the assistant
    asked for last (the reader may have moved since); else the view asked for last; else the view a page opens on, the
    model's root (as the page picks it). A tour or highlight with no view rides it when it can, so the page stays put
    (audit 53: it took the view asked for last, none on a fresh server, and the page jumped to the first view)."""
    vs = views(m)
    with lock:
        seen = sorted((p for p in pages.values() if isinstance(p.get("state"), dict) and p["state"].get("view") in vs
                       and num((p.get("ack") or [None])[0]) >= view_n), key=lambda p: p.get("seen") or 0, reverse=True)
        if seen:
            return seen[0]["state"]["view"]
        if want["view"] in vs:
            return want["view"]
    root = m.get("root")
    return root if isinstance(root, str) and root in vs else next((i for i, v in vs.items() if not v.get("parent")), next(iter(vs), None))


def view_for(m, lit, current, every_view=False):
    """The view a highlight or tour is about when the call names none: the Refs' own (paths and reach give it), else the
    view shown now (shown_view) when it shows all their cards, else the first view that does. A page that opens later shows it
    there, never on a view where it would dim every card. every_view: each view that would do, in that order (a list)."""
    lit = refs(m, lit)
    named = [r["view"] for r in lit if isinstance(r, dict) and isinstance(r.get("view"), str)]
    if len(set(named)) > 1:
        return [] if every_view else None
    vs, _, _, td, v_nodes, v_boxes = view_inventory(m)
    lines = known(m)[2]  # local/derived typed edges and "<from>-><to>#<n>" too
    owner = member_owners(m)
    raw_node_need = (
        {r["id"] for r in lit if r.get("type") == "node"}
        | {r["node"] for r in lit if r.get("type") in ("chip", "badge") and "node" in r}
    ) - {None}
    boxes = ({r["id"] for r in lit if r.get("type") == "container"}
             | {r["container"] for r in lit if r.get("type") == "badge" and "container" in r}) - {None}
    req_edges = {i for r in lit if r.get("type") == "edge" for i in r.get("ids") or [] if isinstance(i, str)}
    candidates = [named[0]] if named else list(dict.fromkeys([current, *vs]))
    map_edges = map_edges_by_view(m, vs, None, owner) if req_edges and any(v in vs and not is_typed(m, vs[v]) for v in candidates) else None
    members = _member_ids(m, vs) if raw_node_need else ()
    owners_cache = {}

    fit = [
        v
        for v in candidates
        if v in vs
        and all(view_has_node(m, vs, v_nodes, v_boxes, v, x, owners_cache, members) for x in raw_node_need)
        and boxes <= v_boxes[v]
        and view_has_edges(m, vs, td, lines, owner, v_nodes, v_boxes, v, req_edges, map_edges, owners_cache)
    ]
    if not named and raw_node_need:
        fit.sort(key=lambda v: sum(x not in v_nodes[v] for x in raw_node_need))
    return fit if every_view else next(iter(fit), None)


def command(fold):
    """A page tool's command: folded into `want`, which goes to every open page; then the answer, once the pages have
    shown it (or have not, in WAIT s). The model's latest version is rendered first, so the pages show it, or the last
    version that rendered, and the answer says why."""
    global latest, view_n
    shown, broken = page()
    with lock:
        n, before = next(ids), want["view"]
        fold(want, n)
        if want["view"] != before:
            view_n = n
        latest = f"{RUN}-{n}"
        data = event()
        for p in pages.values():
            if p.get("q"):
                p["q"].put(data)
        start, first = time.monotonic(), None
        while True:  # until every open page has answered, half a second after the first answer, or WAIT
            answered = [p for p in pages.values() if (p.get("ack") or [None])[0] == latest]
            waiting = [p for p in pages.values() if p.get("q") and not p.get("listens") and p not in answered]
            now = time.monotonic()
            if answered and first is None:
                first = now
            if not waiting or now - start >= WAIT or (first is not None and now - first >= 0.5):
                break
            told.wait(0.2)
        oks, errs = [p for p in answered if not p["ack"][1]], [p["ack"][1] for p in answered if p["ack"][1]]
        left = len(waiting)
    # no version has rendered yet: the page is the waiting one, which says why, not a last version that did (audit 28)
    said = "" if not broken else f"The model no longer renders, so the page shows its last version that did: {broken}. " if shown else (
        f"The model does not render yet: {broken}. A page says why until a version renders. ")
    if oks:
        on = (oks[0].get("state") or {}).get("view")
        return said + f"Shown on {len(oks)} page{'' if len(oks) == 1 else 's'} at {URL}" + (f", on view {on}" if on else "") + (
            f"; {len(errs)} could not show it: {errs[0]}" if errs else "") + "."
    if errs:
        return said + f"The page could not show it: {errs[0]}. page_state() says what it shows."
    if left:
        return said + (f"Sent to {left} open page{'' if left == 1 else 's'} at {URL}, which did not show it within {WAIT} s (a tab in the "
                       "background, or a busy page): page_state() says what it shows.")
    return said + f"No page is connected: open {URL} in a browser, and it shows this once it connects."


def event():
    """What the pages are sent: `want`, the command it holds last, the page's version they should show, and why the
    model's latest version does not render (null when it does). Called with the lock held."""
    data = {"id": latest, "want": want, "model": drawn[0], "renderError": why}
    return f"id: {latest}\ndata: {json.dumps(data)}\n\n".encode()


def num(eid):
    """A command's number, from its event id (0 for one from another run of the server)."""
    return int(eid.rsplit("-", 1)[1]) if isinstance(eid, str) and eid.startswith(RUN + "-") else 0


def report(pid, msg):
    """A page's report: what it shows (its map's state, and its page version), and the command it has shown or failed to,
    with why. A tour or story it started that has ended is taken out of `want`, so a page that opens later doesn't play it
    again."""
    if msg.get("map", MAPID) != MAPID:  # a page of another model's server, which had this port
        return
    with lock:
        p = pages.setdefault(pid, {})
        p.update(state=msg.get("state") if isinstance(msg.get("state"), dict) else None, model=msg.get("model"), seen=time.time())
        if isinstance(msg.get("ack"), str):
            p["ack"] = (msg["ack"], str(msg["error"])[:500] if msg.get("error") else None)
        state, n = p["state"] or {}, num((p.get("ack") or [None])[0])
        if want["tour"] and n >= want["tour"]["n"] and not state.get("tour"):
            want["tour"] = None
        if want["story"] and n >= want["story"]["n"] and not state.get("story"):
            want["story"] = None
        told.notify_all()


def refit(m):
    """`want`, kept to what the model has now: a view, card, line or story the latest version no longer has is dropped,
    so a page is never sent ids an older version had. Called with the lock held."""
    vs, stories = views(m), {s.get("id") for s in m.get("stories") or [] if isinstance(s, dict) and isinstance(s.get("id"), str)}  # a list id is no name (audit 20)
    known_ = known(m)[0]
    if want["view"] not in vs:
        want["view"] = None
    if h := want["highlight"]:
        h["refs"] = [r for r in h["refs"] if any(x in known_ for x in (r.get("id"), r.get("node"), r.get("container"), *(r.get("ids") or [])) if x)]
        if not h["refs"] or (h["view"] is not None and h["view"] not in vs):
            want["highlight"] = None
    if want["tour"] and not set(want["tour"]["cards"]) <= known_:
        want["tour"] = None
    shown = want["story"] and want["story"]["story"]
    if shown and (shown not in stories if isinstance(shown, str) else any(not isinstance(x, dict) or x.get("view") not in vs for x in shown.get("steps") or [])):
        want["story"] = None  # the model's story it no longer has; a story given whose views it no longer has


def story_name(s):
    """The story asked for, as page_state() says it: the model's by its id; one given, by its id and that it was given."""
    return s if isinstance(s, str) else {"id": s.get("id"), "given": True, "steps": len(s.get("steps") or [])}


def page_state():
    """What each open page shows (as it last reported it), what the assistant asked it to show, and the model's state."""
    shown, broken = page()
    with lock:  # as text, made while no page's report can change it
        now = time.time()
        return json.dumps({"url": URL, "model": {"version": version(), "shown": shown, "renders": not broken, **({"error": broken} if broken else {})},
                "asked": {**want, "tour": want["tour"] and {"cards": want["tour"]["cards"]}, "story": want["story"] and story_name(want["story"]["story"])},
                "pages": [{"page": pid, "open": bool(p.get("q")), "reported": round(now - p["seen"], 1) if p.get("seen") else None,
                           "latest": p.get("model") == shown, "state": p.get("state"),
                           **({"command": p["ack"][0], **({"error": p["ack"][1]} if p["ack"][1] else {})} if p.get("ack") else {})}
                          for pid, p in pages.items() if not p.get("listens") and (p.get("q") or now - p.get("seen", 0) < 60)]})


# The script the served page gets. It shows `want` on the map handle every CLI page keeps (window.umlimatorMap) and posts
# back what the page then shows, with the command's id.
SCRIPT = """<script type="module">
/* umlimator.py mcp (#91; 0.14.0), in the served page only. The server sends what the assistant wants shown (want: view,
   highlight, tour, story), folded from its commands, over Server-Sent Events. This shows it on the map's handle, the
   highlight on a layer of its own ('mcp'), and posts back what the page then shows (map.state) with the command's id: a
   tool says "shown" only after that, and page_state() reads it. */
const map = window.umlimatorMap, model = '__MODEL__', MAP = '__MAP__', TOKEN = '__TOKEN__'; // MAP: which model file this page is (another's server may take the port later); TOKEN: this run's, which its requests carry
const page = self.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);
const LIMIT = 5000; // ms a command may take here before it is answered as not shown (a tab in the background stops animation)
let want = {}, done = null, tour = { n: 0 }, story = null, queue = Promise.resolve(); // tour: the assistant's last, n, and on while it is on the map (#132)
const post = extra => fetch('/state', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Umlimator-Token': TOKEN }, keepalive: true,
  body: JSON.stringify({ page, map: MAP, model, state: map.state, ...extra }) }).catch(() => {});
// the assistant's highlight is about its view: on another it would dim every card, so it shows on that view only
const lit = () => { const h = want.highlight; map.highlight(h && (h.view || map.view) === map.view ? h.refs : null, { layer: 'mcp' }); };
function banner(text) {
  let b = document.getElementById('mcp-banner');
  if (!text) return void (b && b.remove());
  if (!b) {
    b = document.body.appendChild(document.createElement('div'));
    b.id = 'mcp-banner'; b.setAttribute('role', 'status');
    b.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:1000;max-width:80vw;padding:6px 12px;' +
      'border-radius:8px;font:13px/1.4 system-ui,sans-serif;background:#cf222e;color:#fff';
  }
  b.textContent = text;
}
async function show(c) {
  if (c.model && c.model !== model) { location.reload(); return false; } // a newer version rendered: draw it
  banner(c.renderError && 'The model no longer renders, so this is its last version that did: ' + c.renderError);
  want = c.want || {};
  if (!want.story && story) { story.stop(); story = null; } // a command ends the story the assistant started
  if (!want.tour && tour.on) { map.tour(null); tour.on = false; } // and its tour, while that is on the map: never a trip the reader started
  if (want.view && want.view !== map.view && !(await map.setView(want.view))) throw new Error(`the view ${want.view} did not show`);
  lit();
  if (want.tour && want.tour.n !== tour.n) { // each tour starts once. Its dot leaves the map when it ends: at its end, cut short or replaced
    const t = tour = { n: want.tour.n, on: true }, ends = map.tour(want.tour.cards);
    if (map.state.tour) ends.then(() => { t.on = false; }); // a path lit at rest (reduced motion) stays until a story's step or end takes it
    else if (!map.state.overlays.includes('tour')) { t.on = false; throw new Error('no line joins these cards on this view, so no tour rides'); } } // nothing drawn: not "shown" (audit 47)
  if (want.story && want.story.n !== (story && story.n)) {
    const told = map.play(want.story.story); // an id, or a story given as it is (story_from_flow's), played and not saved
    if (!told) throw new Error(typeof want.story.story === 'string' ? `the page has no story ${want.story.story}` : `the story ${want.story.story.id} has no step the page can show`);
    story = { n: want.story.n, stop: () => told.stop() };
  }
  return true;
}
function apply(c) {
  if (c.id === done) return Promise.resolve(); // shown already: a replay, or the same command twice
  let timer;
  const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`it took more than ${LIMIT / 1000} s here (is the tab in the background?)`)), LIMIT); });
  return Promise.race([show(c), limit]).then(shown => { if (shown !== false) { done = c.id; post({ ack: c.id }); } },
    e => { done = c.id; post({ ack: c.id, error: String((e && e.message) || e) }); }).finally(() => clearTimeout(timer));
}
map.on('state', ({ changed }) => { if (changed.includes('view')) lit(); post({}); });
map.on('story', () => { if (!map.story || map.story.state === 'entering') tour.on = false; }); // a step entered, or the end, took the trip off the map
function listen() {
  if (!map.view) return setTimeout(listen, 50); // once the map is drawn
  const es = new EventSource(`/events?page=${encodeURIComponent(page)}&map=${MAP}&token=${TOKEN}`);
  es.onmessage = e => { const c = JSON.parse(e.data); queue = queue.then(() => apply(c)); };
  // refused: another map's server took the port, or this map's server ran again, with a new TOKEN: then the page reloads
  es.onerror = () => { if (es.readyState === EventSource.CLOSED) fetch(location.href, { cache: 'no-store' }).then(r => r.text()).catch(() => '').then(t => t.includes(MAP)
    ? location.reload() : banner("This page's server now serves another map: this page no longer follows the assistant.")); };
  post({});
}
listen();
</script>
"""

# The page while no version of the model has rendered: why, and it draws the map once one does.
WAITING = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="umlimator-map" content="__MAP__"><title>The map does not render yet</title>
<body style="font: 15px/1.5 system-ui, sans-serif; margin: 3em auto; max-width: 46em; padding: 0 1em">
<main>
<h1 style="font-size: 1.3em">The model does not render yet</h1><pre style="white-space: pre-wrap">__WHY__</pre>
<p>This page draws the map once a version of the model renders.</p>
</main>
<script>
const MAP = '__MAP__', es = new EventSource('/events?map=__MAP__&token=__TOKEN__');
es.onmessage = e => { if (JSON.parse(e.data).model) location.reload(); };
// refused: this map's server ran again, with a new TOKEN, so the page reloads and takes it; or another map's server has the
// port (audit 25: the page stopped listening for good, as the map page did before round 24)
es.onerror = () => { if (es.readyState === EventSource.CLOSED) fetch(location.href, { cache: 'no-store' }).then(r => r.text()).catch(() => '').then(t => { if (t.includes(MAP)) location.reload();
  else document.querySelector('p').textContent = "This page's server now serves another map: this page no longer follows the assistant."; }); };
</script>
"""


def page():
    """The version of the model the page shows, and why the latest version doesn't render (None when it does). The page
    is the CLI's own for the model, with SCRIPT, drawn again when the model's bytes change, and from those bytes (a
    snapshot, so the page is labelled with what it shows). A version that doesn't render keeps the last page that did."""
    global tried, why
    with rendering:
        data = model_bytes()
        v = hashlib.sha256(data).hexdigest()[:16]
        if v != tried:
            tried = v
            try:
                m = cli.load_json(data, MODEL.name)  # as the CLI reads a model: a number out of range refused (audit 30)
                with tempfile.TemporaryDirectory() as tmp:
                    out = Path(tmp) / "page.html"
                    # drawn as the model's own file is (its copy sits next to it), in LIMIT s: a large model's layout took
                    # minutes, on the one worker that runs the tools (audit bh1 6)
                    bounded(lambda **kw: cli.render_model(m, MODEL, out, base_of(), **kw))
                    head, _, tail = out.read_text(encoding="utf-8").rpartition("</body>")
            except Cancelled:  # not this version's fault: the next call draws it again
                tried = None
                raise
            except (Exception, SystemExit) as e:  # the CLI ends on a model the engine rejects: here it is the page's
                said = f"it is not JSON ({e})" if isinstance(e, ValueError) else "it nests too deep to read" if isinstance(e, RecursionError) else str(e.code) if isinstance(e, SystemExit) else str(e) if isinstance(e, Fail) else repr(e)
                with lock:
                    why = said.strip()[-1500:] or "it does not render"
            else:
                with lock:
                    fill = {"__MODEL__": v, "__MAP__": MAPID or "", "__TOKEN__": TOKEN}
                    drawn[:] = [v, head + re.sub("|".join(map(re.escape, fill)), lambda x: fill[x.group(0)], SCRIPT) + "</body>" + tail, m]
                    why = None
                    refit(m)
        return drawn[0], why


class Page(http.server.BaseHTTPRequestHandler):
    def ours(self):
        """A request of this server's own page: its Host (a site that points its own name at 127.0.0.1, DNS rebinding, reads
        nothing) and, when one is sent, its Origin (another site's page posts nothing). A browser that says where a request
        comes from (Sec-Fetch-Site) must say this page, or the person (an address typed, a bookmark): another site's image,
        script or frame naming /events sends no Origin, and was counted as an open page (audit 22). Only a link another
        site's page follows, to the page itself, is let through: the page it opens is this server's own. A browser that
        sends no Fetch Metadata and no Origin passes here: /events and /state need this run's TOKEN too (audit 24)."""
        site = self.headers.get("Sec-Fetch-Site")
        opened = self.command == "GET" and urllib.parse.urlsplit(self.path).path == "/" and self.headers.get("Sec-Fetch-Dest") == "document" \
            and self.headers.get("Sec-Fetch-Mode") == "navigate"
        return self.headers.get("Host") in HOSTS and self.headers.get("Origin", BASE) in ORIGINS and (site in (None, "same-origin", "none") or opened)

    def token(self, given):
        """Whether a request names this run's TOKEN, which only the page it serves holds."""
        return isinstance(given, str) and hmac.compare_digest(given.encode(), TOKEN.encode())

    def do_GET(self):
        if not self.ours():
            return self.send_error(403)
        at = urllib.parse.urlsplit(self.path)
        if at.path == "/events":
            asked = urllib.parse.parse_qs(at.query)
            if not self.token((asked.get("token") or [""])[0]):
                return self.send_error(403)
            if (asked.get("map") or [MAPID])[0] != MAPID:  # a page of another model's server, which had this port: it stops listening
                return self.send_error(409, explain="this server serves another map")
            return self.events((asked.get("page") or [""])[0][:64])
        if at.path != "/":
            return self.send_error(404)
        given = urllib.parse.parse_qs(at.query).get("k") or [""]
        if len(given) != 1 or not hmac.compare_digest(given[0].encode(), KEY.encode()):  # never the page, or its TOKEN, without the URL's key
            return self.send_error(403, explain="open the page at the URL the map's tools give: it holds this server's key")
        try:
            shown, broken = page()
        except Fail as e:
            return self.send_error(500, explain=str(e))
        fill = {"__TOKEN__": TOKEN, "__MAP__": MAPID, "__WHY__": html.escape(broken or "")}
        body = (drawn[1] if shown else re.sub("|".join(map(re.escape, fill)), lambda x: fill[x.group(0)], WAITING)).encode("utf-8")
        self.send_response(200 if shown else 503)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")  # the address holds the key
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        """A page's report (/state): what it shows, and the command it has shown or failed to."""
        if not self.ours():
            return self.send_error(403)
        if urllib.parse.urlsplit(self.path).path != "/state":
            return self.send_error(404)
        if not self.token(self.headers.get("X-Umlimator-Token")):
            return self.send_error(403)
        if self.headers.get_content_type() != "application/json":  # a form on another site can't send one
            return self.send_error(415)
        length = (self.headers.get("Content-Length") or "0").strip()
        if not (length.isascii() and length.isdigit()):  # "abc", "-5", "+5", "1e3", "٣" (int() reads some of these): no length (audit 71)
            return self.send_error(400)
        size = int(length) if len(length) <= 8 else 1 << 21  # no int() of 5000 digits, which raises
        if not 0 < size <= 1 << 20:
            return self.send_error(413)
        try:
            msg = parse(self.rfile.read(size), strict=True)
        except (ValueError, RecursionError):  # too deep for Python's parser is no message either (audit 20)
            return self.send_error(400)
        if not (isinstance(msg, dict) and isinstance(msg.get("page"), str) and 0 < len(msg["page"]) <= 64):
            return self.send_error(400)
        report(msg["page"], msg)
        self.send_response(204)
        self.end_headers()

    def events(self, pid):
        """Server-Sent Events: `want`, each time a command changes it, and first for a page that missed the latest; a ping
        every BEAT s, whose failed write tells a page that closed. A page that names itself (?page=) is counted, and
        answered for; the page shown while no version renders listens only."""
        q, key = queue.Queue(), pid or f"~{id(self)}"
        with lock:
            pages.setdefault(key, {}).update(q=q, listens=not pid)
            first = event() if latest and self.headers.get("Last-Event-ID") != latest else None
        try:
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if first:
                self.wfile.write(first)
            while True:
                try:
                    self.wfile.write(q.get(timeout=BEAT))
                except queue.Empty:
                    self.wfile.write(b": still here\n\n")
        except OSError:
            pass
        finally:
            with lock:
                if pages.get(key, {}).get("q") is q:
                    if pid:
                        pages[key]["q"] = None
                    else:
                        del pages[key]
                told.notify_all()  # a page tool waiting for this page waits no longer

    def log_request(self, code="-", size="-"):
        if not (self.command == "POST" and str(code).startswith("2")):  # a page's reports would fill the log
            super().log_request(code, size)


JSON_TYPES = {"string": str, "boolean": bool, "integer": int, "array": list, "object": dict}


def whole(v):
    """A JSON number with no fraction (2 or 2.0: JSON Schema counts both as an integer, audit 37) as an int, else None."""
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return v
    return int(v) if isinstance(v, float) and v.is_integer() else None


def fits(v, s):
    """Whether an argument is of the type its inputSchema gives (the subset these tools use)."""
    if "anyOf" in s:
        return any(fits(v, x) for x in s["anyOf"])
    t = s.get("type")
    if t == "integer":
        return (n := whole(v)) is not None and n >= s.get("minimum", n)
    if t == "number":  # a finite number, not a boolean
        return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf") and v >= s.get("minimum", v)
    if not isinstance(v, JSON_TYPES.get(t, object)):
        return False
    return t != "array" or all(fits(x, s.get("items", {})) for x in v)


def finite(v):
    """Whether parsed JSON holds no NaN, Infinity or number out of range (1e400) anywhere: Python's json reads them, but
    JSON has none, so Node's JSON.parse refuses them and a reply could not carry one back (audit 67)."""
    todo = [v]  # a loop, not recursion: a message may nest DEEPEST deep, as deep as Python's own recursion limit
    while todo:
        x = todo.pop()
        if isinstance(x, float) and not math.isfinite(x):
            return False
        todo.extend(x.values() if isinstance(x, dict) else x if isinstance(x, list) else ())
    return True


def valid_id(v):
    """Whether v is a JSON-RPC 2.0 request id: a string, null, or a finite non-boolean number."""
    return v is None or isinstance(v, str) or (isinstance(v, (int, float)) and not isinstance(v, bool) and finite(v))


def refused(a, props):
    """Why each argument in a is refused: not of the type its inputSchema gives, or holding a number JSON has not."""
    return [f"{k} is not {json.dumps({x: y for x, y in props[k].items() if x != 'description'})}" if not fits(a[k], props[k])
            else f"{k} is not JSON: it holds NaN, Infinity or a number out of range" for k in a if k in props and not (fits(a[k], props[k]) and finite(a[k]))]


def failure(rid, code, message, data=None):
    return {"jsonrpc": "2.0", "id": rid, "error": {"code": code, "message": message, **({"data": data} if data is not None else {})}}


def result(method, p):
    if not isinstance(p, dict):
        raise RpcError(-32602, "Invalid params: params is an object")
    meta = p.get("_meta")
    asked = meta.get("io.modelcontextprotocol/protocolVersion") if isinstance(meta, dict) else None
    if asked is not None and asked not in VERSIONS:
        # a NaN or 1e400 asked went back bare, which is not JSON: echoed only when JSON can carry it (audit 68)
        raise RpcError(-32022, "Unsupported protocol version", {"supported": VERSIONS, **({"requested": asked} if finite(asked) else {})})
    if method == "initialize":  # the versions before 2026-07-28: the client's own, if it is one of them, else the latest
        v = p.get("protocolVersion")
        return {"protocolVersion": v if v in VERSIONS[1:] else VERSIONS[1], "capabilities": {"tools": {}}, "serverInfo": SERVER, "instructions": HELLO}
    if method == "server/discover":
        return {"supportedVersions": VERSIONS, "capabilities": {"tools": {}}, "instructions": HELLO, **CACHED}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": TOOLS, **CACHED}
    if method == "tools/call":
        t = TOOL.get(p.get("name")) if isinstance(p.get("name"), str) else None  # a list is no name (audit 18)
        a = {} if p.get("arguments") is None else p.get("arguments")
        if not t or not isinstance(a, dict):
            raise RpcError(-32602, f"Unknown tool: {p.get('name')}" if not t else "Invalid params: arguments is an object")
        try:
            if missing := [k for k in t["inputSchema"]["required"] if k not in a]:
                raise Fail(f"{t['name']} needs {', '.join(missing)}")
            props = t["inputSchema"]["properties"]  # a value of another type would fail inside the tool, as an internal error
            if extra := [k for k in a if k not in props]:  # additionalProperties: false; a guessed name was dropped without a word (audit 8)
                raise Fail(f"{t['name']}: no argument {', '.join(map(str, extra))}; its arguments: {', '.join(props) or 'none'}")
            if wrong := refused(a, props):
                raise Fail(f"{t['name']}: {'; '.join(wrong)}")
            a = {k: whole(v) if props[k].get("type") == "integer" else v for k, v in a.items()}  # 2.0 reaches the tool as 2
            said = call(t["name"], a)
        except Fail as e:
            return {"content": [{"type": "text", "text": str(e)}], "isError": True}
        return {"content": [{"type": "text", "text": said if isinstance(said, str) else json.dumps(said)}], "isError": False}
    raise RpcError(-32601, f"Method not found: {method}")


DEEPEST = 1000  # the deepest nesting a message may have: Python 3.12 and 3.13 raise RecursionError far deeper, 3.14 never does
TOKENS = re.compile(r'"(?:[^"\\]+|\\.)*"?|[\[\]{}]')  # a string (to its end, if it has none: linear), or a bracket
STEP = {"[": 1, "{": 1, "]": -1, "}": -1}  # a bracket's step in depth; a string's is 0


def _number(s):
    """An integer as JavaScript reads it: past 1.8e308, Infinity (float() of the digits)."""
    if len(s.lstrip("-")) > 309:  # past 1.8e308, and maybe past int()'s 4,300-digit limit (audit 79)
        return float(s)
    x = int(s)
    return x if abs(x) <= sys.float_info.max else float(s)


def parse(data, strict=False):
    """A message (bytes or str) as JSON, the same on every Python (audit 67): ValueError for text that is not JSON, and for
    one nested deeper than DEEPEST. NaN, Infinity and a number out of range (1e400) are read as Python's json reads them,
    to a float that is not finite, so a request's id or a tool's argument holding one is refused as that (reply(),
    refused()); strict, they are a ValueError (load_json's words), as for the page's /state reports, which JSON.stringify
    writes."""
    text = data.decode(json.detect_encoding(data), "surrogatepass") if isinstance(data, (bytes, bytearray)) else data
    if text.count("[") + text.count("{") > DEEPEST:  # only then can it nest that deep
        if max(itertools.accumulate(map(STEP.get, TOKENS.findall(text), itertools.repeat(0)))) > DEEPEST:
            raise ValueError(f"it nests deeper than {DEEPEST}")
    if strict:
        return json.loads(text, parse_float=cli._finite, parse_int=cli._whole, parse_constant=cli._no_constant)
    return json.loads(text, parse_int=_number)


def answer(line):
    """The reply to one line: a message's, a batch's (a list of replies: JSON-RPC 2.0, and MCP 2025-03-26, which this
    server speaks, has batches), or None for notifications and responses."""
    try:
        msg = parse(line)
    except (ValueError, RecursionError):  # a line nested too deep ended the server (audit 20), or was a batch (audit 67)
        return failure(None, -32700, "Parse error")
    if isinstance(msg, list):
        return [r for r in map(reply, msg) if r is not None] or None if msg else failure(None, -32600, "Invalid Request")
    return reply(msg)


def reply(msg):
    """The reply to one message: None for a notification, or for a response (this server sends no requests)."""
    if isinstance(msg, dict) and "method" not in msg and ("result" in msg or "error" in msg):
        return None
    if isinstance(msg, dict) and "id" in msg and not valid_id(msg["id"]):  # NaN/Infinity/1e400 or boolean/object/array (audit 67, 95)
        return failure(None, -32600, "Invalid Request")
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method"), str):
        return failure(msg.get("id") if isinstance(msg, dict) else None, -32600, "Invalid Request")
    if "id" not in msg:
        if msg["method"] == "notifications/cancelled" and isinstance(msg.get("params"), dict):
            cancel(msg["params"].get("requestId"))  # its Node run stopped, and no answer sent (audit bh1 6)
        return None  # notifications/initialized, notifications/cancelled: nothing to answer
    with calls_lock:
        here.call = calls.get(json.dumps(msg["id"])) if getattr(here, "tools", False) else None  # a tools/call on serve()'s worker: the client may cancel it
    try:
        if here.call is not None and here.call["cancelled"]:  # cancelled while it waited: never run
            return None
        raw_p = msg.get("params")
        said = {"jsonrpc": "2.0", "id": msg["id"], "result": {**result(msg["method"], {} if raw_p is None else raw_p), "resultType": "complete",
                                                              "_meta": {"io.modelcontextprotocol/serverInfo": SERVER}}}
    except RpcError as e:
        said = failure(msg["id"], *e.args)
    except Exception as e:
        traceback.print_exc()
        said = failure(msg["id"], -32603, f"Internal error: {e}")
    finally:
        with calls_lock:
            if here.call is not None and calls.get(json.dumps(msg["id"])) is here.call:
                del calls[json.dumps(msg["id"])]
            gone, here.call = here.call is not None and here.call["cancelled"], None
    return None if gone else said


def wire(said):
    """A reply (or a batch's replies) as the line written back: JSON with no bare NaN or Infinity, which JSON has not, so a
    client's JSON.parse would lose the line. A reply that would hold one (a path that echoes what was asked, say) is an
    internal error instead, with its id when that is JSON (audit 68)."""
    def one(r):
        try:
            return json.dumps(r, allow_nan=False)
        except ValueError:
            rid = r.get("id") if isinstance(r, dict) else None
            return json.dumps(failure(rid if valid_id(rid) else None, -32603, "Internal error: the reply holds NaN, Infinity or a number out of range"))
    return ("[" + ", ".join(map(one, said)) + "]" if isinstance(said, list) else one(said)).encode() + b"\n"


def serve(model, port):
    global MODEL, URL, BASE, KEY, HOSTS, ORIGINS, HELLO, MAPID
    MODEL = Path(model).resolve()
    MAPID = hashlib.sha256(str(MODEL).encode()).hexdigest()[:16]
    os.environ["UMLIMATOR_OFFLINE"] = "1"  # the page's render fetches no logo: the server reaches nothing beyond 127.0.0.1
    cli.urllib.request.urlopen = cli.offline  # (the page is rendered in this process, which read the variable before it was set)
    # taken (another map's server, say): this model's own port, the same on each run so an open page's URL keeps
    # working, else any free one; the tools name it
    own = 7400 + int(hashlib.sha256(str(MODEL).encode()).hexdigest(), 16) % 500
    for p in dict.fromkeys((port, own, 0)):
        try:
            httpd = http.server.ThreadingHTTPServer(("127.0.0.1", p), Page)
            break
        except OSError:
            if not p:
                raise
            print(f"port {p} is taken", file=sys.stderr)
    port = httpd.server_address[1]
    BASE, HOSTS = f"http://127.0.0.1:{port}", {f"127.0.0.1:{port}", f"localhost:{port}"}
    KEY = page_key(MODEL)
    URL = f"{BASE}/?k={KEY}"
    ORIGINS = {f"http://{h}" for h in HOSTS}
    HELLO = (f"The architecture map in {MODEL} (the server runs in {Path.cwd()}). The read tools answer from the file as it is "
             f"at each call; the page tools drive the map's interactive page at {URL}, which the user opens in a browser. The edit "
             f"tools change the file as the page's own gestures do, after a preview if you like, and undo() takes a change back.")
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    print(f"umlimator mcp: {MODEL.name}, its page at {URL}", file=sys.stderr)
    out, sys.stdout = sys.stdout.buffer, sys.stderr  # stdout carries the protocol only: a stray print goes to the log
    said_lock, work = threading.Lock(), queue.Queue()
    def send(said):
        if said is not None:
            with said_lock:
                out.write(wire(said))
                out.flush()
    def worker():  # the tool calls, one at a time in the order sent, so the thread that reads stdin is never held by one
        here.tools = True
        while (line := work.get()) is not None:
            send(answer(line))
    tools = threading.Thread(target=worker, daemon=True)
    tools.start()
    # a tools/call (alone or in a batch) goes to the worker; the rest (ping, initialize, tools/list, notifications/cancelled)
    # is answered here at once, so a long call neither starves a ping nor is beyond a cancel (audit bh1 6)
    for line in sys.stdin.buffer:
        if not line.strip():
            continue
        if (ids := tool_calls(line)) is None:
            send(answer(line))
            continue
        with calls_lock:
            calls.update((i, {"proc": None, "cancelled": False}) for i in ids)
        work.put(line)
    work.put(None)
    tools.join()


def tool_calls(line):
    """The ids (as JSON) of the tools/call requests a line holds, a batch's too; None when it holds none."""
    try:
        msg = parse(line)
    except (ValueError, RecursionError):
        return None
    ids = [json.dumps(x["id"]) for x in (msg if isinstance(msg, list) else [msg]) if isinstance(x, dict) and x.get("method") == "tools/call"
           and x.get("jsonrpc") == "2.0" and "id" in x and valid_id(x["id"])]
    return ids or None

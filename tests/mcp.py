#!/usr/bin/env python3
"""umlimator.py mcp's page in a real browser (0.14.0): an MCP client on the server's pipes, and its page in headless Chrome,
driven over the DevTools protocol (--remote-debugging-pipe, standard library only). Each case is one of the state-machine
audit's repros (tooling.json's mcp machines), which failed before:
- a page tool says "shown" only once a page did, and page_state() reads what the page shows (its MapState);
- a page that opens late shows what the assistant built (the view, then the highlight on it), not the last command alone;
- the assistant's highlight is its own layer ('mcp'): on another view it is off, and back on its view it is back;
- a model that stops rendering keeps the last page that did, and the tools say why; fixed, the page draws it;
- a command the page can't finish is answered, in time, with why (a stuck setView, as a tab in the background has);
- a closed tab is not counted; a tour that has ended is not played again for a page that opens later;
- a command ends only the assistant's own tour, never the tour of a story the reader started (#132);
- clear() takes the assistant's story off, and leaves a story the reader started.
And C10 (2.6): an object model and a package model, served the same way, answer its read tools in their own words and show a
highlight on the diagram the page draws; and so do a use case, an activity, a state machine and an interaction overview model
(4.10), a component, a deployment and a composite structure model (5.8), a profile and a timing model (6.6), a class, a
sequence and a communication model (C10's package), an ER, a flowchart, a data flow, an information flow and a C4
model (M2.14), SysML's four e-bike models (M3.7), a mindmap, a Google Cloud and an Azure model, with no icon pack
(4a.7), and a BPMN model (4b.5).

  python3 tests/mcp.py

Needs Chrome or Chromium and Node.
"""
import json, os, re, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import umlimator as u

failed = False


def ok(name, cond, info=""):
    global failed
    print(("ok  " if cond else "FAIL"), "mcp ·", name, "" if cond else str(info)[-1500:])
    failed |= not cond

# refit() keeps what refs() accepts against the new version, and only that (audit 10): a member's highlight stays after an
# edit, a line with no id the new version no longer has goes
import umlimator_mcp as mcp
m = {"nodes": [{"id": "a", "members": [{"id": "a.p"}]}, {"id": "b"}], "edges": [{"from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}
mcp.want["highlight"] = {"refs": mcp.refs(m, [{"type": "node", "id": "a.p"}]), "view": "v"}
mcp.refit(m)
port_kept = mcp.want["highlight"]
mcp.want["highlight"] = {"refs": mcp.refs(m, ["a->b#0"]), "view": "v"}
mcp.refit(dict(m, edges=[]))
line_gone = mcp.want["highlight"]
mcp.want["highlight"] = None
ok("audit 10 · refit() keeps a member's highlight after an edit, and drops a line with no id the new version no longer has",
   port_kept and port_kept["refs"] == [{"type": "node", "id": "a.p"}] and line_gone is None, (port_kept, line_gone))
# audit 20: a story id that is not a string (a list) ended refit() in a TypeError, an internal error on the next page tool;
# a line nested too deep for Python's parser ended the server
m = {"nodes": [{"id": "a"}], "edges": [], "views": [{"id": "v", "nodeIds": ["a"]}], "stories": [{"id": ["tour"], "steps": [{"view": "v"}]}, {"id": "s", "steps": []}]}
mcp.want["story"] = {"n": 1, "story": "s"}
try:
    mcp.refit(m); said = mcp.want["story"]
except TypeError as e:
    said = e
mcp.want["story"] = None
deep = mcp.answer(b"[" * 100000 + b"]" * 100000)
ok("audit 20 · refit() reads a story id that is not a string as no name; a line nested too deep is a parse error, not the server's end",
   said == {"n": 1, "story": "s"} and deep["error"]["code"] == -32700, (said, deep))
# audit 76: the server's Node runs (script(), node() through it, and change(), the edit tools) said a failure with the
# pre-audit-75 regex, so a thrown value, a DOMException, a coded error, a broken install and Node out of memory came back as
# Node's stderr tail (its stack, the source line, file paths, the version banner). Each is one line now, as the CLI says it
def said76(go):
    try:
        go(); return None
    except mcp.Fail as e:
        return str(e)
d76 = Path(tempfile.mkdtemp())
keep76 = mcp.MODEL, mcp.EDITOR, u.LIB, os.environ.get("NODE_OPTIONS")
shutil.copy(ROOT / "tests" / "fixtures" / "mcp-class.json", d76 / "model.json")
mcp.MODEL = d76 / "model.json"
got76 = {"thrown string": said76(lambda: mcp.script("throw 'the model is odd';")),
         "thrown object": said76(lambda: mcp.script("throw { why: 'odd' };")),
         "DOMException": said76(lambda: mcp.script("return structuredClone(() => 1);")),
         "coded error": said76(lambda: mcp.script("const e = new Error('bad arg'); e.code = 'ERR_X'; throw e;")),
         "plain TypeError": said76(lambda: mcp.script("null.x;"))}
for name, body in [("editor throws a string", "throw 'the editor is odd';"),
                   ("editor DOMException", "structuredClone(() => 1);"),
                   ("editor coded error", "const e = new Error('bad step'); e.code = 'ERR_STEP'; throw e;"),
                   ("editor silent", "process.exit(3);")]:
    (d76 / f"{len(got76)}.mjs").write_text(body)
    mcp.EDITOR = d76 / f"{len(got76)}.mjs"
    got76[name] = said76(lambda: mcp.change([]))
mcp.EDITOR = keep76[1]
u.LIB = d76 / "lib" / "missing-umlimator.js"  # a broken install: the module file is gone
got76["broken install (script)"] = said76(lambda: mcp.script("return 1;"))
got76["broken install (node)"] = said76(lambda: mcp.node("validate", {}))
u.LIB = keep76[2]
os.environ["NODE_OPTIONS"] = "--max-old-space-size=16"
got76["out of memory"] = said76(lambda: mcp.script("const x = []; for (;;) x.push(new Array(1e5).fill(1));"))
if keep76[3] is None:
    os.environ.pop("NODE_OPTIONS", None)
else:
    os.environ["NODE_OPTIONS"] = keep76[3]
mcp.MODEL = keep76[0]
shutil.rmtree(d76, ignore_errors=True)
want76 = {"thrown string": "Uncaught the model is odd", "thrown object": "Uncaught { why: 'odd' }",
          "DOMException": "DOMException [DataCloneError]: () => 1 could not be cloned.", "coded error": "Error: bad arg",
          "plain TypeError": "TypeError: Cannot read properties of null (reading 'x')",
          "editor throws a string": "Uncaught the editor is odd", "editor DOMException": "DOMException [DataCloneError]: () => 1 could not be cloned.",
          "editor coded error": "Error: bad step", "editor silent": "the editor ended with no answer"}
ok("audit 76 · a failed Node run in a tool (script(), node(), change()) is said in one line, as the CLI says it: no stack, banner or path",
   all(got76.get(k) == v for k, v in want76.items())
   and all(got76[k] and got76[k].startswith("Error [ERR_MODULE_NOT_FOUND]: Cannot find module ") and "missing-umlimator.js" in got76[k]
           and " imported from " not in got76[k] for k in ("broken install (script)", "broken install (node)"))
   and (got76["out of memory"] or "").startswith("Node ran out of memory")
   and all(v and "\n" not in v and "Node.js v" not in v and " at " not in v and "node:internal" not in v for v in got76.values()), got76)
# audit 67: Python 3.14's json reads any depth, so a line nested 100000 deep was a batch (-32600), not a parse error, and
# one 2000 deep was a batch on every Python; an id of NaN or Infinity (which Python's json reads) went back as a bare NaN,
# which is not JSON, and such a tool argument reached Node as a raw SyntaxError
deep67 = mcp.answer(b"[" * 1001 + b"]" * 1001)
ids67 = [mcp.answer(b'{"jsonrpc":"2.0","id":%s,"method":"ping"}' % x) for x in (b"NaN", b"-Infinity", b"1e400", b"1" + b"0" * 400)]
args67 = [mcp.answer(b'{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"set_field","arguments":{"id":"a","view":"v","path":"props","value":{"w":%s}}}}' % x)
          for x in (b"-Infinity", b"NaN", b"1e400")]
kept67 = [mcp.answer(x) for x in (b"[" * 1000 + b"]" * 1000, b'{"jsonrpc":"2.0","id":"' + b"[{" * 2000 + b'","method":"ping"}', b'{"jsonrpc":"2.0","id":1e300,"method":"ping"}')]
def wire(r):  # whether a reply is JSON on the wire, with no bare NaN or Infinity
    try:
        return bool(json.dumps(r, allow_nan=False))
    except ValueError:
        return False
ok("audit 67 · a line nested deeper than 1000 is a parse error on every Python; an id of NaN, Infinity or 1e400 is an Invalid Request "
   "with id null, and such an argument the tool's refusal by name; 1000 deep, brackets in a string, and 1e300 still read",
   all(map(wire, (deep67, *ids67, *args67))) and deep67 == mcp.failure(None, -32700, "Parse error") and all(r == mcp.failure(None, -32600, "Invalid Request") for r in ids67)
   and all(r["id"] == 1 and r["result"]["isError"] and r["result"]["content"][0]["text"] == "set_field: value is not JSON: it holds NaN, Infinity or a number out of range" for r in args67)
   and kept67[0] == [mcp.failure(None, -32600, "Invalid Request")] and kept67[1]["id"] == "[{" * 2000 and "result" in kept67[1]
   and kept67[2]["id"] == 1e300 and "result" in kept67[2], (deep67, ids67, args67, kept67[0], str(kept67[1])[:200]))
# audit 68: a _meta protocolVersion of NaN, 1e400 or [Infinity] went back bare in the -32022 error's data, which is not JSON;
# every line serve() writes is now JSON, a reply that would hold such a number an internal error with its id
meta68 = [mcp.answer(b'{"jsonrpc":"2.0","id":%d,"method":"ping","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":%s}}}' % (i, x))
          for i, x in enumerate((b"NaN", b"1e400", b"[Infinity]", b'"1999-01-01"'))]
def strict68(b):  # the line as a client's JSON.parse reads it
    return json.loads(b, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
lines68 = [strict68(mcp.wire(r)) for r in meta68[:3]]
bad68 = {"jsonrpc": "2.0", "id": 7, "result": {"x": float("nan")}}
ok("audit 68 · a NaN, 1e400 or [Infinity] _meta protocolVersion gets -32022 without echoing it; a string one is still echoed; "
   "wire() writes a reply holding NaN as an internal error with its id, a batch reply by reply, and others as json.dumps does",
   all(r["error"]["code"] == -32022 and r["error"]["data"] == {"supported": mcp.VERSIONS} for r in lines68)
   and meta68[3]["error"]["data"]["requested"] == "1999-01-01" and all(map(wire, meta68))
   and strict68(mcp.wire(bad68)) == mcp.failure(7, -32603, "Internal error: the reply holds NaN, Infinity or a number out of range")
   and strict68(mcp.wire([bad68, meta68[3]])) == [mcp.failure(7, -32603, "Internal error: the reply holds NaN, Infinity or a number out of range"), meta68[3]]
   and mcp.wire(meta68[3]) == json.dumps(meta68[3]).encode() + b"\n", (meta68,))
# audit 83 finding 29: falsy non-object params and arguments ([], 0, false, "") must return -32602 Invalid params, not coerce to {}
keep29 = mcp.MODEL
d29 = Path(tempfile.mkdtemp())
shutil.copy(ROOT / "tests" / "fixtures" / "mcp-class.json", d29 / "model.json")
mcp.MODEL = d29 / "model.json"
bad_p29 = [mcp.answer(json.dumps({"jsonrpc": "2.0", "id": i + 1, "method": m, "params": v}).encode())
           for i, (m, v) in enumerate([("ping", []), ("ping", 0), ("ping", False), ("ping", ""), ("ping", [1]),
                                       ("tools/list", []), ("tools/list", False)])]
bad_a29 = [mcp.answer(json.dumps({"jsonrpc": "2.0", "id": i + 1, "method": "tools/call",
                                  "params": {"name": name, "arguments": v}}).encode())
           for i, (name, v) in enumerate([("list_views", []), ("list_views", 0), ("list_views", False),
                                          ("list_views", ""), ("list_views", [1]), ("describe_view", [])])]
unk29 = mcp.answer(json.dumps({"jsonrpc": "2.0", "id": 9, "method": "tools/call", "params": {"name": "no_such_tool", "arguments": []}}).encode())
ok29 = [mcp.answer(json.dumps(msg).encode()) for msg in (
    {"jsonrpc": "2.0", "id": 10, "method": "ping"},
    {"jsonrpc": "2.0", "id": 11, "method": "ping", "params": None},
    {"jsonrpc": "2.0", "id": 12, "method": "tools/call", "params": {"name": "list_views"}},
    {"jsonrpc": "2.0", "id": 13, "method": "tools/call", "params": {"name": "list_views", "arguments": None}},
)]
mcp.MODEL = keep29
shutil.rmtree(d29, ignore_errors=True)
ok("audit 83 [29] · falsy non-object params and arguments ([], 0, false, '') return -32602 Invalid params while omitted or null default to {}",
   all(r.get("error") == {"code": -32602, "message": "Invalid params: params is an object"} for r in bad_p29)
   and all(r.get("error") == {"code": -32602, "message": "Invalid params: arguments is an object"} for r in bad_a29)
   and unk29.get("error") == {"code": -32602, "message": "Unknown tool: no_such_tool"}
   and all("result" in r and "error" not in r for r in ok29),
   (bad_p29, bad_a29, unk29, ok29))
# audit 95 [18]: reply(), tool_calls(), and wire() reject boolean, object, and array JSON-RPC request IDs with
# -32600 Invalid Request and id null, never executing the method or echoing the invalid id
keep95_18 = mcp.MODEL
d95_18 = Path(tempfile.mkdtemp())
shutil.copy(ROOT / "tests" / "fixtures" / "mcp-class.json", d95_18 / "model.json")
mcp.MODEL = d95_18 / "model.json"
bad_id95 = [
    b'{"jsonrpc":"2.0","id":true,"method":"ping"}',
    b'{"jsonrpc":"2.0","id":false,"method":"ping"}',
    b'{"jsonrpc":"2.0","id":{},"method":"ping"}',
    b'{"jsonrpc":"2.0","id":[],"method":"ping"}',
    b'{"jsonrpc":"2.0","id":true,"method":"tools/list"}',
    b'{"jsonrpc":"2.0","id":false,"method":"tools/call","params":{"name":"list_views","arguments":{}}}',
    b'{"jsonrpc":"1.0","id":{"bad":1},"method":"ping"}',
    b'{"jsonrpc":"2.0","id":{"bad":1}}',
]
bad_ans95 = [mcp.answer(raw) for raw in bad_id95]
bad_tc95 = [mcp.tool_calls(raw) for raw in bad_id95]
ok_id95 = [
    (b'{"jsonrpc":"2.0","id":1,"method":"ping"}', 1),
    (b'{"jsonrpc":"2.0","id":0,"method":"ping"}', 0),
    (b'{"jsonrpc":"2.0","id":-5,"method":"ping"}', -5),
    (b'{"jsonrpc":"2.0","id":1.5,"method":"ping"}', 1.5),
    (b'{"jsonrpc":"2.0","id":"req-1","method":"ping"}', "req-1"),
    (b'{"jsonrpc":"2.0","id":"","method":"ping"}', ""),
    (b'{"jsonrpc":"2.0","id":null,"method":"ping"}', None),
]
ok_ans95 = [(mcp.answer(raw), want_id) for raw, want_id in ok_id95]
batch95 = mcp.answer(b'[{"jsonrpc":"2.0","id":true,"method":"ping"},{"jsonrpc":"2.0","id":1,"method":"ping"}]')
mixed_tc95 = mcp.tool_calls(b'[{"jsonrpc":"2.0","id":true,"method":"tools/call","params":{"name":"list_views"}},{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_views"}}]')
wire_bad95 = json.loads(mcp.wire({"jsonrpc": "2.0", "id": True, "result": {"x": float("nan")}}))
srv_proc95 = subprocess.Popen(
    [sys.executable, str(ROOT / "umlimator.py"), "mcp", str(d95_18 / "model.json"), "--port", "0"],
    stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
)
try:
    srv_reqs95 = [
        {"jsonrpc": "2.0", "id": True, "method": "ping"},
        {"jsonrpc": "2.0", "id": False, "method": "tools/call", "params": {"name": "list_views", "arguments": {}}},
        {"jsonrpc": "2.0", "id": {"bad": 1}, "method": "tools/call", "params": {"name": "list_views", "arguments": {}}},
        {"jsonrpc": "2.0", "id": [1, 2], "method": "tools/call", "params": {"name": "list_views", "arguments": {}}},
        {"jsonrpc": "2.0", "id": "ok-1", "method": "tools/call", "params": {"name": "list_views", "arguments": {}}},
        {"jsonrpc": "2.0", "id": None, "method": "tools/call", "params": {"name": "list_views", "arguments": {}}},
    ]
    srv_out95, _ = srv_proc95.communicate("".join(json.dumps(r) + "\n" for r in srv_reqs95), timeout=30)
    srv_res95 = [json.loads(line) for line in srv_out95.splitlines()]
finally:
    if srv_proc95.poll() is None:
        srv_proc95.kill()
mcp.MODEL = keep95_18
shutil.rmtree(d95_18, ignore_errors=True)
want_invalid95 = mcp.failure(None, -32600, "Invalid Request")
ok("audit 95 [18] · reply(), tool_calls(), wire(), and serve() reject boolean, object, and array JSON-RPC request IDs with -32600 and id null while keeping valid IDs",
   all(r == want_invalid95 for r in bad_ans95)
   and all(tc is None for tc in bad_tc95)
   and all(r.get("id") == want_id and "result" in r and "error" not in r for r, want_id in ok_ans95)
   and isinstance(batch95, list) and len(batch95) == 2 and batch95[0] == want_invalid95 and batch95[1].get("id") == 1 and "result" in batch95[1]
   and mixed_tc95 == ["1"]
   and wire_bad95.get("id") is None and wire_bad95.get("error", {}).get("code") == -32603
   and len(srv_res95) == 6
   and all(r == want_invalid95 for r in srv_res95[:4])
   and srv_res95[4].get("id") == "ok-1" and "result" in srv_res95[4]
   and srv_res95[5].get("id") is None and "result" in srv_res95[5],
   (bad_ans95, bad_tc95, ok_ans95, batch95, mixed_tc95, wire_bad95, srv_res95))
# audit 48: cards that no one view shows (a->b on v1, b->c on v2) are refused as that, not blamed on a line missing from the
# first view, where c is not even drawn (the tour check fell back to a view when none showed them all)
with tempfile.TemporaryDirectory() as d48:
    keep48 = (mcp.MODEL, mcp.page)
    mcp.MODEL = Path(d48) / "split.json"
    mcp.MODEL.write_text(json.dumps({"schemaVersion": 2, "nodes": [{"id": x, "label": x} for x in "abc"],
                                     "edges": [{"id": "ab", "from": "a", "to": "b"}, {"id": "bc", "from": "b", "to": "c"}],
                                     "views": [{"id": "v1", "nodeIds": ["a", "b"]}, {"id": "v2", "nodeIds": ["b", "c"]}]}), encoding="utf-8")
    mcp.page = lambda: ("v", None)
    said48 = []
    for cards in (["a", "b", "c"], ["a", "c"]):
        try:
            said48.append(mcp.call("tour", {"cards": cards}))
        except mcp.Fail as e:
            said48.append(str(e))
    mcp.MODEL, mcp.page = keep48
ok("audit 48 · tour on cards split over two views says no view shows them all, and blames no line on a view",
   all(x == "no view shows all these cards; describe_view lists a view's cards" for x in said48), said48)
# story_from_flow (layout-flow note, section 10): a story told from a view's main flow, returned and never written: one step
# per main card, a tour of each two the view draws a line between, validate() finds nothing in it, and the model file's
# bytes are as they were; a view with no main flow, or no view, is the tool's error
keep_sf = (mcp.MODEL, mcp.page)
with tempfile.TemporaryDirectory() as dsf:
    mcp.MODEL = Path(dsf) / "f12.json"
    mcp.MODEL.write_bytes((ROOT / "bench" / "models" / "f12.json").read_bytes())
    before_sf = mcp.MODEL.read_bytes()
    told_sf = mcp.call("story_from_flow", {"view": "order"})
    titled_sf = mcp.call("story_from_flow", {"view": "orders-dfd", "id": "dfd", "title": "Orders", "chapters": False})
    f12_sf = json.loads(before_sf)
    probs_sf = mcp.node("validate", dict(f12_sf, stories=[{k: x for k, x in told_sf.items() if k != "chapters"},
                                                          *({k: x for k, x in c.items() if k != "at"} for c in told_sf["chapters"])]))
    unchanged_sf = mcp.MODEL.read_bytes() == before_sf
    errs_sf = []
    for a in ({"view": "nope"}, {"view": "lonely"}):
        if a["view"] == "lonely":
            mcp.MODEL.write_text(json.dumps({"nodes": [{"id": "a"}, {"id": "b"}], "edges": [], "views": [{"id": "lonely", "nodeIds": ["a", "b"]}]}), encoding="utf-8")
        try:
            errs_sf.append(mcp.call("story_from_flow", a))
        except mcp.Fail as e:
            errs_sf.append(str(e))
mcp.MODEL, mcp.page = keep_sf
mains_sf = ["o-web", "o-api", "o-cart", "o-pay", "o-ship", "o-mail"]
ok("story_from_flow returns the main flow's story without writing the model: a step per main card, each tour two cards in turn, validate() clean",
   "story_from_flow" in mcp.TOOL and told_sf["id"] == "flow-order" and [x.get("select") for x in told_sf["steps"]] == mains_sf
   and [x.get("tour") for x in told_sf["steps"][1:]] == [list(p) for p in zip(mains_sf, mains_sf[1:])]
   and told_sf["steps"][3]["caption"] == "4. Charges: Cart charges Payments." and "reads Orders" in told_sf["steps"][4]["caption"]
   and [c["at"] for c in told_sf["chapters"]] == [3, 3] and not [p for p in probs_sf if p["path"].startswith("stories")] and unchanged_sf,
   (told_sf, probs_sf, unchanged_sf))
ok("story_from_flow takes an id, a title and chapters: false; on a typed view its lines as drawn",
   titled_sf["id"] == "dfd" and titled_sf["title"] == "Orders" and titled_sf["chapters"] == [] and len(titled_sf["steps"]) == 4, titled_sf)
ok("story_from_flow on no view, or on a view with no main flow, is the tool's error, said",
   errs_sf[0].startswith("no view 'nope'") and "has no main flow" in errs_sf[1], errs_sf)
# play_story plays a story given as it is (story_from_flow's), not only the model's by id (product item 4): it is folded into
# what the pages are shown and never written; one whose steps name what the model's views lack, or that is no story, or a
# call with both id and story or neither, is the tool's error; a later version that drops its view drops it from `want`
keep_ps = (mcp.MODEL, mcp.page, dict(mcp.want))
with tempfile.TemporaryDirectory() as dps:
    mcp.MODEL = Path(dps) / "f12.json"
    mcp.MODEL.write_bytes((ROOT / "bench" / "models" / "f12.json").read_bytes())
    mcp.page = lambda: ("v", None)
    before_ps = mcp.MODEL.read_bytes()
    given_ps = mcp.call("story_from_flow", {"view": "order", "audience": "business"})
    said_ps = mcp.call("play_story", {"story": given_ps})
    asked_ps = mcp.want["story"] and mcp.want["story"]["story"]
    named_ps = json.loads(mcp.page_state())["asked"]["story"]
    errs_ps = []
    for a in ({"story": {"id": "x", "steps": [{"view": "nope"}]}}, {"story": {"id": "x", "steps": [{"view": "order", "select": "ghost"}]}},
              {"story": {"steps": []}}, {"story": given_ps, "id": "x"}, {}):
        try:
            errs_ps.append(mcp.call("play_story", a))
        except mcp.Fail as e:
            errs_ps.append(str(e))
    unchanged_ps = mcp.MODEL.read_bytes() == before_ps
    f12_ps = json.loads(before_ps); f12_ps["views"] = [v for v in f12_ps["views"] if v["id"] != "order"]
    with mcp.lock:
        mcp.refit(f12_ps)
    dropped_ps = mcp.want["story"]
mcp.MODEL, mcp.page = keep_ps[0], keep_ps[1]; mcp.want.clear(); mcp.want.update(keep_ps[2])
ok("play_story takes a story as it is (story_from_flow's, with an audience): folded into what pages are shown, named as given, never written",
   given_ps.get("audience") == "business" and "reads Orders" not in json.dumps(given_ps["steps"]) and asked_ps == given_ps
   and named_ps == {"id": "flow-order", "given": True, "steps": 6} and unchanged_ps and said_ps.startswith("No page"), (said_ps, named_ps, unchanged_ps))
ok("…a story naming a view or card the model lacks, no story, or id and story both or neither, is the tool's error; a version without its view drops it",
   errs_ps[0].startswith("story: story.steps[0].view:") and errs_ps[1].startswith("story: story.steps[0].select:") and errs_ps[2].startswith("story is a story")
   and all(x.startswith("play_story: give id") for x in errs_ps[3:]) and dropped_ps is None, errs_ps)
# story_from_diff (product item 4): a story of what changed on a view from another model file to this one, returned and never
# written, which play_story plays on the page of the model as it is now; a view that shows no change is the tool's error
keep_sd = (mcp.MODEL, mcp.page, dict(mcp.want))
with tempfile.TemporaryDirectory() as dsd:
    base_sd = json.loads((ROOT / "bench" / "models" / "f12.json").read_text(encoding="utf-8"))
    head_sd = json.loads(json.dumps(base_sd)); head_sd["nodes"].append({"id": "o-fraud", "label": "Fraud check"})
    next(v for v in head_sd["views"] if v["id"] == "order")["nodeIds"].append("o-fraud")
    head_sd["edges"].append({"id": "o-fr", "from": "o-cart", "to": "o-fraud", "label": "asks"})
    (Path(dsd) / "base.json").write_text(json.dumps(base_sd), encoding="utf-8")
    mcp.MODEL = Path(dsd) / "head.json"; mcp.MODEL.write_text(json.dumps(head_sd), encoding="utf-8")
    mcp.page = lambda: ("v", None)
    before_sd = mcp.MODEL.read_bytes()
    told_sd = mcp.call("story_from_diff", {"other_model_path": "base.json", "view": "order"})
    played_sd = mcp.call("play_story", {"story": told_sd})
    try:
        none_sd = mcp.call("story_from_diff", {"other_model_path": "head.json", "view": "order"})
    except mcp.Fail as e:
        none_sd = str(e)
    unchanged_sd = mcp.MODEL.read_bytes() == before_sd
mcp.MODEL, mcp.page = keep_sd[0], keep_sd[1]; mcp.want.clear(); mcp.want.update(keep_sd[2])
ok("story_from_diff returns a story of the view's change, not written, which play_story plays; a view that shows no change is said",
   "story_from_diff" in mcp.TOOL and told_sd["id"] == "diff-order" and [x["caption"] for x in told_sd["steps"]] == ["1. Added: Cart asks Fraud check.", "2. Added: Fraud check."]
   and played_sd.startswith("No page") and "shows no change" in none_sd and unchanged_sd, (told_sd, played_sd, none_sd))
# audit 51: a tour with no view took the first view that shows its cards (containers, where shopper and bookshop share no
# line) and refused it, though the context view draws the route shopper -> bookshop -> payments: it rides the first that does
keep51 = (mcp.MODEL, mcp.page, dict(mcp.want))
mcp.MODEL, mcp.page = ROOT / "examples" / "types" / "c4.json", (lambda: ("v", None))
rode51 = []
for current in (None, "containers"):
    mcp.want.update(view=current, highlight=None, tour=None, story=None)
    try:
        mcp.call("tour", {"cards": ["shopper", "bookshop", "payments"]}); rode51.append(mcp.want["view"])
    except mcp.Fail as e:
        rode51.append(str(e))
try:
    mcp.call("tour", {"cards": ["shopper", "payments"]}); none51 = None
except mcp.Fail as e:
    none51 = str(e)
mcp.MODEL, mcp.page = keep51[:2]
mcp.want.clear(); mcp.want.update(keep51[2])
ok("audit 51 · tour with no view rides the first view that shows its cards and draws a line between each and the next; none that does is said, naming each",
   rode51 == ["context", "context"] and none51 and none51.startswith("no view that shows these cards draws a line between each and the next")
   and "on view 'context' no line joins 'shopper' and 'payments'" in none51 and "on view 'containers'" in none51, (rode51, none51))
# audit 52: the tour check took reach()'s lines, so a card the view draws as a box (a package holding cards) passed, though
# the page's tour() rides only cards the laid-out view draws, and threw "no line joins these cards"; [a, a] passed with no
# self-line, as reach() lists the card itself. And the description named the first view, where the view shown now wins
keep52 = (mcp.MODEL, mcp.page, dict(mcp.want))
mcp.page = lambda: ("v", None)
said52 = []
with tempfile.TemporaryDirectory() as d52:
    # two packages that hold classes, drawn as geo.families boxes on a package view, and a line between them: tour rides
    # between drawn cards/boxes joined by a line; a box-to-child pair with no line and a self-pair with no self-line fail
    pk = {"schemaVersion": 2, "nodes": [{"id": "catalog", "type": "uml.Package", "label": "catalog"}, {"id": "book", "type": "uml.Class", "label": "Book", "parent": "catalog"},
                                        {"id": "shared", "type": "uml.Package", "label": "shared"}, {"id": "money", "type": "uml.DataType", "label": "Money", "parent": "shared"}],
          "edges": [{"id": "imports", "type": "uml.PackageImport", "from": "catalog", "to": "shared"}],
          "views": [{"id": "packages", "diagram": "uml.package", "nodeIds": ["catalog", "book", "shared", "money"]},
                    {"id": "packages-2", "diagram": "uml.package", "nodeIds": ["catalog", "book", "shared", "money"]}]}
    for model, cards, kw in ((pk, ["catalog", "shared"], {"view": "packages"}), (pk, ["catalog", "shared"], {}), (pk, ["catalog", "book"], {"view": "packages"}),
                             ({"nodes": [{"id": "a"}, {"id": "b"}], "edges": [{"id": "ab", "from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}, ["a", "a"], {})):
        (Path(d52) / "m.json").write_text(json.dumps(model), encoding="utf-8")
        mcp.MODEL = Path(d52) / "m.json"
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        try:
            mcp.call("tour", {"cards": cards, **kw}); said52.append(("OK", mcp.want["view"]))
        except mcp.Fail as e:
            said52.append(("FAIL", str(e)))
mcp.MODEL, mcp.page = keep52[:2]
mcp.want.clear(); mcp.want.update(keep52[2])
desc52 = mcp.TOOL["tour"]["description"]
ok("audit 52 · tour rides lines joining cards or geo.families boxes, refuses unjoined pairs and a card following itself, and names the view shown now first",
   said52[0] == ("OK", "packages")
   and said52[1] == ("OK", "packages")
   and said52[2] == ("FAIL", "no line joins 'catalog' and 'book' on view 'packages', so a tour cannot ride from one to the other; paths() gives a route of lines between two cards")
   and said52[3] == ("FAIL", "'a' follows itself, and no line on view 'v' joins it to itself; paths() gives a route of lines between two cards")
   and "the view shown now if it draws the stops and those lines, else the first view that does" in desc52, (said52, desc52))
# audit 53: a tour or highlight with no view took the view asked for last (none on a fresh server) as the view shown now, so
# it rode the first view and the page jumped off the root view it opens on, or off the view the reader moved to
keep53 = (mcp.MODEL, mcp.page, dict(mcp.want), dict(mcp.pages), mcp.view_n)
mcp.page = lambda: ("v", None)
rode53 = []
with tempfile.TemporaryDirectory() as d53:
    mcp.MODEL = Path(d53) / "two.json"
    mcp.MODEL.write_text(json.dumps({"root": "second", "nodes": [{"id": x, "label": x} for x in "xyz"], "edges": [{"id": "e", "from": "x", "to": "y"}],
                                     "views": [{"id": "first", "parent": "second", "nodeIds": ["x", "y"]}, {"id": "second", "nodeIds": ["x", "y", "z"]}]}), encoding="utf-8")
    def ride53(tool, args):
        mcp.call(tool, args); rode53.append(mcp.want["view"])
    mcp.want.update(view=None, highlight=None, tour=None, story=None); mcp.pages.clear()
    ride53("tour", {"cards": ["x", "y"]})                                    # no page yet: the root view, where a page opens
    mcp.call("show_view", {"view": "first"})
    mcp.report("p53", {"state": {"view": "second"}, "ack": "an older command"})  # a page that has not shown show_view yet
    ride53("tour", {"cards": ["x", "y"]})
    mcp.call("show_view", {"view": "first"})
    mcp.report("p53", {"state": {"view": "first"}, "ack": mcp.latest})          # shown, then the reader moves to second
    mcp.report("p53", {"state": {"view": "second"}})
    ride53("tour", {"cards": ["x", "y"]})
    ride53("highlight", {"refs": ["x"]})
mcp.MODEL, mcp.page, mcp.view_n = keep53[0], keep53[1], keep53[4]
mcp.want.clear(); mcp.want.update(keep53[2]); mcp.pages.clear(); mcp.pages.update(keep53[3])
ok("audit 53 · tour and highlight with no view stay on the view shown now: the root view on a fresh server, the view a page reports once it has shown the last one asked for",
   rode53 == ["second", "first", "second", "second"], rode53)
# view_for (audit 11): a line with no id, a box, a chip lands on the view that shows it, never on the first view (every card dimmed)
m = {"nodes": [{"id": x} for x in "abcd"], "edges": [{"from": "c", "to": "d"}], "views": [{"id": "ctx", "nodeIds": ["a", "b"]},
     {"id": "inner", "nodeIds": ["c", "d"], "containers": [{"id": "box", "nodeIds": ["c", "d"]}]}]}
at = [mcp.view_for(m, mcp.refs(m, [r]), None) for r in ("c->d#0", {"type": "container", "id": "box"}, {"type": "chip", "node": "c", "value": "x"})]
ok("audit 11 · view_for: a line with no id, a box and a chip each land on the view that shows them", at == ["inner"] * 3, at)
# view_for (audit 12): a line to a box and a nested port's Ref land on map 'inner', while member-end lines route only to typed views drawing them (audit 88 [24])
m = {"nodes": [{"id": "a"}, {"id": "c", "members": [{"id": "c.p", "members": [{"id": "c.p.q"}]}, {"id": "c.part"}]},
               {"id": "d", "members": [{"id": "d.p"}]}, {"id": "t", "members": [{"id": "t.r"}]}],
     "edges": [{"id": "e1", "from": "c.p", "to": "d"}, {"id": "e2", "from": "box", "to": "d"},
               {"id": "e3", "from": "t.r", "to": "d.p", "props": {"ends": {"from": {"part": "c.part"}}}}],
     "views": [{"id": "ctx", "nodeIds": ["a", "d"]}, {"id": "inner", "nodeIds": ["c", "d"], "containers": [{"id": "box", "nodeIds": ["c"]}]}]}
m_typed12 = {
    "schemaVersion": 2,
    "nodes": [
        {"id": "a", "type": "uml.Component", "label": "A"},
        {"id": "c", "type": "uml.Component", "label": "C",
         "members": [{"id": "c.p", "type": "uml.Port", "label": "P"},
                     {"id": "c.part", "type": "uml.Property", "label": "part", "props": {"valueType": "t"}},
                     {"id": "c.dpart", "type": "uml.Property", "label": "dpart", "props": {"valueType": "d"}}]},
        {"id": "d", "type": "uml.Class", "label": "D", "members": [{"id": "d.p", "type": "uml.Port", "label": "P"}]},
        {"id": "t", "type": "uml.Class", "label": "T", "members": [{"id": "t.r", "type": "uml.Port", "label": "R"}]},
    ],
    "edges": [
        {"id": "e1", "type": "uml.Dependency", "from": "c.p", "to": "d"},
        {"id": "e3", "type": "uml.Connector", "from": "t.r", "to": "d.p", "props": {"ends": {"from": {"part": "c.part"}, "to": {"part": "c.dpart"}}}},
    ],
    "views": [
        {"id": "ctx", "diagram": "map", "nodeIds": ["a", "d"]},
        {"id": "comp", "diagram": "uml.component", "nodeIds": ["c", "d"]},
        {"id": "cs", "diagram": "uml.composite-structure", "subject": "c", "nodeIds": ["c", "d", "t"]},
    ],
}
at = [mcp.view_for(m, mcp.refs(m, [r]), "ctx") for r in ("e1", "e2", "e3", {"type": "node", "id": "c.p.q"})]
at_typed = [mcp.view_for(m_typed12, mcp.refs(m_typed12, [r]), "ctx") for r in ("e1", "e3")]
ok("audit 12 · view_for: a box line and nested port Ref land on map 'inner', while member-end lines route only to typed views drawing them (not map views)",
   at == [None, "inner", None, "inner"] and at_typed == ["comp", "cs"], (at, at_typed))


# ---- the edit tools: each the page's own gesture, written as one undo step, in process here
# (the page reloading with a change, and the same change made on the page, are below with Chrome)
keep_ed = (mcp.MODEL, mcp.page, mcp.URL)
mcp.page, mcp.URL = (lambda: ("v", None)), "http://127.0.0.1:1"
ed_dir = Path(tempfile.mkdtemp())


def edit_on(name, src):
    """A copy of src as the server's model, with no undo history: its path."""
    mcp.MODEL = ed_dir / name
    mcp.MODEL.write_bytes(Path(src).read_bytes())
    mcp.history_file().unlink(missing_ok=True)
    return mcp.MODEL


def ed(name, **a):
    """An edit tool's answer, or its refusal as the text the assistant reads (FAIL: ...)."""
    try:
        return mcp.call(name, a)
    except mcp.Fail as e:
        return "FAIL " + str(e)


def model_now():
    return json.loads(mcp.MODEL.read_text(encoding="utf-8"))


def by_id(m, i):
    return next((x for x in [*m.get("nodes", []), *m.get("edges", [])] if x.get("id") == i), None)


CLASS = ROOT / "tests" / "fixtures" / "mcp-class.json"  # copies of the showcase models, pinned here
edit_on("class.json", CLASS)
first = CLASS.read_text(encoding="utf-8")
dry = ed("add_card", view="sales", label="Invoice", dry_run=True)
ok("edit · add_card with dry_run answers with the page's commands (its N: id class1 of the view's first kind) and diff()'s words, and writes nothing",
   dry.get("commands") == [{"op": "add", "element": {"id": "class1", "type": "uml.Class", "label": "Invoice"}, "view": "sales"}] and dry.get("summary") == ["adds Invoice"]
   and "written" not in dry and mcp.MODEL.read_text(encoding="utf-8") == first and not mcp.history_file().exists(), dry)
got = [ed("add_card", view="sales", label="Invoice", type="Interface", box="sales"),
       ed("connect", view="sales", **{"from": "customer", "to": "interface1"}, type="uml.Dependency", label="uses"),
       ed("rename", id="interface1", label="Billable"),
       ed("set_field", id="interface1", path="props.abstract", value=True),
       ed("set_field", view="sales", path="title", value="Sales"),
       ed("pin", view="sales", id="interface1", col=0, row=4)]
m1 = model_now()
ok("edit · add_card (a type by its palette name, into a box), connect, rename, set_field on an element and on a view, and pin each write the model file",
   all(g.get("written") is True for g in got) and by_id(m1, "interface1") == {"id": "interface1", "type": "uml.Interface", "label": "Billable", "parent": "sales", "props": {"abstract": True}}
   and by_id(m1, "dependency1") == {"id": "dependency1", "type": "uml.Dependency", "from": "customer", "to": "interface1", "label": "uses"}
   and m1["views"][0]["title"] == "Sales" and m1["views"][0]["layout"] == {"interface1": [0, 4]} and "dependency1" in m1["views"][0]["edges"]
   and got[0]["added"] == ["interface1"] and got[0]["commands"][1] == {"op": "reparent", "id": "interface1", "parent": "sales"}, [got, by_id(m1, "interface1")])
# the file is written as it was: a card renamed is one line changed, a card added one line in its list, every other line as it was
import difflib
diffs = [x for x in difflib.unified_diff(first.splitlines(), mcp.MODEL.read_text(encoding="utf-8").splitlines(), n=0, lineterm="") if x[:1] in "+-" and x[:3] not in ("+++", "---")]
# the card and the line, one line each in their lists (the items before them gain a comma); the view's title, lists and new layout
ok("edit · the model file keeps its own layout: what the change leaves alone is its text as it was, a card and a line one line each",
   len([x for x in diffs if x.startswith("-")]) == 6 and len([x for x in diffs if x.startswith("+")]) == 9
   and '+  { "id": "dependency1", "type": "uml.Dependency", "from": "customer", "to": "interface1", "label": "uses" }' in diffs, diffs)
got = [ed("pin", view="sales", id="interface1"), ed("move_to_box", view="sales", id="interface1", box=None),
       ed("remove", ids="customer", view="sales"), ed("remove", ids=["interface1"], from_model=True)]
m2 = model_now()
ok("edit · pin with no place (its pin off), move_to_box out of every box, remove from a view (hidden there) and from the model (its lines too)",
   all(g.get("written") is True for g in got) and by_id(m2, "interface1") is None and by_id(m2, "dependency1") is None
   and "customer" not in m2["views"][0]["nodeIds"] and by_id(m2, "customer") and "layout" not in m2["views"][0] or m2["views"][0].get("layout") == {}, got)
# the type's own rules, where the page asks them: a sequence's reply pairs with its call (props.replyTo, and its slot);
# BPMN refuses a message flow from a start event and a task moved out of its pool with its flows; a sequence keeps no pins
edit_on("seq.json", ROOT / "tests" / "fixtures" / "mcp-sequence.json")
call_ = ed("connect", view="checkout", **{"from": "shopper", "to": "storefront"}, type="Call", label="browse")
reply_ = ed("connect", view="checkout", **{"from": "storefront", "to": "shopper"}, type="Reply", label="page")
unnamed = ed("connect", view="checkout", **{"from": "shopper", "to": "storefront"}, type="uml.Message")
nopin = ed("pin", view="checkout", id="shopper", col=1, row=0)
edit_on("bpmn.json", ROOT / "tests" / "fixtures" / "mcp-bpmn.json")
flow = ed("connect", view="order-to-shipment", **{"from": "basket-ready", "to": "order-received"})
pool = ed("move_to_box", view="order-to-shipment", id="bp-take-payment", box="bp-shopper")
ok("edit · a typed view's hooks decide, as on the page: a reply pairs with its call; BPMN's rules on flows and pools refuse; a sequence keeps no pins; an ambiguous kind is asked by name",
   call_.get("written") and reply_.get("written") and reply_["commands"][0]["element"]["props"] == {"sort": "reply", "replyTo": call_["added"][0]}
   and "index" in call_["commands"][0] and unnamed.startswith("FAIL connect: view \"checkout\" (uml.sequence) draws 5 kinds of \"uml.Message\"; give type as one's name: \"Call\" (uml.Message)")
   and flow == "FAIL connect: A message flow cannot start at a start event; nothing written"
   and pool == "FAIL move_to_box: Move its sequence flows first: a sequence flow stays in its pool; nothing written"
   and nopin.startswith("FAIL pin: a uml.sequence view places its elements itself"), [call_, reply_, unnamed, flow, pool, nopin])
# audit 76: a move that would put a line inside its box, or break an assembly, is refused in the rule's words, as the page's
# Owner field and drop are: a device into the node it has a communication path to; a component into one its assembly joins
def own_model(name, nodes, edges, view):
    (ed_dir / name).write_text(json.dumps({"schemaVersion": 2, "nodes": nodes, "edges": edges, "views": [view]}), encoding="utf-8")
    return edit_on(name, ed_dir / name)
own_model("dep76.json", [{"id": "phone", "type": "uml.Device", "label": "Phone"}, {"id": "srv", "type": "uml.Node", "label": "Server"},
                         {"id": "app", "type": "uml.Artifact", "label": "app.jar", "parent": "srv"}, {"id": "rack", "type": "uml.Node", "label": "Rack"}],
          [{"id": "p1", "type": "uml.CommunicationPath", "from": "phone", "to": "srv", "label": "HTTPS"}],
          {"id": "d", "diagram": "uml.deployment", "nodeIds": ["phone", "srv", "app", "rack"]})
dep_in, dep_ok = ed("move_to_box", view="d", id="phone", box="srv"), ed("move_to_box", view="d", id="phone", box="rack")
own_model("comp76.json", [{"id": "web", "type": "uml.Component", "label": "Web", "members": [{"id": "web.out", "type": "uml.Port", "label": "out"}]},
                          {"id": "pay", "type": "uml.Component", "label": "Payments", "members": [{"id": "pay.in", "type": "uml.Port", "label": "in"}]},
                          {"id": "gw", "type": "uml.Component", "label": "Gateway", "parent": "pay"}],
          [{"id": "a1", "type": "uml.Connector", "from": "web.out", "to": "pay.in", "props": {"kind": "assembly"}}],
          {"id": "c", "diagram": "uml.component", "nodeIds": ["web", "pay", "gw"]})
comp_in = ed("move_to_box", view="c", id="web", box="pay")
ok("edit · move_to_box refuses a device into the node it has a communication path to, and a component into one its assembly joins (audit 76)",
   dep_in == "FAIL move_to_box: A communication path cannot join a node and what it holds; nothing written"
   and isinstance(dep_ok, dict) and dep_ok.get("written") is True
   and comp_in == "FAIL move_to_box: An assembly joins two components or their ports, neither inside the other; nothing written", [dep_in, dep_ok, comp_in])
own_model("c4o77.json", [{"id": "s1", "type": "c4.SoftwareSystem", "label": "Shop"}, {"id": "s2", "type": "c4.SoftwareSystem", "label": "Bank"},
                         {"id": "s3", "type": "c4.SoftwareSystem", "label": "Mail"}, {"id": "db", "type": "c4.Container", "label": "DB", "parent": "s1"}], [],
          {"id": "v", "diagram": "c4.container", "title": "Shop", "subject": "s1", "nodeIds": ["s1", "s2", "db"]})
c4_none, c4_level, c4_ok = ed("move_to_box", view="v", id="db", box=None), ed("move_to_box", view="v", id="db", box="s2"), ed("move_to_box", view="v", id="db", box="s3")
own_model("cls77.json", [{"id": "p", "type": "uml.Package", "label": "Shop"}, {"id": "a", "type": "uml.Class", "label": "Order"},
                         {"id": "b", "type": "uml.Class", "label": "Order", "parent": "p"}], [], {"id": "c", "diagram": "uml.class", "nodeIds": ["p", "a", "b"]})
cls_in = ed("move_to_box", view="c", id="a", box="p")
ok("edit · move_to_box refuses a container into no box or under a system the view lists that is not its subject, and a class into a package holding its name (audit 77)",
   c4_none == "FAIL move_to_box: A container is owned by a software system; nothing written"
   and c4_level == "FAIL move_to_box: An element is not listed with its owner unless that owner is the view's subject: DB would be listed with Bank in view \"Shop\"; nothing written"
   and isinstance(c4_ok, dict) and c4_ok.get("written") is True
   and cls_in == "FAIL move_to_box: Shop has a classifier named Order already; nothing written", [c4_none, c4_level, c4_ok, cls_in])
# audit 77: a state machine move that brings an error, or stops a transition being drawn, is refused in the rule's words, as the
# page's Owner field and drop are: an initial to the top, which has one; a state into a composite it has a transition to
own_model("sm77.json", [{"id": "i", "type": "uml.Pseudostate", "props": {"kind": "initial"}}, {"id": "a", "type": "uml.State", "label": "A"},
                        {"id": "c", "type": "uml.State", "label": "C"}, {"id": "ci", "type": "uml.Pseudostate", "parent": "c", "props": {"kind": "initial"}},
                        {"id": "c1", "type": "uml.State", "label": "C1", "parent": "c"}, {"id": "z", "type": "uml.State", "label": "Z"}],
          [{"id": "t0", "type": "uml.Transition", "from": "i", "to": "a"}, {"id": "t1", "type": "uml.Transition", "from": "a", "to": "c"},
           {"id": "t2", "type": "uml.Transition", "from": "ci", "to": "c1"}],
          {"id": "s", "diagram": "uml.state-machine", "nodeIds": ["i", "a", "c", "ci", "c1", "z"]})
sm_init, sm_inner, sm_ok = ed("move_to_box", view="s", id="ci", box=None), ed("move_to_box", view="s", id="a", box="c"), ed("move_to_box", view="s", id="z", box="c")
ok("edit · move_to_box refuses a state machine move that brings an error or a transition not drawn, in the rule's words (audit 77)",
   isinstance(sm_init, str) and sm_init.startswith("FAIL move_to_box: initial-one: the top has 2 initial pseudostates")
   and sm_inner == 'FAIL move_to_box: composite-inner: t1 joins "A" and "C", which one holds: it is not drawn; nothing written'
   and isinstance(sm_ok, dict) and sm_ok.get("written") is True, [sm_init, sm_inner, sm_ok])
# a map view: the commands a host would write (the edit demo page), boxes in the view's containers
edit_on("map.json", ROOT / "tests" / "fixtures" / "integration.json")
got = [ed("add_card", view="system", label="Billing", kind="backend", box="rides"), ed("connect", view="system", **{"from": "backend1", "to": "pricing"}, kind="sync", label="prices"),
       ed("rename", view="system", id="rides", label="Ride services"), ed("move_to_box", view="system", id="backend1", box="fleet-box")]
m3 = model_now()
sysv = next(v for v in m3["views"] if v["id"] == "system")
ok("edit · on a map view: add_card of a kind into a box, connect, rename a box, move_to_box between the view's boxes",
   all(g.get("written") for g in got) and by_id(m3, "backend1") == {"id": "backend1", "label": "Billing", "kind": "backend"} and "backend1" in sysv["nodeIds"]
   and by_id(m3, "line1") == {"id": "line1", "from": "backend1", "to": "pricing", "kind": "sync", "label": "prices"}
   and [c["label"] for c in sysv["containers"] if c["id"] == "rides"] == ["Ride services"]
   and [c["id"] for c in sysv["containers"] if "backend1" in c["nodeIds"]] == ["fleet-box"], got)
# refusals: each says why and writes nothing
edit_on("class.json", CLASS)
refused = [ed("add_card", view="nope", label="X"), ed("add_card", view="sales", label="X", kind="database"), ed("add_card", view="sales", label=" "),
           ed("connect", view="sales", **{"from": "customer", "to": "order"}), ed("connect", view="sales", **{"from": "customer", "to": "payments"}, type="Dependency"),
           ed("move_to_box", view="sales", id="customer", box="sales"), ed("remove", ids="customer"), ed("set_field", path="label", value="x"),
           ed("pin", view="sales", id="customer", col=1), ed("add_card", view="sales", label="X", id="order"),
           ed("apply", edits=[{"op": "set", "view": "sales", "path": "nodeIds", "value": ["customer", "ghost"]}]),
           ed("apply", edits=[{"tool": "rename", "id": "customer", "label": "Client"}, {"tool": "rename", "id": "ghost", "label": "G"}]),
           ed("apply", edits=[{"tool": "rename", "id": "customer", "label": "C", "dry_run": True}]), ed("apply", edits=[{"tool": "paths"}]), ed("apply", edits=[])]
ok("edit · refusals say why and write nothing: no such view; a map card's kind on a typed view; no label; a line kind not given; a box as a line's end; "
   "a box it is in already; remove with no view; set_field with no target; pin with a column alone; an id in use; a change that adds a validate() error; a step that fails, named",
   all(isinstance(r, str) and r.startswith("FAIL ") for r in refused) and mcp.MODEL.read_text(encoding="utf-8") == first and not mcp.history_file().exists()
   and "no view \"nope\"" in refused[0] and "kind is a map card's" in refused[1] and "a card needs a label" in refused[2] and "draws 5 kinds of line" in refused[3]
   and "is not drawn as a card on view \"sales\" but as a box that holds cards" in refused[4] and "is in \"sales\" already" in refused[5]
   and "from_model: true" in refused[6] and "give id (an element) or view" in refused[7] and "col (a whole number) and row" in refused[8] and "is used already" in refused[9]
   and refused[10].startswith("FAIL nothing written: the change adds 1 error validate() finds: views[0].nodeIds[1]") and "ghost" in refused[10]
   and refused[11].startswith("FAIL step 2 of 2: rename: \"ghost\" is not an element") and "a step has no dry_run" in refused[12]
   and "\"paths\" is not an edit tool" in refused[13] and "edits is empty" in refused[14], refused)
# preview: the whole change in words, on a copy; apply: the same, written as one step
steps = [{"tool": "add_card", "view": "sales", "label": "Invoice", "id": "invoice"}, {"tool": "connect", "view": "sales", "from": "invoice", "to": "order", "type": "Association"},
         {"op": "set", "id": "invoice", "path": "props.abstract", "value": True}]
pre = ed("preview", edits=steps)
unchanged = mcp.MODEL.read_text(encoding="utf-8") == first
app = ed("apply", edits=steps)
ok("edit · preview runs the steps on a copy (an edit tool's call and an apply() command), answers what apply then writes, as one change",
   unchanged and "written" not in pre and app.get("written") is True and pre["commands"] == app["commands"] and pre["summary"] == app["summary"]
   and pre["summary"] == ["adds Invoice, to Order"] and pre["added"] == ["invoice", "association1"] and len(mcp.history()["done"]) == 1, [pre, app])
# undo and redo: the file as it was, byte for byte; refused when another editor wrote it since; a new change ends redo
one = mcp.MODEL.read_text(encoding="utf-8")
ed("rename", id="invoice", label="Bill")
u1, u2 = ed("undo"), None
back1 = mcp.MODEL.read_text(encoding="utf-8") == one
u2 = ed("undo")
back0 = mcp.MODEL.read_text(encoding="utf-8") == first
u3 = ed("undo")
r1 = ed("redo")
fwd = mcp.MODEL.read_text(encoding="utf-8") == one
mcp.MODEL.write_text(mcp.MODEL.read_text(encoding="utf-8").replace('"Invoice"', '"Invoice (by hand)"'), encoding="utf-8")
r2, u4 = ed("redo"), ed("undo")
ed("rename", id="order", label="Purchase")
r3 = ed("redo")
ok("edit · undo puts the file back as it was, change by change, and redo writes it again; each refused when another editor wrote the file since; a new change ends redo",
   u1.get("undone") == ["renames Invoice to Bill"] and back1 and u2.get("undone") == ["adds Invoice, to Order"] and back0 and u3.startswith("FAIL nothing to undo")
   and r1.get("redone") == ["adds Invoice, to Order"] and fwd and r2.startswith("FAIL the model file changed since that change was taken back")
   and u4.startswith("FAIL the model file changed since that change was written") and r3.startswith("FAIL nothing to redo"), [u1, u2, u3, r1, r2, u4, r3])
# the history keeps each change's text before it and a hash after (not both texts), its last KEEP changes and no more than
# ROOM of text, the oldest dropped first; undo and redo still work on what it keeps
keep_h = (mcp.KEEP, mcp.ROOM)
edit_on("class.json", CLASS)
mcp.KEEP = 3
for name in ("A", "B", "C", "D"):
    ed("rename", id="order", label=name)
h4 = mcp.history()
mcp.KEEP, mcp.ROOM = 50, 1
ed("rename", id="order", label="E")
h5 = mcp.history()
undid = ed("undo")
mcp.KEEP, mcp.ROOM = keep_h
ok("edit · the undo history holds each change's text before it and a hash after, its last KEEP changes and no more than ROOM of text",
   [c["summary"] for c in h4["done"]] == [["renames A to B"], ["renames B to C"], ["renames C to D"]] and all(set(c) >= {"before", "after_sha"} and "after" not in c for c in h4["done"])
   and [c["summary"] for c in h5["done"]] == [["renames D to E"]] and undid.get("undone") == ["renames D to E"] and '"D"' in mcp.MODEL.read_text(encoding="utf-8"), (h4, h5, undid))
# the history sits next to the model, not as a .json a folder of models would take for one; no temporary file is left behind
ok("edit · the undo history is MODEL.json.undo next to the model; the writes leave no temporary file",
   mcp.history_file() == ed_dir / "class.json.undo" and mcp.history_file().is_file() and not [p for p in ed_dir.iterdir() if p.name.endswith(".tmp")], sorted(p.name for p in ed_dir.iterdir()))
# a write the server did not make, between the change and its write: nothing written over it
edit_on("class.json", CLASS)
out = mcp.change([{"tool": "rename", "id": "order", "label": "Purchase"}])
mcp.MODEL.write_text(first.replace('"Customer"', '"Client"'), encoding="utf-8")
try:
    mcp.commit(out); raced = None
except mcp.Fail as e:
    raced = str(e)
ok("edit · a change is not written over a file another editor wrote meanwhile", raced and raced.startswith("the model file changed while the change was made")
   and '"Client"' in mcp.MODEL.read_text(encoding="utf-8") and '"Purchase"' not in mcp.MODEL.read_text(encoding="utf-8"), raced)
# audit 72: an undo history holding a change that is not an object (or a text that is not a string), a hand-edited or
# half-merged file, refuses each edit tool before the model is written, in words that name the file; undo and redo too
bad_h = []
for hist in ({"done": [1], "undone": []}, {"done": [], "undone": ["x"]}, {"done": [{"before": 7, "after_sha": "", "summary": []}], "undone": []},
             {"done": [None, {"before": "{}"}], "undone": []}):
    edit_on("class.json", CLASS)
    mcp.history_file().write_text(json.dumps(hist), encoding="utf-8")
    said = [ed("rename", id="order", label="Purchase"), ed("undo"), ed("redo")]
    bad_h.append((said, mcp.MODEL.read_text(encoding="utf-8") == first, json.loads(mcp.history_file().read_text(encoding="utf-8")) == hist))
ok("edit · an undo history holding a change that is not an object, or a text that is not a string, refuses the change before anything is written, naming the file (audit 72)",
   all(all(isinstance(x, str) and x.startswith("FAIL the undo history class.json.undo cannot be read") and "nothing written" in x for x in said) and same and kept_as
       for said, same, kept_as in bad_h), bad_h)
# audit 65: a model file in UTF-8 with a BOM, UTF-16 or UTF-32 (a Windows editor, PowerShell 5.1) keeps its encoding and BOM
# through an edit, and undo() puts it back byte for byte, redo() writes the edit's bytes again
enc_got = {}
for name, data in (("utf-8", first.encode()), ("utf-8 BOM", b"\xef\xbb\xbf" + first.encode()), ("utf-8 BOM CRLF", b"\xef\xbb\xbf" + first.replace("\n", "\r\n").encode()),
                   ("utf-16 LE BOM", first.encode("utf-16")), ("utf-16 BE BOM", b"\xfe\xff" + first.encode("utf-16-be")), ("utf-16 LE", first.encode("utf-16-le")),
                   ("utf-16 BE", first.encode("utf-16-be")), ("utf-32 BOM", first.encode("utf-32")), ("utf-8 two BOMs", b"\xef\xbb\xbf" * 2 + first.encode())):
    edit_on("enc.json", CLASS).write_bytes(data)
    r = ed("rename", id="order", label="Purchase")
    mid = mcp.MODEL.read_bytes()
    u_, back = ed("undo"), mcp.MODEL.read_bytes()
    ed("redo")
    enc_got[name] = (isinstance(r, dict) and r.get("written") is True, mid[:2] == data[:2] and mid != data and mcp.model_text() != first and '"Purchase"' in mcp.model_text(),
                     isinstance(u_, dict) and back == data, mcp.MODEL.read_bytes() == mid)
ok("edit · a model in UTF-8 (a BOM too, CRLF), UTF-16 (LE or BE, a BOM or none) or UTF-32 is edited in its own encoding, undo() puts it back byte for byte and redo() writes the edit again (audit 65)",
   all(all(v) for v in enc_got.values()), enc_got)
# audit 65: set_field cannot write a view's edges that is no list: validate() says it is one, an error the change would add
edit_on("class.json", CLASS)
no_list = [ed("set_field", view="sales", path="edges", value=v) for v in ("x", 5, {})]
ok("edit · set_field refuses a view's edges that is no list, an error validate() finds, and writes nothing (audit 65)",
   all(isinstance(r, str) and r.startswith("FAIL nothing written") and "edges is a list" in r for r in no_list) and mcp.MODEL.read_text(encoding="utf-8") == first
   and not mcp.history_file().exists(), no_list)
# the model file's text kept: an untouched file's every byte; each test model, a card renamed, as JSON the model
import subprocess as sp
kept = sp.run(["node", "--input-type=module", "-e", f"""
import {{ written }} from {json.dumps((ROOT / "umlimator_edit.mjs").as_uri())}; import fs from 'node:fs';
const R = {json.dumps(str(ROOT) + "/")}, files = [...fs.readdirSync(R + 'tests').filter(f => f.endsWith('.json')).map(f => 'tests/' + f),
  ...fs.readdirSync(R + 'tests/fixtures').filter(f => f.endsWith('.json')).map(f => 'tests/fixtures/' + f)], bad = [];
for (const f of files) {{ const src = fs.readFileSync(R + f, 'utf8'), m = JSON.parse(src.replace(/^\\ufeff/, '')), m2 = structuredClone(m);
  if (written(src, m, m) !== src) bad.push(f + ': not kept');
  if (m2.nodes && m2.nodes[0]) m2.nodes[0].label = 'Renamed'; const t = written(src, m, m2);
  if (JSON.stringify(JSON.parse(t)) !== JSON.stringify(m2) || Math.abs(t.split('\\n').length - src.split('\\n').length) > 1) bad.push(f + ': rename'); }}
console.log(JSON.stringify({{ files: files.length, bad }}));"""], capture_output=True, text=True)
kept = json.loads(kept.stdout or "{}") if not kept.returncode else {"error": kept.stderr[-500:]}
ok("edit · every model of the tests (minimal, stress, fixtures, in their many layouts): untouched, its text is kept to the byte; a card renamed, its text is the new model, its lines as many",
   kept.get("files", 0) > 60 and kept.get("bad") == [], kept)
mcp.MODEL, mcp.page, mcp.URL = keep_ed


class Chrome:
    """Headless Chrome over --remote-debugging-pipe: open pages, evaluate in them, close them."""

    def __init__(self):
        self.prof = tempfile.mkdtemp()
        r_in, w_in = os.pipe()
        r_out, w_out = os.pipe()
        def fds():
            os.dup2(r_in, 3)
            os.dup2(w_out, 4)
        self.p = subprocess.Popen([u.chrome(), "--headless", "--disable-gpu", "--remote-debugging-pipe", f"--user-data-dir={self.prof}",
                                   "--no-first-run", "--no-default-browser-check", "--window-size=1440,900", "about:blank"],
                                  pass_fds=(3, 4, r_in, w_out), preexec_fn=fds, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.close(r_in)
        os.close(w_out)
        self.w, self.r, self.buf, self.n = os.fdopen(w_in, "wb", buffering=0), os.fdopen(r_out, "rb", buffering=0), b"", 0

    def call(self, method, params=None, sid=None):
        self.n += 1
        self.w.write(json.dumps({"id": self.n, "method": method, "params": params or {}, **({"sessionId": sid} if sid else {})}).encode() + b"\0")
        while True:
            while b"\0" not in self.buf:
                chunk = self.r.read(1 << 16)
                if not chunk:
                    raise RuntimeError("Chrome closed its pipe")
                self.buf += chunk
            raw, self.buf = self.buf.split(b"\0", 1)
            m = json.loads(raw)
            if m.get("id") == self.n:
                if "error" in m:
                    raise RuntimeError(m["error"])
                return m.get("result", {})

    def open(self, url):
        """A tab on url, with motion as a reader's who has not asked for less: the host's own setting (a Mac with Reduce
        motion on) would make every tour a path lit at rest, which the reduced-motion checks ask for themselves (#132)."""
        tid = self.call("Target.createTarget", {"url": url})["targetId"]
        sid = self.call("Target.attachToTarget", {"targetId": tid, "flatten": True})["sessionId"]
        self.motion(sid)
        return tid, sid

    def motion(self, sid, reduce=False):
        self.call("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce" if reduce else "no-preference"}]}, sid)

    def eval(self, sid, expr):
        r = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True}, sid)
        return r.get("result", {}).get("value")

    def close(self, tid):
        self.call("Target.closeTarget", {"targetId": tid})

    def quit(self):
        self.p.kill()
        self.p.wait()
        shutil.rmtree(self.prof, ignore_errors=True)


def until(cond, seconds=20):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        got = cond()
        if got:
            return got
        time.sleep(0.2)
    return cond()


work = Path(tempfile.mkdtemp())
model = work / "integration.json"
fixture = json.loads((ROOT / "tests" / "fixtures" / "integration.json").read_text(encoding="utf-8"))
model.write_text(json.dumps(fixture), encoding="utf-8")
srv = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(model), "--port", "0"], stdin=subprocess.PIPE,
                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
stop = threading.Timer(400, srv.kill); stop.daemon = True; stop.start()  # a server that stops answering fails here, not on CI's clock
n = [0]


def rpc(method, params=None):
    n[0] += 1
    srv.stdin.write(json.dumps({"jsonrpc": "2.0", "id": n[0], "method": method, "params": params or {}}) + "\n")
    srv.stdin.flush()
    return json.loads(srv.stdout.readline())


def tool(name, **a):
    r = rpc("tools/call", {"name": name, "arguments": a})
    return r["error"]["message"] if "error" in r else "".join(c["text"] for c in r["result"]["content"])


def state():
    """page_state(), with a page's report at pages[0] (or {} when there is none, or no such tool)."""
    try:
        s = json.loads(tool("page_state"))
    except ValueError:
        s = {}
    return {"model": {}, "asked": {}, **s, "pages": s.get("pages") or [{}]}


url = re.search(r"http://127\.0\.0\.1:\d+/\?k=\w+", rpc("initialize", {"protocolVersion": "2025-11-25", "capabilities": {},
                                                               "clientInfo": {"name": "tests/mcp.py", "version": "0"}})["result"]["instructions"]).group(0)
# m8ven.ai's quality report: no tool said whether it reads, writes or destroys; a directory (OpenAI's) refuses a tool without all four hints
HINTED = {"readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"}
listed = rpc("tools/list")["result"]["tools"]
hinted = {t["name"]: t.get("annotations") for t in listed}
ok("annotations · every tool says all four hints, each a boolean, and no other",
   len(listed) == 26 and all(isinstance(h, dict) and set(h) == HINTED and all(type(x) is bool for x in h.values()) for h in hinted.values()), hinted)
ok("annotations · a read (describe_view, preview) writes nothing; a page tool (show_view) changes the page, not the model; add_card adds, "
   "remove and apply can take away; none reaches past the model, its page and the files it is given",
   all(hinted[x]["readOnlyHint"] and not hinted[x]["destructiveHint"] for x in ("describe_view", "preview"))
   and not hinted["show_view"]["readOnlyHint"] and not hinted["show_view"]["destructiveHint"] and hinted["show_view"]["idempotentHint"]
   and not hinted["tour"]["idempotentHint"]
   and not hinted["add_card"]["readOnlyHint"] and not hinted["add_card"]["destructiveHint"] and not hinted["add_card"]["idempotentHint"]
   and not hinted["remove"]["readOnlyHint"] and hinted["remove"]["destructiveHint"]
   and hinted["apply"]["destructiveHint"] and not hinted["apply"]["idempotentHint"] and not hinted["undo"]["idempotentHint"]
   and not any(h["openWorldHint"] for h in hinted.values()), hinted)
LOOK = """(() => { const m = window.umlimatorMap, host = document.querySelector('#m-canvas .umlimator'),
  svg = host && host.shadowRoot && host.shadowRoot.querySelector('svg'), cards = svg ? [...svg.querySelectorAll('.node')] : [];
  return m && { view: m.view, lit: cards.filter(c => !c.getAttribute('opacity')).map(c => c.dataset.id).sort(), dimmed: cards.filter(c => c.getAttribute('opacity')).length,
    overlays: m.state.overlays, story: m.state.story, banner: (document.getElementById('mcp-banner') || {}).textContent || null }; })()"""
BOXES = "(() => { const host = document.querySelector('#m-canvas .umlimator'); return host ? host.shadowRoot.querySelectorAll('.family').length : -1; })()"
# audit 16: stories, or a story's steps, that are no list ended list_views and play_story in an internal error
said = []
for bad in ({"stories": 7}, {"stories": [{"id": "s", "steps": 3}]}):
    model.write_text(json.dumps(fixture | bad), encoding="utf-8")
    said += [tool("list_views"), tool("play_story", id="s")]
# audit 17: a null stories, or a story's null steps, is no stories (as validate() reads it), not a refused model
model.write_text(json.dumps(fixture | {"stories": None}), encoding="utf-8")
said17 = tool("list_views")
model.write_text(json.dumps(fixture | {"stories": [{"id": "s", "steps": None}]}), encoding="utf-8")
said17b = tool("list_views")
ok("list_views on a null stories or a null steps lists the views, no tool error (audit 17)",
   '"trips"' in said17 and "not a list" not in said17 + said17b and re.search(r'"steps":\s*0', said17b), [said17[:200], said17b[:300]])
# audit 18: a member id that is no string ended highlight and tour in an internal error (-32603); so did a tool name that is no string
mem = json.loads(json.dumps(fixture)); mem["nodes"][0]["members"] = [{"id": ["p"], "label": "p"}]
model.write_text(json.dumps(mem), encoding="utf-8")
said18 = [tool("highlight", refs=[fixture["nodes"][0]["id"]]), tool("tour", cards=[fixture["nodes"][0]["id"], fixture["nodes"][1]["id"]])]
named18 = [rpc("tools/call", {"name": x, "arguments": {}}).get("error", {}) for x in (["list_views"], {"a": 1})]
ok("highlight and tour on a model whose member id is no string name the field; a tool name that is no string is an unknown tool (-32602), no internal error (audit 18)",
   all("nodes[0].members[0].id is not a string" in x for x in said18) and [e.get("code") for e in named18] == [-32602, -32602]
   and all(e.get("message", "").startswith("Unknown tool") for e in named18), [said18, named18])
model.write_text(json.dumps(fixture), encoding="utf-8")
ok("list_views and play_story on stories, or steps, that are no list: the tool names the field, no internal error (audit 16)",
   all("stories is not a list" in x for x in said[:2]) and all("stories[0].steps is not a list" in x for x in said[2:]), said)
chrome = Chrome()
try:
    # the assistant builds a picture before any page is open: a view, then a highlight on it (no view named)
    said = tool("show_view", view="trips")
    ok("a page tool with no page open says so, with the URL", said.startswith("No page is connected") and url in said, said)
    tool("highlight", refs=["fare", "lifecycle"])
    tab, sid = chrome.open(url)
    got = until(lambda: (lambda s: s if s and s["view"] == "trips" and "mcp" in s["overlays"] else None)(chrome.eval(sid, LOOK)))
    ok("mcp-latest-command#1 · a page that opens late shows the view, then the highlight on it", got and got["lit"] == ["fare", "lifecycle"]
       and got["dimmed"] == 10, got)
    ps = until(lambda: (lambda s: s if (s["pages"][0].get("state") or {}).get("view") == "trips" else None)(state())) or state()
    ok("mcp-page-player#1 · page_state() reads what the page shows: its MapState, and that it shows the latest version",
       (ps["pages"][0].get("state") or {}).get("overlays") == ["mcp"] and ps["pages"][0].get("latest") and ps["asked"].get("view") == "trips", ps)

    # a page tool's answer comes once the page has shown it
    said = tool("highlight", refs=["payments"], view="system")
    got = chrome.eval(sid, LOOK)
    ok("mcp-sse-clients#1 · a tool says shown once the page did, and the page shows it", said.startswith(f"Shown on 1 page at {url}, on view system")
       and got["view"] == "system" and got["lit"] == ["payments"], (said, got))
    ok("…and page_state() names the command the page showed last", state()["pages"][0].get("command"), state())

    # the reader moves: the assistant's highlight is about its view, so it is off on another, and back on its own
    chrome.eval(sid, "window.umlimatorMap.setView('context')")
    away = until(lambda: (lambda s: s if s["view"] == "context" else None)(chrome.eval(sid, LOOK)))
    chrome.eval(sid, "window.umlimatorMap.setView('system')")
    back = until(lambda: (lambda s: s if s["view"] == "system" and "mcp" in s["overlays"] else None)(chrome.eval(sid, LOOK)))
    ok("rule 3 · the assistant's highlight is its own layer: off on another view (nothing dims), and back on its own",
       away and "mcp" not in away["overlays"] and away["dimmed"] == 0 and back and back["lit"] == ["payments"], (away, back))

    # the model stops rendering: the page keeps the last version that did, and the tools say why
    broken = dict(fixture, edges=[*fixture["edges"], {"id": "oops", "from": "fare", "to": "nobody"}])
    model.write_text(json.dumps(broken), encoding="utf-8")
    said = tool("show_view", view="trips")
    got = until(lambda: (lambda s: s if s and s["view"] == "trips" and s["banner"] else None)(chrome.eval(sid, LOOK)))
    ps = state()
    ok("mcp-page-render#1 · a model that no longer renders: the page keeps its map, says so, and the tool says why",
       said.startswith("The model no longer renders, so the page shows its last version that did:") and "nobody" in said and "Shown on 1 page" in said
       and got and "no longer renders" in got["banner"] and ps["model"].get("renders") is False and ps["pages"][0].get("latest"), (said, got, ps.get("model")))
    model.write_text(json.dumps(fixture)[:-40], encoding="utf-8")  # mid-edit: a version that is not JSON (audit 10)
    said, ps = tool("show_view", view="system"), state()
    got = until(lambda: (lambda s: s if s and s["view"] == "system" and "not JSON" in (s["banner"] or "") else None)(chrome.eval(sid, LOOK)))
    ok("mcp-page-render#2 · a version that is not JSON: page_state() says it does not render, and a page tool shows the last that did, with why",
       said.startswith("The model no longer renders, so the page shows its last version that did: it is not JSON") and got
       and ps["model"].get("renders") is False and "not JSON" in ps["model"].get("error", ""), (said, got, ps.get("model")))
    model.write_text(json.dumps(fixture), encoding="utf-8")
    said = tool("show_view", view="fleet")
    got = until(lambda: (lambda s: s if s and s["view"] == "fleet" and not s["banner"] else None)(chrome.eval(sid, LOOK)))
    ok("…and once it renders again, the page draws it", said.startswith("Shown on 1 page") and got, (said, got))

    # a command the page can't finish (a stuck move, as in a tab in the background) is answered with why, in time
    chrome.eval(sid, "window.umlimatorMap.setView = () => new Promise(() => {})")
    t = time.monotonic()
    said = tool("show_view", view="context")
    ok("mcp-page-player#2 · a command the page can't finish is answered with why, within the page's limit",
       "could not show it: it took more than 5 s here" in said and time.monotonic() - t < 7.5, said)
    chrome.close(tab)
    time.sleep(2.5)  # the server pings each page every 2 s: the closed one is gone by then
    said = tool("show_view", view="trips")
    ok("mcp-sse-clients#1 · a closed tab is not counted", said.startswith("No page is connected"), said)

    # a tour that has ended is not played again for a page that opens later
    tab, sid = chrome.open(url)
    until(lambda: chrome.eval(sid, "!!(window.umlimatorMap && window.umlimatorMap.view === 'trips')"))
    until(lambda: state()["pages"][0].get("state"))  # the page's event stream is connected
    # as C10's highlight (#252): ask again until the server counts the stream. A loaded runner's page may take longer than
    # the tool's 6 s to answer: then the test waits on the page itself, whose report that the tour ended (an ack of it) is
    # what takes the tour out
    said = until(lambda: (lambda r: None if r.startswith("No page is connected") else r)(tool("tour", cards=["rider-app", "trip-api", "lifecycle"]))) or "No page is connected"
    ended = until(lambda: "tour" in state()["asked"] and state()["asked"]["tour"] is None, 60)
    ok("mcp-latest-command#3 · a tour that ended is taken out of what a later page is shown",
       (said.startswith("Shown on 1 page") or said.startswith("Sent to 1 open page")) and ended, (said, state()["asked"]))

    # the assistant's tour has ended: its next command leaves a tour the reader started, here a story's step tour (#132)
    chrome.eval(sid, "window.umlimatorMap.play('ride', { step: 3 }) && true")  # the reader's own: a step on trips, with a tour
    rode = until(lambda: chrome.eval(sid, "window.umlimatorMap.state.tour"))
    said = tool("highlight", refs=["fare"], view="trips")
    ok("#132 · a command ends only the assistant's own tour: the next one leaves the tour of a story the reader started riding",
       rode and said.startswith("Shown on 1 page") and chrome.eval(sid, "window.umlimatorMap.state.tour"), (rode, said))
    chrome.eval(sid, "window.umlimatorMap.play(null), true")
    # …and under reduced motion, where a tour is a path lit at rest: a story's step takes the assistant's off and keeps its
    # own through the assistant's next command, and clear() takes the assistant's own off
    chrome.motion(sid, reduce=True)
    lit = "window.umlimatorMap.state.overlays.includes('tour')"
    tool("tour", cards=["rider-app", "trip-api", "lifecycle"])
    mine = chrome.eval(sid, lit)
    chrome.eval(sid, "window.umlimatorMap.play('ride', { step: 3 }) && true")
    theirs = until(lambda: chrome.eval(sid, "!!window.umlimatorMap.state.story && " + lit))
    tool("highlight", refs=["fare"], view="trips")
    kept = chrome.eval(sid, lit)
    chrome.eval(sid, "window.umlimatorMap.play(null), true")
    tool("tour", cards=["rider-app", "trip-api", "lifecycle"])
    tool("clear")
    cleared = not chrome.eval(sid, lit)
    chrome.motion(sid)
    ok("#132 · …under reduced motion too: the story's path lit at rest stays through the assistant's next command, and clear() takes the assistant's own off",
       mine and theirs and kept and cleared, (mine, theirs, kept, cleared))

    # clear() takes the assistant's story off, and leaves the reader's
    said = tool("play_story", id="ride")
    playing = until(lambda: (chrome.eval(sid, LOOK) or {}).get("story"))
    tool("clear")
    stopped = until(lambda: not (chrome.eval(sid, LOOK) or {}).get("story"))
    chrome.eval(sid, "window.umlimatorMap.play('ride') && true")  # the reader's own
    tool("clear")
    time.sleep(0.5)
    ok("mcp-page-player#3 · clear() stops the assistant's story and leaves a story the reader started",
       said.startswith("Shown on 1 page") and playing and stopped and (chrome.eval(sid, LOOK) or {}).get("story"), (said, playing, stopped))

    # a highlight's cards that a new version no longer has are dropped from what pages are shown
    tool("highlight", refs=["fare", "pricing"], view="trips")
    smaller = json.loads(json.dumps(fixture))
    gone = {e["id"] for e in smaller["edges"] if "pricing" in (e["from"], e["to"])}
    smaller["nodes"] = [x for x in smaller["nodes"] if x["id"] != "pricing"]
    smaller["edges"] = [e for e in smaller["edges"] if e["id"] not in gone]
    for v in smaller["views"]:
        v["nodeIds"] = [i for i in v["nodeIds"] if i != "pricing"]
        (v.get("layout") or {}).pop("pricing", None)
        for c in v.get("containers") or []:
            c["nodeIds"] = [i for i in c.get("nodeIds", []) if i != "pricing"]
        if "edges" in v:  # a view's own lines, and the model's it names
            v["edges"] = [e for e in v["edges"] if (e not in gone if isinstance(e, str) else "pricing" not in (e.get("from"), e.get("to")))]
    model.write_text(json.dumps(smaller), encoding="utf-8")
    ps = state()
    ok("mcp-latest-command#2 · a new version's page is never sent ids it no longer has", ps["model"].get("renders")
       and [r.get("id") for r in (ps["asked"].get("highlight") or {}).get("refs", [])] == ["fare"], ps["asked"])

    # the edit tools: a change written is drawn by the open page, which reloads with it; undo() takes it off the page again
    model.write_text(json.dumps(fixture), encoding="utf-8")
    tool("show_view", view="trips")
    HAS = "(id => { const h = document.querySelector('#m-canvas .umlimator'); return !!(h && h.shadowRoot && h.shadowRoot.querySelector(`.node[data-id=\"${id}\"]`)); })"
    added = json.loads(tool("add_card", view="trips", label="Billing", kind="backend"))
    shown_ed = until(lambda: chrome.eval(sid, HAS + "('backend1')"))
    undone = json.loads(tool("undo"))
    gone_ed = until(lambda: chrome.eval(sid, HAS + "('trip-api')") and not chrome.eval(sid, HAS + "('backend1')"))
    ok("edit · a change written reloads the open page, which draws it, and the tool says so; undo() takes it off the page again",
       added.get("written") and added.get("page") == f"The page at {url} reloaded with it." and shown_ed
       and undone.get("undone") == ["adds Billing"] and undone.get("page") == f"The page at {url} reloaded with it." and gone_ed, (added, undone, shown_ed, gone_ed))
    # audit 86 [19]: highlight(refs=[edge]) with omitted view switches away from a map view that omits that edge
    tool("show_view", view="overview")
    until(lambda: (chrome.eval(sid, LOOK) or {}).get("view") == "overview")
    hl86_said = tool("highlight", refs=["api-s1"])
    hl86_got = until(lambda: (lambda s: s if s and s["view"] == "api" and "mcp" in s["overlays"] else None)(chrome.eval(sid, LOOK)))
    hl86_edges = chrome.eval(sid, "(() => { const svg = document.querySelector('#m-canvas .umlimator')?.shadowRoot?.querySelector('svg'); "
                                  "const es = svg ? [...svg.querySelectorAll('.edge-g')] : []; "
                                  "return { total: es.length, lit: es.filter(e => !e.getAttribute('opacity')).length, dimmed: es.filter(e => e.getAttribute('opacity')).length }; })()")
    ok("audit 86 [19] · live highlight(refs=['api-s1']) switches from map view 'overview' (which omits api-s1) to 'api' and lights/dims edges",
       hl86_said.startswith(f"Shown on 1 page at {url}, on view api") and hl86_got and hl86_got["view"] == "api"
       and hl86_edges and hl86_edges["lit"] == 1 and hl86_edges["dimmed"] > 0, (hl86_said, hl86_got, hl86_edges))
    # audit 87 [25]: live highlight() with cross-view unmatched refs returns isError without altering active view/marks; highlight([]) clears mcp without dimming
    bad_hl87 = rpc("tools/call", {"name": "highlight", "arguments": {"refs": ["riders", "trip-api"]}})
    after_bad87 = chrome.eval(sid, LOOK)
    chrome.eval(sid, "window.umlimatorMap.play(null), true")  # clear reader story from #3 before testing highlight([]) zero-dim
    until(lambda: (lambda s: s and "story" not in s["overlays"])(chrome.eval(sid, LOOK)))
    empty_p87 = json.loads(tool("paths", view="api", **{"from": "mail", "to": "shoppers"}))
    clr_hl87 = tool("highlight", refs=empty_p87)
    after_clr87 = until(lambda: (lambda s: s if s and s["view"] == "api" and "story" not in s["overlays"] and s["dimmed"] == 0 else None)(chrome.eval(sid, LOOK)))
    edges_clr87 = chrome.eval(sid, "(() => { const sr = document.querySelector('#m-canvas .umlimator')?.shadowRoot; "
                                   "return { umLit: sr?.querySelector('.stage')?.classList.contains('um-lit'), "
                                   "edgeDim: sr ? [...sr.querySelectorAll('.edge-g')].filter(e => e.getAttribute('opacity')).length : -1 }; })()")
    ok("audit 87 [25] · live highlight() refuses cross-view unmatched refs while keeping view/marks, and highlight(paths() == []) clears mcp without dimming",
       bad_hl87.get("result", {}).get("isError") is True
       and "no view shows all these cards and lines" in "".join(c["text"] for c in bad_hl87["result"]["content"])
       and after_bad87 and after_bad87["view"] == "api" and "mcp" in after_bad87["overlays"]
       and empty_p87 == [] and clr_hl87.startswith(f"Shown on 1 page at {url}, on view api")
       and after_clr87 and after_clr87["dimmed"] == 0 and len(after_clr87["lit"]) > 0
       and edges_clr87 == {"umLit": False, "edgeDim": 0},
       (bad_hl87, after_bad87, clr_hl87, after_clr87, edges_clr87))
    model.write_text(json.dumps(smaller), encoding="utf-8")

    # this server stops, and another model's server takes its port: the tab stays the moped share, and says so
    port = int(re.search(r":(\d+)/", url).group(1))
    srv.stdin.close()
    srv.wait(timeout=30)
    shop = work / "shop.json"
    shutil.copy(ROOT / "tests" / "fixtures" / "integration-c4.json", shop)   # a second, different map: the moped share's Structurizr import
    srv = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(shop), "--port", str(port)], stdin=subprocess.PIPE,
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    taken = re.search(r"127\.0\.0\.1:(\d+)", rpc("server/discover")["result"]["instructions"]).group(1)
    said = until(lambda: (chrome.eval(sid, "(document.getElementById('mcp-banner') || {}).textContent") or "").startswith("This page's server now serves another map"), 20)
    ok("mcp-session#1 · a tab outlives its server, and another map's server takes the port: the tab stays, and says so",
       taken == str(port) and said and chrome.eval(sid, "document.title").endswith("Moped share, an example"), (taken, port, said, chrome.eval(sid, "document.title")))

    # audit 25: the page shown while no version renders listened with the run's TOKEN and had no onerror, so after the
    # server ran again (a new TOKEN) its stream was refused and it never drew the map once the model rendered
    late = work / "late.json"
    late.write_text(json.dumps(fixture)[:-40], encoding="utf-8")
    def again():
        global srv
        srv.stdin.close()
        srv.wait(timeout=30)
        srv = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(late), "--port", str(port)], stdin=subprocess.PIPE,
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        return re.search(r"http://127\.0\.0\.1:(\d+)/\?k=\w+", rpc("server/discover")["result"]["instructions"])
    first = again()
    tab2, sid2 = chrome.open(first.group(0))  # late.json's page, at its own address and key (audit cf1)
    waits = until(lambda: chrome.eval(sid2, "document.title") == "The map does not render yet")
    second = again()
    time.sleep(1)  # the page's stream is refused by the new run before the model renders again
    late.write_text(json.dumps(fixture), encoding="utf-8")
    drawn = until(lambda: tool("show_view", view="system") and (chrome.eval(sid2, "document.title") or "").endswith("Moped share, an example"), 30)
    ok("audit 25 · the page shown while the model does not render follows its server across a restart, and draws the map once it renders",
       first.group(0) == second.group(0) and first.group(1) == str(port) and waits and drawn, (first.group(0), second.group(0), waits, chrome.eval(sid2, "document.title")))
finally:
    chrome.quit()
    srv.stdin.close()
    srv.wait(timeout=30)
    shutil.rmtree(work, ignore_errors=True)
# the edit tools and the page give the same model: the class example edited on the page, by its own gestures (the palette and
# a name typed, L and the kind of line picked, F2, the Owner field, a property's box, Alt + arrows, Delete), each edit event
# applied; then the same edits made by the edit tools on a copy of the file. Each step's commands are the page's, and so is
# the model written
SAME = """
const el = document.getElementById('m'); let model = MODEL0; const events = [];
const h = render(el, model, { view: 'sales', editable: true, on: { edit: e => { events.push(e.commands); model = apply(model, e.commands); h.update(model); } } });
const sr = el.querySelector('.umlimator').shadowRoot, stage = sr.querySelector('.stage');
const tick = () => new Promise(r => setTimeout(r, 30));
const ptr = (t, type, [x, y], extra = {}) => t.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 7, pointerType: 'mouse', bubbles: true, composed: true, ...extra }));
const key = (k, extra = {}, t = stage) => t.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...extra }));
const card = async id => { const g = sr.querySelector(`.node[data-id="${id}"] .n-label`) || sr.querySelector(`.node[data-id="${id}"]`); const r = g.getBoundingClientRect(), at = [r.x + r.width / 2, r.y + r.height / 2];
  ptr(g, 'pointerdown', at); ptr(g, 'pointerup', at); g.dispatchEvent(new MouseEvent('click', { clientX: at[0], clientY: at[1], bubbles: true, composed: true })); await tick(); };
const type = async text => { const inp = sr.querySelector('.um-rename'); inp.value = text; key('Enter', {}, inp); await tick(); };
const steps = [];
const step = async (name, f) => { const n = events.length; await f(); await tick(); steps.push({ name, commands: events.slice(n).flat() }); };
await step('add_card', async () => { sr.querySelector('.um-editor [data-add="1"]').click(); await tick(); await type('Invoice'); });
await step('connect', async () => { await card('interface1'); key('l'); for (const c of 'cus') key(c); key('Enter'); await tick();
  [...sr.querySelectorAll('.um-pick button')].find(b => b.textContent.trim() === 'Dependency').click(); });
await step('rename', async () => { await card('interface1'); key('F2'); await tick(); await type('Billable'); });
await step('move_to_box', async () => { await card('interface1'); const s = sr.querySelector('.um-editor select[data-owner]'); s.value = 'catalog'; s.dispatchEvent(new Event('change', { bubbles: true })); });
await step('set_field', async () => { await card('order'); const c = sr.querySelector('.um-editor input[data-key="isAbstract"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
await step('pin', async () => { await card('order'); key('ArrowRight', { altKey: true }); });
await step('remove', async () => { await card('customer'); key('Delete'); });
window.RESULT = { steps, model };
"""
same_dir = Path(tempfile.mkdtemp())
(same_dir / "page.html").write_text('<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="m" style="width:1200px;height:800px"></div><script type="module">\n'
                                    + (ROOT / "lib" / "umlimator-all.js").read_text(encoding="utf-8").replace("</script", "<\\/script")
                                    + "\nconst MODEL0 = " + CLASS.read_text(encoding="utf-8")
                                    + ";\ntry {\n" + SAME + "\n} catch (e) { window.RESULT = { error: String(e && e.stack || e) }; }\n</script>", encoding="utf-8")
chrome = Chrome()
try:
    tab, sid = chrome.open((same_dir / "page.html").as_uri())
    onpage = until(lambda: chrome.eval(sid, "window.RESULT || null")) or {}
finally:
    chrome.quit()
keep_same = (mcp.MODEL, mcp.page, mcp.URL)
mcp.page, mcp.URL = (lambda: ("v", None)), "http://127.0.0.1:1"
mcp.MODEL = same_dir / "class.json"
mcp.MODEL.write_bytes(CLASS.read_bytes())
pin_at = next((c["value"] for st in onpage.get("steps", []) if st["name"] == "pin" for c in st["commands"]), [0, 0])
calls = [("add_card", {"view": "sales", "label": "Invoice", "type": "Interface"}), ("connect", {"view": "sales", "from": "interface1", "to": "customer", "type": "Dependency"}),
         ("rename", {"id": "interface1", "label": "Billable"}), ("move_to_box", {"view": "sales", "id": "interface1", "box": "catalog"}),
         ("set_field", {"id": "order", "path": "props.isAbstract", "value": True}), ("pin", {"view": "sales", "id": "order", "col": pin_at[0], "row": pin_at[1]}),
         ("remove", {"ids": "customer", "view": "sales"})]
bymcp = []
for name, a in calls:
    try:
        bymcp.append({"name": name, "commands": mcp.call(name, a)["commands"]})
    except mcp.Fail as e:
        bymcp.append({"name": name, "error": str(e)})
written_same = json.loads(mcp.MODEL.read_text(encoding="utf-8"))
mcp.MODEL, mcp.page, mcp.URL = keep_same
shutil.rmtree(same_dir, ignore_errors=True)
ok("edit · the same change made on the page, gesture by gesture, and by the edit tools: the same commands at each step, and the same model",
   not onpage.get("error") and len(onpage.get("steps", [])) == 7 and all(st["commands"] for st in onpage["steps"])
   and onpage["steps"] == bymcp and written_same == onpage.get("model"), (onpage.get("error"), onpage.get("steps"), bymcp))
# C10 (2.6): an object model and a package model served the same way. The read tools answer with the type's own words, and
# a page tool's highlight is shown on the diagram the page draws (umlimator/all: a typed view), boxes and all
for f, view, refs, first, cards, boxes in (("order-objects", "snapshot", ["order-1042", "card-1"], "Order 1042, just placed: an object diagram of 7 elements and 6 lines.", 7, 0),
                                          ("bookshop-packages", "packages", ["order", "payment"], "Bookshop packages: a package diagram of 17 elements and 6 lines.", 11, 6),  # 6.7: the profile, a closed folder, and its «apply»
                                          # C10 for stage 4 (S16, 4.10): a use case, an activity, a state machine and an interaction overview
                                          # model; a subject, an open composite state and its regions are boxes, a partition is a node
                                          ("shopping-use-cases", "shopping", ["check-out", "shopper"], "Shopping: a use case diagram of 12 elements and 10 lines.", 11, 1),
                                          ("fulfil-activity", "fulfil", ["in-stock", "call-payment"], "Fulfilling an order: an activity diagram of 17 nodes, 19 flows and 3 partitions.", 20, 0),
                                          ("order-states", "order-life", ["placed", "cancelled"], "An order's life: a state machine diagram of 21 elements and 23 transitions.", 19, 4),
                                          ("buy-book-overview", "buy-book", ["ref-find", "sd-queue"], "Buying a book: an interaction overview diagram of 10 nodes and 11 flows.", 10, 0),
                                          # C10's package (0.22.0): the class, sequence and communication types
                                          ("sales-classes", "domain", ["customer", "order"], "Sales domain: a class diagram of 11 elements and 8 lines.", 10, 1),
                                          ("checkout-sequence", "checkout-sequence", ["lifeline-api", "receipt"], "Checkout: a sequence diagram of 5 lifelines, 10 messages, 1 interaction use and 2 combined fragments.", 11, 0),
                                          ("checkout-communication", "checkout-communication", ["lifeline-api", "receipt"], "Checkout: payment accepted: a communication diagram of 5 lifelines, 5 connectors and 9 messages.", 14, 0),
                                          # C10 for stage 5 (S18, 5.8): a component, a deployment and a composite structure model; a
                                          # component holding a component, a target holding what is deployed on it, the subject and an
                                          # open collaboration are boxes, a port and a part are nodes
                                          ("bookshop-components", "components", ["storefront-component", "i-orders"], "Bookshop components: a component diagram of 9 elements and 10 lines.", 13, 1),
                                          ("bookshop-deployment", "production", ["database", "edge-node"], "Production: a deployment diagram of 14 elements and 8 lines.", 10, 4),
                                          ("order-service-structure", "internals", ["order-events"], "Inside OrderService: a composite structure diagram of 15 elements and 8 lines.", 13, 2),
                                          # C10 for stage 6 (6.6): a profile and a timing model; the profile and the package are boxes,
                                          # a timing view's lanes, state rows, changes, constraints and ruler are nodes
                                          ("bookshop-profile", "profile", ["order", "entity"], "Bookshop conventions profile: a profile diagram of 9 elements and 5 lines.", 7, 2),
                                          ("bookshop-timing", "one-charge", ["lifeline-worker", "lifeline-payments"], "One charge: a timing diagram of 2 lifelines, 8 changes, 2 messages and 2 constraints, in ms.", 19, 0),
                                          # C10 for milestone 2 (M2.14): an ER, a flowchart, a data flow, an information flow and a C4 model;
                                          # the C4 context view lists its subject with nothing it owns, so it is a card, not a boundary
                                          ("bookshop-schema", "er-schema", ["er-customer", "er-order"], "Bookshop schema: an entity-relationship diagram of 7 elements and 7 lines.", 7, 0),
                                          ("returns-flowchart", "returns", ["inspect", "refund"], "Handling a returned book: a flowchart of 13 nodes and 13 flows.", 13, 0),
                                          ("bookshop-data-flow", "dfd-level-1", ["dfd-take-order", "dfd-orders"], "Bookshop, level 1: a data flow diagram of 8 elements and 11 lines.", 8, 0),
                                          ("order-information-flow", "order-flows", ["shopper", "order-info"], "What travels with an order: an information flow diagram of 10 elements and 8 lines.", 10, 0),
                                          ("bookshop-c4", "c4-context", ["c4-shopper", "c4-bookshop"], "Bookshop: system context: a C4 system context diagram of 6 elements and 6 relationships.", 6, 0),
                                          # C10 for milestone 3 (M3.7): SysML's four e-bike models; each view's frame is its one box, an
                                          # internal block or parametric view's parts' ports and parameters are cards; a part or a
                                          # constraint property is a member, which highlight takes as a Ref (a member's id is no card's)
                                          ("ebike-requirements", "requirements", ["spec", "assist"], "Cargo bike requirements: a requirement diagram (req [Model] Cargo e-bike: requirements [Cargo bike requirements]) of 16 elements and 15 lines.", 16, 1),
                                          ("ebike-blocks", "blocks", ["ebike", "battery"], "Cargo bike blocks: a block definition diagram of 15 elements and 6 lines.", 15, 1),
                                          ("ebike-structure", "inside-ebike", [{"type": "node", "id": "ebike.battery"}, {"type": "node", "id": "ebike.controller"}], "Inside the cargo bike: an internal block diagram of 27 elements and 7 lines.", 26, 1),
                                          ("ebike-range", "range-analysis", [{"type": "node", "id": "ebike.empty"}, {"type": "node", "id": "ebike.emptyRange"}], "Cargo bike range, empty and laden: a parametric diagram of 23 elements and 10 lines.", 22, 1),
                                          # C10 for milestone 4a (4a.7, decision 22): a mindmap, a Google Cloud and an Azure model, with
                                          # no pack (the server never fetches one; CI has none, so cards draw glyphs); groups are boxes
                                          ("bookshop-opening-plan", "mm-plan", ["mm-checkout", "mm-hosting"], "Opening the bookshop: a mindmap of 22 topics.", 22, 0),
                                          ("bookshop-gcp", "gcp-on-gcp", ["gcp-api", "gcp-db"], "Bookshop on Google Cloud: a Google Cloud diagram of 16 elements and 10 connections.", 10, 6),
                                          ("bookshop-azure", "az-on-azure", ["az-api", "az-db"], "Bookshop on Azure: an Azure diagram of 14 elements and 9 connections.", 8, 6),
                                          # C10 for milestone 4b (4b.5): a BPMN model; its pools, lanes and group are nodes, its
                                          # sub-process collapsed here, so no box
                                          ("bookshop-order-to-shipment", "order-to-shipment", ["bp-take-payment", "payment-timeout"], "From order to shipment: a BPMN diagram of 18 flow nodes, 21 flows and 3 pools.", 27, 0)):
    m = json.loads((ROOT / "examples" / f"{f}.json").read_text(encoding="utf-8"))
    srv = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(ROOT / "examples" / f"{f}.json"), "--port", "0"], stdin=subprocess.PIPE,
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    stop = threading.Timer(300, srv.kill); stop.daemon = True; stop.start()
    chrome = Chrome()
    try:
        url = re.search(r"http://127\.0\.0\.1:\d+/\?k=\w+", rpc("initialize", {"protocolVersion": "2025-11-25", "capabilities": {},
                                                                     "clientInfo": {"name": "tests/mcp.py", "version": "0"}})["result"]["instructions"]).group(0)
        views = json.loads(tool("list_views"))
        said = tool("describe_view", view=view)
        ok(f"C10 · {f}: list_views and describe_view answer in the diagram's own words, then its element ids",
           [v["id"] for v in views.get("views", [])] == [x["id"] for x in m["views"]] and said.startswith(first) and f"\nCard ids: {m['views'][0]['nodeIds'][0]} (" in said, (views, said[:300]))
        # the composite structure example's two parts typed by classes the model does not hold: its own warnings (part-type)
        warned = {"order-service-structure": ["part-type", "part-type"]}.get(f, [])
        ok(f"C10 · {f}: validate finds no problem" + (f" but its {len(warned)} warnings" if warned else ""), (lambda v: [p.get("rule") for p in v] == warned and all(p.get("level") == "warning" for p in v))(json.loads(tool("validate"))))
        if f == "checkout-sequence":  # paths() in time order (C10): the messages that carry the shopper's checkout on to the receipt
            got = [r.get("id") or r["ids"][0] for r in json.loads(tool("paths", view=view, **{"from": "lifeline-shopper", "to": "receipt"}))]
            ok("C10 · checkout-sequence: paths runs in time order, message after message", got[5:] == ["m1", "m2", "m4", "m5", "m6"], got)
        tab, sid = chrome.open(url)
        drawn = until(lambda: (lambda s: s if s and s["view"] == view and len(s["lit"]) == cards else None)(chrome.eval(sid, LOOK)))
        ok(f"C10 · {f}: the page draws the diagram: {cards} elements and {boxes} boxes (packages, a subject, composite states and their regions, components, nodes, a collaboration)", drawn and chrome.eval(sid, BOXES) == boxes, (drawn, chrome.eval(sid, BOXES)))
        until(lambda: state()["pages"][0].get("state"))  # the page's event stream is connected, so the tool waits for it to show
        # the page reports its state before its event stream is counted as connected: ask again until the server counts it
        said = until(lambda: (lambda r: None if r.startswith("No page is connected") else r)(tool("highlight", refs=refs, view=view))) or "No page is connected"
        got = until(lambda: (lambda s: s if s and "mcp" in s["overlays"] and s["lit"] == sorted(r["id"] if isinstance(r, dict) else r for r in refs) else None)(chrome.eval(sid, LOOK)))
        ok(f"C10 · {f}: highlight is shown on the diagram, the rest dimmed, and the tool says so once it is", said.startswith(f"Shown on 1 page at {url}, on view {view}")
           and got and got["dimmed"] == cards - len(refs), (said, got))
    finally:
        chrome.quit()
        srv.stdin.close()
        srv.wait(timeout=30)
# audit 28: on a model no version of which has rendered, a page tool said the page showed "its last version that did"
never = Path(tempfile.mkdtemp()) / "never.json"
never.write_text(json.dumps({"schemaVersion": 2, "root": "v", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
                             "edges": [{"id": "e", "from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b", "ghost"]}]}), encoding="utf-8")
p28 = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(never), "--port", "0"], stdin=subprocess.PIPE,
                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
try:
    got28 = []
    for i, (m, a) in enumerate([("initialize", {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "tests/mcp.py", "version": "0"}}),
                                ("tools/call", {"name": "highlight", "arguments": {"refs": ["a"]}}), ("tools/call", {"name": "page_state", "arguments": {}})]):
        p28.stdin.write(json.dumps({"jsonrpc": "2.0", "id": i + 1, "method": m, "params": a}) + "\n")
        p28.stdin.flush()
        r = json.loads(p28.stdout.readline())
        got28.append("".join(c["text"] for c in r["result"]["content"]) if m == "tools/call" and "result" in r else r)
    said28, ps28 = got28[1], json.loads(got28[2])
finally:
    p28.kill()
ok("a page tool on a model that has never rendered says it does not render yet, never that the page shows a last version that did (audit 28)",
   said28.startswith("The model does not render yet: ") and "ghost" in said28 and "last version" not in said28
   and ps28["model"].get("shown") is None and ps28["model"].get("renders") is False, (said28, ps28.get("model")))

# audit bh1 5: MODEL.json.undo, which a pull request can commit as a symbolic link (to /dev/zero, /dev/stdin) or which can be
# a FIFO, was read whatever it was: the server filled its memory or hung on the first page tool. Now only a regular file,
# never through a link and no larger than SHELF, is read; an edit tool refuses to write over one it will not read
def server(model):
    return subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(model), "--port", "0"], stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)


def ask(p, *msgs, lines=1, seconds=60):
    """msgs sent to server p, then the next `lines` lines it writes (each parsed), or None for each that never came in time."""
    stop = threading.Timer(seconds, p.kill); stop.daemon = True; stop.start()
    try:
        for m in msgs:
            p.stdin.write(json.dumps(m) + "\n"); p.stdin.flush()
        got = [p.stdout.readline() for _ in range(lines)]
        return [json.loads(x) if x else None for x in got]
    finally:
        stop.cancel()


HI = {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "tests/mcp.py", "version": "0"}}}
call = lambda i, name, **a: {"jsonrpc": "2.0", "id": i, "method": "tools/call", "params": {"name": name, "arguments": a}}
text = lambda r: "".join(c["text"] for c in r["result"]["content"]) if r and "content" in r.get("result", {}) else str(r)
if hasattr(os, "mkfifo"):
    got5 = {}
    for how in ("fifo", "link to a fifo", "link to /dev/stdin"):
        d = Path(tempfile.mkdtemp())
        shutil.copy(ROOT / "tests" / "fixtures" / "mcp-class.json", d / "model.json")
        os.mkfifo(d / "pipe")
        (d / "model.json.undo").symlink_to("/dev/stdin" if "stdin" in how else d / "pipe") if how != "fifo" else os.mkfifo(d / "model.json.undo")
        p5 = server(d / "model.json")
        try:
            r = ask(p5, HI, call(1, "page_state"), {"jsonrpc": "2.0", "id": 2, "method": "ping"}, lines=3, seconds=45)
            r += ask(p5, call(3, "add_card", view="sales", label="Invoice"), seconds=45) if all(r) else [None]
        finally:
            p5.kill(); p5.wait()
        got5[how] = {x.get("id"): x for x in r if x}  # by id: a ping may be answered before the page_state sent first
    def fine5(r):
        try:
            return (json.loads(text(r.get(1)))["model"].get("renders") is True and 2 in r and r[3]["result"]["isError"]
                    and "cannot be read" in text(r[3]) and "nothing written" in text(r[3]))
        except (ValueError, KeyError, TypeError):
            return False
    ok("audit bh1 5 · an undo history that is a FIFO, a link to one or a link to /dev/stdin hangs no page tool; an edit tool refuses to write over it",
       len(got5) == 3 and all(map(fine5, got5.values())), {k: {i: str(x)[:300] for i, x in v.items()} for k, v in got5.items()})
keep5 = mcp.MODEL
d = Path(tempfile.mkdtemp())
mcp.MODEL = d / "model.json"
shutil.copy(ROOT / "tests" / "fixtures" / "mcp-class.json", mcp.MODEL)
(d / "real.undo").write_text(json.dumps({"done": [{"before": "{}", "after_sha": "x"}], "undone": []}), encoding="utf-8")
devices = {}
try:  # in this process, only what cannot hang it or fill its memory without the fix: /dev/stdin went through the server above
    mcp.history_file().symlink_to(d / "real.undo")
    try:
        mcp.kept_history(); refused = False
    except mcp.Fail as e:
        refused = "cannot be read" in str(e) and "nothing written" in str(e)
    devices["link to a history"] = (mcp.history(), refused)
    mcp.history_file().unlink()
    for dev in ("/dev/zero", "/dev/null"):  # regular() follows a link (the model's), and reads only a regular file
        try:
            mcp.regular(dev); devices[dev] = "read"
        except OSError as e:
            devices[dev] = e.strerror
    with open(mcp.history_file(), "wb") as f:  # sparse: larger than the largest history kept() writes, and no disk taken
        f.truncate(mcp.SHELF + 1)
    devices["too large"] = mcp.history()
    mcp.history_file().write_text((d / "real.undo").read_text(encoding="utf-8"), encoding="utf-8")
    devices["regular"] = len(mcp.history()["done"])
except Exception as e:
    devices["error"] = repr(e)
mcp.MODEL = keep5
ok("audit bh1 5 · a history that is a link (even to a real history) or larger than any kept() writes is an empty one, and the edit tools "
   "will not write over it; /dev/zero and /dev/null are not read; a regular history is read",
   devices.get("link to a history") == ({"done": [], "undone": []}, True) and all(str(devices.get(x, "read")).startswith("not a regular file") for x in ("/dev/zero", "/dev/null"))
   and devices.get("too large") == {"done": [], "undone": []} and devices.get("regular") == 1, devices)
# audit bh1 6: the server's Node runs had no time limit and notifications/cancelled was not acted on, on the one thread that
# reads stdin: a 44 KB model of 200 classes held list_views, and every request after it (a ping too), for minutes. Now each
# run is stopped after LIMIT s (the element counts after COUNTING s), a tools/call runs off that thread, and a cancel stops it
import random
rnd = random.Random(6)
big = {"schemaVersion": 2, "root": "v0", "nodes": [{"id": f"c{i}", "label": f"C{i}", "type": "uml.Class"} for i in range(200)],
       "edges": [{"id": f"e{i}", "from": f"c{rnd.randrange(200)}", "to": f"c{rnd.randrange(200)}", "type": "uml.Association"} for i in range(400)],
       "views": [{"id": f"v{k}", "diagram": "uml.class", "nodeIds": [f"c{i}" for i in range(200)]} for k in range(3)]}
bigf = Path(tempfile.mkdtemp()) / "big.json"
bigf.write_text(json.dumps(big), encoding="utf-8")
p6 = server(bigf)
try:
    r6 = ask(p6, HI, call(1, "list_views"), {"jsonrpc": "2.0", "id": 2, "method": "ping"}, lines=2, seconds=60)
    r6 += ask(p6, {"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": 1, "reason": "too slow"}},
              call(3, "validate"), seconds=60) if all(r6) else [None]
finally:
    p6.kill(); p6.wait()
ok("audit bh1 6 · a ping is answered while a long list_views runs; cancelled, it is never answered and the next call is",
   (r6[0] or {}).get("id") == 0 and (r6[1] or {}).get("id") == 2 and (r6[2] or {}).get("id") == 3 and text(r6[2]).startswith("["), [str(x)[:200] for x in r6])
keep6 = getattr(mcp, "LIMIT", None), getattr(mcp, "COUNTING", None), mcp.MODEL, mcp.counted[:]  # (none before audit bh1 6)
mcp.MODEL, mcp.LIMIT, mcp.COUNTING = bigf, 0.001, 0.001  # no Node run ends that soon
t6 = time.monotonic()
try:
    mcp.node("validate", big); late = None
except mcp.Fail as e:
    late = str(e)
try:
    mcp.call("describe_view", {"view": "v0"}) and None; late2 = None
except mcp.Fail as e:
    late2 = str(e)
counts6 = mcp.element_counts(big)
took6 = time.monotonic() - t6
mcp.LIMIT, mcp.COUNTING, mcp.MODEL = keep6[:3]; mcp.counted[:] = keep6[3]
ok("audit bh1 6 · a Node run past its limit is stopped and said in one line; list_views's element counts past theirs are left out",
   late and late == late2 and late.startswith("stopped after ") and "\n" not in late and counts6 == {} and took6 < 30, (late, late2, counts6, took6))
# the page's render ran the engine (a layout in Node) with no limit as well: the 44 KB model held page_state two minutes. A
# render past LIMIT s is stopped, and the page says why it does not render, once for that version (audit bh1 6)
keep6r = getattr(mcp, "LIMIT", None), mcp.MODEL, mcp.tried, mcp.why, mcp.drawn[:], mcp.MAPID  # (no LIMIT before audit bh1 6)
d6 = Path(tempfile.mkdtemp())
shutil.copy(CLASS, d6 / "model.json")
mcp.MODEL, mcp.LIMIT, mcp.tried, mcp.MAPID = d6 / "model.json", 0.001, None, mcp.MAPID or "map"
t6 = time.monotonic()
try:
    shown6, why6 = mcp.page()
except Exception as e:
    shown6, why6 = None, repr(e)
took6 = time.monotonic() - t6
mcp.LIMIT, mcp.MODEL, mcp.tried, mcp.why = keep6r[:4]; mcp.drawn[:] = keep6r[4]; mcp.MAPID = keep6r[5]
ok("audit bh1 6 · a page render past its limit is stopped, and the page says why the model does not render, in one line",
   isinstance(why6, str) and why6.startswith("stopped after ") and "\n" not in why6 and took6 < 30, (shown6, why6, took6))
# ---- fix78-typed (audit 78): move_to_box in a component view refuses an interface into a package holding an interface of its
# name, and a class or profile view refuses a stereotype into a profile holding one whose name differs in first-letter case,
# as the class and profile views' Owner fields and drops do (the page block above leaves MAPID unset: set here, then put back)
keep78 = mcp.MAPID
mcp.MAPID = mcp.MAPID or "map"
own_model("comp78.json", [{"id": "billing", "type": "uml.Package", "label": "Billing"}, {"id": "pay1", "type": "uml.Interface", "label": "Payments", "parent": "billing"},
                          {"id": "pay2", "type": "uml.Interface", "label": "Payments"}, {"id": "other", "type": "uml.Package", "label": "Other"}], [],
          {"id": "c", "diagram": "uml.component", "nodeIds": ["billing", "pay1", "pay2", "other"]})
cp78_in, cp78_ok = ed("move_to_box", view="c", id="pay2", box="billing"), ed("move_to_box", view="c", id="pay2", box="other")
sty78 = {}
for diag in ("uml.class", "uml.profile"):
    own_model("sty78.json", [{"id": "p1", "type": "uml.Profile", "label": "Web"}, {"id": "p2", "type": "uml.Profile", "label": "Data"}, {"id": "p3", "type": "uml.Profile", "label": "Misc"},
                             {"id": "s1", "type": "uml.Stereotype", "label": "Entity", "parent": "p1"}, {"id": "s2", "type": "uml.Stereotype", "label": "entity", "parent": "p2"}], [],
              {"id": "v", "diagram": diag, "nodeIds": ["p1", "p2", "p3", "s1", "s2"]})
    sty78[diag] = (ed("move_to_box", view="v", id="s2", box="p1"), ed("move_to_box", view="v", id="s2", box="p3"))
ok("edit · move_to_box refuses an interface into a package holding an interface of its name in a component view, and a stereotype into a profile holding one of its name in either first-letter case (audit 78)",
   cp78_in == "FAIL move_to_box: Billing has a classifier named Payments already; nothing written" and isinstance(cp78_ok, dict) and cp78_ok.get("written") is True
   and all(r[0] == "FAIL move_to_box: Web has a stereotype entity already: names meet with the first letter in either case; nothing written"
           and isinstance(r[1], dict) and r[1].get("written") is True for r in sty78.values()), [cp78_in, cp78_ok, sty78])
mcp.MAPID = keep78
# ---- fix79-typed (audit 79 finding 6): move_to_box in a requirement view refuses a test case or block into a requirement, in
# requirement-nested's words, as the containment gesture refuses it; a requirement into a requirement is still moved
keep79 = mcp.MAPID
mcp.MAPID = mcp.MAPID or "map"
edit_on("req79.json", ROOT / "tests" / "fixtures" / "sysml-requirement.json")
rq79_tc, rq79_blk = ed("move_to_box", view="requirements", id="walkthrough", box="checkout-pages"), ed("move_to_box", view="requirements", id="gateway", box="checkout")
rq79_left = {n["id"]: n.get("parent") for n in model_now()["nodes"]}
rq79_ok = ed("move_to_box", view="requirements", id="checkout-pages", box="checkout")
ok("edit · move_to_box refuses a test case or block into a requirement in a requirement view (requirement-nested), and moves a requirement into one (audit 79)",
   rq79_tc == rq79_blk == "FAIL move_to_box: requirement-nested: what a requirement owns is a requirement; nothing written"
   and rq79_left["walkthrough"] == "bookshop" and rq79_left["gateway"] == "payments"
   and isinstance(rq79_ok, dict) and rq79_ok.get("written") is True and {n["id"]: n.get("parent") for n in model_now()["nodes"]}["checkout-pages"] == "checkout", [rq79_tc, rq79_blk, rq79_ok])
mcp.MAPID = keep79
# ---- fix80-misc (audit 80 finding 4): move_to_box in a cloud view refuses an element into a service (no group), in
# group-nesting's words, as the Owner field offers groups only; into a group it is still moved
keep80 = mcp.MAPID
mcp.MAPID = mcp.MAPID or "map"
edit_on("aws80.json", ROOT / "tests" / "fixtures" / "bookshop-aws.json")
cl80_grp, cl80_svc = ed("move_to_box", view="aws-on-aws", id="aws-public-b", box="aws-alb"), ed("move_to_box", view="aws-on-aws", id="aws-worker", box="aws-queue")
cl80_left = {n["id"]: n.get("parent") for n in model_now()["nodes"]}
cl80_ok = ed("move_to_box", view="aws-on-aws", id="aws-worker", box="aws-private-a")
ok("edit · move_to_box refuses a cloud group or service into a service, in group-nesting's words, and moves one into a group (audit 80)",
   cl80_grp.startswith("FAIL move_to_box: ") and cl80_grp.endswith(" is no group: a group sits in a group or in none; nothing written")
   and cl80_svc.startswith("FAIL move_to_box: ") and cl80_svc.endswith(" is no group: a service sits in a group or in none; nothing written")
   and cl80_left["aws-public-b"] == "aws-az-b" and cl80_left["aws-worker"] == "aws-private-b"
   and isinstance(cl80_ok, dict) and cl80_ok.get("written") is True and {n["id"]: n.get("parent") for n in model_now()["nodes"]}["aws-worker"] == "aws-private-a", [cl80_grp, cl80_svc, cl80_ok])
mcp.MAPID = keep80
# ---- fix81-misc (audit 81 finding 5): move_to_box in a requirement view refuses a requirement into a block or a test case, in
# requirement-owner's words, as the containment gesture refuses it; into a package it is still moved
keep81 = mcp.MAPID
mcp.MAPID = mcp.MAPID or "map"
edit_on("req81.json", ROOT / "tests" / "fixtures" / "sysml-requirement.json")
rq81_blk, rq81_tc = ed("move_to_box", view="requirements", id="ordering", box="storefront"), ed("move_to_box", view="requirements", id="parcel", box="walkthrough")
rq81_left = {n["id"]: n.get("parent") for n in model_now()["nodes"]}
rq81_ok = ed("move_to_box", view="requirements", id="parcel", box="payments")
ok("edit · move_to_box refuses a requirement into a block or a test case in a requirement view (requirement-owner), and moves one into a package (audit 81)",
   rq81_blk == rq81_tc == "FAIL move_to_box: requirement-owner: a requirement's owner is a requirement or a package; nothing written"
   and rq81_left["ordering"] == "bookshop" and rq81_left["parcel"] == "bookshop"
   and isinstance(rq81_ok, dict) and rq81_ok.get("written") is True and {n["id"]: n.get("parent") for n in model_now()["nodes"]}["parcel"] == "payments", [rq81_blk, rq81_tc, rq81_ok])
mcp.MAPID = keep81
# ---- fix82-edit-cli (audit 82 findings 13, 19, 28): renamed() keeps label; connect() picks after line kind; SysML/composite ports & params ----
keep82 = (mcp.MODEL, mcp.page, mcp.URL, mcp.MAPID)
mcp.page, mcp.URL, mcp.MAPID = (lambda: ("v", None)), "http://127.0.0.1:1", mcp.MAPID or "map"
# [28] custom id matching auto-id keeps element.label (mindmap, bpmn, communication, activity, map)
own_model("mm82.json", [{"id": "root", "type": "mindmap.Topic", "label": "Plan"}, {"id": "hosting", "type": "mindmap.Topic", "label": "Hosting", "parent": "root"}],
          [], {"id": "plan", "diagram": "mindmap", "nodeIds": ["root", "hosting"]})
mm82_r = ed("add_card", view="plan", label="right", id="mm-right", box="root")
mm82_w = ed("add_card", view="plan", label="worker", id="worker-node", box="root")
edit_on("bpmn82.json", ROOT / "tests" / "fixtures" / "bookshop-order-to-shipment.json")
bz82 = ed("add_card", view="order-to-shipment", label="worker", type="Task", id="worker-node")
edit_on("comm82.json", ROOT / "tests" / "fixtures" / "uml-communication.json")
cm82_n = ed("add_card", view="checkout", label="worker", type="Lifeline", id="worker-node")
cm82_e = ed("connect", view="checkout", **{"from": "shopper", "to": "storefront"}, type="Call", label="m1", id="my-msg")
edit_on("map82.json", ROOT / "tests" / "fixtures" / "integration.json")
mp82 = ed("connect", view="system", **{"from": "monitoring", "to": "riders"}, label="line1", id="my-edge")
ok("edit · add_card and connect with a custom id preserve element.label and present values when the auto-id matches (audit 82)",
   isinstance(mm82_w, dict) and mm82_w.get("written") and mm82_w["commands"][-1]["element"]["label"] == "worker"
   and isinstance(mm82_r, dict) and mm82_r.get("written") and mm82_r["commands"][-1]["element"]["label"] == "right"
   and mm82_r["commands"][0]["value"] == "right"
   and isinstance(bz82, dict) and bz82.get("written") and bz82["commands"][0]["element"]["label"] == "worker"
   and isinstance(cm82_n, dict) and cm82_n.get("written") and cm82_n["commands"][0]["element"]["label"] == "worker"
   and isinstance(cm82_e, dict) and cm82_e.get("written") and cm82_e["commands"][0]["element"]["label"] == "m1"
   and isinstance(mp82, dict) and mp82.get("written") and mp82["commands"][0]["element"]["label"] == "line1",
   [mm82_w, mm82_r, bz82, cm82_n, cm82_e, mp82])
# [13] connect on uml.information-flow (Information flow) and uml.composite-structure (Role binding) with choose
edit_on("if82.json", ROOT / "tests" / "fixtures" / "order-information-flow.json")
if82_ask = ed("connect", view="order-flows", **{"from": "shopper", "to": "payment-provider-component"}, type="Information flow")
if82_lbl = ed("connect", view="order-flows", **{"from": "shopper", "to": "payment-provider-component"}, type="Information flow", choose="Order")
if82_idx = ed("connect", view="order-flows", **{"from": "shopper", "to": "payment-provider-component"}, type="uml.InformationFlow", choose=1)
edit_on("cs82.json", ROOT / "tests" / "fixtures" / "uml-composite-structure.json")
cs82_rb = ed("connect", view="inside", **{"from": "order-service.orders", "to": "order-events"}, type="Role binding", choose="publisher")
ok("edit · connect on uml.information-flow and uml.composite-structure role binding forwards choose to the type picker (audit 82)",
   isinstance(if82_ask, str) and if82_ask.startswith('FAIL connect asks which: "Order", ')
   and isinstance(if82_lbl, dict) and if82_lbl.get("written") and if82_lbl["commands"][0]["element"]["props"] == {"conveyed": ["order-info"]}
   and isinstance(if82_idx, dict) and if82_idx.get("written") and if82_idx["commands"][0]["element"]["props"] == {"conveyed": ["card-details"]}
   and isinstance(cs82_rb, dict) and cs82_rb.get("written") and cs82_rb["commands"][0]["element"]["type"] == "uml.RoleBinding"
   and cs82_rb["commands"][0]["element"]["label"] == "publisher",
   [if82_ask, if82_lbl, if82_idx, cs82_rb])
# [19] describe_view and connect on sysml.parametric and sysml.internal-block
edit_on("par82.json", ROOT / "tests" / "fixtures" / "sysml-parametric-frame.json")
par82_desc = mcp.call("describe_view", {"view": "range"})
par82_geo = ed("connect", view="range", **{"from": "ebike.emptyConsumption", "to": "ebike.empty->range-equation.consumption"}, type="sysml.BindingConnector")
par82_mem = ed("connect", view="range", **{"from": "ebike.batteryCapacity", "to": "usable-energy.capacity"}, type="Binding")
par82_amb = ed("connect", view="range", **{"from": "ebike.emptyConsumption", "to": "range-equation.consumption"}, type="Binding")
edit_on("ibd82.json", ROOT / "tests" / "fixtures" / "sysml-internal-block.json")
ibd82_desc = mcp.call("describe_view", {"view": "inside-ebike"})
ibd82_geo = ed("connect", view="inside-ebike", **{"from": "ebike.battery->battery.power", "to": "ebike.motor->motor.phases"}, type="sysml.Connector")
ibd82_mem = ed("connect", view="inside-ebike", **{"from": "battery.bus", "to": "motor.phases"}, type="Connector")
ibd82_amb = ed("connect", view="inside-ebike", **{"from": "ebike.battery->battery.power", "to": "light.power"}, type="Connector")
ok("edit · describe_view lists SysML part, port and parameter ids and connect binds parameters and connects part ports (audit 82)",
   "ebike.empty->range-equation.consumption" in par82_desc and "ebike.emptyConsumption" in par82_desc
   and isinstance(par82_geo, dict) and par82_geo.get("written")
   and par82_geo["commands"][0]["element"]["props"] == {"ends": {"to": {"part": "ebike.empty"}}}
   and isinstance(par82_mem, dict) and par82_mem.get("written")
   and par82_mem["commands"][0]["element"]["props"] == {"ends": {"to": {"part": "ebike.usable"}}}
   and isinstance(par82_amb, str) and "ebike.empty->range-equation.consumption" in par82_amb
   and "ebike.battery->battery.power" in ibd82_desc and "ebike.motor->motor.phases" in ibd82_desc
   and isinstance(ibd82_geo, dict) and ibd82_geo.get("written")
   and ibd82_geo["commands"][0]["element"]["props"] == {"ends": {"from": {"part": "ebike.battery"}, "to": {"part": "ebike.motor"}}}
   and isinstance(ibd82_mem, dict) and ibd82_mem.get("written")
   and ibd82_mem["commands"][0]["element"]["props"] == {"ends": {"from": {"part": "ebike.battery"}, "to": {"part": "ebike.motor"}}}
   and isinstance(ibd82_amb, str) and "ebike.frontLight->light.power" in ibd82_amb,
   [par82_desc, par82_geo, par82_mem, par82_amb, ibd82_desc, ibd82_geo, ibd82_mem, ibd82_amb])
mcp.MODEL, mcp.page, mcp.URL, mcp.MAPID = keep82

# ---- fix83-edit-cli (audit 83 findings 7, 8, 26, 27, 28): timing items, reused dynamic rels, sequence operands, -> geometry IDs, box owner/sel ----
keep83 = (mcp.MODEL, mcp.page, mcp.URL, mcp.MAPID)
mcp.page, mcp.URL, mcp.MAPID = (lambda: ("v", None)), "http://127.0.0.1:1", mcp.MAPID or "map"
# [7, 8, 26] uml.timing changes/constraints, c4.dynamic reuse with custom id, uml.sequence operand remove without view on multi-view model
edit_on("tm83.json", ROOT / "tests" / "fixtures" / "integration.json")
tm83_add = ed("add_card", view="dock-latch", type="Change", label="Paused @ 50", id="w-paused")
tm83_tc = ed("add_card", view="dock-latch", type="Time constraint", label="{at 50}", box="w-paused", id="tc-paused")
tm83_dc_id = ed("connect", view="dock-latch", **{"from": "w-idle", "to": "w-done"}, type="Duration constraint", id="dc-total", label="{<= 900 ms}")
tm83_ren_c = ed("rename", view="dock-latch", id="w-idle", label="Ready @ 5")
tm83_ren_k = ed("rename", view="dock-latch", id="c-wait", label="{<= 800 ms}")
tm83_sf = ed("set_field", view="dock-latch", id="w-idle", path="at", value=10)
tm83_rm = ed("remove", view="dock-latch", ids=["w-paused"], from_model=True)
tm83_after = next(v for v in model_now()["views"] if v["id"] == "dock-latch")["timeline"]
edit_on("c4d83.json", ROOT / "tests" / "fixtures" / "bookshop-c4.json")
c4m83 = model_now()
dyn83 = next(v for v in c4m83["views"] if v["diagram"] == "c4.dynamic")
dyn83["edges"] = [e for e in dyn83["edges"] if e != "c4-mail-shopper"]
mcp.MODEL.write_text(json.dumps(c4m83), encoding="utf-8")
c4_reuse = ed("connect", view=dyn83["id"], **{"from": "c4-mail", "to": "c4-shopper"}, type="c4.Relationship", id="custom-step-id")
own_model("seq83.json",
          [{"id": "a", "type": "uml.Lifeline", "label": "A"}, {"id": "b", "type": "uml.Lifeline", "label": "B"}],
          [{"id": "m1", "type": "uml.Message", "from": "a", "to": "b", "label": "go"}],
          {"id": "overview", "diagram": "map", "title": "Overview", "nodeIds": []})
seq83_m = model_now()
seq83_m["views"].append({"id": "seq", "diagram": "uml.sequence", "nodeIds": ["a", "b"], "edges": ["m1"],
                         "fragments": [{"id": "f1", "props": {"operator": "opt"}, "members": [{"id": "op1", "label": "ok"}]}]})
mcp.MODEL.write_text(json.dumps(seq83_m), encoding="utf-8")
seq_rm = ed("remove", ids=["op1"], from_model=True)
ok("edit · timing Change/Constraint add_card/connect/rename/remove/set_field, c4.dynamic reuse with id, and sequence operand remove without view (audit 83)",
   isinstance(tm83_add, dict) and tm83_add.get("written") and tm83_add.get("added") == ["w-paused"]
   and isinstance(tm83_tc, dict) and tm83_tc.get("written") and tm83_tc.get("added") == ["tc-paused"]
   and isinstance(tm83_dc_id, dict) and tm83_dc_id.get("written") and tm83_dc_id.get("added") == ["dc-total"]
   and isinstance(tm83_ren_c, dict) and tm83_ren_c.get("written")
   and isinstance(tm83_ren_k, dict) and tm83_ren_k.get("written")
   and isinstance(tm83_sf, dict) and tm83_sf.get("written")
   and isinstance(tm83_rm, dict) and tm83_rm.get("written")
   and any(c["id"] == "w-idle" and c["state"] == "Ready" and c["at"] == 10 for c in tm83_after["changes"])
   and not any(c["id"] == "w-paused" for c in tm83_after["changes"])
   and any(c["id"] == "dc-total" and c.get("label") == "{<= 900 ms}" for c in tm83_after["constraints"])
   and any(c["id"] == "c-wait" and c.get("label") == "{<= 800 ms}" for c in tm83_after["constraints"])
   and isinstance(c4_reuse, dict) and c4_reuse.get("written") and "c4-mail-shopper" in next(v for v in json.loads((ed_dir / "c4d83.json").read_text())["views"] if v["id"] == dyn83["id"])["edges"]
   and isinstance(seq_rm, dict) and seq_rm.get("written") and model_now()["views"][1]["fragments"] == [],
   [tm83_add, tm83_tc, tm83_dc_id, tm83_ren_c, tm83_ren_k, tm83_sf, tm83_rm, c4_reuse, seq_rm])

# [27] -> geometry IDs in rename and remove
edit_on("ibd83.json", ROOT / "tests" / "fixtures" / "sysml-internal-block.json")
ibd83_ren = ed("rename", view="inside-ebike", id="ebike.battery->battery.charge", label="dcOut")
ibd83_rm = ed("remove", view="inside-ebike", ids=["ebike.battery->battery.charge"])
own_model("req83.json",
          [{"id": "r1", "type": "sysml.Requirement", "label": "R1"}, {"id": "r2", "type": "sysml.Requirement", "label": "R2", "parent": "r1"}],
          [], {"id": "reqs", "diagram": "sysml.requirement", "title": "Init", "nodeIds": ["r1", "r2"]})
req83_frame = ed("rename", view="reqs", id="reqs->frame", label="Bike Reqs")
req83_cont = ed("remove", view="reqs", ids=["r1->r2"])
own_model("tmr83.json",
          [{"id": "l1", "type": "uml.Lifeline", "label": "L1", "props": {"states": ["Idle", "Busy"]}}],
          [], {"id": "tm", "diagram": "uml.timing", "nodeIds": ["l1"], "timeline": {"unit": "ms", "changes": [{"id": "c1", "lifeline": "l1", "at": 0, "state": "Idle"}], "constraints": []}})
tmr83_ruler = ed("rename", view="tm", id="->ruler", label="")
ok("edit · rename and remove accept drawn -> geometry IDs on typed views (audit 83)",
   isinstance(ibd83_ren, dict) and ibd83_ren.get("written")
   and isinstance(ibd83_rm, dict) and ibd83_rm.get("written")
   and isinstance(req83_frame, dict) and req83_frame.get("written")
   and isinstance(req83_cont, dict) and req83_cont.get("written")
   and isinstance(tmr83_ruler, dict) and tmr83_ruler.get("written")
   and "unit" not in model_now()["views"][0]["timeline"],
   [ibd83_ren, ibd83_rm, req83_frame, req83_cont, tmr83_ruler])

# [28] add_card with box: member owner placement, selection-scoped elements, BPMN/State auto-placement
edit_on("cs83.json", ROOT / "tests" / "fixtures" / "uml-composite-structure.json")
cs83_part = ed("add_card", view="inside", type="Part", label="audit : AuditLog", box="order-service")
edit_on("cp83.json", ROOT / "tests" / "fixtures" / "uml-component.json")
cp83_port = ed("add_card", view="components", type="Port", label="metrics : Metrics", box="storefront")
edit_on("bz83.json", ROOT / "tests" / "fixtures" / "bookshop-order-to-shipment.json")
bz83_lane = ed("add_card", view="order-to-shipment", type="Lane", label="Audit", box="bp-shopper")
bz83_be = ed("add_card", view="order-to-shipment", type="Boundary", label="2h", box="place-order")
bz83_task = ed("add_card", view="order-to-shipment", type="Task", label="Inspect", box="bp-bookshop")
bz83_task_node = by_id(model_now(), bz83_task["added"][0]) if isinstance(bz83_task, dict) and bz83_task.get("added") else None
own_model("sm83.json",
          [{"id": "s1", "type": "uml.State", "label": "Active", "members": [{"id": "s1.r1", "type": "uml.Region"}]}],
          [], {"id": "sm", "diagram": "uml.state-machine", "nodeIds": ["s1"]})
sm83_init = ed("add_card", view="sm", type="Initial", label="init", box="s1")
sm83_reg = ed("add_card", view="sm", type="Region", label="Sub", box="s1")
sm83_m = model_now()
ok("edit · add_card with box places member owners, selection-scoped elements, and lane/region auto-placements cleanly (audit 83)",
   isinstance(cs83_part, dict) and cs83_part.get("written")
   and isinstance(cp83_port, dict) and cp83_port.get("written")
   and isinstance(bz83_lane, dict) and bz83_lane.get("written")
   and isinstance(bz83_be, dict) and bz83_be.get("written")
   and isinstance(bz83_task, dict) and bz83_task.get("written") and bz83_task_node and bz83_task_node.get("parent") == "bp-sales"
   and isinstance(sm83_init, dict) and sm83_init.get("written") and by_id(sm83_m, sm83_init["added"][0]).get("parent") == "s1.r1"
   and isinstance(sm83_reg, dict) and sm83_reg.get("written") and any(x.get("id") == sm83_reg["added"][0] and x.get("type") == "uml.Region" for x in by_id(sm83_m, "s1")["members"]),
   [cs83_part, cp83_port, bz83_lane, bz83_be, bz83_task, sm83_init, sm83_reg])
mcp.MODEL, mcp.page, mcp.URL, mcp.MAPID = keep83

# ---- fix84-edit-mcp (audit 84 findings 4, 19, 34, 35, 36): classAdd with box, pin member cards, describe_view constraint ids, paths/reach/tour member cards ----
keep84 = (mcp.MODEL, mcp.page, mcp.URL, mcp.MAPID)
mcp.page, mcp.URL, mcp.MAPID = (lambda: ("v", None)), "http://127.0.0.1:1", mcp.MAPID or "map"

# [4, 19] add_card with box succeeds across uml.class, uml.package, and sysml.block-definition when root holds a same-named element
add84 = []
for diag, etype, lbl, utype in (
    ("uml.class", "Class", "Order", "uml.Class"),
    ("uml.class", "Package", "Sub", "uml.Package"),
    ("uml.package", "Class", "Order", "uml.Class"),
    ("uml.package", "Package", "Sub", "uml.Package"),
    ("sysml.block-definition", "Package", "Sub", "uml.Package"),
):
    own_model(f"add84_{diag}_{etype}.json",
              [{"id": "sales", "type": "uml.Package", "label": "sales"},
               {"id": "root_item", "type": utype, "label": lbl}],
              [], {"id": "v", "diagram": diag, "nodeIds": ["sales", "root_item"]})
    r = ed("add_card", view="v", type=etype, label=lbl, box="sales")
    add84.append((diag, etype, r, by_id(model_now(), r["added"][0]) if isinstance(r, dict) and r.get("added") else None))
ok("edit · add_card with box succeeds across uml.class, uml.package, and sysml.block-definition when root holds a same-named element (audit 84 [4, 19])",
   all(isinstance(r, dict) and r.get("written") and [c["op"] for c in r["commands"]] == ["add", "reparent"]
       and r["commands"][1]["parent"] == "sales" and node and node.get("parent") == "sales" for _, _, r, node in add84),
   add84)

# [34] pin and unpin drawn member cards on uml.composite-structure, sysml.internal-block, and sysml.parametric
pin84 = []
for name, fname, vid, mid, col, row in (
    ("cs", "uml-composite-structure.json", "inside", "order-service.checkout", 1, 2),
    ("ibd", "sysml-internal-block.json", "inside-ebike", "ebike.battery", 1, 2),
    ("par", "sysml-parametric-frame.json", "range", "ebike.usable", 2, 3.5),
):
    edit_on(f"pin84_{name}.json", ROOT / "tests" / "fixtures" / fname)
    p1 = ed("pin", view=vid, id=mid, col=col, row=row)
    laid1 = next(v for v in model_now()["views"] if v["id"] == vid).get("layout", {})
    p0 = ed("pin", view=vid, id=mid)
    laid0 = next(v for v in model_now()["views"] if v["id"] == vid).get("layout", {})
    pin84.append((name, p1, laid1, p0, laid0))
edit_on("pin84_port.json", ROOT / "tests" / "fixtures" / "sysml-internal-block.json")
pin84_port = ed("pin", view="inside-ebike", id="ebike.battery->battery.power", col=1, row=1)
ok("edit · pin and unpin accept drawn member cards on composite-structure, internal-block, and parametric views, while refusing ports (audit 84 [34])",
   all(isinstance(p1, dict) and p1.get("written") and laid1.get(mid) == [col, row]
       and isinstance(p0, dict) and p0.get("written") and mid not in laid0
       for (_, p1, laid1, p0, laid0), (_, _, _, mid, col, row) in zip(pin84, (
           ("cs", "uml-composite-structure.json", "inside", "order-service.checkout", 1, 2),
           ("ibd", "sysml-internal-block.json", "inside-ebike", "ebike.battery", 1, 2),
           ("par", "sysml-parametric-frame.json", "range", "ebike.usable", 2, 3.5),
       )))
   and isinstance(pin84_port, str) and "is not a card on view" in pin84_port,
   [pin84, pin84_port])

# [36] describe_view lists sysml.ConstraintProperty IDs on sysml.parametric views (including parameterless blocks)
edit_on("desc84_par.json", ROOT / "tests" / "fixtures" / "sysml-parametric-frame.json")
desc84_range = mcp.call("describe_view", {"view": "range"})
desc84_delivery = mcp.call("describe_view", {"view": "delivery-frame"})
own_model("desc84_noparam.json",
          [{"id": "cb", "type": "sysml.ConstraintBlock", "label": "EmptyEq", "props": {"constraint": "x = 1"}},
           {"id": "b", "type": "sysml.Block", "label": "Bike", "members": [{"id": "b.cp1", "type": "sysml.ConstraintProperty", "label": "cp1", "props": {"valueType": "EmptyEq"}}]}],
          [], {"id": "par", "diagram": "sysml.parametric", "subject": "b", "nodeIds": ["b"]})
desc84_noparam = mcp.call("describe_view", {"view": "par"})
ok("describe_view · lists sysml.ConstraintProperty IDs on sysml.parametric views including parameterless blocks (audit 84 [36])",
   all("\nMember, port and parameter ids: " in desc84_range and f"{cid} (" in desc84_range.split("\nMember, port and parameter ids: ", 1)[1]
       for cid in ("ebike.usable", "ebike.load", "ebike.empty", "ebike.laden"))
   and all("\nMember, port and parameter ids: " in desc84_delivery and f"{cid} (" in desc84_delivery.split("\nMember, port and parameter ids: ", 1)[1]
           for cid in ("delivery-range.usable", "delivery-range.round"))
   and "Member, port and parameter ids: b.cp1 (" in desc84_noparam,
   [desc84_range, desc84_delivery, desc84_noparam])

# [35] paths, reach, and tour accept drawn member cards on composite-structure, internal-block, and parametric views
mem84 = []
for name, fname, vid, a, b, c in (
    ("cs", "uml-composite-structure.json", "inside", "order-service.checkout", "order-service.orders", "order-service.mailers"),
    ("ibd", "sysml-internal-block.json", "inside-ebike", "ebike.battery", "ebike.controller", "ebike.motor"),
    ("par", "sysml-parametric-frame.json", "range", "ebike.batteryCapacity", "ebike.usable", "ebike.empty"),
):
    edit_on(f"mem84_{name}.json", ROOT / "tests" / "fixtures" / fname)
    try:
        ps = mcp.call("paths", {"view": vid, "from": a, "to": c})
    except mcp.Fail as e:
        ps = str(e)
    try:
        rc = mcp.call("reach", {"view": vid, "card": a})
    except mcp.Fail as e:
        rc = str(e)
    mcp.want.update(view=None, highlight=None, tour=None, story=None)
    try:
        t_with = mcp.call("tour", {"view": vid, "cards": [a, b]})
    except mcp.Fail as e:
        t_with = str(e)
    mcp.want.update(view=None, highlight=None, tour=None, story=None)
    try:
        t_no = mcp.call("tour", {"cards": [a, b]})
    except mcp.Fail as e:
        t_no = str(e)
    mem84.append((name, c, ps, rc, t_with, t_no, mcp.want.get("view")))

# multi-view model: BDD + IBD both list 'ebike', tour without view resolves to 'inside-ebike' and non-adjacent tour blames only 'inside-ebike'
ibd_m = json.loads((ROOT / "tests" / "fixtures" / "sysml-internal-block.json").read_text(encoding="utf-8"))
bdd_m = json.loads((ROOT / "tests" / "fixtures" / "sysml-block-definition.json").read_text(encoding="utf-8"))
multi_m = {
    "schemaVersion": 2,
    "nodes": ibd_m["nodes"],
    "edges": [*ibd_m["edges"], *bdd_m["edges"]],
    "views": [bdd_m["views"][0], ibd_m["views"][0]],
}
(ed_dir / "multi84.json").write_text(json.dumps(multi_m), encoding="utf-8")
edit_on("multi84.json", ed_dir / "multi84.json")
mcp.want.update(view=None, highlight=None, tour=None, story=None)
multi_tour = mcp.call("tour", {"cards": ["ebike.battery", "ebike.controller"]})
multi_view = mcp.want.get("view")
try:
    mcp.call("tour", {"cards": ["ebike.battery", "ebike.motor"]}); multi_gap = None
except mcp.Fail as e:
    multi_gap = str(e)
errs84 = []
for fn, kw in (
    ("paths", {"view": "inside-ebike", "from": "ebike.battery", "to": "ghost"}),
    ("reach", {"view": "inside-ebike", "card": "ebike.battery->battery.power"}),
    ("tour", {"view": "inside-ebike", "cards": ["ebike.battery", "ebike.motor"]}),
    ("tour", {"cards": ["ebike.battery", "ghost"]}),
):
    try:
        mcp.call(fn, kw); errs84.append(None)
    except mcp.Fail as e:
        errs84.append(str(e))

# verify browser map.tour() with drawn member cards on rendered page
par_html_dir = Path(tempfile.mkdtemp())
try:
    edit_on("browser84_par.json", ROOT / "tests" / "fixtures" / "sysml-parametric-frame.json")
    par_data = json.loads(mcp.MODEL.read_text(encoding="utf-8"))
    (par_html_dir / "par.html").write_text(
        '<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="m" style="width:1000px;height:700px"></div><script type="module">\n'
        + (ROOT / "lib" / "umlimator-all.js").read_text(encoding="utf-8").replace("</script", "<\\/script")
        + "\ntry { const M = " + json.dumps(par_data)
        + "; window.H = render(document.getElementById('m'), M, { view: 'range' });\n"
        + "} catch (e) { window.TOUR_RES = { error: String(e && e.stack || e) }; }\n"
        + "</script>", encoding="utf-8")
    chrome84 = Chrome()
    try:
        _, sid84 = chrome84.open((par_html_dir / "par.html").as_uri())
        chrome84.motion(sid84, reduce=True)
        until(lambda: chrome84.eval(sid84, "Boolean(window.H || window.TOUR_RES)"))
        chrome84.eval(sid84, "window.H && (window.TOUR_RES = null, window.H.tour(['ebike.batteryCapacity', 'ebike.usable']).then(r => { window.TOUR_RES = { resolved: r, overlays: window.H.state.overlays }; }))")
        tour84_browser = until(lambda: chrome84.eval(sid84, "window.TOUR_RES"))
    finally:
        chrome84.quit()
finally:
    shutil.rmtree(par_html_dir, ignore_errors=True)

ok("paths, reach, and tour · accept drawn member cards on composite-structure, internal-block, and parametric views (audit 84 [35])",
   all(isinstance(ps, list) and any(x.get("id") == c for x in ps)
       and isinstance(rc, list) and any(x.get("id") == c for x in rc)
       and isinstance(tw, str) and tw.startswith("No page is connected")
       and isinstance(tn, str) and tn.startswith("No page is connected") and wv in ("inside", "inside-ebike", "range")
       for _, c, ps, rc, tw, tn, wv in mem84)
   and multi_tour.startswith("No page is connected") and multi_view == "inside-ebike"
   and multi_gap == "no line joins 'ebike.battery' and 'ebike.motor' on view 'inside-ebike', so a tour cannot ride from one to the other; paths() gives a route of lines between two cards"
   and "no card 'ghost'" in (errs84[0] or "") and "no card 'ebike.battery->battery.power'" in (errs84[1] or "")
   and "no line joins 'ebike.battery' and 'ebike.motor'" in (errs84[2] or "")
   and "no card 'ghost' in the model" in (errs84[3] or "")
   and isinstance(tour84_browser, dict) and tour84_browser.get("resolved") is True,
   [mem84, multi_tour, multi_view, multi_gap, errs84, tour84_browser])

mcp.MODEL, mcp.page, mcp.URL, mcp.MAPID = keep84

# ---- audit 85 [11, 18, 19, 26]: MCP discovery, refs, view_for and family-box tour routing (fixtures + inline only)
keep85 = (mcp.MODEL, mcp.page, dict(mcp.want))
mcp.page = lambda: ("v", None)
try:
    with tempfile.TemporaryDirectory() as d85:
        d85p = Path(d85)

        def call_on(model_or_path, tool_name, args=None):
            if isinstance(model_or_path, dict):
                p = d85p / "m85.json"
                p.write_text(json.dumps(model_or_path), encoding="utf-8")
                mcp.MODEL = p
            else:
                mcp.MODEL = model_or_path
            mcp.want.update(view=None, highlight=None, tour=None, story=None)
            return mcp.call(tool_name, args or {})

        # [11] sequence fragments, recursive operands, uml.InteractionUse, timing changes & constraints, and multi-view view_for
        seq_m = json.loads((ROOT / "tests" / "fixtures" / "mcp-sequence.json").read_text(encoding="utf-8"))
        k85, cards85, lines85 = mcp.known(seq_m)
        r_seq = mcp.refs(seq_m, ["f-empty", "f-pay-ok", "u1"])
        d_seq = call_on(seq_m, "describe_view", {"view": "checkout"})
        call_on(seq_m, "highlight", {"refs": ["f-pay-ok", "u1"]})
        hl_seq = dict(mcp.want.get("highlight") or {})
        ok("audit 85 [11] · sequence fragments, operands and uml.InteractionUse act as node cards in known(), refs(), highlight() and describe_view()",
           "u1" in cards85 and "u1" not in lines85 and {"f-empty", "f-pay-ok", "u1"} <= k85
           and r_seq == [{"type": "node", "id": "f-empty"}, {"type": "node", "id": "f-pay-ok"}, {"type": "node", "id": "u1"}]
           and "\nElement ids: " in d_seq and "u1 (" in d_seq and "f-pay-ok (" in d_seq
           and hl_seq.get("view") == "checkout" and hl_seq.get("refs") == [{"type": "node", "id": "f-pay-ok"}, {"type": "node", "id": "u1"}],
           (r_seq, d_seq[-200:], hl_seq))

        seq_tm = {
            "schemaVersion": 2,
            "nodes": [
                {"id": "c1", "type": "uml.Lifeline", "label": "Client"},
                {"id": "s1", "type": "uml.Lifeline", "label": "Server"},
                {"id": "tm1", "type": "uml.Lifeline", "label": "State"},
            ],
            "edges": [{"id": "iu-ext", "type": "uml.InteractionUse", "label": "RefLogin", "props": {"covers": ["c1", "s1"]}}],
            "views": [
                {"id": "seq-a", "diagram": "uml.sequence", "nodeIds": ["c1", "s1"], "edges": [{"id": "m1", "type": "uml.Message", "from": "c1", "to": "s1", "label": "hi"}]},
                {"id": "seq-b", "diagram": "uml.sequence", "nodeIds": ["c1", "s1"], "edges": ["iu-ext", {"id": "m2", "type": "uml.Message", "from": "c1", "to": "s1", "label": "login", "parent": "op-in"}],
                 "fragments": [
                     {"id": "fr-outer", "type": "uml.CombinedFragment", "props": {"operator": "alt"},
                      "members": [{"id": "op-outer", "type": "uml.InteractionOperand", "label": "ok",
                                   "members": [{"id": "op-nested", "type": "uml.InteractionOperand", "label": "nested"}]}]},
                     {"id": "fr-inner", "type": "uml.CombinedFragment", "parent": "op-outer", "props": {"operator": "opt"},
                      "members": [{"id": "op-in", "type": "uml.InteractionOperand", "label": "retry"}]},
                 ]},
                {"id": "tm-v", "diagram": "uml.timing", "nodeIds": ["tm1"],
                 "timeline": {"ruler": {"unit": "ms"}, "changes": [{"id": "chg0", "lifeline": "tm1", "at": 0, "state": "Idle"}, {"id": "chg1", "lifeline": "tm1", "at": 5, "state": "Busy"}],
                              "constraints": [{"id": "cns1", "type": "uml.DurationConstraint", "from": "chg0", "to": "chg1", "label": "{<= 5ms}"}]}},
            ],
        }
        r_tm = mcp.refs(seq_tm, ["fr-outer", "op-nested", "op-in", "iu-ext", "chg1", "cns1"])
        vf_11 = [mcp.view_for(seq_tm, mcp.refs(seq_tm, [x]), "seq-a") for x in ("op-in", "op-nested", "iu-ext", "chg1", "cns1")]
        d_tm = call_on(seq_tm, "describe_view", {"view": "tm-v"})
        ok("audit 85 [11] · nested operands, model-edge InteractionUse refs, and timing changes/constraints route view_for() and appear in describe_view()",
           all(r.get("type") == "node" for r in r_tm) and vf_11 == ["seq-b", "seq-b", "seq-b", "tm-v", "tm-v"]
           and "\nElement ids: " in d_tm and "chg1 (" in d_tm and "cns1 (" in d_tm,
           (r_tm, vf_11, d_tm[-200:]))

        # [18] story_from_flow() -> tour() & highlight() over geo.families boxes (bpmn.SubProcess + containers)
        bp_m = json.loads((ROOT / "tests" / "fixtures" / "bpmn-gallery.json").read_text(encoding="utf-8"))
        fl18 = call_on(bp_m, "story_from_flow", {"view": "order-to-shipment-expanded"})
        pick_step = next(s for s in fl18["steps"] if s.get("select") == "pick-pack")
        next_step = next(s for s in fl18["steps"] if isinstance(s.get("tour"), list) and s["tour"][0] == "pick-pack")
        t18_a = call_on(bp_m, "tour", {"cards": pick_step["tour"], "view": "order-to-shipment-expanded"})
        t18_b = call_on(bp_m, "tour", {"cards": next_step["tour"], "view": "order-to-shipment-expanded"})
        mcp.MODEL = ROOT / "tests" / "fixtures" / "bpmn-gallery.json"
        mcp.want.update(view="order-to-shipment-expanded", highlight=None, tour=None, story=None)
        mcp.call("tour", {"cards": pick_step["tour"]})
        t18_cur = mcp.want["view"]
        mcp.want.update(view="order-to-shipment", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": [{"type": "container", "id": "pick-pack"}]})
        hl18 = dict(mcp.want.get("highlight") or {})
        ok("audit 85 [18] · story_from_flow() tour steps and container highlight accept expanded bpmn.SubProcess geo.families boxes",
           pick_step["tour"] == ["fork", "pick-pack"] and next_step["tour"] == ["pick-pack", "bp-join"]
           and t18_a.startswith("No page") and t18_b.startswith("No page") and t18_cur == "order-to-shipment-expanded"
           and hl18.get("view") == "order-to-shipment-expanded",
           (pick_step, next_step, t18_a, t18_b, t18_cur, hl18))

        # [19] sysml.requirement containment & c4 implied derived edges in paths()/reach() -> refs()/highlight() & view_for()
        rq_m = json.loads((ROOT / "tests" / "fixtures" / "sysml-requirement.json").read_text(encoding="utf-8"))
        rq_p = call_on(rq_m, "paths", {"view": "requirements", "from": "search-speed", "to": "ordering"})
        rq_r = call_on(rq_m, "reach", {"view": "requirements", "card": "search-speed"})
        rq_edges = [r["ids"][0] for r in rq_p if r.get("type") == "edge"]
        call_on(rq_m, "highlight", {"refs": rq_p})
        hl19_p = dict(mcp.want.get("highlight") or {})
        call_on(rq_m, "highlight", {"refs": rq_edges})
        hl19_bare = dict(mcp.want.get("highlight") or {})
        rq_multi = {**rq_m, "views": [{"id": "notes", "diagram": "map", "nodeIds": ["ordering", "search"]}, *rq_m["views"]]}
        vf19_rq = mcp.view_for(rq_multi, mcp.refs(rq_multi, [{"type": "edge", "ids": ["ordering->search"]}]), "notes")

        c4_m = json.loads((ROOT / "tests" / "fixtures" / "c4-gallery.json").read_text(encoding="utf-8"))
        c4_p = call_on(c4_m, "paths", {"view": "containers", "from": "api", "to": "mail"})
        c4_r = call_on(c4_m, "reach", {"view": "containers", "card": "api"})
        c4_r_refs = mcp.refs(c4_m, c4_r)
        call_on(c4_m, "highlight", {"refs": ["api->mail"]})
        hl19_c4 = dict(mcp.want.get("highlight") or {})
        vf19_c4 = mcp.view_for(c4_m, [{"type": "edge", "ids": ["api->mail"]}], "placing-an-order")
        ok("audit 85 [19] · derived sysml.requirement containment edges and c4 implied edges round-trip from paths()/reach() through refs()/highlight() and view_for()",
           rq_edges == ["ordering->search", "search->search-speed"] and len(mcp.refs(rq_m, rq_r)) == len(rq_r)
           and hl19_p.get("view") == "requirements" and hl19_bare.get("refs") == [{"type": "edge", "ids": ["ordering->search"]}, {"type": "edge", "ids": ["search->search-speed"]}]
           and vf19_rq == "requirements" and len(c4_r_refs) == len(c4_r) and any(r.get("ids") == ["api->mail"] for r in c4_p)
           and hl19_c4.get("view") == "containers" and vf19_c4 == "containers",
           (rq_edges, hl19_bare, vf19_rq, hl19_c4, vf19_c4))

        # [26] bare string ids of drawn member cards (part, sysml-constraint) & multi-view view_for routing to IBD/parametric/composite
        ibd_m = json.loads((ROOT / "tests" / "fixtures" / "sysml-internal-block.json").read_text(encoding="utf-8"))
        par_m = json.loads((ROOT / "tests" / "fixtures" / "sysml-parametric-frame.json").read_text(encoding="utf-8"))
        cmp_m = json.loads((ROOT / "tests" / "fixtures" / "uml-composite-structure.json").read_text(encoding="utf-8"))
        call_on(ibd_m, "highlight", {"refs": ["ebike.battery", "ebike.controller"]})
        hl26_ibd = dict(mcp.want.get("highlight") or {})
        call_on(par_m, "highlight", {"refs": ["ebike.usable", "ebike.batteryCapacity"]})
        hl26_par = dict(mcp.want.get("highlight") or {})
        call_on(cmp_m, "highlight", {"refs": ["order-service.checkout", "order-service.pricing"]})
        hl26_cmp = dict(mcp.want.get("highlight") or {})

        combo_nodes = []
        seen_nid = set()
        for n in [*ibd_m["nodes"], *par_m["nodes"]]:
            if n["id"] not in seen_nid:
                seen_nid.add(n["id"]); combo_nodes.append(json.loads(json.dumps(n)))
            elif n["id"] == "ebike":
                # merge ebike members from parametric frame into ebike card so both part and constraint members belong to ebike
                eb = next(x for x in combo_nodes if x["id"] == "ebike")
                mems = {x["id"] for x in eb.get("members") or []}
                eb["members"] = [*(eb.get("members") or []), *(x for x in n.get("members") or [] if x["id"] not in mems)]
        combo_edges = []
        seen_eid = set()
        for e in [*(ibd_m.get("edges") or []), *(par_m.get("edges") or [])]:
            if e["id"] not in seen_eid:
                seen_eid.add(e["id"]); combo_edges.append(e)
        combo_m = {
            "schemaVersion": 2,
            "nodes": combo_nodes,
            "edges": combo_edges,
            "views": [
                {"id": "blocks", "diagram": "sysml.block-definition", "nodeIds": ["ebike", "battery"]},
                ibd_m["views"][0],
                par_m["views"][0],
            ],
        }
        combo_p = d85p / "combo26.json"
        combo_p.write_text(json.dumps(combo_m), encoding="utf-8")
        vf26_ibd = mcp.view_for(combo_m, mcp.refs(combo_m, ["ebike.battery"]), "blocks")
        vf26_par = mcp.view_for(combo_m, mcp.refs(combo_m, ["ebike.usable"]), "blocks")
        vf26_dict = mcp.view_for(combo_m, [{"type": "node", "id": "ebike.battery"}], "blocks")
        mcp.MODEL = combo_p
        mcp.want.update(view="blocks", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": ["ebike.battery"]})
        hl26_combo_ibd = dict(mcp.want.get("highlight") or {})
        mcp.want.update(view="blocks", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": ["ebike.usable"]})
        hl26_combo_par = dict(mcp.want.get("highlight") or {})
        cmp_combo = {
            **cmp_m,
            "views": [{"id": "classes", "diagram": "uml.class", "nodeIds": ["order-service", "checkout-flow"]}, cmp_m["views"][0]],
        }
        vf26_cmp = mcp.view_for(cmp_combo, mcp.refs(cmp_combo, ["order-service.checkout"]), "classes")
        ok("audit 85 [26] · bare string member card ids (part, sysml-constraint) highlight cleanly and view_for() routes to IBD/parametric/composite instead of BDD/class views",
           hl26_ibd.get("refs") == [{"type": "node", "id": "ebike.battery"}, {"type": "node", "id": "ebike.controller"}]
           and hl26_par.get("refs") == [{"type": "node", "id": "ebike.usable"}, {"type": "node", "id": "ebike.batteryCapacity"}]
           and hl26_cmp.get("refs") == [{"type": "node", "id": "order-service.checkout"}, {"type": "node", "id": "order-service.pricing"}]
           and vf26_ibd == "inside-ebike" and vf26_par == "range" and vf26_dict == "inside-ebike" and vf26_cmp == cmp_m["views"][0]["id"]
           and hl26_combo_ibd.get("view") == "inside-ebike" and hl26_combo_par.get("view") == "range",
           (hl26_ibd, hl26_par, hl26_cmp, vf26_ibd, vf26_par, vf26_dict, vf26_cmp, hl26_combo_ibd, hl26_combo_par))

        # audit 86 [19]: view_for() checks per-view drawn edges on map views (v.edges filter, inline v.edges, container boxHolds, empty containers, self-loops)
        m_filt = {
            "title": "Filtered",
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}, {"id": "c", "label": "C"}],
            "edges": [{"id": "e1", "from": "a", "to": "b", "label": "E1"}, {"id": "e2", "from": "a", "to": "c", "label": "E2"}],
            "views": [
                {"id": "v1", "title": "V1", "nodeIds": ["a", "b", "c"], "edges": ["e1"]},
                {"id": "v2", "title": "V2", "nodeIds": ["a", "b", "c"], "edges": ["e1", "e2"]},
                {"id": "v3", "title": "V3", "nodeIds": ["a", "b", "c"], "edges": []},
            ],
        }
        m_local = {
            "title": "Local",
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}, {"id": "c", "label": "C"}],
            "edges": [{"id": "e1", "from": "a", "to": "b", "label": "E1"}],
            "views": [
                {"id": "v1", "title": "V1", "nodeIds": ["a", "b", "c"]},
                {"id": "v2", "title": "V2", "nodeIds": ["a", "b", "c"],
                 "edges": [{"id": "e2", "from": "a", "to": "c", "label": "E2"}, {"from": "a", "to": "c", "label": "Idless"}]},
            ],
        }
        m_pc = {
            "title": "Parent-Child",
            "nodes": [{"id": "p", "label": "Parent"}, {"id": "ch", "label": "Child"}],
            "edges": [{"id": "pc", "from": "p", "to": "ch", "label": "holds"}],
            "views": [
                {"id": "v1", "title": "Grouped", "nodeIds": ["ch"], "containers": [{"id": "p", "label": "Parent", "nodeIds": ["ch"]}]},
                {"id": "v2", "title": "Flat", "nodeIds": ["p", "ch"]},
            ],
        }
        m_nested_pc = {
            "title": "Nested Parent-Child",
            "nodes": [{"id": "outer", "label": "Outer"}, {"id": "ch", "label": "Child"}],
            "edges": [{"id": "npc", "from": "outer", "to": "ch", "label": "holds"}],
            "views": [
                {"id": "v1", "title": "Nested", "nodeIds": ["ch"],
                 "containers": [{"id": "outer", "label": "Outer", "nodeIds": []},
                                {"id": "inner", "label": "Inner", "parent": "outer", "nodeIds": ["ch"]}]},
                {"id": "v2", "title": "Flat", "nodeIds": ["outer", "ch"]},
            ],
        }
        m_empty_box = {
            "title": "Empty Box",
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "eb", "from": "a", "to": "box1", "label": "uses"}],
            "views": [
                {"id": "v1", "title": "Empty", "nodeIds": ["a"], "containers": [{"id": "box1", "label": "Box 1", "nodeIds": []}]},
                {"id": "v2", "title": "Full", "nodeIds": ["a", "b"], "containers": [{"id": "box1", "label": "Box 1", "nodeIds": ["b"]}]},
            ],
        }
        m_self = {
            "schemaVersion": 2,
            "nodes": [{"id": "a", "type": "uml.State", "label": "A"}],
            "edges": [{"id": "self", "type": "uml.Transition", "from": "a", "to": "a", "label": "tick"}],
            "views": [
                {"id": "v1", "title": "Map", "diagram": "map", "nodeIds": ["a"]},
                {"id": "v2", "title": "State", "diagram": "uml.state-machine", "nodeIds": ["a"]},
            ],
        }
        vf86_checks = []
        for label86, mod86, eid86, cur86, want86 in [
            ("filtered", m_filt, "e2", "v1", "v2"),
            ("empty-edges", m_filt, "e1", "v3", "v1"),
            ("inline-id", m_local, "e2", "v1", "v2"),
            ("inline-idless", m_local, "a->c#1", "v1", "v2"),
            ("parent-child", m_pc, "pc", "v1", "v2"),
            ("nested-parent-child", m_nested_pc, "npc", "v1", "v2"),
            ("empty-container", m_empty_box, "eb", "v1", "v2"),
            ("self-loop-map-vs-typed", m_self, "self", "v1", "v2"),
        ]:
            got_vf = mcp.view_for(mod86, mcp.refs(mod86, [eid86]), cur86)
            got_all = mcp.view_for(mod86, mcp.refs(mod86, [eid86]), cur86, every_view=True)
            p86 = d85p / f"m86_{label86}.json"
            p86.write_text(json.dumps(mod86), encoding="utf-8")
            mcp.MODEL = p86
            mcp.want.update(view=cur86, highlight=None, tour=None, story=None)
            mcp.call("highlight", {"refs": [eid86]})
            got_hl = mcp.want.get("view")
            # Cross-check against u.layout(): the chosen view draws eid86 and cur86 does not
            cur_drawn = mcp.script("return (u.layout(a[0], a[1]).edges || []).flatMap(e => e.ids || []);", mod86, cur86)
            want_drawn = mcp.script("return (u.layout(a[0], a[1]).edges || []).flatMap(e => e.ids || []);", mod86, want86)
            vf86_checks.append((label86, got_vf == want86, got_all == [want86] if label86 != "empty-edges" else got_all == ["v1", "v2"],
                                got_hl == want86, eid86 not in cur_drawn and eid86 in want_drawn,
                                (got_vf, got_all, got_hl, cur_drawn, want_drawn)))

        integ86 = json.loads((ROOT / "tests" / "fixtures" / "integration.json").read_text(encoding="utf-8"))
        integ_vf = [
            mcp.view_for(integ86, mcp.refs(integ86, ["api-s1"]), "overview"),
            mcp.view_for(integ86, mcp.refs(integ86, ["checkout-c2"]), "overview"),
            mcp.view_for(integ86, mcp.refs(integ86, ["e8"]), "api"),
            mcp.view_for(integ86, [{"type": "edge", "ids": ["e8"]}], "api"),
        ]
        # Multi-view typed port vs map owner card: a port drawn on a typed view routes there instead of the map view
        m_port_mix = {
            "schemaVersion": 2,
            "nodes": [
                {"id": "c1", "type": "uml.Component", "label": "C1", "members": [{"id": "c1.p", "type": "uml.Port", "label": "P"}]},
                {"id": "c2", "type": "uml.Component", "label": "C2"},
            ],
            "edges": [{"id": "e_port", "type": "uml.Dependency", "from": "c1.p", "to": "c2"}],
            "views": [
                {"id": "v1", "diagram": "map", "nodeIds": ["c1", "c2"]},
                {"id": "v2", "diagram": "uml.component", "nodeIds": ["c1", "c2"]},
            ],
        }
        vf_port_mix = mcp.view_for(m_port_mix, mcp.refs(m_port_mix, ["e_port"]), "v1")
        ok("audit 86 [19] · view_for() checks per-view drawn edges on map views (filters, inline edges, container boxHolds, empty containers, self-loops, integration fixture)",
           all(c[1] and c[2] and c[3] and c[4] for c in vf86_checks)
           and integ_vf == ["api", "checkout", "overview", "overview"] and vf_port_mix == "v2",
           (vf86_checks, integ_vf, vf_port_mix))

        # audit 87 [24]: view_inventory() v_boxes excludes undrawn empty/unlisted/nested-empty map containers and ignored typed-view containers
        m_box87 = {
            "title": "Empty Box Routing",
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "ab_box", "from": "a", "to": "box1", "label": "uses"}],
            "views": [
                {
                    "id": "v1", "title": "Empty", "nodeIds": ["a"],
                    "containers": [
                        {"id": "box1", "label": "Box 1", "nodeIds": []},
                        {"id": "box_unlisted", "label": "Unlisted", "nodeIds": ["b"]},
                        {"id": "box_ghost", "label": "Ghost", "nodeIds": ["ghost"]},
                        {"id": "outer_empty", "label": "Outer Empty", "nodeIds": []},
                        {"id": "inner_empty", "label": "Inner Empty", "parent": "outer_empty", "nodeIds": []},
                    ],
                },
                {
                    "id": "v2", "title": "Populated", "nodeIds": ["a", "b"],
                    "containers": [
                        {"id": "box1", "label": "Box 1", "nodeIds": ["b"]},
                        {"id": "box_unlisted", "label": "Unlisted", "nodeIds": ["b"]},
                        {"id": "outer_pop", "label": "Outer Pop", "nodeIds": []},
                        {"id": "inner_pop", "label": "Inner Pop", "parent": "outer_pop", "nodeIds": ["b"]},
                    ],
                },
            ],
            "root": "v1",
        }
        p_box87 = d85p / "m_box87.json"
        p_box87.write_text(json.dumps(m_box87), encoding="utf-8")
        mcp.MODEL = p_box87
        _, _, _, _, _, vb87 = mcp.view_inventory(m_box87)
        vf87_box = mcp.view_for(m_box87, [{"type": "container", "id": "box1"}], "v1")
        vf87_unlisted = mcp.view_for(m_box87, [{"type": "container", "id": "box_unlisted"}], "v1")
        vf87_nested = mcp.view_for(m_box87, [{"type": "container", "id": "outer_pop"}], "v1")
        mcp.want.update(view="v1", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": [{"type": "container", "id": "box1"}]})
        hl87_box_view = mcp.want["view"]
        mcp.want.update(view="v1", highlight=None, tour=None, story=None)
        mcp.call("tour", {"cards": ["a", "box1"]})
        tour87_box_view = mcp.want["view"]
        try:
            mcp.call("tour", {"cards": ["a", "box1"], "view": "v1"}); tour87_v1 = None
        except mcp.Fail as e:
            tour87_v1 = str(e)
        m_only_empty = {
            "nodes": [{"id": "a", "label": "A"}], "edges": [],
            "views": [{"id": "v1", "nodeIds": ["a"], "containers": [{"id": "box1", "label": "Box", "nodeIds": []}]}],
        }
        p_empty = d85p / "m_only_empty.json"; p_empty.write_text(json.dumps(m_only_empty), encoding="utf-8")
        mcp.MODEL = p_empty
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        try:
            mcp.call("highlight", {"refs": [{"type": "container", "id": "box1"}]}); empty_only_err = None
        except mcp.Fail as e:
            empty_only_err = str(e)

        pkg_min = json.loads((ROOT / "tests" / "package-minimal.json").read_text(encoding="utf-8"))
        _, _, _, td_pkg, _, vb_pkg = mcp.view_inventory(pkg_min)
        m_pkg_map = {
            "schemaVersion": 2,
            "nodes": [{"id": "p1", "type": "uml.Package", "label": "P1"}, {"id": "c1", "type": "uml.Class", "label": "C1"}],
            "edges": [],
            "views": [
                {"id": "v_pkg", "diagram": "uml.package", "nodeIds": ["p1", "c1"], "containers": [{"id": "drawn", "label": "Ignored", "nodeIds": ["c1"]}]},
                {"id": "v_map", "diagram": "map", "nodeIds": ["c1"], "containers": [{"id": "drawn", "label": "Real", "nodeIds": ["c1"]}]},
            ],
            "root": "v_pkg",
        }
        p_pm = d85p / "m_pkg_map.json"; p_pm.write_text(json.dumps(m_pkg_map), encoding="utf-8")
        mcp.MODEL = p_pm
        _, _, _, _, _, vb_pm = mcp.view_inventory(m_pkg_map)
        mcp.want.update(view="v_pkg", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": [{"type": "container", "id": "drawn"}]})
        hl87_pkg_map = mcp.want["view"]
        ok("audit 87 [24] · view_inventory() v_boxes excludes undrawn empty/unlisted/nested-empty map boxes and ignored typed-view containers",
           vb87["v1"] == set() and vb87["v2"] == {"box1", "box_unlisted", "outer_pop", "inner_pop"}
           and vf87_box == "v2" and vf87_unlisted == "v2" and vf87_nested == "v2"
           and hl87_box_view == "v2" and tour87_box_view == "v2" and tour87_v1 == "no card 'box1' on view 'v1'"
           and empty_only_err and "no card, line or box in the model" in empty_only_err
           and "drawn" not in vb_pkg["boxes"] and vb_pkg["boxes"] == set(td_pkg["boxes"]["boxes"])
           and vb_pm["v_pkg"] == set() and vb_pm["v_map"] == {"drawn"} and hl87_pkg_map == "v_map",
           (vb87, vf87_box, hl87_box_view, tour87_box_view, tour87_v1, empty_only_err, vb_pkg["boxes"], vb_pm, hl87_pkg_map))

        # audit 87 [25]: highlight() fails cleanly when omitted view matches no single view (cross-view, orphan, undrawn loop, mixed Ref.view, 0-view), while preserving highlight([])
        m_split87 = {
            "title": "Split Views",
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}, {"id": "c", "label": "C"}, {"id": "orphan", "label": "Orphan"}],
            "edges": [{"id": "self_a", "from": "a", "to": "a", "label": "loop"}],
            "views": [{"id": "v1", "nodeIds": ["a"]}, {"id": "v2", "nodeIds": ["b"]}, {"id": "v3", "nodeIds": ["c"]}],
            "root": "v3",
        }
        p_split87 = d85p / "m_split87.json"; p_split87.write_text(json.dumps(m_split87), encoding="utf-8")
        mcp.MODEL = p_split87
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        rpc_err87 = mcp.answer(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "highlight", "arguments": {"refs": ["a", "b"]}}}).encode())
        want_fresh87 = dict(mcp.want)
        mcp.call("show_view", {"view": "v3"})
        errs25 = []
        for bad_refs in (["a", "b"], ["orphan"], ["self_a"], [{"type": "node", "id": "a", "view": "v1"}, {"type": "node", "id": "b", "view": "v2"}]):
            try:
                mcp.call("highlight", {"refs": bad_refs}); errs25.append(None)
            except mcp.Fail as e:
                errs25.append(str(e))
        want_after_v3 = dict(mcp.want)
        hl25_empty_said = mcp.call("highlight", {"refs": []})
        want_empty25 = dict(mcp.want)
        m_noview = {"nodes": [{"id": "a"}], "edges": [], "views": []}
        p_nv = d85p / "m_noview.json"; p_nv.write_text(json.dumps(m_noview), encoding="utf-8")
        mcp.MODEL = p_nv; mcp.want.update(view=None, highlight=None, tour=None, story=None)
        try:
            mcp.call("highlight", {"refs": []}); noview_err = None
        except mcp.Fail as e:
            noview_err = str(e)
        ok("audit 87 [25] · highlight() raises Fail on unmatched omitted-view refs without altering want, while preserving highlight(refs=[]) on views",
           rpc_err87.get("result", {}).get("isError") is True
           and "no view shows all these cards and lines" in rpc_err87["result"]["content"][0]["text"]
           and want_fresh87 == {"view": None, "highlight": None, "tour": None, "story": None}
           and all(isinstance(e, str) and "no view shows all these cards and lines" in e for e in errs25)
           and want_after_v3 == {"view": "v3", "highlight": None, "tour": None, "story": None}
           and hl25_empty_said.startswith("No page is connected")
           and want_empty25 == {"view": "v3", "highlight": {"refs": [], "view": "v3"}, "tour": None, "story": None}
           and isinstance(noview_err, str) and "no view shows all these cards and lines" in noview_err,
           (rpc_err87, want_fresh87, errs25, want_after_v3, want_empty25, noview_err))

        # audit 87 [26]: map_edges_by_view() filters member-to-owner, owner-to-member, same-card member-to-member, and part-resolved self-loops on map views
        m_loop26 = {
            "schemaVersion": 2,
            "nodes": [
                {"id": "c1", "type": "uml.State", "label": "C1", "members": [{"id": "c1.r", "type": "uml.Region", "label": "R"}]},
                {"id": "c2", "type": "uml.State", "label": "C2"},
            ],
            "edges": [{"id": "e_loop", "type": "uml.Transition", "from": "c1.r", "to": "c1", "label": "internal"}],
            "views": [{"id": "v_map", "title": "Map", "diagram": "map", "nodeIds": ["c1", "c2"]}],
        }
        m_valid26 = {
            "schemaVersion": 2,
            "nodes": [
                {
                    "id": "c1", "type": "uml.Component", "label": "C1",
                    "members": [
                        {"id": "c1.p1", "type": "uml.Port", "label": "P1", "members": [{"id": "c1.p1.q", "type": "uml.Port", "label": "Q"}]},
                        {"id": "c1.p2", "type": "uml.Port", "label": "P2"},
                        {"id": "c1.part", "type": "uml.Property", "label": "part"},
                    ],
                },
                {"id": "c2", "type": "uml.Component", "label": "C2"},
                {"id": "t", "type": "uml.Class", "label": "T", "members": [{"id": "t.r", "type": "uml.Port", "label": "R"}]},
            ],
            "edges": [
                {"id": "e_po", "type": "uml.Dependency", "from": "c1.p1", "to": "c1"},
                {"id": "e_op", "type": "uml.Dependency", "from": "c1", "to": "c1.p1"},
                {"id": "e_pp", "type": "uml.Dependency", "from": "c1.p1", "to": "c1.p2"},
                {"id": "e_deep", "type": "uml.Dependency", "from": "c1.p1.q", "to": "c1.p2"},
                {"id": "e_part", "type": "uml.Dependency", "from": "t.r", "to": "c1.p1", "props": {"ends": {"from": {"part": "c1.part"}}}},
                {"id": "e_pc2", "type": "uml.Dependency", "from": "c1.p1", "to": "c2"},
            ],
            "views": [
                {"id": "v_other", "diagram": "map", "nodeIds": ["c2"]},
                {"id": "v_map", "diagram": "map", "nodeIds": ["c1", "c2"]},
                {"id": "v_cls", "diagram": "uml.class", "nodeIds": ["c1", "c2"]},
            ],
            "root": "v_other",
        }
        p_v26 = d85p / "m_valid26.json"; p_v26.write_text(json.dumps(m_valid26), encoding="utf-8")
        mcp.MODEL = p_v26
        val26 = mcp.node("validate", m_valid26)
        drawn_vmap26 = mcp.script("return (u.layout(a[0], 'v_map').edges || []).map(e => e.ids);", m_valid26)
        me_loop26 = mcp.map_edges_by_view(m_loop26)
        vf_loop26 = mcp.view_for(m_loop26, mcp.refs(m_loop26, ["e_loop"]), "v_map")
        me_valid26 = mcp.map_edges_by_view(m_valid26)
        vf_valid26 = [mcp.view_for(m_valid26, mcp.refs(m_valid26, [eid]), "v_other") for eid in ("e_po", "e_op", "e_pp", "e_deep", "e_part")]
        hl_fail26 = []
        for eid in ("e_po", "e_pp", "e_part"):
            mcp.want.update(view="v_other", highlight=None, tour=None, story=None)
            try:
                mcp.call("highlight", {"refs": [eid]}); hl_fail26.append(None)
            except mcp.Fail as e:
                hl_fail26.append((str(e), mcp.want["view"]))
        # Typed self-loop view remains intact alongside map view
        m_tloop = {
            "schemaVersion": 2,
            "nodes": [{"id": "s1", "type": "uml.State", "label": "S1", "members": [{"id": "s1.r", "type": "uml.Region", "label": "R"}]}],
            "edges": [{"id": "t_self", "type": "uml.Transition", "from": "s1", "to": "s1", "label": "tick"}],
            "views": [{"id": "v_m", "diagram": "map", "nodeIds": ["s1"]}, {"id": "v_sm", "diagram": "uml.state-machine", "nodeIds": ["s1"]}],
        }
        me_tloop = mcp.map_edges_by_view(m_tloop)
        vf_tloop = mcp.view_for(m_tloop, mcp.refs(m_tloop, ["t_self"]), "v_m")
        ok("audit 87 [26] · map_edges_by_view() excludes member-resolved self-loops on map views while preserving cross-card edges and typed self-loops",
           val26 == [] and drawn_vmap26 == []
           and me_loop26 == {"v_map": set()} and vf_loop26 is None
           and me_valid26["v_other"] == set() and me_valid26["v_map"] == set()
           and all(x is None for x in vf_valid26)
           and all(isinstance(msg, str) and "no view shows all these cards and lines" in msg and wv == "v_other" for msg, wv in hl_fail26)
           and me_tloop["v_m"] == set() and "t_self" in me_tloop["v_sm"] and vf_tloop == "v_sm",
           (val26, drawn_vmap26, me_loop26, vf_loop26, me_valid26, vf_valid26, hl_fail26, me_tloop, vf_tloop))

        # audit 87 [14]: story_from_diff on typed C4 boundary box rename emits diff-c4-containers and play_story accepts it
        c4_base = ROOT / "tests" / "fixtures" / "bookshop-c4.json"
        c4_mod = json.loads(c4_base.read_text(encoding="utf-8"))
        next(n for n in c4_mod["nodes"] if n["id"] == "c4-bookshop")["label"] = "Bookshop v2"
        p_c4m = d85p / "c4_after.json"
        p_c4m.write_text(json.dumps(c4_mod), encoding="utf-8")
        mcp.MODEL = p_c4m
        sd14 = mcp.call("story_from_diff", {"other_model_path": str(c4_base), "view": "c4-containers"})
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        mcp.call("play_story", {"story": sd14})
        ok("audit 87 [14] · story_from_diff emits C4 boundary box step and play_story accepts it",
           sd14["id"] == "diff-c4-containers" and sd14["steps"][0]["select"] == "c4-bookshop"
           and "renamed from Bookshop" in sd14["steps"][0]["caption"]
           and (mcp.want.get("story") or {}).get("story", {}).get("id") == "diff-c4-containers", (sd14, mcp.want.get("story")))

        # audit 87 [28]: play_story accepts container box & composite member part stops, and rejects empty box & unknown container Refs
        mcp.MODEL = p_box87
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        mcp.call("play_story", {"story": {"id": "box-s", "steps": [{"view": "v2", "select": "box1", "highlight": ["a", "box1"], "tour": ["a", "box1"], "camera": {"card": "box1"}}]}})
        want_box28 = (mcp.want.get("story") or {}).get("story", {}).get("id")
        errs28 = []
        for bad_st in [
            {"id": "bad-box", "steps": [{"view": "v2", "select": {"type": "container", "id": "NOPE"}}]},
            {"id": "empty-box", "steps": [{"view": "v1", "select": "box1"}]},
        ]:
            try:
                mcp.call("play_story", {"story": bad_st})
                errs28.append(None)
            except mcp.Fail as e:
                errs28.append(str(e))
        comp_m = json.loads((ROOT / "tests" / "fixtures" / "uml-composite-structure.json").read_text(encoding="utf-8"))
        p_comp28 = d85p / "comp28.json"
        p_comp28.write_text(json.dumps(comp_m), encoding="utf-8")
        mcp.MODEL = p_comp28
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        mcp.call("play_story", {"story": {"id": "part-s", "steps": [{"view": "inside", "select": "order-service.checkout", "highlight": ["order-service.checkout", "order-service.pricing"], "tour": ["order-service.checkout", "order-service.pricing"], "camera": {"card": "order-service.checkout"}}]}})
        want_comp28 = (mcp.want.get("story") or {}).get("story", {}).get("id")
        ok("audit 87 [28] · play_story accepts container box & composite member part stops and rejects empty box & NOPE container Refs",
           want_box28 == "box-s" and len(errs28) == 2 and all(isinstance(x, str) for x in errs28)
           and "NOPE" in errs28[0] and "box1" in errs28[1] and want_comp28 == "part-s",
           (want_box28, errs28, want_comp28))

        # audit 88 [1]: story_from_diff & story_from_flow on map container boxes + play_story
        at_base = ROOT / "tests" / "fixtures" / "atlas-overview.json"
        at_mod = json.loads(at_base.read_text(encoding="utf-8"))
        next(v for v in at_mod["views"] if v["id"] == "machines")["containers"][0]["label"] = "Handle v2"
        p_atm = d85p / "at_after.json"
        p_atm.write_text(json.dumps(at_mod), encoding="utf-8")
        mcp.MODEL = p_atm
        sd88_1 = mcp.call("story_from_diff", {"other_model_path": str(at_base), "view": "machines"})
        sf88_raw = mcp.call("story_from_flow", {"view": "machines"})
        at_sub = json.loads(json.dumps(at_mod))
        mv = next(v for v in at_sub["views"] if v["id"] == "machines")
        mv["edges"] = [e for e in mv["edges"] if e["id"] in ("c1", "c2", "c6")]
        p_ats = d85p / "at_sub.json"
        p_ats.write_text(json.dumps(at_sub), encoding="utf-8")
        mcp.MODEL = p_ats
        sf88_1 = mcp.call("story_from_flow", {"view": "machines"})
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        mcp.call("play_story", {"story": sf88_1})
        mcp.MODEL = p_atm
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        mcp.call("play_story", {"story": sd88_1})
        mcp.call("play_story", {"story": sf88_raw})
        ok("audit 88 [1] · story_from_diff & story_from_flow cover map container boxes and play_story accepts them",
           sd88_1["steps"][0]["select"] == "handle" and "Handle v2" in sd88_1["steps"][0]["caption"]
           and any(st.get("select") == "handle" for st in sf88_1["steps"]),
           (sd88_1, sf88_1, sf88_raw))

        # audit 88 [9]: story_from_diff on uml.timing changes/unit/deleted-lifeline and uml.sequence unwrapped fragment
        tm_base = ROOT / "tests" / "fixtures" / "integration.json"
        tm_mod = json.loads(tm_base.read_text(encoding="utf-8"))
        dl_m = next(v for v in tm_mod["views"] if v["id"] == "dock-latch")
        dl_m["timeline"]["changes"][0]["state"] = "Charging"
        dl_m["timeline"]["unit"] = "s"
        p_tmm = d85p / "tm_after.json"
        p_tmm.write_text(json.dumps(tm_mod), encoding="utf-8")
        mcp.MODEL = p_tmm
        sd88_tm = mcp.call("story_from_diff", {"other_model_path": str(tm_base), "view": "dock-latch"})
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        mcp.call("play_story", {"story": sd88_tm})

        sq_base = ROOT / "tests" / "fixtures" / "mcp-sequence.json"
        sq_mod = json.loads(sq_base.read_text(encoding="utf-8"))
        sq_mod["views"][0]["fragments"] = [f for f in sq_mod["views"][0]["fragments"] if f["id"] != "f-empty"]
        for e in sq_mod["views"][0]["edges"]:
            if e.get("parent") == "f-empty-op":
                del e["parent"]
        p_sqm = d85p / "sq_after.json"
        p_sqm.write_text(json.dumps(sq_mod), encoding="utf-8")
        mcp.MODEL = p_sqm
        sd88_sq = mcp.call("story_from_diff", {"other_model_path": str(sq_base), "view": "checkout"})
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        mcp.call("play_story", {"story": sd88_sq})
        ok("audit 88 [9] · story_from_diff emits uml.timing changes/unit and uml.sequence unwrapped fragment and play_story accepts them",
           any(st.get("select") == "w-idle" and "Charging @ 0" in st.get("caption", "") for st in sd88_tm["steps"])
           and any(st.get("select") == "->ruler" for st in sd88_tm["steps"])
           and any("Removed: break fragment" in st.get("caption", "") for st in sd88_sq["steps"])
           and any(st.get("select") == "m3" for st in sd88_sq["steps"]),
           (sd88_tm, sd88_sq))
        # audit 88 [11, 17]: MCP add_card schema allows omitted/blank label on name:false / InteractionUse / ContainerInstance and preserves explicit labels on Region & BPMN events/gateways
        req88 = mcp.TOOL["add_card"]["inputSchema"]["required"]
        def mcp_add(model_data, fname, **args):
            p = d85p / fname
            p.write_text(json.dumps(model_data), encoding="utf-8")
            mcp.MODEL = p
            return mcp.result("tools/call", {"name": "add_card", "arguments": args}), json.loads(p.read_text(encoding="utf-8"))

        sm_m88 = json.loads((ROOT / "tests" / "fixtures" / "order-states.json").read_text(encoding="utf-8"))
        res_sm_fork, after_sm_fork = mcp_add(sm_m88, "sm88_fork.json", view="order-life", type="Fork")
        res_sm_reg, after_sm_reg = mcp_add(sm_m88, "sm88_reg.json", view="order-life", type="Region", box="fulfilling", label="Customs")
        ov_m88 = json.loads((ROOT / "tests" / "fixtures" / "buy-book-overview.json").read_text(encoding="utf-8"))
        res_ov_init, after_ov_init = mcp_add(ov_m88, "ov88_init.json", view="buy-book", type="Initial", label="")
        res_ov_use, after_ov_use = mcp_add(ov_m88, "ov88_use.json", view="buy-book", type="Interaction use", choose=0)
        act_m88 = json.loads((ROOT / "tests" / "fixtures" / "fulfil-activity.json").read_text(encoding="utf-8"))
        res_act_fork, after_act_fork = mcp_add(act_m88, "act88_fork.json", view="fulfil", type="Fork")
        c4_m88 = json.loads((ROOT / "tests" / "fixtures" / "bookshop-c4.json").read_text(encoding="utf-8"))
        res_dep, after_dep = mcp_add(c4_m88, "dep88.json", view="c4-deployment", type="Container instance", choose=0)
        bz_m88 = json.loads((ROOT / "tests" / "fixtures" / "bookshop-order-to-shipment.json").read_text(encoding="utf-8"))
        res_bz_gw, after_bz_gw = mcp_add(bz_m88, "bz88_gw.json", view="order-to-shipment", type="bpmn.ExclusiveGateway", label="In stock?", box="bp-sales")
        res_bz_be, after_bz_be = mcp_add(bz_m88, "bz88_be.json", view="order-to-shipment", type="bpmn.BoundaryEvent", label="No answer in 2 minutes", box="cancel-order")
        res_bz_st, after_bz_st = mcp_add(bz_m88, "bz88_st.json", view="order-to-shipment", type="Start")
        cls_m88 = json.loads((ROOT / "tests" / "fixtures" / "mcp-class.json").read_text(encoding="utf-8"))
        res_cls_bad, _ = mcp_add(cls_m88, "cls88_bad.json", view="sales")

        ful88 = next(n for n in after_sm_reg["nodes"] if n["id"] == "fulfilling")
        gw88 = json.loads(res_bz_gw["content"][0]["text"])
        be88 = json.loads(res_bz_be["content"][0]["text"])
        st88 = json.loads(res_bz_st["content"][0]["text"])
        use88 = json.loads(res_ov_use["content"][0]["text"])
        dep88 = json.loads(res_dep["content"][0]["text"])
        ok("audit 88 [11, 17] · MCP add_card accepts omitted/blank labels on name:false/sequence-view elements and preserves explicit Region and BPMN event/gateway labels",
           req88 == ["view"]
           and not any(r["isError"] for r in (res_sm_fork, res_sm_reg, res_ov_init, res_ov_use, res_act_fork, res_dep, res_bz_gw, res_bz_be, res_bz_st))
           and next(n for n in after_sm_fork["nodes"] if n["id"] == json.loads(res_sm_fork["content"][0]["text"])["added"][0]).get("label") is None
           and any(m.get("type") == "uml.Region" and m.get("label") == "Customs" for m in ful88.get("members") or [])
           and next(n for n in after_ov_init["nodes"] if n["id"] == json.loads(res_ov_init["content"][0]["text"])["added"][0]).get("label") is None
           and next(n for n in after_ov_use["nodes"] if n["id"] == use88["added"][0]).get("label") == "Find a book"
           and next(n for n in after_act_fork["nodes"] if n["id"] == json.loads(res_act_fork["content"][0]["text"])["added"][0]).get("label") is None
           and isinstance(next(n for n in after_dep["nodes"] if n["id"] == dep88["added"][0]).get("label"), str)
           and gw88["added"] == ["in-stock"] and next(n for n in after_bz_gw["nodes"] if n["id"] == "in-stock").get("label") == "In stock?"
           and be88["added"] == ["no-answer-in-2-minutes"] and next(n for n in after_bz_be["nodes"] if n["id"] == "no-answer-in-2-minutes").get("label") == "No answer in 2 minutes"
           and next(n for n in after_bz_st["nodes"] if n["id"] == st88["added"][0]).get("label") is None
           and res_cls_bad["isError"] and "a card needs a label" in res_cls_bad["content"][0]["text"],
           (req88, res_cls_bad, gw88, be88, st88, use88))

        # audit 88 [24]: map_edges_by_view() and view_for() never lift member or props.ends.*.part endpoints on map views
        m_pc88 = {
            "schemaVersion": 2,
            "nodes": [
                {"id": "c1", "type": "uml.Component", "label": "C1", "members": [
                    {"id": "c1.p1", "type": "uml.Port", "label": "P1"},
                    {"id": "c1.part", "type": "uml.Property", "label": "part"},
                ]},
                {"id": "c2", "type": "uml.Component", "label": "C2"},
            ],
            "edges": [
                {"id": "e_pc2", "type": "uml.Dependency", "from": "c1.p1", "to": "c2"},
                {"id": "e_part", "type": "uml.Dependency", "from": "c2", "to": "c1.p1", "props": {"ends": {"to": {"part": "c1.part"}}}},
            ],
            "views": [{"id": "v_map", "title": "Map", "diagram": "map", "nodeIds": ["c1", "c2"]}],
            "root": "v_map",
        }
        p_pc88 = d85p / "m_pc88.json"; p_pc88.write_text(json.dumps(m_pc88), encoding="utf-8")
        mcp.MODEL = p_pc88; mcp.want.update(view="v_map", highlight=None, tour=None, story=None)
        me_pc_map_only = mcp.map_edges_by_view(m_pc88)
        vf_pc_map_only = [mcp.view_for(m_pc88, mcp.refs(m_pc88, [eid]), "v_map") for eid in ("e_pc2", "e_part")]
        hl_pc_errs = []
        for eid in ("e_pc2", "e_part"):
            try:
                mcp.call("highlight", {"refs": [eid]}); hl_pc_errs.append(None)
            except mcp.Fail as e:
                hl_pc_errs.append(str(e))
        m_pc88_with_comp = {**m_pc88, "views": [*m_pc88["views"], {"id": "v_comp", "diagram": "uml.component", "nodeIds": ["c1", "c2"]}]}
        me_pc_with_comp = mcp.map_edges_by_view(m_pc88_with_comp)
        vf_pc_with_comp = mcp.view_for(m_pc88_with_comp, mcp.refs(m_pc88_with_comp, ["e_pc2"]), "v_map")
        ok("audit 88 [24] · map_edges_by_view() and view_for() never lift member or part endpoints on map views even without/with sibling typed views",
           me_pc_map_only == {"v_map": set()} and vf_pc_map_only == [None, None]
           and all(isinstance(e, str) and "no view shows all these cards and lines" in e for e in hl_pc_errs)
           and me_pc_with_comp["v_map"] == set() and vf_pc_with_comp == "v_comp",
           (me_pc_map_only, vf_pc_map_only, hl_pc_errs, me_pc_with_comp, vf_pc_with_comp))

        # audit 88 [25]: refs(), view_for(), and highlight() reject malformed/cross-kind Ref dicts and resolve typed/per-view containers cleanly
        m_box88 = {
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "e1", "from": "a", "to": "b"}],
            "views": [{"id": "v1", "nodeIds": ["a", "b"], "containers": [{"id": "box1", "label": "Box1", "nodeIds": ["a"]}]}],
            "root": "v1",
        }
        p_box88 = d85p / "m_box88.json"; p_box88.write_text(json.dumps(m_box88), encoding="utf-8")
        bad_refs88 = [
            {},
            ["a"],
            {"type": "container", "container": "box1"},
            {"type": "container"},
            {"type": "node"},
            {"type": "node", "node": "a"},
            {"type": "edge"},
            {"type": "edge", "ids": []},
            {"type": "edge", "id": "e1"},
            {"type": "chip"},
            {"type": "chip", "container": "box1"},
            {"type": "badge"},
            {"type": "badge", "node": "a", "container": "box1"},
            {"type": "node", "id": "e1"},
            {"type": "node", "id": "box1"},
            {"type": "edge", "ids": ["a"]},
            {"type": "edge", "ids": ["box1"]},
            {"type": "container", "id": "a"},
        ]
        bad_ref_res88 = []
        mcp.MODEL = p_box88
        for br in bad_refs88:
            got_r = []
            for label88, fn88 in (
                ("refs", lambda x=br: mcp.refs(m_box88, [x])),
                ("view_for", lambda x=br: mcp.view_for(m_box88, [x], "v1")),
                ("highlight", lambda x=br: (mcp.want.update(view="v1", highlight=None, tour=None, story=None), mcp.call("highlight", {"refs": [x]}))),
            ):
                try:
                    fn88(); got_r.append((label88, None))
                except mcp.Fail as e:
                    got_r.append((label88, str(e)))
            bad_ref_res88.append((br, got_r))

        cls88 = json.loads((ROOT / "tests" / "fixtures" / "uml-class.json").read_text(encoding="utf-8"))
        r_sales_bare = mcp.refs(cls88, ["sales"])
        mcp.MODEL = ROOT / "tests" / "fixtures" / "uml-class.json"
        mcp.want.update(view="sales", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": ["sales"]})
        hl_sales_omitted = dict(mcp.want.get("highlight") or {})
        mcp.want.update(view="sales", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": ["sales"], "view": "sales"})
        hl_sales_explicit = dict(mcp.want.get("highlight") or {})
        try:
            mcp.call("highlight", {"refs": [{"type": "node", "id": "sales"}], "view": "sales"}); sales_node_err = None
        except mcp.Fail as e:
            sales_node_err = str(e)

        c4_88 = json.loads((ROOT / "tests" / "fixtures" / "bookshop-c4.json").read_text(encoding="utf-8"))
        r_c4_ctx = mcp.refs(c4_88, ["c4-bookshop"], view_id="c4-context")
        r_c4_cnt = mcp.refs(c4_88, ["c4-bookshop"], view_id="c4-containers")
        mcp.MODEL = ROOT / "tests" / "fixtures" / "bookshop-c4.json"
        mcp.want.update(view="c4-containers", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": ["c4-bookshop"]})
        hl_c4_cur_cnt = dict(mcp.want.get("highlight") or {})
        mcp.want.update(view="c4-context", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": ["c4-bookshop", "c4-api"]})
        hl_c4_co_cnt = dict(mcp.want.get("highlight") or {})
        mcp.want.update(view="c4-context", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": ["c4-bookshop"], "view": "c4-context"})
        hl_c4_exp_ctx = dict(mcp.want.get("highlight") or {})

        # Live Chrome check on uml-class.json highlighting bare 'sales' lights interior class cards without dimming them
        chrome_cls_err = None
        srv88 = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(ROOT / "tests" / "fixtures" / "uml-class.json"), "--port", "0"],
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        stop88 = threading.Timer(120, srv88.kill); stop88.daemon = True; stop88.start()
        chrome88 = Chrome()
        try:
            def rpc88(mid, method, params=None):
                srv88.stdin.write(json.dumps({"jsonrpc": "2.0", "id": mid, "method": method, "params": params or {}}) + "\n")
                srv88.stdin.flush()
                return json.loads(srv88.stdout.readline())
            u88 = re.search(r"http://127\.0\.0\.1:\d+/\?k=\w+", rpc88(1, "initialize", {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "tests/mcp.py", "version": "0"}})["result"]["instructions"]).group(0)
            _, sid88 = chrome88.open(u88)
            until(lambda: chrome88.eval(sid88, LOOK))
            until(lambda: (lambda r: None if "No page is connected" in "".join(c["text"] for c in r.get("result", {}).get("content", [])) else r)(
                rpc88(2, "tools/call", {"name": "highlight", "arguments": {"refs": ["sales"], "view": "sales"}})))
            dom88 = until(lambda: chrome88.eval(sid88, """(() => {
              const sr = document.querySelector('#m-canvas .umlimator')?.shadowRoot;
              const cust = sr?.querySelector('.node[data-id="customer"]');
              const fam = sr?.querySelector('.family[data-family="sales"]');
              return sr?.querySelector('.stage')?.classList.contains('um-lit') ? {
                custOp: cust?.getAttribute('opacity'),
                famOp: fam?.getAttribute('opacity')
              } : null;
            })()"""))
            # audit 90 [22]: non-drawn member node/chip/badge Refs resolve to their owning drawn card on canvas while keeping asked.highlight.refs intact
            hl_mem_dom90 = {}
            rid90 = 2
            for key90, refs90 in [
                ("prop", ["order.id"]),
                ("pair", ["customer", "order.id"]),
                ("chip", [{"type": "chip", "node": "order.id", "index": 0, "value": "x"}]),
                ("badge", [{"type": "badge", "node": "order.id", "index": 0, "value": "x"}]),
                ("op", ["order.add"]),
                ("lit", ["status.draft"]),
            ]:
                rid90 += 1
                res90 = rpc88(rid90, "tools/call", {"name": "highlight", "arguments": {"view": "sales", "refs": refs90}})
                rid90 += 1
                ps90 = json.loads("".join(c["text"] for c in rpc88(rid90, "tools/call", {"name": "page_state", "arguments": {}})["result"]["content"]))
                dom90 = chrome88.eval(sid88, """(() => {
                  const sr = document.querySelector('#m-canvas .umlimator')?.shadowRoot;
                  const stage = sr?.querySelector('.stage');
                  const op = id => sr?.querySelector(`.node[data-id="${id}"]`)?.getAttribute('opacity');
                  return {
                    umLit: !!stage?.classList.contains('um-lit'),
                    order: op('order'),
                    customer: op('customer'),
                    line: op('line'),
                    status: op('status'),
                  };
                })()""")
                hl_mem_dom90[key90] = {
                    "isError": res90.get("result", {}).get("isError"),
                    "msg": "".join(c["text"] for c in res90.get("result", {}).get("content", [])),
                    "askedRefs": (ps90.get("asked") or {}).get("highlight", {}).get("refs"),
                    "dom": dom90,
                }
        finally:
            stop88.cancel(); chrome88.quit(); srv88.stdin.close(); srv88.wait(timeout=30)

        ok("audit 88 [25] · refs(), view_for(), and highlight() reject malformed/cross-kind Ref dicts and resolve typed & per-view box strings cleanly",
           all(all(isinstance(err, str) for _, err in r) for _, r in bad_ref_res88)
           and r_sales_bare == [{"type": "container", "id": "sales"}]
           and hl_sales_omitted == {"refs": [{"type": "container", "id": "sales"}], "view": "sales"}
           and hl_sales_explicit == {"refs": [{"type": "container", "id": "sales"}], "view": "sales"}
           and isinstance(sales_node_err, str) and "is a box" in sales_node_err
           and r_c4_ctx == [{"type": "node", "id": "c4-bookshop"}]
           and r_c4_cnt == [{"type": "container", "id": "c4-bookshop"}]
           and hl_c4_cur_cnt == {"refs": [{"type": "container", "id": "c4-bookshop"}], "view": "c4-containers"}
           and hl_c4_co_cnt == {"refs": [{"type": "container", "id": "c4-bookshop"}, {"type": "node", "id": "c4-api"}], "view": "c4-containers"}
           and hl_c4_exp_ctx == {"refs": [{"type": "node", "id": "c4-bookshop"}], "view": "c4-context"}
           and dom88 == {"custOp": None, "famOp": None},
           (bad_ref_res88[:3], r_sales_bare, hl_sales_omitted, sales_node_err, hl_c4_cur_cnt, hl_c4_co_cnt, dom88))

        # audit 88 [26]: describe_view() exposes container box IDs (regions, subject frames, map boxes), BPMN lane IDs, and communication message-row IDs
        d_sm88 = call_on(ROOT / "tests" / "fixtures" / "order-states.json", "describe_view", {"view": "order-life"})
        d_bz88 = call_on(ROOT / "tests" / "fixtures" / "bpmn-gallery.json", "describe_view", {"view": "order-to-shipment"})
        d_bz_exp88 = call_on(ROOT / "tests" / "fixtures" / "bpmn-gallery.json", "describe_view", {"view": "order-to-shipment-expanded"})
        d_bdd88 = call_on(ROOT / "tests" / "fixtures" / "sysml-block-definition.json", "describe_view", {"view": "ebike-blocks"})
        d_map88 = call_on(ROOT / "tests" / "fixtures" / "atlas-overview.json", "describe_view", {"view": "machines"})
        comm88 = json.loads((ROOT / "tests" / "fixtures" / "uml-communication.json").read_text(encoding="utf-8"))
        d_comm88 = call_on(comm88, "describe_view", {"view": comm88["views"][0]["id"]})
        m_bdd_syn = {
            "schemaVersion": 2,
            "nodes": [{"id": "b1", "type": "sysml.Block", "label": "B1"}],
            "edges": [],
            "views": [{"id": "bdd", "diagram": "sysml.block-definition", "title": "Blocks", "nodeIds": ["b1"]}],
        }
        d_syn88 = call_on(m_bdd_syn, "describe_view", {"view": "bdd"})
        # Round-trip discovered IDs from describe_view -> highlight() / add_card(box=...) / rename()
        msg88_id = re.search(r"\nElement ids: ([^ (]+)", d_comm88).group(1)
        call_on(comm88, "highlight", {"refs": [msg88_id], "view": comm88["views"][0]["id"]})
        hl_comm88 = dict(mcp.want.get("highlight") or {})
        ren_comm88 = mcp.result("tools/call", {"name": "rename", "arguments": {"view": comm88["views"][0]["id"], "id": msg88_id, "label": "pay(order)"}})
        res_sm_box88, after_sm_box88 = mcp_add(sm_m88, "sm88_regbox.json", view="order-life", type="State", label="AuditCheck", box="fulfilling.parcel")
        ok("audit 88 [26] · describe_view() exposes container boxes (regions, packages, subject frames, expanded SubProcess, map boxes), BPMN lanes, and communication message-row IDs without synthetic frames",
           all(tok in d_sm88 for tok in ("\nBox ids: ", "fulfilling (", "fulfilling.parcel (", "fulfilling.payment ("))
           and all(tok in d_bz88 for tok in ("\nElement ids: ", "bp-sales (lane ", "bp-warehouse (lane ", "bp-dispatch (lane ", "bp-picking (lane "))
           and "\nBox ids: " in d_bz_exp88 and "pick-pack (" in d_bz_exp88
           and "\nBox ids: " in d_bdd88 and "delivery-fleet (" in d_bdd88
           and "\nBox ids: " in d_map88 and "handle (" in d_map88
           and "\nElement ids: " in d_comm88 and hl_comm88 == {"refs": [{"type": "node", "id": msg88_id}], "view": comm88["views"][0]["id"]}
           and not ren_comm88["isError"]
           and not res_sm_box88["isError"] and next(n for n in after_sm_box88["nodes"] if n.get("label") == "AuditCheck").get("parent") == "fulfilling.parcel"
           and "bdd->frame" not in d_syn88 and "\nBox ids: " not in d_syn88,
           (d_sm88[-250:], d_bz88[-250:], d_bz_exp88[-250:], d_bdd88[-250:], d_map88[-200:], d_comm88[-250:], ren_comm88, res_sm_box88, d_syn88))

        # audit 89 [1] & [20]: MCP paths/reach support drawn containers, and refs()/view_for()/highlight() validate explicit Ref.view on drawn items
        c4_mcp_reach = call_on(c4_88, "reach", {"view": "c4-containers", "card": "c4-bookshop"})
        mcp.MODEL = ROOT / "tests" / "fixtures" / "bookshop-c4.json"
        mcp.want.update(view="c4-containers", highlight=None, tour=None, story=None)
        mcp.call("highlight", {"refs": c4_mcp_reach, "view": "c4-containers"})
        hl_c4_reach = dict(mcp.want.get("highlight") or {})

        m_89 = {
            "nodes": [
                {"id": "a", "label": "A"}, {"id": "b", "label": "B"},
                {"id": "c", "label": "C"}, {"id": "d", "label": "D"},
            ],
            "edges": [{"id": "e1", "from": "a", "to": "g1"}, {"id": "e2", "from": "c", "to": "d"}],
            "views": [
                {"id": "v1", "title": "V1", "nodeIds": ["a", "b"], "containers": [{"id": "g1", "label": "Box 1", "nodeIds": ["b"]}]},
                {"id": "v2", "title": "V2", "nodeIds": ["c", "d"], "containers": [{"id": "box2", "label": "Box 2", "nodeIds": ["d"]}]},
            ],
        }
        r_89_box = call_on(m_89, "reach", {"view": "v1", "card": "g1", "backward": True})
        p_89_box = call_on(m_89, "paths", {"view": "v1", "from": "a", "to": "g1"})
        mcp.MODEL = ROOT / "tests" / "fixtures" / "integration.json"
        bad_view_refs89 = [
            {"type": "node", "id": "c", "view": "v1"},
            {"type": "edge", "ids": ["e2"], "view": "v1"},
            {"type": "chip", "node": "c", "value": "hot", "view": "v1"},
            {"type": "badge", "node": "c", "value": "1", "view": "v1"},
            {"type": "container", "id": "box2", "view": "v1"},
        ]
        bad_view_errs89 = []
        for r89 in bad_view_refs89:
            try:
                mcp.refs(m_89, [r89]); bad_view_errs89.append(None)
            except mcp.Fail as e:
                bad_view_errs89.append(str(e))
        try:
            mcp.refs(m_89, [{"type": "node"}]); shape_err89 = None
        except mcp.Fail as e:
            shape_err89 = str(e)
        mixed_node_v89 = mcp.view_for(m_89, [{"type": "node", "id": "a", "view": "v1"}, "c"], "v2")
        mixed_box_v89 = mcp.view_for(m_89, [{"type": "container", "id": "g1", "view": "v1"}, "box2"], "v2")
        ok("audit 89 [1] & [20] · MCP reach/paths support container Refs, refs() validates explicit Ref.view membership, and view_for() checks un-viewed siblings",
           c4_mcp_reach == [{"type": "container", "id": "c4-bookshop", "view": "c4-containers", "distance": 0}]
           and hl_c4_reach == {"refs": c4_mcp_reach, "view": "c4-containers"}
           and r_89_box[0] == {"type": "container", "id": "g1", "view": "v1", "distance": 0}
           and {"type": "container", "id": "g1", "view": "v1"} in p_89_box
           and all(isinstance(err, str) and "v1" in err for err in bad_view_errs89)
           and isinstance(shape_err89, str) and shape_err89.startswith("refs[0] is not a Ref: ")
           and mixed_node_v89 is None and mixed_box_v89 is None,
           (c4_mcp_reach, hl_c4_reach, r_89_box, p_89_box, bad_view_errs89, shape_err89, mixed_node_v89, mixed_box_v89))

        # audit 90 [21]: typed_drawn(), element_counts(), and RIDES preserve __proto__ (and other Object.prototype keys) as own keys
        proto_ibd = {
            "schemaVersion": 2,
            "nodes": [
                {"id": "sys", "type": "sysml.Block", "label": "Sys", "members": [
                    {"id": "sys.p1", "type": "sysml.PartProperty", "label": "p1", "props": {"valueType": "Part"}},
                    {"id": "sys.p2", "type": "sysml.PartProperty", "label": "p2", "props": {"valueType": "Part"}},
                ]},
                {"id": "part", "type": "sysml.Block", "label": "Part", "members": [
                    {"id": "part.io", "type": "sysml.Port", "label": "io"}
                ]},
            ],
            "edges": [
                {"id": "c1", "type": "sysml.Connector", "from": "part.io", "to": "part.io",
                 "props": {"ends": {"from": {"part": "sys.p1"}, "to": {"part": "sys.p2"}}}},
            ],
            "views": [
                {"id": "__proto__", "diagram": "sysml.internal-block", "title": "Proto IBD", "subject": "sys", "nodeIds": ["sys"]},
                {"id": "v2", "diagram": "sysml.block-definition", "title": "BDD", "nodeIds": ["sys", "part"]},
            ],
        }
        mcp.typed_cache[:] = [None, {}]
        mcp.counted[:] = [None, {}]
        proto_ec = mcp.element_counts(proto_ibd)
        proto_td = mcp.typed_drawn(proto_ibd)
        def try_call_on(model_or_path, tool_name, args=None):
            try:
                return call_on(model_or_path, tool_name, args)
            except mcp.Fail as e:
                return f"FAIL: {e}"
        proto_lv = try_call_on(proto_ibd, "list_views")
        proto_paths = try_call_on(proto_ibd, "paths", {"view": "__proto__", "from": "sys.p1", "to": "sys.p2"})
        proto_reach = try_call_on(proto_ibd, "reach", {"view": "__proto__", "card": "sys.p1"})
        proto_hl_box = try_call_on(proto_ibd, "highlight", {"view": "__proto__", "refs": [{"type": "container", "id": "sys"}]})
        proto_hl_box_w = dict(mcp.want.get("highlight") or {}) if not str(proto_hl_box).startswith("FAIL:") else proto_hl_box
        proto_hl_edge = try_call_on(proto_ibd, "highlight", {"view": "__proto__", "refs": ["c1"]})
        proto_hl_edge_w = dict(mcp.want.get("highlight") or {}) if not str(proto_hl_edge).startswith("FAIL:") else proto_hl_edge
        proto_hl_port = try_call_on(proto_ibd, "highlight", {"view": "__proto__", "refs": ["sys.p1->part.io"]})
        proto_hl_port_w = dict(mcp.want.get("highlight") or {}) if not str(proto_hl_port).startswith("FAIL:") else proto_hl_port

        proto_cls = {
            "schemaVersion": 2,
            "nodes": [
                {"id": "a", "type": "uml.Class", "label": "A"},
                {"id": "b", "type": "uml.Class", "label": "B"},
                {"id": "c", "type": "uml.Class", "label": "C"},
            ],
            "edges": [{"id": "ab", "type": "uml.Dependency", "from": "a", "to": "b"}],
            "views": [{"id": "__proto__", "diagram": "uml.class", "title": "Proto Class", "nodeIds": ["a", "b", "c"]}],
        }
        proto_map = {
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "ab", "from": "a", "to": "b"}],
            "views": [{"id": "__proto__", "title": "Proto Map", "nodeIds": ["a", "b"]}],
        }
        proto_multi = {
            "schemaVersion": 2,
            "nodes": [{"id": "a", "type": "uml.Class", "label": "A"}, {"id": "b", "type": "uml.Class", "label": "B"}],
            "edges": [{"id": "ab", "type": "uml.Dependency", "from": "a", "to": "b"}],
            "views": [
                {"id": "v1", "diagram": "uml.class", "title": "V1", "nodeIds": ["a"]},
                {"id": "__proto__", "diagram": "uml.class", "title": "Proto Class", "nodeIds": ["a", "b"]},
            ],
        }
        proto_tours = []
        for pm, args in [
            (proto_cls, {"cards": ["a", "b"]}),
            (proto_cls, {"view": "__proto__", "cards": ["a", "b"]}),
            (proto_map, {"cards": ["a", "b"]}),
            (proto_multi, {"cards": ["a", "b"]}),
        ]:
            p_t = d85p / "proto_t.json"
            p_t.write_text(json.dumps(pm), encoding="utf-8")
            mcp.MODEL = p_t
            mcp.want.update(view=None, highlight=None, tour=None, story=None)
            r_t = mcp.answer(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "tour", "arguments": args}}).encode())
            proto_tours.append((r_t, dict(mcp.want)))
        p_gap = d85p / "proto_gap.json"
        p_gap.write_text(json.dumps(proto_cls), encoding="utf-8")
        mcp.MODEL = p_gap
        mcp.want.update(view=None, highlight=None, tour=None, story=None)
        proto_gap = mcp.answer(json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "tour", "arguments": {"view": "__proto__", "cards": ["a", "c"]}}}).encode())

        proto_ctrl = []
        for vid in ("constructor", "toString", "valueOf"):
            m_c = json.loads(json.dumps(proto_ibd))
            m_c["views"][0]["id"] = vid
            m_c["views"][1]["id"] = "other"
            p_c = d85p / f"ctrl_{vid}.json"
            p_c.write_text(json.dumps(m_c), encoding="utf-8")
            mcp.MODEL = p_c
            mcp.typed_cache[:] = [None, {}]
            mcp.counted[:] = [None, {}]
            lv_c = try_call_on(m_c, "list_views", {})
            ps_c = try_call_on(m_c, "paths", {"view": vid, "from": "sys.p1", "to": "sys.p2"})
            m_tc = json.loads(json.dumps(proto_cls))
            m_tc["views"][0]["id"] = vid
            p_tc = d85p / f"ctrl_t_{vid}.json"
            p_tc.write_text(json.dumps(m_tc), encoding="utf-8")
            mcp.MODEL = p_tc
            mcp.want.update(view=None, highlight=None, tour=None, story=None)
            r_tc = mcp.answer(json.dumps({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "tour", "arguments": {"view": vid, "cards": ["a", "b"]}}}).encode())
            proto_ctrl.append((vid, isinstance(lv_c, dict) and lv_c["views"][0]["cards"] == 3, isinstance(ps_c, list) and any(x.get("ids") == ["c1"] for x in ps_c), r_tc.get("result", {}).get("isError") is False))

        ok("audit 90 [21] · typed_drawn(), element_counts(), and RIDES preserve __proto__ (and Object.prototype) view IDs without drops or KeyError",
           proto_ec.get("__proto__") == 3
           and proto_td.get("__proto__", {}).get("ok") is True
           and isinstance(proto_lv, dict) and proto_lv["views"][0]["cards"] == 3
           and isinstance(proto_paths, list) and any(x.get("ids") == ["c1"] for x in proto_paths)
           and isinstance(proto_reach, list) and any(x.get("ids") == ["c1"] for x in proto_reach)
           and proto_hl_box_w == {"refs": [{"type": "container", "id": "sys"}], "view": "__proto__"}
           and proto_hl_edge_w == {"refs": [{"type": "edge", "ids": ["c1"]}], "view": "__proto__"}
           and proto_hl_port_w == {"refs": [{"type": "node", "id": "sys.p1->part.io"}], "view": "__proto__"}
           and all("result" in r and r["result"].get("isError") is False and w.get("view") == "__proto__" for r, w in proto_tours)
           and "result" in proto_gap and proto_gap["result"].get("isError") is True
           and "no line joins 'a' and 'c' on view '__proto__'" in proto_gap["result"]["content"][0]["text"]
           and all(c[1] and c[2] and c[3] for c in proto_ctrl),
           (proto_ec, list(proto_td.keys()), proto_lv, proto_paths, proto_reach, proto_hl_box_w, proto_hl_edge_w, proto_hl_port_w, proto_tours, proto_gap, proto_ctrl))

        # audit 90 [22]: highlight() lights owning drawn card for non-drawn member node/chip/badge Refs while keeping asked.highlight.refs intact
        integ90 = json.loads((ROOT / "tests" / "fixtures" / "integration.json").read_text(encoding="utf-8"))
        integ_mem90 = [(mid, mcp.refs(integ90, [mid]), mcp.view_for(integ90, mcp.refs(integ90, [mid]), cur_v))
                       for mid, cur_v in (("er-rider.email", None), ("ada.email", None), ("placed.address", None), ("hire.extras", None), ("battery.charge", "blocks"))]
        ok("audit 90 [22] · MCP highlight() on non-drawn member node/chip/badge Refs lights owning card on canvas without dimming it and keeps asked.highlight.refs intact",
           hl_mem_dom90["prop"]["isError"] is False
           and hl_mem_dom90["prop"]["askedRefs"] == [{"type": "node", "id": "order.id"}]
           and hl_mem_dom90["prop"]["dom"] == {"umLit": True, "order": None, "customer": "0.2", "line": "0.2", "status": "0.2"}
           and hl_mem_dom90["pair"]["isError"] is False
           and hl_mem_dom90["pair"]["askedRefs"] == [{"type": "node", "id": "customer"}, {"type": "node", "id": "order.id"}]
           and hl_mem_dom90["pair"]["dom"] == {"umLit": True, "order": None, "customer": None, "line": "0.2", "status": "0.2"}
           and hl_mem_dom90["chip"]["isError"] is False
           and hl_mem_dom90["chip"]["dom"] == {"umLit": True, "order": None, "customer": "0.2", "line": "0.2", "status": "0.2"}
           and hl_mem_dom90["badge"]["isError"] is False
           and hl_mem_dom90["badge"]["dom"] == {"umLit": True, "order": None, "customer": "0.2", "line": "0.2", "status": "0.2"}
           and hl_mem_dom90["op"]["isError"] is False
           and hl_mem_dom90["op"]["dom"] == {"umLit": True, "order": None, "customer": "0.2", "line": "0.2", "status": "0.2"}
           and hl_mem_dom90["lit"]["isError"] is False
           and hl_mem_dom90["lit"]["dom"] == {"umLit": True, "order": "0.2", "customer": "0.2", "line": "0.2", "status": None}
           and integ_mem90 == [
               ("er-rider.email", [{"type": "node", "id": "er-rider.email"}], "trips-schema"),
               ("ada.email", [{"type": "node", "id": "ada.email"}], "ride-snapshot"),
               ("placed.address", [{"type": "node", "id": "placed.address"}], "ride-life"),
               ("hire.extras", [{"type": "node", "id": "hire.extras"}], "rider-uses"),
               ("battery.charge", [{"type": "node", "id": "battery.charge"}], "blocks"),
           ],
           (hl_mem_dom90, integ_mem90))

        # audit 91 [19]: per-view member highlight resolution in view_has_node(), refs(), view_for(), view_has_edges(), and highlight()
        integ_p91 = ROOT / "tests" / "fixtures" / "integration.json"
        def hl91(model_or_path, cur_v, args):
            if isinstance(model_or_path, Path):
                mcp.MODEL = model_or_path
            else:
                p91 = d85p / "m91.json"
                p91.write_text(json.dumps(model_or_path), encoding="utf-8")
                mcp.MODEL = p91
            mcp.page = lambda c=cur_v: (c, None)
            mcp.want.update(view=cur_v, highlight=None, tour=None, story=None)
            try:
                mcp.call("highlight", args)
                return ("OK", dict(mcp.want))
            except mcp.Fail as e:
                return ("FAIL", str(e))

        integ_cases91 = [
            hl91(integ_p91, "blocks", {"view": "blocks", "refs": ["emoped.boost"]}),
            hl91(integ_p91, "blocks", {"refs": [{"type": "node", "id": "emoped.boost", "view": "blocks"}]}),
            hl91(integ_p91, "blocks", {"view": "blocks", "refs": [{"type": "chip", "node": "emoped.boost", "index": 0, "value": "x"}]}),
            hl91(integ_p91, "blocks", {"view": "blocks", "refs": [{"type": "badge", "node": "emoped.boost", "index": 0, "value": "x"}]}),
            hl91(integ_p91, "blocks", {"refs": [{"type": "chip", "node": "emoped.boost", "index": 0, "value": "x", "view": "blocks"}]}),
            hl91(integ_p91, "blocks", {"refs": [{"type": "badge", "node": "emoped.boost", "index": 0, "value": "x", "view": "blocks"}]}),
            hl91(integ_p91, "blocks", {"refs": ["rental-vehicle", "emoped.boost"]}),
            hl91(integ_p91, "range-analysis", {"refs": ["rental-vehicle", "emoped.boost"]}),
            hl91(integ_p91, "blocks", {"refs": ["emoped.battery", "emoped.boost"]}),
            hl91(integ_p91, "blocks", {"refs": ["emoped.boost"]}),
            hl91(integ_p91, "blocks", {"refs": ["emoped", "emoped.boost"]}),
            hl91(integ_p91, "range-analysis", {"refs": ["emoped", "emoped.boost"]}),
            hl91(integ_p91, "rider-data", {"view": "rider-data", "refs": ["payment-provider-component.charges"]}),
            hl91(integ_p91, "production", {"view": "production", "refs": ["trips-api.payments"]}),
            hl91(integ_p91, "production", {"refs": ["database", "trips-api.payments"]}),
            hl91(integ_p91, "inside-emoped", {"view": "inside-emoped", "refs": ["emoped.boost"]}),
            hl91(integ_p91, "inside-emoped", {"refs": [{"type": "node", "id": "emoped.boost", "view": "inside-emoped"}]}),
        ]

        # Live Chrome stdio MCP check on integration.json confirming DOM highlight matches render.js across owner and direct views
        live91 = {}
        srv91 = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(integ_p91), "--port", "0"],
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        stop91 = threading.Timer(120, srv91.kill); stop91.daemon = True; stop91.start()
        chrome91 = Chrome()
        try:
            def rpc91(mid, method, params=None):
                srv91.stdin.write(json.dumps({"jsonrpc": "2.0", "id": mid, "method": method, "params": params or {}}) + "\n")
                srv91.stdin.flush()
                return json.loads(srv91.stdout.readline())
            u91 = re.search(r"http://127\.0\.0\.1:\d+/\?k=\w+", rpc91(1, "initialize", {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "tests/mcp.py", "version": "0"}})["result"]["instructions"]).group(0)
            _, sid91 = chrome91.open(u91)
            until(lambda: chrome91.eval(sid91, LOOK))
            until(lambda: (lambda r: None if "No page is connected" in "".join(c["text"] for c in r.get("result", {}).get("content", [])) else r)(
                rpc91(2, "tools/call", {"name": "show_view", "arguments": {"view": "blocks"}})))
            rid91 = 2
            for k91, args91, watch91 in [
                ("blocks_mem", {"view": "blocks", "refs": ["emoped.boost"]}, ["emoped", "rental-vehicle", "battery"]),
                ("blocks_chip", {"view": "blocks", "refs": [{"type": "chip", "node": "emoped.boost", "index": 0, "value": "x"}]}, ["emoped", "rental-vehicle"]),
                ("blocks_co", {"refs": ["rental-vehicle", "emoped.boost"]}, ["emoped", "rental-vehicle", "battery"]),
                ("direct_omitted", {"refs": ["emoped.boost"]}, ["emoped.boost", "emoped.eco"]),
                ("ref_view_back", {"refs": [{"type": "node", "id": "emoped.boost", "view": "blocks"}]}, ["emoped", "rental-vehicle"]),
            ]:
                rid91 += 1
                res91 = rpc91(rid91, "tools/call", {"name": "highlight", "arguments": args91})
                dom91 = chrome91.eval(sid91, f"""(() => {{
                  const sr = document.querySelector('#m-canvas .umlimator')?.shadowRoot;
                  const stage = sr?.querySelector('.stage');
                  const op = id => sr?.querySelector(`.node[data-id="${{id}}"]`)?.getAttribute('opacity');
                  const ops = {{}};
                  for (const id of {json.dumps(watch91)}) ops[id] = op(id);
                  return {{ view: window.umlimatorMap?.view, umLit: !!stage?.classList.contains('um-lit'), ops }};
                }})()""")
                live91[k91] = {"isError": res91.get("result", {}).get("isError"), "dom": dom91}
        finally:
            stop91.cancel(); chrome91.quit(); srv91.stdin.close(); srv91.wait(timeout=30)

        # Inline multi-view component/DFD/deployment, nested members with box reset, member-box dual id, and offline view_has_edges fallback
        m_comp91 = {
            "schemaVersion": 2,
            "nodes": [
                {"id": "shop-api", "type": "uml.Component", "label": "Shop API",
                 "members": [{"id": "shop-api.payments", "type": "uml.Port", "label": "payments"}]},
                {"id": "checkout-component", "type": "uml.Component", "label": "Checkout", "parent": "shop-api"},
                {"id": "storefront-component", "type": "uml.Component", "label": "Storefront"},
                {"id": "warehouse", "type": "dfd.ExternalEntity", "label": "Warehouse"},
                {"id": "database", "type": "uml.Node", "label": "Database"},
            ],
            "edges": [
                {"id": "e_dfd", "type": "dfd.DataFlow", "from": "shop-api", "to": "warehouse"},
                {"id": "e_cmp", "type": "uml.Dependency", "from": "storefront-component", "to": "shop-api.payments"},
            ],
            "views": [
                {"id": "order-flows", "diagram": "dfd", "title": "Order flows", "nodeIds": ["shop-api", "storefront-component", "warehouse"]},
                {"id": "production", "diagram": "uml.deployment", "title": "Production", "nodeIds": ["shop-api", "database"]},
                {"id": "components", "diagram": "uml.component", "title": "Components", "nodeIds": ["shop-api", "checkout-component", "storefront-component"]},
            ],
        }
        comp_cases91 = [
            hl91(m_comp91, "order-flows", {"view": "order-flows", "refs": ["shop-api.payments"]}),
            hl91(m_comp91, "production", {"view": "production", "refs": ["shop-api.payments"]}),
            hl91(m_comp91, "production", {"refs": ["warehouse", "shop-api.payments"]}),
            hl91(m_comp91, "order-flows", {"refs": ["database", "shop-api.payments"]}),
            hl91(m_comp91, "order-flows", {"refs": ["shop-api.payments"]}),
            hl91(m_comp91, "order-flows", {"refs": ["storefront-component", "shop-api.payments"]}),
            hl91(m_comp91, "order-flows", {"refs": ["shop-api", "shop-api.payments"]}),
            hl91(m_comp91, "components", {"refs": ["shop-api", "shop-api.payments"]}),
        ]

        m_nest91 = {
            "nodes": [
                {"id": "a", "label": "A", "members": [{"id": "a.b", "label": "AB", "members": [{"id": "a.b.c", "label": "ABC"}]}]},
                {"id": "a.b"},
                {"id": "a.b.c"},
                {"id": "other", "label": "Other"},
            ],
            "edges": [{"id": "e1", "from": "a", "to": "other"}],
            "views": [
                {"id": "v1", "title": "Card A", "nodeIds": ["a", "other"]},
                {"id": "v2", "title": "Box A Card AB", "nodeIds": ["a.b", "other"], "containers": [{"id": "a", "label": "A", "nodeIds": ["a.b"]}]},
                {"id": "v3", "title": "Card A Box AB", "nodeIds": ["a", "other"], "containers": [{"id": "a.b", "label": "AB", "nodeIds": ["other"]}]},
                {"id": "v4", "title": "Direct ABC", "nodeIds": ["a.b.c", "other"]},
            ],
        }
        nest_cases91 = [
            hl91(m_nest91, "v1", {"view": "v1", "refs": ["a.b.c"]}),
            hl91(m_nest91, "v2", {"view": "v2", "refs": ["a.b.c"]}),
            hl91(m_nest91, "v3", {"view": "v3", "refs": ["a.b.c"]}),
            hl91(m_nest91, "v1", {"refs": ["a.b.c"]}),
            hl91(m_nest91, "v2", {"refs": ["a.b.c"]}),
        ]

        m_mbox91 = {
            "schemaVersion": 2,
            "nodes": [
                {"id": "s", "type": "uml.State", "label": "S", "members": [
                    {"id": "s.reg", "type": "uml.Region", "label": "Reg"},
                    {"id": "s.reg2", "type": "uml.Region", "label": "Reg2"},
                ]},
                {"id": "st1", "type": "uml.State", "label": "St1", "parent": "s.reg"},
                {"id": "st2", "type": "uml.State", "label": "St2", "parent": "s.reg2"},
            ],
            "edges": [],
            "views": [
                {"id": "v_card", "diagram": "map", "title": "Map S", "nodeIds": ["s"]},
                {"id": "v_box", "diagram": "uml.state-machine", "title": "SM", "nodeIds": ["s", "st1", "st2"]},
            ],
        }
        def try_refs91(model, items, **kw):
            try:
                return mcp.refs(model, items, **kw)
            except mcp.Fail as e:
                return f"FAIL: {e}"
        mbox_card_ref91 = try_refs91(m_mbox91, ["s.reg"], view_id="v_card")
        mbox_card_dict91 = try_refs91(m_mbox91, [{"type": "node", "id": "s.reg", "view": "v_card"}])
        mbox_box_ref91 = try_refs91(m_mbox91, ["s.reg"], view_id="v_box")
        mbox_box_err91 = try_refs91(m_mbox91, [{"type": "node", "id": "s.reg", "view": "v_box"}])
        mbox_hl_card91 = hl91(m_mbox91, "v_card", {"view": "v_card", "refs": ["s.reg"]})

        # Offline typed edge fallback in view_has_edges() when td lacks the candidate view (no Node)
        m_comp_off91 = {
            **m_comp91,
            "nodes": [*m_comp91["nodes"], {"id": "shop-api.payments", "type": "uml.Port", "label": "payments"}],
            "views": [*m_comp91["views"], {"id": "v_port_map", "diagram": "map", "nodeIds": ["shop-api.payments"]}],
        }
        keep_td91 = mcp.typed_drawn
        try:
            mcp.typed_drawn = lambda _m: {}
            try:
                off_edge_cls91 = mcp.view_for(m_comp_off91, [{"type": "edge", "ids": ["e_cmp"], "view": "order-flows"}], "order-flows")
            except mcp.Fail as e:
                off_edge_cls91 = f"FAIL: {e}"
        finally:
            mcp.typed_drawn = keep_td91

        ok("audit 91 [19] · per-view member highlight resolution matches render.js across owner, co-highlight, nested, dual-box, and offline fallback cases",
           integ_cases91[0] == ("OK", {"view": "blocks", "highlight": {"refs": [{"type": "node", "id": "emoped.boost"}], "view": "blocks"}, "tour": None, "story": None})
           and integ_cases91[1] == ("OK", {"view": "blocks", "highlight": {"refs": [{"type": "node", "id": "emoped.boost", "view": "blocks"}], "view": "blocks"}, "tour": None, "story": None})
           and integ_cases91[2][0] == "OK" and integ_cases91[2][1]["view"] == "blocks"
           and integ_cases91[3][0] == "OK" and integ_cases91[3][1]["view"] == "blocks"
           and integ_cases91[4][0] == "OK" and integ_cases91[4][1]["view"] == "blocks"
           and integ_cases91[5][0] == "OK" and integ_cases91[5][1]["view"] == "blocks"
           and integ_cases91[6] == ("OK", {"view": "blocks", "highlight": {"refs": [{"type": "node", "id": "rental-vehicle"}, {"type": "node", "id": "emoped.boost"}], "view": "blocks"}, "tour": None, "story": None})
           and integ_cases91[7][0] == "OK" and integ_cases91[7][1]["view"] == "blocks"
           and integ_cases91[8][0] == "OK" and integ_cases91[8][1]["view"] == "blocks"
           and integ_cases91[9][0] == "OK" and integ_cases91[9][1]["view"] == "range-analysis"
           and integ_cases91[10] == ("OK", {"view": "blocks", "highlight": {"refs": [{"type": "node", "id": "emoped"}, {"type": "node", "id": "emoped.boost"}], "view": "blocks"}, "tour": None, "story": None})
           and integ_cases91[11] == ("OK", {"view": "range-analysis", "highlight": {"refs": [{"type": "container", "id": "emoped"}, {"type": "node", "id": "emoped.boost"}], "view": "range-analysis"}, "tour": None, "story": None})
           and integ_cases91[12][0] == "OK" and integ_cases91[12][1]["view"] == "rider-data"
           and integ_cases91[13][0] == "OK" and integ_cases91[13][1]["view"] == "production"
           and integ_cases91[14][0] == "OK" and integ_cases91[14][1]["view"] == "production"
           and integ_cases91[15][0] == "FAIL"
           and integ_cases91[16][0] == "FAIL" and "not drawn on view 'inside-emoped'" in integ_cases91[16][1]
           and live91["blocks_mem"] == {"isError": False, "dom": {"view": "blocks", "umLit": True, "ops": {"emoped": None, "rental-vehicle": "0.2", "battery": "0.2"}}}
           and live91["blocks_chip"] == {"isError": False, "dom": {"view": "blocks", "umLit": True, "ops": {"emoped": None, "rental-vehicle": "0.2"}}}
           and live91["blocks_co"] == {"isError": False, "dom": {"view": "blocks", "umLit": True, "ops": {"emoped": None, "rental-vehicle": None, "battery": "0.2"}}}
           and live91["direct_omitted"] == {"isError": False, "dom": {"view": "range-analysis", "umLit": True, "ops": {"emoped.boost": None, "emoped.eco": "0.2"}}}
           and live91["ref_view_back"] == {"isError": False, "dom": {"view": "blocks", "umLit": True, "ops": {"emoped": None, "rental-vehicle": "0.2"}}}
           and [c[0] for c in comp_cases91] == ["OK"] * 8
           and [c[1]["view"] for c in comp_cases91] == ["order-flows", "production", "order-flows", "production", "components", "components", "order-flows", "components"]
           and nest_cases91[0][0] == "OK" and nest_cases91[0][1]["view"] == "v1"
           and nest_cases91[1][0] == "OK" and nest_cases91[1][1]["view"] == "v2"
           and nest_cases91[2][0] == "FAIL"
           and nest_cases91[3][0] == "OK" and nest_cases91[3][1]["view"] == "v4"
           and nest_cases91[4][0] == "OK" and nest_cases91[4][1]["view"] == "v4"
           and mbox_card_ref91 == [{"type": "node", "id": "s.reg"}]
           and mbox_card_dict91 == [{"type": "node", "id": "s.reg", "view": "v_card"}]
           and mbox_box_ref91 == [{"type": "container", "id": "s.reg"}]
           and isinstance(mbox_box_err91, str) and "is a box on view 'v_box'" in mbox_box_err91
           and mbox_hl_card91[0] == "OK" and mbox_hl_card91[1]["view"] == "v_card"
           and off_edge_cls91 == "order-flows",
           (integ_cases91, live91, comp_cases91, nest_cases91, mbox_box_err91, mbox_hl_card91, off_edge_cls91))

        # audit 93 [19]: mcp.page() and tour() accept map views whose tour names validated non-empty container boxes, while rejecting empty container boxes
        d93 = d85p / "fix93"
        d93.mkdir(exist_ok=True)
        keep93_state = (mcp.page, mcp.MAPID, list(mcp.drawn), mcp.tried, mcp.why)
        mcp.page = keep85[1]
        mcp.MAPID = mcp.MAPID or "m93"
        try:
            m93_box = {
                "schemaVersion": 1,
                "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
                "edges": [{"id": "e1", "from": "outer", "to": "b", "label": "calls"}],
                "views": [{"id": "v1", "title": "V1", "nodeIds": ["a", "b"],
                           "containers": [{"id": "outer", "label": "Outer", "nodeIds": []},
                                          {"id": "inner", "label": "Inner", "parent": "outer", "nodeIds": ["a"]}],
                           "tour": ["outer", "b"]}],
            }
            p93_box = d93 / "box_tour.json"
            p93_box.write_text(json.dumps(m93_box), encoding="utf-8")
            mcp.MODEL = p93_box
            mcp.drawn[:] = [None, None, None]; mcp.tried = None; mcp.why = None
            mcp.want.update(view=None, highlight=None, tour=None, story=None)
            shown93_box, why93_box = mcp.page()
            mcp.call("tour", {"view": "v1", "cards": ["outer", "b"]})
            want93_tour = dict(mcp.want.get("tour") or {})

            m93_atlas = json.loads((ROOT / "tests" / "fixtures" / "atlas-overview.json").read_text(encoding="utf-8"))
            next(v for v in m93_atlas["views"] if v["id"] == "machines")["tour"] = ["page", "handle", "mapstate"]
            p93_atlas = d93 / "atlas_tour.json"
            p93_atlas.write_text(json.dumps(m93_atlas), encoding="utf-8")
            mcp.MODEL = p93_atlas
            mcp.drawn[:] = [None, None, None]; mcp.tried = None; mcp.why = None
            shown93_atlas, why93_atlas = mcp.page()

            m93_empty = json.loads(json.dumps(m93_box))
            m93_empty["views"][0]["containers"].append({"id": "emptybox", "label": "Empty", "nodeIds": []})
            m93_empty["views"][0]["tour"] = ["emptybox", "b"]
            p93_empty = d93 / "empty_tour.json"
            p93_empty.write_text(json.dumps(m93_empty), encoding="utf-8")
            mcp.MODEL = p93_empty
            mcp.drawn[:] = [None, None, None]; mcp.tried = None; mcp.why = None
            shown93_empty, why93_empty = mcp.page()
        finally:
            mcp.page, mcp.MAPID = keep93_state[:2]
            mcp.drawn[:] = keep93_state[2]
            mcp.tried, mcp.why = keep93_state[3], keep93_state[4]

        ok("audit 93 [19] · mcp.page() and tour() accept map views with non-empty container stops in views[*].tour and reject empty ones",
           shown93_box is not None and why93_box is None and want93_tour.get("cards") == ["outer", "b"]
           and shown93_atlas is not None and why93_atlas is None
           and isinstance(why93_empty, str) and "tour stop 'emptybox' is not in nodeIds" in why93_empty,
           (shown93_box, why93_box, want93_tour, shown93_atlas, why93_atlas, shown93_empty, why93_empty))

        # audit 93 [20]: mcp pin, dry_run, preview, and apply reject unpinnable boxes, aside pools/lanes/groups, and BPMN boundary events without writing disk
        keep93_page = mcp.page
        mcp.page = lambda: ("v", None)
        try:
            pin93_cases = [
                ("uml-package.json", "packages", "sales", "is a box on view"),
                ("bookshop-c4.json", "c4-containers", "c4-bookshop", "is a box on view"),
                ("order-states.json", "order-life", "fulfilling", "is a box on view"),
                ("bookshop-order-to-shipment.json", "order-to-shipment", "bp-bookshop", "cannot be pinned to a cell"),
                ("bookshop-order-to-shipment.json", "order-to-shipment", "bp-shopper", "cannot be pinned to a cell"),
                ("bookshop-order-to-shipment.json", "order-to-shipment", "dispatch", "cannot be pinned to a cell"),
                ("bookshop-order-to-shipment.json", "order-to-shipment", "payment-timeout", "is attached to"),
                ("fulfil-activity.json", "fulfil", "lane-worker", "cannot be pinned to a cell"),
            ]
            pin93_res = []
            for fn93, vid93, eid93, frag93 in pin93_cases:
                p93_dst = edit_on(f"pin93_{fn93}_{eid93}.json", ROOT / "tests" / "fixtures" / fn93)
                before93 = p93_dst.read_bytes()
                r_dry = ed("pin", view=vid93, id=eid93, col=15, row=15, dry_run=True)
                r_live = ed("pin", view=vid93, id=eid93, col=15, row=15)
                r_prev = ed("preview", edits=[{"tool": "pin", "view": vid93, "id": eid93, "col": 1, "row": 1}])
                r_app = ed("apply", edits=[{"tool": "pin", "view": vid93, "id": eid93, "col": 1, "row": 1}])
                unchanged93 = p93_dst.read_bytes() == before93
                pin93_res.append((
                    eid93,
                    all(isinstance(x, str) and x.startswith("FAIL ") and frag93 in x for x in (r_dry, r_live, r_prev, r_app)) and unchanged93,
                    r_dry, r_live, r_prev, r_app, unchanged93,
                ))

            # unpinning an already-pinned container and pinning a regular leaf card still succeed
            m93_unpin = json.loads((ROOT / "tests" / "fixtures" / "uml-package.json").read_text(encoding="utf-8"))
            m93_unpin["views"][0]["layout"] = {"sales": [2, 2]}
            p93_unpin = d93 / "unpin_box.json"
            p93_unpin.write_text(json.dumps(m93_unpin), encoding="utf-8")
            mcp.MODEL = p93_unpin
            mcp.history_file().unlink(missing_ok=True)
            r_unpin93 = ed("pin", view="packages", id="sales")
            r_leaf93 = ed("pin", view="packages", id="money", col=4, row=4)
            after93_unpin = json.loads(p93_unpin.read_text(encoding="utf-8"))["views"][0].get("layout") or {}

            # audit 94 [20]: mcp pin, dry_run, preview, and apply handle cross-column and multi-cell pins against post-column-move geoCol
            p94_act_ok = edit_on("pin94_act_ok.json", ROOT / "tests" / "fixtures" / "fulfil-activity.json")
            r94_act_prev = ed("preview", edits=[{"tool": "pin", "view": "fulfil", "id": "ship", "col": 10, "row": 0}])
            r94_act_ok = ed("pin", view="fulfil", id="ship", col=10, row=0)
            after94_act = json.loads(p94_act_ok.read_text(encoding="utf-8"))["views"][0].get("layout") or {}

            p94_act_bad = edit_on("pin94_act_bad.json", ROOT / "tests" / "fixtures" / "fulfil-activity.json")
            before94_bad = p94_act_bad.read_bytes()
            r94_bad_pin = ed("pin", view="fulfil", id="packed-and-paid", col=0, row=5)
            r94_bad_dry = ed("pin", view="fulfil", id="packed-and-paid", col=0, row=5, dry_run=True)
            r94_bad_prev = ed("preview", edits=[{"tool": "pin", "view": "fulfil", "id": "packed-and-paid", "col": 0, "row": 5}])
            r94_bad_app = ed("apply", edits=[{"tool": "pin", "view": "fulfil", "id": "packed-and-paid", "col": 0, "row": 5}])
            unchanged94_bad = p94_act_bad.read_bytes() == before94_bad

            p94_bp = edit_on("pin94_bp.json", ROOT / "tests" / "fixtures" / "bookshop-order-to-shipment.json")
            r94_bp_pay = ed("pin", view="order-to-shipment", id="bp-take-payment", col=5, row=7)
            r94_bp_cancel = ed("pin", view="order-to-shipment", id="cancel-order", col=6, row=0)
            after94_bp = json.loads(p94_bp.read_text(encoding="utf-8"))["views"][0].get("layout") or {}
        finally:
            mcp.page = keep93_page

        ok("audit 93 [20] · mcp pin, dry_run, preview, and apply refuse boxes, aside pools/lanes/groups, and boundary events while allowing unpin and leaf pins",
           all(row[1] for row in pin93_res)
           and isinstance(r_unpin93, dict) and r_unpin93.get("written") is True
           and isinstance(r_leaf93, dict) and r_leaf93.get("written") is True
           and "sales" not in after93_unpin and after93_unpin.get("money") == [4, 4],
           (pin93_res, r_unpin93, r_leaf93, after93_unpin))

        ok("audit 94 [20] · mcp pin, dry_run, preview, and apply allow movable cross-axis/multi-cell pins and refuse dead row pins without writing disk",
           isinstance(r94_act_prev, dict) and isinstance(r94_act_ok, dict) and r94_act_ok.get("written") is True
           and after94_act.get("ship") == [10, 0]
           and all(isinstance(x, str) and x.startswith("FAIL ") and "only node of Warehouse" in x for x in (r94_bad_pin, r94_bad_dry, r94_bad_prev, r94_bad_app))
           and unchanged94_bad
           and isinstance(r94_bp_pay, dict) and r94_bp_pay.get("written") is True
           and isinstance(r94_bp_cancel, dict) and r94_bp_cancel.get("written") is True
           and after94_bp.get("bp-take-payment") == [5, 7] and after94_bp.get("cancel-order") == [6, 0],
           (r94_act_prev, r94_act_ok, r94_bad_pin, r94_bad_dry, r94_bad_prev, r94_bad_app, unchanged94_bad, r94_bp_pay, r94_bp_cancel))
finally:
    mcp.MODEL, mcp.page = keep85[:2]
    mcp.want.clear(); mcp.want.update(keep85[2])
sys.exit(1 if failed else 0)

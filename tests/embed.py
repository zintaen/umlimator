#!/usr/bin/env python3
"""The module in headless Chrome, imported as an ES module from a local HTTP server, as a host page would.

  python3 tests/embed.py

tests/embed.html: render() events, references, update(), destroy(), colours, badges, fonts.
tests/edit.html: editing gestures and the change events they emit.
tests/contrast.html: the default palette against WCAG AA, light and dark.
tests/rules.html: rules on the map (tests/rules.json breaks each kind), and umlimator.py check failing on them.
tests/marks.html: overlay(), highlight(), tour(), replay(), and the standalone page's paths and reach.
tests/change.html: update() easing into the next model, and diff()'s and drift()'s marks as drawn.
tests/unfold.html: unfolding a stacked card in place (#71): the handle, E and Alt + click, the expand event.
tests/unfold-page.html: the same in the standalone page (mountPage): its details button, E from the page.
tests/stories.html: play() and its caption bar, keys and events; the standalone page's Stories menu, story links and recording.
tests/insight.html: lenses on a map and in the page (#94), the page's slowest path and what-if (#95), a trace's numbered view (#96).
tests/page-handle.html: a page umlimator.py renders keeps its map's handle on window.umlimatorMap, and it drives the page.
tests/element.html: <umlimator-map> (#92): src and inline models, attributes, events, drawing again, destroy, a docs block.
tests/pieces.html: the standalone page's pieces in render() (#99): views list, legend, hint line, details panel, alone and together.
tests/state.html: the map's state machines (0.14.0): truthful setView(), lifecycle, selection and focus across a new picture, gestures, marks per view.
tests/motion.html, with motion on (no --force-prefers-reduced-motion): a press, a second setView(), update() or destroy() during a move, a selection mid-ease.
tests/page-state.html: the standalone page's state (0.14.0): its keys, the link it keeps, stories in the history, the details panel, menus, #still and check.
tests/page-motion.html, with motion on: the page's history through moves: Back and Forward, a story's steps on other views, the reader's own move.
tests/shapes.html: card shapes (0.15.0; one style since 0.21.0): each shape, ports on outlines, a card's own shape, a stale shapes field, option, attribute or link that changes nothing, exports, legend.
tests/aids.html: the reading aids (0.15.0): a box's tone, a step on a line in any view, --um-tint; light and dark, the minimap and the SVG.
tests/typed-edit.html: editing a typed view (1.7): each gesture's edit event, by pointer and keyboard, applied with apply(); the panels; none of it read-only.
tests/notation.html: notation (1.5): a classifier, every line end and end labels from svgOf, in both themes and three fonts: text in its face, ends on outlines.
tests/class.html: the class diagram (1.9): examples/sales-classes.json drawn in both themes and three fonts, edited as text and by the picker through apply(), an edit to paint on 40 classes; the fixtures tests/class-minimal.json and
  tests/class-stress.json in both themes and three fonts, an edit to paint on the stress fixture.
tests/uml-panel.html: the UML views' panel and F2 (audit 18): no Members section where a view draws none, a member row's ✕ through the type's remove, F2 on a fragment's operator and an emptied timing ruler.
tests/phone.html: the standalone page at a phone's width (audit 61): the details header keeps the card's name and its buttons on the screen.
The docs link: a page umlimator.py render --docs writes has a "Back to Docs" link at its header's end, a tab stop; none without
  --docs, in a still or a check, or in a frame (tests/docs-frame.html).
tests/timelapse.html: the time-lapse slider says the version shown ("1 of 3"), not its 0-based index, on the page umlimator.py timelapse writes; examples/timelapse.html's show() is read for the same (audit 61).
tests/package.html: the package diagram (2.2): examples/bookshop-packages.json as stage 2 made it (6.7's profile and «apply» line taken out) in both themes, three fonts and both directions (boxes hold exactly their contents, titles, ends, names, contrast,
  legend), a closed package, and each gesture by pointer and keyboard (palette, import by the picker, visibility, Owner, a drop into a box, a box's name, hide, delete).
tests/object.html: the object diagram (2.3): examples/order-objects.json in both themes, three fonts and both directions (underlined heads, slot rows, names, roles,
  contrast, legend), an instance in a box, and each gesture by pointer and keyboard (palette, name, classifier, a slot as text, link, roles, Owner, drop, pin, hide, delete).
tests/package-object.html: the package and object fixtures (2.6): tests/package-*.json and tests/object-*.json, every view in both themes, three fonts and both
  directions: no overlap, text inside, no line through an element, a tab or along a box's border, ends on outlines and borders, roles clear, boxes hold their own.
tests/class-editor.html: examples/class-editor.html, the class diagram editor, in a frame: an edit applied by the host, undone and redone, one refused.
tests/type-hooks.html: a type's definition on the canvas (the sequence spike's §1): a line's props, edits.connect, layout.run, draw's layers.
tests/timeaxis.html: the time-axis layout and its shapes (3.2): each T case in both themes and three fonts, laid out clean; hit areas on stems, messages, loops, guards, frames and uses.
tests/sequence.html: the sequence type (3.3): examples/checkout-sequence.json in both themes and three fonts, laid out clean and named; its reading order; a click on an arrowhead or a loop selects the message; a message by L and by the handle through edits.connect.
tests/sequence-fixtures.html: the sequence fixtures (3.8): tests/sequence-*.json, every view in both themes and three fonts, laid out clean, named, contrast.
tests/communication.html: the communication diagram (3.5): examples/checkout-communication.json and the fixtures (tests/communication-*.json) in both themes and three fonts, laid out clean, named, in reading order; its gestures by pointer and keyboard on 3.4's canvas, through apply().
tests/profile.html, tests/timing.html, tests/stage6.html: stage 6's pages (notes/stage-6.md 6.0), placeholders that report ok
  until 6.3 (profile), 6.5 (timing) and 6.6 (the fixtures) fill them.
tests/component.html: the component diagram (5.4): docs/diagrams/examples/05-component.json in both themes, three fonts and both directions (ports on borders, line ends on ports,
  ball and socket, names, reading order, contrast, legend), and each gesture by pointer and keyboard through apply().
tests/er.html: the entity-relationship diagram (M2.2): examples/bookshop-schema.json in both themes, three fonts, both directions and both notations
  (ends by multiplicity and notation on outlines, IDEF1X's letters and corners, names, reading order, contrast, legend), and each gesture by pointer and keyboard through apply().
tests/m2.html: milestone 2's fixtures (M2.14): tests/er-*.json, flowchart-*.json, dfd-*.json, information-flow-*.json and c4-*.json, every view in both
  themes, three fonts and both directions (no overlap, text inside, no line through a node, ends on their nodes, no label over a node, names, contrast;
  the three line checks not on C4's crowded generated view), and each link of the Bookshop atlas opened in the page.
tests/c4-views.html: C4's dynamic and deployment views (M2.7): examples/bookshop-c4.json's two in both themes, three fonts and both directions,
  then each gesture by pointer and keyboard through apply().
tests/mindmap.html: the mindmap (4a.4): examples/bookshop-opening-plan.json in both themes and three fonts (topics apart, texts inside, no branch
  curve through a topic, names, reading order, contrast), and each gesture by pointer and keyboard through apply(): N, F2, Alt + arrows, drops, Delete, Show.
tests/cloud.html: the cloud family (4a.6): examples/bookshop-gcp.json and bookshop-azure.json, and bookshop-aws.json, in both themes,
  three fonts and both directions, with synthetic icons (S18), then each gesture by pointer and keyboard through apply().
tests/m4a.html: milestone 4a's fixtures (4a.7): tests/mindmap-minimal.json, mindmap-stress.json, cloud-minimal.json and cloud-stress.json, every view in both themes and three fonts,
  cloud views right and down (none meeting, texts inside, no curve through a topic, each element in its group, vendor images untouched, Google's legal line, names,
  contrast), and the atlas's Hosting topics opening the cloud views.
tests/bpmn-engine.html: BPMN's engine (4b.1): a stand-in type's pools, lanes and runs, boundary events as ports on their activities' borders, a message flow's
  circle end and a dotted association, under three fonts, right and down.
tests/bpmn-notation.html: BPMN's notation (4b.2): every shape, marker, pool and lane header, the expanded sub-process's frame and a group in both themes and three fonts
  (sizes, ends slid onto outlines, texts inside, names, contrast, the group hit on its border only), and the labels outside clear of lines, nodes and each other.
tests/bpmn.html: the BPMN diagram (4b.3): examples/bookshop-order-to-shipment.json in both themes, three fonts and both directions, then each gesture by pointer and keyboard through apply().
tests/m4b.html: milestone 4b's fixtures (4b.5): tests/bpmn-minimal.json and bpmn-stress.json, every view in both themes, three fonts and both directions (no overlap,
  texts inside, each flow node in its band, frames round what they hold, boundary circles on borders, ends on outlines, names outside clear, names, contrast).
tests/core-diet.html: the markup render() draws from lib/umlimator.js (three version-2 examples) and lib/umlimator-all.js (the class example), as main drew it before src/typed/ left the core (0.18.0).
examples/edit.html, embed.html, live.html, playground.html, ask.html, replay.html, timelapse.html, drift.html, element.html, notations.html: the host pages load and draw.
Each test page reports in <pre id="result">{"ok": [...], "fail": [...]}</pre>.
"""
import functools, html, html.parser, http.server, importlib.util, json, os, re, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("visual", ROOT / "engine" / "scripts" / "visual.py")
visual = importlib.util.module_from_spec(spec); spec.loader.exec_module(visual)
binary = visual.find_chrome() or sys.exit("tests/embed.py needs Google Chrome or Chromium")


released = threading.Event()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        # Headless virtual time does not stand still for real work (decoding an image, encoding a PNG): with nothing
        # else scheduled it runs out and Chrome saves the page early. A pending request does hold it, so a test page
        # keeps /__hold open around such work and ends it with /__release.
        asked.append(self.path)  # what pages ask for: a page must never load an address a model names (audit 44)
        if self.path in ("/__hold", "/__release"):
            if self.path == "/__hold":
                released.clear(); released.wait(20)
            else:
                released.set()
            self.send_response(204); self.end_headers(); return
        super().do_GET()


asked = []


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 64  # a host page fetches its icons in parallel; the default backlog (5) drops connections on macOS


server = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_address[1]}/"
# the integration fixture's standalone page, which the pages read as fixtures/integration.html: rendered here on every
# run (it is not committed), so it is always the page this checkout writes
subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(ROOT / "tests" / "fixtures" / "integration.json"),
                "--out", str(ROOT / "tests" / "fixtures" / "integration.html"), "--no-check"], check=True, capture_output=True)


def dom(path, done, wait=60, motion=False, extra=()):
    # reduced motion: navigation without animation frames, which headless virtual time does not run. Chrome reads the
    # page once its virtual time is up, which on a busy machine can be before the page has drawn what a check reads (the
    # standalone page draws on an animation frame, in real time), or Chrome may give back nothing at all (a rare headless
    # hang on CI runners): read it again until done() holds, for up to `wait` s (#85). motion: the motion pass, whose pages
    # run their animation frames on timers, which virtual time runs. Under load they need more of it: with 30 s of virtual
    # time tests/motion.html stopped before it reported in 5 of 9 CI runs and in 2 of 4 runs on a loaded laptop, and with
    # 120 s it reported in 16 of 16 loaded runs. Virtual time ends when the page has reported, so a bigger budget costs
    # nothing then
    end = time.monotonic() + wait
    while True:
        t = visual.chrome(binary, "--window-size=1200,1200", f"--virtual-time-budget={120000 if motion else 30000}", *([] if motion else ["--force-prefers-reduced-motion"]),
                          *extra, "--dump-dom", base + path, done=done, timeout=90)
        if done(t) or time.monotonic() > end:
            return t


class PipeChrome:
    """Drive headless Chrome over --remote-debugging-pipe for interactive page checks (stdlib only)."""

    def __init__(self):
        self.prof = tempfile.mkdtemp()
        r_in, w_in = os.pipe()
        r_out, w_out = os.pipe()
        def fds():
            os.dup2(r_in, 3); os.dup2(w_out, 4)
        self.p = subprocess.Popen([binary, "--headless", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
                                   "--no-default-browser-check", "--mute-audio", "--remote-debugging-pipe",
                                   f"--user-data-dir={self.prof}", "--window-size=1280,800", "about:blank"],
                                  pass_fds=(3, 4, r_in, w_out), preexec_fn=fds, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.close(r_in); os.close(w_out)
        self.w, self.r, self.buf, self.n, self.warnings = os.fdopen(w_in, "wb", buffering=0), os.fdopen(r_out, "rb", buffering=0), b"", 0, []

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
            if m.get("method") == "Runtime.consoleAPICalled" and m.get("params", {}).get("type") == "warning":
                self.warnings.append(" ".join(str(a.get("value", a.get("description", ""))) for a in m["params"].get("args", [])))
            if m.get("id") == self.n:
                if "error" in m:
                    raise RuntimeError(m["error"])
                return m.get("result", {})

    def open(self, url):
        tid = self.call("Target.createTarget", {"url": url})["targetId"]
        sid = self.call("Target.attachToTarget", {"targetId": tid, "flatten": True})["sessionId"]
        self.call("Runtime.enable", {}, sid)
        self.call("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]}, sid)
        return tid, sid

    def eval(self, sid, expr):
        r = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True}, sid)
        if "exceptionDetails" in r:
            raise RuntimeError(r["exceptionDetails"])
        return r.get("result", {}).get("value")

    def until(self, sid, expr, seconds=15):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            v = self.eval(sid, expr)
            if v:
                return v
            time.sleep(0.05)
        raise TimeoutError(f"timed out waiting for: {expr}")

    def quit(self):
        self.p.kill(); self.p.wait()
        self.w.close(); self.r.close()
        shutil.rmtree(self.prof, ignore_errors=True)


failed = False
# CI runs this script as three jobs side by side (UMLIMATOR_TEST_SHARD=k/3): each page and each check below is a part,
# with about its seconds on a runner, in exactly one of them; unset (as on a developer's machine) every part runs, in
# order. A check outside every part, or a part not declared here, fails the run (tests/shards.py)
# the motion pass: tests/motion.html runs with motion on, so a bug in what animates can't hide behind reduced motion
PAGES = [(p, False) for p in ("tests/embed.html", "tests/edit.html", "tests/typed-edit.html", "tests/contrast.html", "tests/rules.html", "tests/marks.html", "tests/change.html", "tests/unfold.html", "tests/unfold-page.html", "tests/stories.html", "tests/insight.html", "tests/page-handle.html", "tests/element.html", "tests/pieces.html", "tests/state.html", "tests/page-state.html", "tests/shapes.html", "tests/aids.html", "tests/notation.html", "tests/class.html", "tests/class-editor.html", "tests/package.html", "tests/object.html", "tests/package-object.html", "tests/type-hooks.html", "tests/core-diet.html", "tests/timeaxis.html", "tests/sequence.html", "tests/sequence-fixtures.html", "tests/communication.html", "tests/flow.html", "tests/c4.html", "tests/information-flow.html", "tests/dfd.html", "tests/flowchart.html", "tests/stage5.html", "tests/composite.html", "tests/deployment.html", "tests/typed-ports.html", "tests/structure.html", "tests/stage4.html", "tests/state-machine.html", "tests/overview.html", "tests/activity.html", "tests/usecase.html", "tests/component.html", "tests/profile.html", "tests/timing.html", "tests/stage6.html", "tests/er.html", "tests/m2.html", "tests/c4-views.html", "tests/bpmn-engine.html", "tests/bpmn-notation.html", "tests/bpmn.html", "tests/m4b.html", "tests/requirement.html", "tests/blocks.html", "tests/internal-block.html", "tests/parametric.html", "tests/mindmap.html", "tests/cloud.html", "tests/sysml.html", "tests/m4a.html", "tests/uml-panel.html", "tests/phone.html")] + [("tests/motion.html", True), ("tests/page-motion.html", True)]
DEMOS = (("examples/edit.html", "the editing demo"), ("examples/embed.html", "the host page"), ("examples/live.html", "the live page"),
         ("examples/playground.html", "the playground"), ("examples/ask.html", "the ask-the-map page"), ("examples/replay.html", "the trace replay page"), ("examples/timelapse.html", "the time-lapse"), ("examples/drift.html", "the drift page"))
spec = importlib.util.spec_from_file_location("shards", ROOT / "tests" / "shards.py")
shards = importlib.util.module_from_spec(spec); spec.loader.exec_module(shards)
SLOW = {"tests/m2.html": 46, "tests/sysml.html": 31, "tests/embed.html": 29, "tests/stage5.html": 18, "tests/m4a.html": 17, "tests/stage4.html": 11,
        "tests/package-object.html": 10, "tests/m4b.html": 8, "tests/class.html": 7, "tests/stage6.html": 6, "tests/notation.html": 6,
        "tests/unfold.html": 5}  # their seconds on a runner; the rest about 3
part = shards.Parts(__file__, {**{page: SLOW.get(page, 3) for page, _ in PAGES}, **{page: 3 for page, _ in DEMOS}, "examples/element.html": 3,
                              "examples/notations.html": 3, "the standalone page's legend": 3, "keepPairs": 4, "rules": 3, "label kinds": 3, "record": 16,
                              "the playground's own icons": 3, "the time-lapse slider": 4, "the docs link": 4, "the opening view's flow story": 4})
for page, motion in PAGES:
    if not part(page):
        continue
    t = dom(page, lambda t: 'id="result"' in t, motion=motion)
    m = re.search(r'<pre id="result">(.*?)</pre>', t, re.S)
    if not m:  # each check names itself in the page title: say where it stopped
        last = re.search(r"<title>(.*?)</title>", t)
        print(f"FAIL {page}: the page did not report (last check reached: {html.unescape(last.group(1)) if last else '?'})"); failed = True; continue
    r = json.loads(html.unescape(m.group(1)))
    for name in r["ok"]:
        print("ok  ", page, "·", name)
    for name in r["fail"]:
        print("FAIL", page, "·", name)
    failed |= bool(r["fail"])
for page, what in DEMOS:
    if not part(page):
        continue
    # the page's console, in Chrome's log: a demo of a version 2 model on the core module drew its typed views as plain
    # cards, each said in a warning, and the playground opened on them (audit 52)
    with tempfile.TemporaryDirectory() as logs:
        log = Path(logs) / "console.log"
        demo = dom(page, lambda t: 'class="umlimator"' in t, extra=("--enable-logging", f"--log-file={log}"))
        said = [x for x in (log.read_text(encoding="utf-8", errors="replace") if log.exists() else "").splitlines() if "is not drawn by this release" in x]
    print(("ok  " if 'class="umlimator"' in demo else "FAIL"), f"{page} · {what} draws its map")
    failed |= 'class="umlimator"' not in demo
    print(("ok  " if not said else "FAIL"), f"{page} · {what} draws every view of its model in its own notation: no view is drawn as plain cards", "" if not said else said[:2])
    failed |= bool(said)
if part("examples/element.html"):
    demo = dom("examples/element.html", lambda t: "Drawn: " in t)  # the map is in the element's shadow root: the page says when it is drawn
    print(("ok  " if "Drawn: " in demo else "FAIL"), "examples/element.html · the element page draws its map")
    failed |= "Drawn: " not in demo
if part("examples/notations.html"):
    demo = dom("examples/notations.html", lambda t: "Drawn: 2 maps" in t)  # two elements, light and dark: the page says when both have drawn
    print(("ok  " if "Drawn: 2 maps" in demo else "FAIL"), "examples/notations.html · the card shapes gallery draws its two maps")
    failed |= "Drawn: 2 maps" not in demo
if part("the playground's own icons"):
    # audit 44: the playground replaced a model's own icons table with the Lucide icons it fetched, so a card's own glyph was
    # drawn without it and the problems said nothing. A shared link's model keeps its glyphs; an image it names (here one on
    # this very server, so a load would show) is never loaded and is said in the problems
    import zlib as _z, base64 as _b
    own = {"nodes": [{"id": "a", "label": "Own glyph", "icon": "pin"}, {"id": "b", "label": "Logo", "icon": "logo"}], "edges": [],
           "views": [{"id": "v", "title": "V", "nodeIds": ["a", "b"]}],
           "icons": {"pin": {"g": '<circle cx="12" cy="12" r="9.25"/>'}, "logo": {"src": base + "__model-logo.svg"}}}
    c = _z.compressobj(9, _z.DEFLATED, -15); packed = _b.urlsafe_b64encode(c.compress(json.dumps(own).encode()) + c.flush()).decode().rstrip("=")
    asked.clear()
    # (the map is in a shadow root, which a dumped page leaves out: tests/cloud.test.mjs draws the glyph withIcons keeps)
    pg_page = "examples/playground.html"; pg = dom(pg_page + "#m=" + packed, lambda t: "icons.logo" in t)
    said = "".join(re.findall(r'<section id="problems".*?</section>', pg, re.S))
    pg_ok = "icons.logo" in said and "never loads" in said and not any("__model-logo" in a for a in asked)
    print(("ok  " if pg_ok else "FAIL"), "examples/playground.html · a shared model's image icon is never loaded and is said in the problems",
          "" if pg_ok else (said, [a for a in asked if "model" in a]))
    failed |= not pg_ok
    # audit 90 [25]: clicking a problem when the draft has an error resolves ids/views from the draft model and looks them
    # up by id in the rendered map, instead of indexing stale model.nodes/edges/views by draft offsets
    m0 = {"nodes": [{"id": "n0", "label": "Stale Node Zero"}, {"id": "n1", "label": "Stale Node One"}],
          "edges": [{"id": "e0", "from": "n0", "to": "n1", "label": "calls"}],
          "views": [{"id": "v0", "title": "View Zero", "nodeIds": ["n0", "n1", "vn0"],
                     "nodes": [{"id": "vn0", "label": "Local Zero"}],
                     "edges": ["e0", {"id": "ve0", "from": "n1", "to": "vn0", "label": "local"}],
                     "containers": [{"id": "vb0", "label": "Box Zero", "nodeIds": ["n0"]}]},
                    {"id": "v1", "title": "View One", "nodeIds": ["n1"]}]}
    c0 = _z.compressobj(9, _z.DEFLATED, -15); p0 = _b.urlsafe_b64encode(c0.compress(json.dumps(m0).encode()) + c0.flush()).decode().rstrip("=")
    draft1 = {"nodes": [{"id": "draft-new", "label": "Draft New", "kind": "bad-kind"},
                        {"id": "n0", "label": "Stale Node Zero", "kind": "bad-kind"},
                        {"id": "n1", "label": "Stale Node One"}],
              "edges": [{"id": "draft-e", "from": "n0", "to": "n1", "kind": "bad-wire"},
                        {"id": "e0", "from": "n0", "to": "n1", "kind": "bad-wire"}],
              "views": [{"id": "draft-v", "title": "Draft View", "nodeIds": ["n0", "missing-card"]},
                        {"id": "v0", "title": "View Zero", "nodeIds": ["n0", "n1", "vn0"],
                         "nodes": [{"id": "draft-vn2", "label": "Draft Local 2", "kind": "bad-kind"},
                                   {"id": "vn0", "label": "Local Zero", "kind": "bad-kind"}],
                         "edges": ["e0", {"id": "draft-ve2", "from": "n1", "to": "vn0", "kind": "bad-wire"},
                                   {"id": "ve0", "from": "n1", "to": "vn0", "kind": "bad-wire"}],
                         "containers": [{"id": "draft-vb2", "label": "Draft Box 2", "nodeIds": ["n1"], "tone": 42},
                                        {"id": "vb0", "label": "Box Zero", "nodeIds": ["n0"], "tone": 42}]},
                        {"id": "v1", "title": "View One", "nodeIds": ["n1"], "arrange": "bogus"}]}
    ch = PipeChrome()
    try:
        _, sid = ch.open(base + pg_page + "#m=" + p0)
        ch.until(sid, "!!window.map && document.getElementById('problems')?.innerText?.includes('No problems')")
        ch.eval(sid, f"""(() => {{
            const ta = document.getElementById('src');
            ta.value = {json.dumps(json.dumps(draft1, indent=2))};
            ta.dispatchEvent(new Event('input', {{ bubbles: true }}));
        }})()""")
        ch.until(sid, "document.getElementById('problems')?.innerText?.includes('missing-card')")
        click_btn = lambda needle: ch.eval(sid, f"""(async () => {{
            const b = [...document.querySelectorAll('#problems button')].find(x => x.innerText.includes({json.dumps(needle)}));
            if (!b) return {{ missing: true }};
            b.click();
            await new Promise(r => setTimeout(r, 30));
            return {{ view: window.map.view, sel: window.map.selection }};
        }})()""")
        clear_sel = lambda: ch.eval(sid, "window.map.select(null)")
        r_new_n = click_btn("nodes[0].kind")
        clear_sel()
        r_old_n = click_btn("nodes[1].kind")
        clear_sel()
        r_new_e = click_btn("edges[0].kind")
        clear_sel()
        r_old_e = click_btn("edges[1].kind")
        clear_sel()
        r_old_v = click_btn("views[2].arrange")
        ch.eval(sid, """(() => {
            const s = document.getElementById('view'); s.value = 'v1';
            s.dispatchEvent(new Event('change', { bubbles: true }));
        })()""")
        ch.until(sid, "window.map.view === 'v1'")
        r_new_v = click_btn("views[0].nodeIds[1]")
        ch.eval(sid, """(() => {
            const s = document.getElementById('view'); s.value = 'v0';
            s.dispatchEvent(new Event('change', { bubbles: true }));
        })()""")
        ch.until(sid, "window.map.view === 'v0'")
        r_new_vn = click_btn("views[1].nodes[0].kind")
        clear_sel()
        r_old_vn = click_btn("views[1].nodes[1].kind")
        clear_sel()
        r_new_ve = click_btn("views[1].edges[1].kind")
        clear_sel()
        r_old_ve = click_btn("views[1].edges[2].kind")
        clear_sel()
        r_new_vb = click_btn("views[1].containers[0].tone")
        clear_sel()
        r_old_vb = click_btn("views[1].containers[1].tone")
        stale_checks = {
            "new_node": r_new_n == {"view": "v0", "sel": None},
            "shifted_node": r_old_n == {"view": "v0", "sel": {"type": "node", "id": "n0", "view": "v0"}},
            "new_edge": r_new_e == {"view": "v0", "sel": None},
            "shifted_edge": r_old_e == {"view": "v0", "sel": {"type": "edge", "ids": ["e0"], "view": "v0"}},
            "shifted_view": r_old_v == {"view": "v1", "sel": None},
            "new_view": r_new_v == {"view": "v1", "sel": None},
            "new_vnode": r_new_vn == {"view": "v0", "sel": None},
            "shifted_vnode": r_old_vn == {"view": "v0", "sel": {"type": "node", "id": "vn0", "view": "v0"}},
            "new_vedge": r_new_ve == {"view": "v0", "sel": None},
            "shifted_vedge": r_old_ve == {"view": "v0", "sel": {"type": "edge", "ids": ["ve0"], "view": "v0"}},
            "new_vbox": r_new_vb == {"view": "v0", "sel": None},
            "shifted_vbox": r_old_vb == {"view": "v0", "sel": {"type": "container", "id": "vb0", "view": "v0"}},
            "no_setview_warn": not any("no such view" in w for w in ch.warnings),
        }
        stale_ok = all(stale_checks.values())
        print(("ok  " if stale_ok else "FAIL"), "the playground · clicking a problem with draft errors resolves ids/views from the draft model, never stale offsets",
              "" if stale_ok else (stale_checks, r_new_n, r_old_n, r_new_e, r_old_e, r_old_v, r_new_v, r_new_vn, r_old_vn, r_new_ve, r_old_ve, r_new_vb, r_old_vb, ch.warnings))
        failed |= not stale_ok
    finally:
        ch.quit()
if part("the time-lapse slider"):
    # audit 61: the slider is a 0-based range input, so a screen reader said "0" next to "1 of 3". The page umlimator.py
    # timelapse writes, from a small repository of three versions, then tests/timelapse.html reads it and the example's
    (ROOT / "tests" / "fixtures" / "timelapse.html").unlink(missing_ok=True)  # never a page an earlier run wrote
    with tempfile.TemporaryDirectory() as tmp:
        g = Path(tmp)
        git = lambda *a: subprocess.run(["git", "-C", str(g), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *a], capture_output=True, text=True, check=True)
        git("init", "-q")
        for k in range(3):
            m = {"title": "Lapse", "nodes": [{"id": f"n{i}", "label": f"Card {i}"} for i in range(k + 1)], "edges": [],
                 "views": [{"id": "v", "title": "V", "nodeIds": [f"n{i}" for i in range(k + 1)]}]}
            (g / "m.json").write_text(json.dumps(m)); git("add", "m.json"); git("commit", "-q", "-m", f"version {k + 1}")
        subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "timelapse", "m.json", "--out", str(ROOT / "tests" / "fixtures" / "timelapse.html")], cwd=g, capture_output=True)
    t = dom("tests/timelapse.html", lambda t: 'id="result"' in t)
    m = re.search(r'<pre id="result">(.*?)</pre>', t, re.S)
    r = json.loads(html.unescape(m.group(1))) if m else {"ok": [], "fail": ["the page did not report"]}
    for name in r["ok"]:
        print("ok  ", "tests/timelapse.html ·", name)
    for name in r["fail"]:
        print("FAIL", "tests/timelapse.html ·", name)
    failed |= bool(r["fail"])
    # examples/timelapse.html fetches the atlas, a showcase model tests/timelapse.html may not read (tests/showcase.test.mjs):
    # its show() is read instead, setting the slider's spoken value to the label it has just written, as the CLI's page does
    src = (ROOT / "examples" / "timelapse.html").read_text(encoding="utf-8")
    show = re.search(r"function show\(k\) \{(.*?)\n\}", src, re.S)
    ex_ok = bool(show) and re.search(r"\$\('label'\)\.textContent = [^\n]*\n\s*at\.setAttribute\('aria-valuetext', \$\('label'\)\.textContent\)", show.group(1)) is not None
    print(("ok  " if ex_ok else "FAIL"), "examples/timelapse.html · show() sets the slider's aria-valuetext to the label it shows (audit 61)")
    failed |= not ex_ok
# the standalone page (mountPage) shows a legend, so it still names line kinds from label words: "reads metrics" is state


class Legend(html.parser.HTMLParser):
    """The names the page's drawn legend shows (<div id="m-legend"> ... <b>name</b>), read from its elements: the parser takes
    a script's text as data, so the module's source, which the page inlines and which has the legend's markup, is not read
    as the legend (#113)"""
    def __init__(self, page):
        super().__init__(); self.divs, self.b, self.names = 0, None, []; self.feed(page)

    def handle_starttag(self, tag, attrs):
        if tag == "div" and (self.divs or dict(attrs).get("id") == "m-legend"):
            self.divs += 1
        elif tag == "b" and self.divs:
            self.b = ""

    def handle_endtag(self, tag):
        if tag == "div" and self.divs:
            self.divs -= 1
        elif tag == "b" and self.b is not None:
            self.names.append(self.b.strip()); self.b = None

    def handle_data(self, data):
        if self.b is not None:
            self.b += data


if part("the standalone page's legend"):
    names = Legend(dom("tests/fixtures/integration.html#view=overview", lambda t: bool(Legend(t).names))).names  # the rider shop; waits for the legend itself; none if it never draws
    legend = {"calls", "state"} <= set(names)
    print(("ok  " if legend else "FAIL"), "tests/fixtures/integration.html · the standalone page's legend names the kinds it reads from labels (calls, state)", "" if legend else names)
    failed |= not legend
if part("keepPairs"):
    # the layout check of a page umlimator.py renders: a view that keeps A→B and B→A apart (keepPairs) draws the return line
    # right to left, as it should; the check does not count it against the view
    with tempfile.TemporaryDirectory() as tmp:
        pairs = {"nodes": [{"id": "app", "label": "App", "kind": "frontend"}, {"id": "api", "label": "API", "kind": "backend"}, {"id": "db", "label": "Store", "kind": "database"}],
                 "edges": [{"from": "app", "to": "api", "label": "asks"}, {"from": "api", "to": "app", "label": "pushes"}, {"from": "api", "to": "db", "label": "writes"}],
                 "views": [{"id": "v", "keepPairs": True, "nodeIds": ["app", "api", "db"], "layout": {"app": [0, 0], "api": [1, 0], "db": [2, 0]}}]}
        (Path(tmp) / "pairs.json").write_text(json.dumps(pairs))
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(Path(tmp) / "pairs.json"), "--out", str(Path(tmp) / "pairs.html")], capture_output=True, text=True)
        i = r.stdout.find("{"); rep = json.loads(r.stdout[i:]) if i >= 0 else {}
        pairs_ok = r.returncode == 0 and rep.get("counts") is not None and not any("right-to-left" in p for p in rep.get("problems", []))
    print(("ok  " if pairs_ok else "FAIL"), "umlimator.py render · keepPairs: the layout check does not flag a pair's return line as running right to left",
          "" if pairs_ok else rep.get("problems") or r.stderr[-400:])
    failed |= not pairs_ok
if part("rules"):
    # a model's rules (#70): the check names each rule the page's model breaks, counts them, and fails
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "rules.html"
        subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(ROOT / "tests" / "rules.json"), "--out", str(page), "--no-check"], capture_output=True)
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "check", str(page)], capture_output=True, text=True)
        i = r.stdout.find("{"); rep = json.loads(r.stdout[i:]) if i >= 0 else {}
        broken = [p for p in rep.get("problems", []) if ' breaks rule "' in p]
        rules_ok = r.returncode == 1 and (rep.get("counts") or {}).get("rules") == 3 and len(broken) == 3 and "3 broken rules" in r.stderr
    print(("ok  " if rules_ok else "FAIL"), "umlimator.py check · the rules a model breaks: each named and counted, and the check fails",
          "" if rules_ok else (rep.get("problems"), r.stderr[-400:]))
    failed |= not rules_ok
if part("label kinds"):
    # a label with no room (#142) and one on a box's border (#108) are kinds of their own: counted, and --ignore leaves them out.
    # Six numbered lines from a card down a column to six cards: their labels have no room beside each other, only their steps show
    with tempfile.TemporaryDirectory() as tmp:
        ids = [f"t{i}" for i in range(6)]
        col = {"nodes": [{"id": "a", "label": "A"}] + [{"id": t, "label": t.upper()} for t in ids],
               "edges": [{"from": "a", "to": t, "label": f"hands over job {i}", "step": i + 1} for i, t in enumerate(ids)],
               "views": [{"id": "v", "nodeIds": ["a"] + ids, "layout": {"a": [0, 0], **{t: [0, i + 1] for i, t in enumerate(ids)}}}]}
        (Path(tmp) / "col.json").write_text(json.dumps(col)); page = Path(tmp) / "col.html"
        subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(Path(tmp) / "col.json"), "--out", str(page), "--no-check"], capture_output=True)
        reps = []
        for extra in ([], ["--ignore", "labelOnBorder,labelNoRoom"]):
            r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "check", str(page), *extra], capture_output=True, text=True)
            i = r.stdout.find("{"); reps.append((r.returncode, json.loads(r.stdout[i:]) if i >= 0 else {}))
        cut = [p for p in reps[0][1].get("problems", []) if " has no room on edge " in p and "only its step" in p]
        kinds_ok = reps[0][0] == 0 and cut and (reps[0][1].get("counts") or {}).get("labelNoRoom") == len(cut) and "labelOnBorder" in reps[0][1]["counts"] \
            and reps[1][0] == 0 and reps[1][1].get("ignored") == len(cut) and not any(" has no room " in p for p in reps[1][1].get("problems", []))
    print(("ok  " if kinds_ok else "FAIL"), "umlimator.py check · a label that shows only its step is named and counted as labelNoRoom; --ignore labelOnBorder,labelNoRoom leaves them out",
          "" if kinds_ok else reps)
    failed |= not kinds_ok

if part("record"):
    # umlimator.py record (#69): the integration fixture's story as an animated PNG, a frame per step, shown for the step's duration; a step
    # that plays a tour has 2 to 6 frames, each a different picture (the dot rides), which share the step's duration (#83)
    with tempfile.TemporaryDirectory() as tmp:
        page, png = Path(tmp) / "integration.html", Path(tmp) / "ride.png"
        subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(ROOT / "tests" / "fixtures" / "integration.json"), "--out", str(page), "--no-check"], capture_output=True)
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "record", str(page), "--story", "ride", "--out", str(png)], capture_output=True, text=True)
        b, chunks, i = png.read_bytes() if png.is_file() else b"", [], 8
        while i + 8 <= len(b):
            n = int.from_bytes(b[i:i + 4], "big"); chunks.append((b[i + 4:i + 8], b[i + 8:i + 8 + n])); i += 12 + n
        frames = []  # [delay, image data]: fcTL is sequence, size, offset, then the delay; fdAT is a sequence, then the data
        for t, d in chunks:
            if t == b"fcTL":
                frames.append([int.from_bytes(d[20:22], "big"), b""])
            elif t in (b"IDAT", b"fdAT") and frames:
                frames[-1][1] += d if t == b"IDAT" else d[4:]
        k, steps_ok = 0, []
        for s in json.loads((ROOT / "tests" / "fixtures" / "integration.json").read_text())["stories"][0]["steps"]:
            mine, ms = [], s.get("duration") or 4000
            while k < len(frames) and sum(d for d, _ in mine) < ms:
                mine.append(frames[k]); k += 1
            steps_ok.append(sum(d for d, _ in mine) == ms and (1 < len(mine) <= 6 and len({f for _, f in mine}) == len(mine) if s.get("tour") else len(mine) == 1))
        rec_ok = r.returncode == 0 and b[:8] == b"\x89PNG\r\n\x1a\n" and [t for t, _ in chunks].count(b"acTL") == 1 and all(steps_ok) and k == len(frames)
    print(("ok  " if rec_ok else "FAIL"), "umlimator.py record · a story as an animated PNG: a frame per step, frames along a step's tour (the dot rides), each step for its duration",
          "" if rec_ok else [[d for d, _ in frames], steps_ok, r.stderr[-400:]])
    failed |= not rec_ok
if part("the opening view's flow story"):
    # audit 66: the page umlimator.py render writes mounts deferred, after mountPage returns; the arranged view it opens on
    # offers "From the main flow" in its Stories menu as a view the reader goes to does (the flow corpus has no story of its own)
    out = ROOT / "tests" / "fixtures" / "flow-menu.html"
    try:
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(ROOT / "bench" / "models" / "f12.json"), "--out", str(out), "--no-check"], capture_output=True, text=True)
        t = dom("tests/fixtures/flow-menu.html#view=order", lambda t: 'id="m-stories-menu"' in t and 'id="m-ghosts"' not in t)
    finally:
        out.unlink(missing_ok=True)
    tags = [re.search(r"<[^>]*\bid=\"%s\"[^>]*>" % i, t) for i in ("m-stories-menu", "m-flow-story")]
    flow_ok = r.returncode == 0 and all(tags) and not any(re.search(r"\shidden(?:[\s=>])", m.group(0)) for m in tags)
    print(("ok  " if flow_ok else "FAIL"), "umlimator.py render · the arranged view the page opens on offers \"From the main flow\" in its Stories menu",
          "" if flow_ok else [m and m.group(0) for m in tags])
    failed |= not flow_ok
if part("the docs link"):
    # umlimator.py render --docs: "Back to Docs" at the header's end, an <a href> a Tab reaches (no tabindex), its full name read
    # out at any width; none without --docs, in a still or a check, or in a frame, where the docs page framing it is that page
    (ROOT / "tests" / "fixtures" / "docs-link.html").unlink(missing_ok=True)  # never a page an earlier run wrote
    r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(ROOT / "tests" / "fixtures" / "integration.json"),
                        "--out", str(ROOT / "tests" / "fixtures" / "docs-link.html"), "--no-check", "--docs", "../../docs/start/install.html"], capture_output=True, text=True)
    t = dom("tests/fixtures/docs-link.html", lambda t: 'id="m-help"' in t)
    link = re.search(r'<a class="docslink" id="m-docs" href="([^"]*)"([^>]*)>(.*?)</a>\s*</header>', t, re.S)
    ok_link = r.returncode == 0 and bool(link) and link.group(1) == "../../docs/start/install.html" and "tabindex" not in link.group(2) and re.sub(r"<[^>]+>", "", link.group(3)) == "Back to Docs"
    print(("ok  " if ok_link else "FAIL"), "umlimator.py render --docs · the page's header ends in a Back to Docs link to the href, a tab stop", "" if ok_link else (r.stderr[-300:], link and link.group(0)))
    failed |= not ok_link
    none = [p for p in ("tests/fixtures/integration.html", "tests/fixtures/docs-link.html#still=overview", "tests/fixtures/docs-link.html#check=1")
            if re.search(r'id="m-docs" href="(?!\$\{)', dom(p, lambda t: 'id="m-help"' in t or 'id="visual-check"' in t))]  # drawn, not the module's source the page inlines
    print(("ok  " if not none else "FAIL"), "umlimator.py render · no docs link without --docs, in a still or in a check", "" if not none else none)
    failed |= bool(none)
    f = dom("tests/docs-frame.html", lambda t: 'id="result"' in t)
    m = re.search(r'<pre id="result">(.*?)</pre>', f, re.S)
    framed_ok = bool(m) and html.unescape(m.group(1)) == "no link in a frame"
    print(("ok  " if framed_ok else "FAIL"), "tests/docs-frame.html · the page in a frame has no docs link", "" if framed_ok else (m and m.group(1)))
    failed |= not framed_ok
    bad = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(ROOT / "tests" / "fixtures" / "integration.json"),
                          "--out", str(ROOT / "tests" / "fixtures" / "docs-link.html"), "--no-check", "--docs", "javascript:alert(1)"], capture_output=True, text=True)
    bad_ok = bad.returncode == 1 and "is not a web address" in bad.stderr
    print(("ok  " if bad_ok else "FAIL"), "umlimator.py render --docs javascript:... · refused in one line", "" if bad_ok else bad.stderr[-300:])
    failed |= not bad_ok
part.done()
server.shutdown()
sys.exit(1 if failed else 0)

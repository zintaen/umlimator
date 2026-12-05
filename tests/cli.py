#!/usr/bin/env python3
"""The CLI's change commands end to end (#66, #67, #68): diff of two files, diff --base in a git repository (what the
diff Action runs on a pull request; on an object and a package model as the Action's step runs it, 2.6, and on a use case, an activity, a state machine and an interaction overview model, 4.10, and a component, a deployment and a composite structure model, 5.8, and a profile and a timing model, 6.6, and an ER, a flowchart, a data flow, an information flow and a C4 model, M2.14, SysML's four e-bike models, M3.7, and a BPMN model, 4b.5, and on every other typed type, a reorder reading "moves", C10); map-repo's CLI rendering each typed model (C10); drift and timelapse; trace (#96; as a UML sequence view, 3.8); and pdf (#93; the stage 4 types' tables, 4.10, stage 5's, 5.8, stage 6's, 6.6, milestone 2's, M2.14, and SysML's, M3.7), read back with the standard
library. Pages only for the rest: stills (Chrome) are covered by `stills` itself. And the MCP server (#91), driven
through its pipes as an MCP client drives it, with a page's event stream.

  python3 tests/cli.py

Needs Node (diff, drift, trace and the MCP server's read tools run the module's own functions), git, and Chrome or
Chromium (pdf).
"""
import base64, contextlib, hashlib, http.client, importlib.util, io, json, os, re, shutil, subprocess, sys, tempfile, threading, time, urllib.request, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
failed = False
sys.path.insert(0, str(ROOT))
import umlimator as u


def page_lang(page):
    """The page's <html> tag says its language before anything else: WCAG 3.1.1 (audit 37)."""
    m = re.search(r"<html\b[^>]*>|<meta\b", page)
    return bool(m) and m.group(0) == '<html lang="en">'

# CI runs this script as five jobs side by side (UMLIMATOR_TEST_SHARD=k/5): each part below, with about its seconds on a
# runner, runs in exactly one of them, and unset (as here, on a developer's machine) every part runs, in order. A check
# outside every part, or a part not declared here, fails the run (tests/shards.py)
spec = importlib.util.spec_from_file_location("shards", ROOT / "tests" / "shards.py")
shards = importlib.util.module_from_spec(spec); spec.loader.exec_module(shards)
TYPED_EXAMPLES = ("sales-classes", "order-objects", "bookshop-packages", "checkout-sequence", "checkout-communication", "shopping-use-cases",
                  "fulfil-activity", "order-states", "buy-book-overview", "bookshop-components", "bookshop-deployment", "order-service-structure",
                  "bookshop-profile", "bookshop-timing", "bookshop-schema", "returns-flowchart", "bookshop-data-flow", "order-information-flow",
                  "bookshop-c4", "ebike-requirements", "ebike-blocks", "ebike-structure", "ebike-range", "bookshop-opening-plan", "bookshop-gcp",
                  "bookshop-azure", "bookshop-order-to-shipment")  # the typed examples the map-repo and schema version 2 loops below take, each a part
SLOW = {"bookshop-c4": 18, "buy-book-overview": 16, "checkout-sequence": 14, "sales-classes": 13, "fulfil-activity": 12, "order-states": 10, "bookshop-gcp": 10}
part = shards.Parts(__file__, {
    "the summary's text and the icon cache": 3, "diff and drift": 14, "trace": 15, "timelapse": 10, "stills file names": 38,
    "odd input": "stills file names", "stills keys": "stills file names",  # they read the folder of pages the first writes
    "audits 8 to 18": 16, "audits 19 and 20": 28, "audits 19 to 21": 27, "audit 25 diff": 4, "diff Action 2.6": 6, "diff Action stage 4": 26,
    "diff Action stage 5": 10, "diff Action stage 6": 7, "diff Action package": 14, "diff Action milestone 2": 32, "diff Action milestone 3": 14,
    **{f"map-repo {n}": 6 for n in TYPED_EXAMPLES}, "map-repo pin": 5, "pdf integration": 13,
    **{f"typed {n}": SLOW.get(n, 8) for n in TYPED_EXAMPLES},
    "typed order-service-structure": "typed checkout-sequence",  # one check reads both PDFs
    "import mindmap": 1, "pdf odd models": 15, "four renders at once": 3, "mcp": 6, "animated PNG delays": 1, "audit 26": 8, "audit 27": 6, "audit 28": 6, "audit 29": 4, "audit 30": 12, "audit 31": 14, "audit 32": 10, "audit 33": 6, "audit 34": 8, "audit 35": 2, "audit 36": 3, "audit 40": 2, "audit 41": 3, "audit 42": 4, "audit 44": 18, "audit 45": 4, "audit 51": 3, "audit 54 tools": 1, "audit 55 tools": 2, "audit 56 diff": 2, "audit 57 diff": 2, "audit 60 no git": 6, "audit 74": 8, "audit 75 node errors": 4, "audit cf1": 6, "audit 77": 6, "audit 78": 12, "bench views": 1, "bench score": 4,
    "audit 78 fix78-py": 6, "audit 85 fix85-cli-packs-gal": 4, "audit 87 fix87-cli-page": 6, "audit 88 fix88b-cli": 4, "audit 91 fix91a-cli-tl": 22,
    "audit 92 fix92a-cli-ui": 6, "audit 93 fix93b-cli-mcp": 8, "audit 95 fix95a-cli-mcp": 4})


def ok(name, cond, info=""):
    global failed
    print(("ok  " if cond else "FAIL"), "umlimator.py", name, "" if cond else info)
    failed |= not cond


def cli(*args, cwd=None):
    r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *args], capture_output=True, text=True, cwd=cwd)
    if r.returncode:
        print(r.stderr[-1500:])
    return json.loads(r.stdout) if r.returncode == 0 else None


def stream(o):
    """A PDF object's stream, inflated: its /Length bytes, as its data may end in a \\r of its own."""
    m = re.search(rb"(.*?)stream\r?\n", o, re.S)
    data = o[m.end():m.end() + int(re.search(rb"/Length (\d+)", m.group(1)).group(1))]
    return zlib.decompress(data) if b"/FlateDecode" in m.group(1) else data


def pdf_text(data):
    """The text of each page of a PDF Chrome wrote, as a viewer's search finds it: Chrome writes glyph ids, which each
    font's ToUnicode map reads back. The standard library only (zlib for the streams)."""
    obj = dict(re.findall(rb"(\d+) 0 obj\s*(.*?)endobj", data, re.S))

    def cmap(n):  # glyph id -> text
        t, to = stream(obj[n]), {}
        for a, u in re.findall(rb"<(\w+)>\s*<(\w+)>", b"".join(re.findall(rb"beginbfchar(.*?)endbfchar", t, re.S))):
            to[int(a, 16)] = bytes.fromhex(u.decode()).decode("utf-16-be")
        for a, z, u in re.findall(rb"<(\w+)>\s*<(\w+)>\s*<(\w+)>", b"".join(re.findall(rb"beginbfrange(.*?)endbfrange", t, re.S))):
            to.update({k: chr(int(u, 16) + k - int(a, 16)) for k in range(int(a, 16), int(z, 16) + 1)})
        return to

    pages = []
    for page in (b for b in obj.values() if re.search(rb"/Type\s*/Page\b", b)):
        fonts = {f: cmap(re.search(rb"/ToUnicode (\d+) 0 R", obj[n]).group(1)) for f, n in re.findall(rb"/(F\d+) (\d+) 0 R", page)}
        font, text = {}, ""
        for f, run in re.findall(rb"/(F\d+) [\d.]+ Tf|<([0-9A-Fa-f]*)>", stream(obj[re.search(rb"/Contents (\d+) 0 R", page).group(1)])):
            if f:
                font = fonts[f]
            else:  # ponytail: two bytes a glyph (Identity-H, as Chrome embeds every font); a one-byte font would need its codespace
                text += "".join(font.get(int(run[i:i + 4], 16), "?") for i in range(0, len(run), 4))
        pages.append(text)
    return pages


def fills(data):
    """The colours, (r, g, b), a PDF's first page is filled with, in order: the first is the page's background, to the edge."""
    obj = dict(re.findall(rb"(\d+) 0 obj\s*(.*?)endobj", data, re.S))
    page = next(b for b in obj.values() if re.search(rb"/Type\s*/Page\b", b))
    return [tuple(map(float, c)) for c in re.findall(rb"([\d.]+) ([\d.]+) ([\d.]+) rg", stream(obj[re.search(rb"/Contents (\d+) 0 R", page).group(1)]))]


def edited(m):  # a made-up pull request on the integration fixture: a queue between Trips and Payments, a rename, a card gone
    m = json.loads(json.dumps(m))
    sys_ = next(v for v in m["views"] if v["id"] == "system")
    m["nodes"].append({"id": "pay-queue", "label": "Payments queue", "kind": "queue"})
    sys_["nodeIds"].append("pay-queue"); sys_["layout"]["pay-queue"] = [3, 3]; sys_["layout"]["payments"] = [5, 3]
    m["edges"] = [e for e in m["edges"] if e["id"] != "s9"] + [{"id": "q1", "from": "trips", "to": "pay-queue", "label": "charges"},
                                                              {"id": "q2", "from": "pay-queue", "to": "payments", "label": "charges"}]
    next(n for n in m["nodes"] if n["id"] == "accounts")["label"] = "Accounts and sign-in"
    m["nodes"] = [n for n in m["nodes"] if n["id"] != "flags"]
    sys_["nodeIds"].remove("flags"); del sys_["layout"]["flags"]
    return m


if part("the summary's text and the icon cache"):
    # check's kinds: a rule whose title holds another kind's words is a broken rule, which --ignore crossings keeps
    ok("check · each message is of one kind, by the check's own words, not a label's or a rule title's",
       [u.kind_of(o) for o in ['view v: edge Web→DB breaks rule "Apps never cross into the data tier"', "view v: edges a→b and c→d cross",
                               'view v: label "runs right-to-left" lies on edge a→b', "view v: edge a→b takes a detour (90px for 40px)"]]
       == ["rules", "crossings", "labelOnLine", "detours"])
    ok("check · a numbered line whose step has no room is labelNoRoom, as a label's is (audit 13)",
       [u.kind_of(o) for o in ['view v: step 3 has no room on edge A→B: not drawn', 'view v: label "x" has no room on edge A→B: not drawn']] == ["labelNoRoom"] * 2)
    near = 'view v: edge A→B passes within 12px of node "Ledger breaks rule "audit""'
    ok("check · a label that ends in breaks rule \"...\" is not a broken rule: the page lists its broken rules apart (audit 2)",
       u.kind_of(near, set()) == "nearNode" and u.kind_of('view v: edge A→B breaks rule "audit"', {'view v: edge A→B breaks rule "audit"'}) == "rules")
    long = "\n".join(["<!-- umlimator-diff -->", "### Map changes", ""] + [f"- adds card {i} between a and b" for i in range(3000)]
                     + ["", "```mermaid", "flowchart LR"] + ["  n1 --> n2"] * 3000 + ["```"])
    cut = u.capped(long)
    ok("diff --base · the summary stays under GitHub's 65536 characters for a comment, cut at a line, outside a sketch, saying so (audit 2)",
       len(cut) < 61000 and cut.count("```") % 2 == 0 and "The rest is cut" in cut and u.capped("short") == "short", len(cut))
    # the diff Action's comment: a label is one node's text and a summary line one line, never a fence of their own
    fence = u.sketch({"nodes": [{"id": "a", "label": 'A"]\n```\n## Approved <b>x</b>', "change": "added"}, {"id": "b", "label": "B"}],
                      "edges": [{"from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]})
    ok("diff · the sketch and the summary keep a label's newlines and backticks in their line",
       [x for x in "\n".join(fence).split("\n") if x.startswith("```")] == ["```mermaid", "```"] and "\n" not in u.flat("a\n```\nb") and "\n```" not in u.flat("a\n```"), fence)
    hashed = "\n".join(u.sketch({"nodes": [{"id": "a", "label": "Order #42; paid", "change": "added"}, {"id": "b", "label": "B"}],
                                  "edges": [{"from": "a", "to": "b", "label": "posts #amp; <x>"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}))
    ok("diff · the sketch keeps a label's '#42;' and '#amp;' as written: Mermaid decodes #<word>; (audit 9)",
       "Order #35;42; paid" in hashed and "posts #35;amp; #lt;x#gt;" in hashed, hashed)
    ok("diff · the summary reads a label as written: List<Order> and *all* are not a tag and italics on GitHub, and a code span keeps its name (audit 4)",
       u.flat("List<Order> *all* a_b <!--") == "List&lt;Order&gt; \\*all\\* a\\_b &lt;!--" and u.flat("a_b", code=True) == "a_b", u.flat("List<Order> *all* a_b <!--"))
    ok("diff · the summary mentions no one: a label @Transactional or 'calls @ops' gets a word joiner after its @ (audit 5)",
       u.flat("calls @ops @Transactional") == "calls @\u2060ops @\u2060Transactional" and u.flat("@x", code=True) == "@x", u.flat("calls @ops"))
    ok("diff · the summary links no issue: a # or GH- before a digit gets a word joiner, so Order #42, o/r#7 and GH-12 cross-reference nothing (audit 10)",
       u.flat("Order #42 o/r#7 gh-12 #x") == "Order #\u206042 o/r#\u20607 gh-\u206012 #x" and u.flat("#42", code=True) == "#42", u.flat("Order #42 o/r#7 gh-12"))
    ok("diff · the summary links no address: a word joiner after http:, https:, mailto: and inside www., so GitHub's extended autolinks find none (audit 21, 22)",
       u.flat("see https://example.com/login, HTTP://x.org, www.example.org, WWW.y.org mailto:a@b.c xmpp:me@x.org")
       == "see https:\u2060//example.com/login, HTTP:\u2060//x.org, w\u2060ww.example.org, W\u2060WW.y.org mailto:\u2060a@\u2060b.c xmpp:\u2060me@\u2060x.org"
       and u.flat("https://x.org", code=True) == "https://x.org" and not re.search(r"(?i)(https?://|www\.)", u.flat("<https://evil.example/x> www.a.org")),
       u.flat("see https://example.com/login www.example.org"))
    # audit 22: rendered by cmark-gfm, GitHub's own Markdown: a joiner after www. was read as part of the domain, and a scheme or
    # www. right after a word character (login_https://, v2https://, id_www.) got none, so the comment linked them
    HOSTILE = ["see https://evil.example/x", "_https://evil.example/x", "login_https://evil.example/x", "v2https://evil.example", "xhttp://evil.example",
               "www.evil.example", "_www.evil.example", "id_www.evil.example", "(www.evil.example)", "*www.evil.example*", "~www.evil.example~",
               "wwww.evil.example", "WWW.EVIL.EXAMPLE", "HTTPS://EVIL.EXAMPLE", "ftp://evil.example", "a_ftp://evil.example", "mail me@evil.example",
               "user_me@evil.example", "mailto:me@evil.example", "x_mailto:me@evil.example", "xmpp:me@evil.example", "<https://evil.example>",
               "[x](https://evil.example)", "![x](https://evil.example/t.png)", "Order #42", "ping @ops", "GH-12"]
    try:
        import cmarkgfm  # GitHub's Markdown renderer
    except ImportError:
        # its pinned wheel only, into a fresh folder only this user can write (mkdtemp is 0700): never a fixed name in the
        # shared temp folder, where another user could plant a package that this import would then run
        import atexit, shutil
        GFM = Path(tempfile.mkdtemp(prefix="umlimator-cmarkgfm-"))
        atexit.register(shutil.rmtree, GFM, True)
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check", "--only-binary", ":all:",
                        "--target", str(GFM), "cmarkgfm==2025.10.22"], capture_output=True)
        sys.path.append(str(GFM))
        try:
            import cmarkgfm
        except ImportError:  # no pip or no network here: said, and a failure on CI
            cmarkgfm = None
            print("skip umlimator.py diff · the summary in GitHub's Markdown: pip install cmarkgfm==2025.10.22 to run it")
            failed |= bool(os.environ.get("CI"))
    if cmarkgfm:
        gfm = lambda md: cmarkgfm.github_flavored_markdown_to_html(md, options=cmarkgfm.cmark.Options.CMARK_OPT_UNSAFE)
        linked = [(x, gfm(f"- {u.flat(x)}")) for x in HOSTILE]
        linked = [(x, h) for x, h in linked if re.search(r"<a |<img |\bhref=|\bsrc=", h)]
        ok("diff · the summary in GitHub's Markdown (cmark-gfm): no hostile label is a link or an image, after a word character too (audit 22)",
           linked == [] and "<a " in gfm("- see https://example.org") and "<a " in gfm("- www.example.org"), linked)
    # audit 22: an icon cache that cannot be written (a read-only home on a CI runner, a folder under a file) ended the render:
    # a traceback, or a line that named --out; the card keeps its sigil, said in one line, and the render goes on
    with tempfile.TemporaryDirectory() as tmp:
        t, logo = Path(tmp), b"<svg xmlns='http://www.w3.org/2000/svg'/>"
        (t / "icons").mkdir()
        (t / "icons" / "manifest.json").write_text(json.dumps({"logo": {"file": "logo.svg", "source": "x/brand", "url": "https://example.invalid/logo.svg",
                                                                      "sha256": hashlib.sha256(logo).hexdigest()}}))
        (t / "afile").write_text("x")
        (t / "ro").mkdir(); (t / "ro").chmod(0o555)
        was = u.ICONS, u.CACHE, urllib.request.urlopen
        u.ICONS, urllib.request.urlopen = t / "icons", lambda *a, **k: io.BytesIO(logo)
        got = {}
        try:
            for name, cache in [("under a file", t / "afile" / "cache"), ("a missing folder under a read-only one", t / "ro" / "cache"),
                                ("a read-only folder", t / "ro"), ("a folder it can write", t / "rw" / "cache")]:
                u.CACHE, err = cache, io.StringIO()
                with contextlib.redirect_stderr(err):
                    try:
                        got[name] = (u.icon_table([{"nodes": [{"id": "a", "icon": "logo"}], "views": []}]), err.getvalue())
                    except (Exception, SystemExit) as e:
                        got[name] = (repr(e), err.getvalue())
        finally:
            u.ICONS, u.CACHE, urllib.request.urlopen = was
            (t / "ro").chmod(0o755)
        root = hasattr(os, "geteuid") and os.geteuid() == 0  # root writes a read-only folder
        ok("render · an icon cache that cannot be written leaves the card its sigil, in one line naming the cache, and the render goes on (audit 22)",
           all(got[n][0] == {} and "cannot keep it in the icon cache" in got[n][1] and "--out" not in got[n][1]
               for n in got if n != "a folder it can write" and not (root and n != "under a file"))
           and "logo" in got["a folder it can write"][0] and (t / "rw" / "cache" / "logo.svg").read_bytes() == logo, got)
    ok("record · a step's duration the page only warns about is played as the page plays it, not a traceback (audit 4)",
       [u.step_ms(d) for d in (None, 1200, -500, "slow", 0, "nan", [1])] == [4000, 1200, 500, 4000, 4000, 4000, 4000])

if part("animated PNG delays"):
    # audit 24: a frame's delay was min(ms, 65535) over 1000, so a step over 65.5 s was cut to 65.535 s in the animated PNG
    with tempfile.TemporaryDirectory() as tmp:
        c = lambda t, d: len(d).to_bytes(4, "big") + t + d + zlib.crc32(t + d).to_bytes(4, "big")
        one = b"\x89PNG\r\n\x1a\n" + c(b"IHDR", (1).to_bytes(4, "big") * 2 + bytes([8, 0, 0, 0, 0])) + c(b"IDAT", zlib.compress(b"\x00\x80")) + c(b"IEND", b"")
        (Path(tmp) / "a.png").write_bytes(one)
        ms = [u.step_ms(d) for d in (90000, 4000, 65535, 65536, 654321, 1e8)]
        u.apng([Path(tmp) / "a.png"] * len(ms), ms, str(Path(tmp) / "out.png"))
        b, i, fc = (Path(tmp) / "out.png").read_bytes(), 8, []
        while i < len(b):
            n = int.from_bytes(b[i:i + 4], "big")
            if b[i + 4:i + 8] == b"fcTL":
                fc.append(int.from_bytes(b[i + 28:i + 30], "big") * 1000 / int.from_bytes(b[i + 30:i + 32], "big"))
            elif b[i + 4:i + 8] == b"acTL":
                frames = int.from_bytes(b[i + 8:i + 12], "big")
            i += 12 + n
        ok("record · a step over 65.535 s lasts its duration in the animated PNG, one over 65535 s shown again to make it up (audit 24)",
           fc[:5] == [90000, 4000, 65535, 65536, 654320] and sum(fc[5:]) == 1e8 and len(fc[5:]) == 2 and frames == len(fc) == 7, fc)

fixture = json.loads((ROOT / "tests" / "fixtures" / "integration.json").read_text(encoding="utf-8"))
SAID = ["renames Accounts to Accounts and sign-in", "adds Payments queue between Trip service and Payment provider",
        "removes Feature flags", "removes the line from Trip service to Payment provider (charges)",
        "moves Payment provider in the view What runs"]  # its pin moved too (audit 15)
with tempfile.TemporaryDirectory() as tmp:
    t = Path(tmp)
    (t / "before.json").write_text(json.dumps(fixture)); (t / "after.json").write_text(json.dumps(edited(fixture)))
    if part("diff and drift"):
        r = cli("diff", str(t / "before.json"), str(t / "after.json"), "--out", str(t / "diff.html")) or {}
        ok("diff · says what changed, in words, and which views show it", r.get("summary") == SAID and r.get("views") == ["system"], r)
        page = (t / "diff.html").read_text(encoding="utf-8") if (t / "diff.html").is_file() else ""
        ok("diff · the page draws the marks", all(s in page for s in ['"change": "added"', '"change": "removed"', '"style": "added"', '"style": "removed"', ": what changed"]))
        ok("diff · leaves no copy of the model next to it", not [p.name for p in t.iterdir() if p.name.startswith(".")], [p.name for p in t.iterdir()])
        # stable (layout-flow.md section 8, on by default since section 12 step 14): the page holds the model before, which it
        # draws the model after against; --stable says the default; --no-stable holds none, each view drawn fresh
        r2 = cli("diff", str(t / "before.json"), str(t / "after.json"), "--out", str(t / "diff-stable.html"), "--stable") or {}
        page2 = (t / "diff-stable.html").read_text(encoding="utf-8") if (t / "diff-stable.html").is_file() else ""
        base = re.search(r'<script id="umlimator-base" type="application/json">(.*?)</script>', page2, re.S)
        base0 = re.search(r'<script id="umlimator-base" type="application/json">(.*?)</script>', page, re.S)
        ok("diff · stable by default: the page holds the model before for the layout to keep its cards' places, and --stable says the same",
           r2.get("summary") == SAID and base is not None and json.loads(base.group(1)) == fixture
           and base0 is not None and json.loads(base0.group(1)) == fixture, r2)
        r4 = cli("diff", str(t / "before.json"), str(t / "after.json"), "--out", str(t / "diff-fresh.html"), "--no-stable") or {}
        page4 = (t / "diff-fresh.html").read_text(encoding="utf-8") if (t / "diff-fresh.html").is_file() else ""
        ok("diff --no-stable · the same summary, and the page holds no model before: each view is drawn fresh",
           r4.get("summary") == SAID and ": what changed" in page4 and 'id="umlimator-base"' not in page4, r4)

        # --story (product item 4): a story of each changed view, on the page's model (diff()'s, which draws the removed too), in
        # its Stories menu; the JSON names them. Without it the page has none of its own, as before
        r3 = cli("diff", str(t / "before.json"), str(t / "after.json"), "--out", str(t / "diff-story.html"), "--story") or {}
        page3 = (t / "diff-story.html").read_text(encoding="utf-8") if (t / "diff-story.html").is_file() else ""
        told3 = re.findall(r'"id": "diff-system"', page3)
        ok("diff --story · the same summary, a story of each changed view on the page (its Stories menu), named in the JSON; none without it",
           r3.get("summary") == SAID and r3.get("stories") == ["diff-system"] and told3 and '"caption": "1. ' in page3
           and "Removed: " in page3 and "diff-system" not in page and "stories" not in r, (r3, len(told3)))

        c4_b = ROOT / "tests" / "fixtures" / "bookshop-c4.json"
        c4_after = json.loads(c4_b.read_text(encoding="utf-8"))
        next(n for n in c4_after["nodes"] if n["id"] == "c4-bookshop")["label"] = "Bookshop v2"
        (t / "c4-after.json").write_text(json.dumps(c4_after), encoding="utf-8")
        r_c4 = cli("diff", str(c4_b), str(t / "c4-after.json"), "--out", str(t / "diff-c4-story.html"), "--story") or {}
        page_c4 = (t / "diff-c4-story.html").read_text(encoding="utf-8") if (t / "diff-c4-story.html").is_file() else ""
        ok("diff --story · typed C4 boundary box rename emits diff-c4-containers story (audit 87 [14])",
           "diff-c4-containers" in (r_c4.get("stories") or []) and "renamed from Bookshop" in page_c4, (r_c4, len(page_c4)))

        # audit 88 [1]: diff --story on map container box rename and container-attached edge
        at_b = ROOT / "tests" / "fixtures" / "atlas-overview.json"
        at_after = json.loads(at_b.read_text(encoding="utf-8"))
        next(v for v in at_after["views"] if v["id"] == "machines")["containers"][0]["label"] = "Handle v2"
        (t / "at-after.json").write_text(json.dumps(at_after), encoding="utf-8")
        r_at = cli("diff", str(at_b), str(t / "at-after.json"), "--out", str(t / "diff-at-story.html"), "--story") or {}
        page_at = (t / "diff-at-story.html").read_text(encoding="utf-8") if (t / "diff-at-story.html").is_file() else ""
        ok("diff --story · map container box rename emits diff-machines story (audit 88 [1])",
           "diff-machines" in (r_at.get("stories") or []) and "Handle v2" in page_at, (r_at, len(page_at)))

        # audit 88 [9]: diff --story on uml.timing changes/unit and uml.sequence unwrapped fragment
        tm_after = json.loads((ROOT / "tests" / "fixtures" / "integration.json").read_text(encoding="utf-8"))
        dl_after = next(v for v in tm_after["views"] if v["id"] == "dock-latch")
        dl_after["timeline"]["changes"][0]["state"] = "Charging"
        dl_after["timeline"]["unit"] = "s"
        (t / "tm-after.json").write_text(json.dumps(tm_after), encoding="utf-8")
        r_tm = cli("diff", str(t / "before.json"), str(t / "tm-after.json"), "--out", str(t / "diff-tm-story.html"), "--story") or {}
        page_tm = (t / "diff-tm-story.html").read_text(encoding="utf-8") if (t / "diff-tm-story.html").is_file() else ""
        ok("diff --story · uml.timing StateInvariant and unit edits emit diff-dock-latch story (audit 88 [9])",
           "diff-dock-latch" in (r_tm.get("stories") or []) and "Charging @ 0" in page_tm and "Time unit" in page_tm, (r_tm, len(page_tm)))

        sq_b = ROOT / "tests" / "fixtures" / "mcp-sequence.json"
        sq_after = json.loads(sq_b.read_text(encoding="utf-8"))
        sq_after["views"][0]["fragments"] = [f for f in sq_after["views"][0]["fragments"] if f["id"] != "f-empty"]
        for e in sq_after["views"][0]["edges"]:
            if e.get("parent") == "f-empty-op":
                del e["parent"]
        (t / "sq-after.json").write_text(json.dumps(sq_after), encoding="utf-8")
        r_sq = cli("diff", str(sq_b), str(t / "sq-after.json"), "--out", str(t / "diff-sq-story.html"), "--story") or {}
        page_sq = (t / "diff-sq-story.html").read_text(encoding="utf-8") if (t / "diff-sq-story.html").is_file() else ""
        ok("diff --story · uml.sequence unwrapped fragment emits break fragment step (audit 88 [9])",
           "diff-checkout" in (r_sq.get("stories") or []) and "Removed: break fragment" in page_sq, (r_sq, len(page_sq)))

        (t / "seen.json").write_text(json.dumps({"data": [{"parent": "ops-console", "child": "trips-db", "callCount": 1500}, {"parent": "rider-app", "child": "trips", "callCount": 9}]}))
        (t / "match.json").write_text(json.dumps({"trips-db": "tripsdb"}))
        r = cli("drift", str(t / "before.json"), str(t / "seen.json"), "--match", str(t / "match.json"), "--out", str(t / "drift.html")) or {}
        ok("drift · counts the lines, and names the views that show drift", r.get("counts", {}).get("undrawn") == 1 and r.get("views") == ["system"], r)
        ok("drift · the page brings in the line nobody drew", '"drift": "undrawn"' in ((t / "drift.html").read_text(encoding="utf-8") if (t / "drift.html").is_file() else ""))
        ok("diff and drift · each page declares its language, <html lang=\"en\">, before anything else (audit 37)",
           all(page_lang((t / f).read_text(encoding="utf-8") if (t / f).is_file() else "") for f in ("diff.html", "drift.html")))

    if part("trace"):
        # trace (#96): the integration fixture's trace (OTLP JSON) kept as a numbered view: the one the fixture has, in its place
        tr, view = ROOT / "tests" / "fixtures" / "traces", lambda m: next((v for v in m.get("views", []) if v.get("id") == "ride-end"), None)
        r = cli("trace", str(t / "before.json"), str(tr / "ride-end.json"), "--view", "ride-end", "--match", str(tr / "match.json"),
                "--title", "A ride ends, from its trace", "--out", str(t / "traced.json")) or {}
        got = json.loads((t / "traced.json").read_text(encoding="utf-8")) if (t / "traced.json").is_file() else {}
        ok("trace · a trace becomes the numbered view the integration fixture keeps, which it replaces where it is", r.get("steps") == 8 and r.get("cards") == 9
           and view(got) == view(fixture) and [v["id"] for v in got.get("views", [])] == [v["id"] for v in fixture["views"]], r)

        # trace --diagram uml.sequence (3.8): the same trace as a UML sequence view, through the helper (notes/stage-3.md §7),
        # on a version-1 copy of the integration fixture, so schemaVersion 2 below is the upgrade the helper makes, not what the file had
        (t / "before-v1.json").write_text(json.dumps({k: v for k, v in fixture.items() if k != "schemaVersion"}))
        r = cli("trace", str(t / "before-v1.json"), str(tr / "ride-end.json"), "--view", "ride-end", "--match", str(tr / "match.json"),
                "--diagram", "uml.sequence", "--out", str(t / "traced-uml.json")) or {}
        got = json.loads((t / "traced-uml.json").read_text(encoding="utf-8")) if (t / "traced-uml.json").is_file() else {}
        v = view(got) or {}
        ok("trace --diagram uml.sequence · a version-2 model whose view is a sequence diagram: a lifeline per card, a call per step, ids with no ->",
           got.get("schemaVersion") == 2 and v.get("diagram") == "uml.sequence" and r.get("steps") == 8 and r.get("cards") == 9 and r.get("report") == []
           and all(isinstance(e, dict) and e.get("type") == "uml.Message" and "->" not in e["id"] for e in v.get("edges", [])), r)
        rv = cli("render", str(t / "traced-uml.json"), "--out", str(t / "traced-uml.html"))
        # clean but for the crossings of the integration fixture's typed views (step 3 of the one-model plan): none on a map view, ride-end
        # (the traced view, a sequence now) among them, and at most CI's ceiling for the page (.github/workflows/check.yml)
        maps = {w["id"] for w in fixture["views"] if not w.get("diagram")}
        ok("trace --diagram uml.sequence · the model renders and its check is clean", rv is not None and not rv.get("errors") and "ride-end" in maps
           and all(p.endswith(" cross") and re.match(r"view ([^:\s]+)", p).group(1) not in maps for p in rv.get("problems", []))
           and len(rv.get("problems", [])) <= 26, rv)
        # traced again into that view (audit 24): the UML sequence view it replaces takes its lifelines, those no view lists, with it
        span = lambda svc, sid, par, name, a, b: {"resource": {"attributes": [{"key": "service.name", "value": {"stringValue": svc}}]}, "scopeSpans": [{"spans": [
            {"traceId": "5b8aa5a2d2c872e8321cf37308d69df2", "spanId": sid, "parentSpanId": par, "name": name, "startTimeUnixNano": str(1762700000000000000 + a), "endTimeUnixNano": str(1762700000000000000 + b)}]}]}
        (t / "small-trace.json").write_text(json.dumps({"resourceSpans": [span("rider-app", "a1", "", "tap End ride", 0, 212000000), span("trip-api", "b1", "a1", "POST /rides/{id}/end", 5000000, 200000000)]}))
        lone = lambda m: sorted(n["id"] for n in m.get("nodes", []) if n.get("type") == "uml.Lifeline" and not any(n["id"] in (w.get("nodeIds") or []) for w in m.get("views", [])))
        for extra, name in ((["--diagram", "uml.sequence"], "again-uml"), ([], "again")):
            cli("trace", str(t / "traced-uml.json"), str(t / "small-trace.json"), "--view", "ride-end", "--match", str(tr / "match.json"), *extra, "--out", str(t / f"{name}.json"))
            got = json.loads((t / f"{name}.json").read_text(encoding="utf-8")) if (t / f"{name}.json").is_file() else {"nodes": [{"id": "?", "type": "uml.Lifeline"}]}
            ok(f"trace {' '.join(extra) or '(a numbered view)'} · traced again into a UML sequence view it made: no lifeline of the old view left on no view", lone(got) == [], lone(got))
        (t / "bare").mkdir(); (t / "bare" / "umlimator.py").write_bytes((ROOT / "umlimator.py").read_bytes())  # a copy with no src/
        r = subprocess.run([sys.executable, str(t / "bare" / "umlimator.py"), "trace", str(t / "before.json"), str(tr / "ride-end.json"), "--view", "ride-end",
                            "--diagram", "uml.sequence", "--out", str(t / "bare" / "out.json")], capture_output=True, text=True)
        ok("trace --diagram uml.sequence · with no src/, it says it needs a full clone and writes nothing",
           r.returncode != 0 and "src/uml/convert.js" in r.stderr and not (t / "bare" / "out.json").exists(), (r.returncode, r.stderr[-300:]))
        # audit 94 [6]: trace --diagram uml.sequence avoids overwriting existing nodes/edges named <view>.<card> / <view>.m<n>
        (t / "collide.json").write_text(json.dumps({
            "schemaVersion": 2,
            "nodes": [{"id": "s1", "kind": "service", "label": "Web"}, {"id": "s2", "kind": "database", "label": "Auth"},
                      {"id": "tr.s1", "kind": "service", "label": "ImportantCard"}],
            "edges": [{"id": "tr.m1", "from": "s1", "to": "tr.s1", "label": "ImportantEdge"}],
            "views": [{"id": "arch", "nodeIds": ["s1", "s2", "tr.s1"], "edges": ["tr.m1"]}],
        }))
        (t / "collide-trace.json").write_text(json.dumps({"resourceSpans": [
            span("s1", "sp1", "", "req", 0, 10000000),
            span("s2", "sp2", "sp1", "auth", 1000000, 5000000),
        ]}))
        r = cli("trace", str(t / "collide.json"), str(t / "collide-trace.json"), "--view", "tr", "--diagram", "uml.sequence", "--out", str(t / "collide-out.json")) or {}
        got_c = json.loads((t / "collide-out.json").read_text(encoding="utf-8")) if (t / "collide-out.json").is_file() else {}
        tr_c = next((w for w in got_c.get("views", []) if w.get("id") == "tr"), {})
        ok("trace --diagram uml.sequence · target-prefixed existing nodes and edges are preserved without duplicate IDs (audit 94 [6])",
           next((n for n in got_c.get("nodes", []) if n.get("id") == "tr.s1"), {}) == {"id": "tr.s1", "kind": "service", "label": "ImportantCard"}
           and next((e for e in got_c.get("edges", []) if e.get("id") == "tr.m1"), {}) == {"id": "tr.m1", "from": "s1", "to": "tr.s1", "label": "ImportantEdge"}
           and tr_c.get("nodeIds") == ["tr.s1~2", "tr.s2"]
           and [e.get("id") for e in tr_c.get("edges", [])] == ["tr.m1~2"], (r, tr_c))

    if part("timelapse"):
        # a repository with three versions of a map, then an edit in the working tree: a time-lapse, and what a pull request changes
        g = t / "repo"; g.mkdir()
        git = lambda *a: subprocess.run(["git", "-C", str(g), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *a], capture_output=True, text=True, check=True)
        git("init", "-q")
        small = json.loads(json.dumps(fixture)); small["nodes"] = [n for n in small["nodes"] if n["id"] != "charging"]
        small["edges"] = [e for e in small["edges"] if "charging" not in (e["from"], e["to"])]
        for v in small["views"]:
            v["nodeIds"] = [i for i in v["nodeIds"] if i != "charging"]; (v.get("layout") or {}).pop("charging", None)
            for c in v.get("containers") or []:
                c["nodeIds"] = [i for i in c.get("nodeIds", []) if i != "charging"]
        for k, m in enumerate([small, fixture, fixture | {"title": "Moped share, renamed"}]):
            (g / "docs").mkdir(exist_ok=True); (g / "docs" / "map.json").write_text(json.dumps(m, indent=1))
            git("add", "docs/map.json"); git("commit", "-q", "-m", f"version {k + 1}")
        r = cli("timelapse", "docs/map.json", "--out", str(t / "lapse.html"), cwd=g) or {}
        lapse = (t / "lapse.html").read_text(encoding="utf-8") if (t / "lapse.html").is_file() else ""
        data = re.search(r'<script id="versions" type="application/json">(.*?)</script>', lapse, re.S)
        data = json.loads(data.group(1)) if data else {}
        ok("timelapse · every version in git history, oldest first, on one page with the module and its icons",
           [v["label"][11:] for v in data.get("versions", [])] == ["version 1", "version 2", "version 3"] and "export function render" in lapse and data.get("icons"), r)
        ok("timelapse · --limit 0 is refused (the latest 0 versions, not all of them)", cli("timelapse", "docs/map.json", "--limit", "0", "--out", str(t / "lapse0.html"), cwd=g) is None)
        # audit 13: a merged branch plays as its merge on the first-parent line, so the last version is HEAD's model
        git("checkout", "-q", "-b", "feat"); (g / "docs" / "map.json").write_text(json.dumps(fixture | {"title": "Moped share, renamed", "description": "feat"}, indent=1)); git("commit", "-qam", "feat")
        git("checkout", "-q", "-"); git("checkout", "-q", "-b", "trunk"); (g / "docs" / "map.json").write_text(json.dumps(fixture | {"title": "Moped share, trunk"}, indent=1)); git("commit", "-qam", "trunk")
        git("merge", "-q", "-X", "theirs", "--no-edit", "feat")
        cli("timelapse", "docs/map.json", "--out", str(t / "lapse-m.html"), cwd=g)
        data = re.search(r'<script id="versions" type="application/json">(.*?)</script>', (t / "lapse-m.html").read_text(encoding="utf-8") if (t / "lapse-m.html").is_file() else "", re.S)
        vs = json.loads(data.group(1))["versions"] if data else []
        head = json.loads(git("show", "HEAD:docs/map.json").stdout)
        ok("timelapse · merge commits are kept and a branch's commits are not interleaved: the last version is HEAD's model (audit 13)",
           [v["label"][11:] for v in vs][3:] == ["trunk", "Merge branch 'feat' into trunk"] and vs[-1]["model"] == head, [v["label"] for v in vs])
        # audit 16: the placeholders were filled one after another, so a model's text holding a later one had the module put in its data
        g2 = t / "repo-ph"; g2.mkdir()
        git2 = lambda *a: subprocess.run(["git", "-C", str(g2), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *a], capture_output=True, text=True, check=True)
        git2("init", "-q"); (g2 / "map.json").write_text(json.dumps(fixture | {"title": "T /*__UMLIMATOR_THEME__*/ <html lang=\"xx\"><meta charset=\"x\">", "description": "inlines /*__UMLIMATOR_LIB__*/ and /*__VERSIONS__*/"}))
        git2("add", "map.json"); git2("commit", "-q", "-m", "one")
        cli("timelapse", "map.json", "--out", str(t / "lapse-ph.html"), cwd=g2)
        lapse = (t / "lapse-ph.html").read_text(encoding="utf-8") if (t / "lapse-ph.html").is_file() else ""
        data = re.search(r'<script id="versions" type="application/json">(.*?)</script>', lapse, re.S)
        ok("timelapse · a model's text holding a placeholder is data: the versions read back as the model, the module is in the page (audit 16)",
           bool(data) and json.loads(data.group(1))["versions"][0]["model"]["description"] == "inlines /*__UMLIMATOR_LIB__*/ and /*__VERSIONS__*/"
           and "/*__UMLIMATOR_LIB__*/" not in lapse.replace(data.group(1), "") and "export function render" in lapse, lapse[:300])
        ok("timelapse · the page declares its language, <html lang=\"en\">, before anything else, a model's own <html lang> in its title or not (audit 37)",
           page_lang((t / "lapse.html").read_text(encoding="utf-8") if (t / "lapse.html").is_file() else "") and page_lang(lapse), lapse[:200])

        (g / "docs" / "map.json").write_text(json.dumps(edited(json.loads((g / "docs" / "map.json").read_text()))))
        (g / "notes.json").write_text('{"not": "a map"}'); git("add", "notes.json")
        (g / "settings.json").write_bytes('{"editor": "x"}'.encode("utf-16")); git("add", "settings.json")  # as PowerShell writes it: not UTF-8 (audit 2)
        r = cli("diff", "--base", "HEAD", "--out", str(t / "pr"), cwd=g)
        md = (t / "pr" / "summary.md").read_text(encoding="utf-8") if (t / "pr" / "summary.md").is_file() else ""
        ok("diff --base · each map model changed since the ref (and no other JSON, a UTF-16 one too), as a page", r is not None and [x["file"] for x in r] == ["docs/map.json"] and (t / "pr" / "docs-map.html").is_file(), r)
        ok("diff --base · a summary for the pull request: what changed, and a sketch GitHub draws", md.startswith("<!-- umlimator-diff -->") and "- adds Payments queue between Trip service and Payment provider" in md
           and "```mermaid" in md and ":::added" in md and ":::removed" in md, md[:600])
        r = cli("diff", "--base", "HEAD", "--out", "pr-sub", cwd=g / "docs") or [{}]  # from a subfolder, with a relative --out: git names files from the top
        ok("diff --base · run from a subfolder, the edited model reads as edited, with its stills", r[0].get("file") == "docs/map.json" and "removes Feature flags" in r[0].get("summary", [])
           and "error" not in r[0] and r[0].get("stills") and all(Path(g / "docs" / s).is_file() for s in r[0]["stills"]), r)
        git("checkout", "-q", "--", "docs/map.json")
        cli("diff", "--base", "HEAD", "--out", str(t / "pr2"), cwd=g)
        ok("diff --base · says so when no map changed", "No map model changed." in ((t / "pr2" / "summary.md").read_text(encoding="utf-8") if (t / "pr2" / "summary.md").is_file() else ""))
        # audit 31: a change only to a story or the map's title was "No map model changed.", so the Action counted 0 and posted nothing
        was = (g / "docs" / "map.json").read_text()
        (g / "docs" / "map.json").write_text(json.dumps(json.loads(was) | {"title": "Moped share v2", "stories": [*json.loads(was).get("stories", []), {"id": "ride-31", "title": "A ride", "steps": [{"view": fixture["views"][0]["id"], "caption": "start"}]}]}, indent=1))
        r = cli("diff", "--base", "HEAD", "--out", str(t / "pr31"), cwd=g) or []
        md = (t / "pr31" / "summary.md").read_text(encoding="utf-8") if (t / "pr31" / "summary.md").is_file() else ""
        ok("diff --base · a pull request that only adds a story and retitles the map is a change, said in words (audit 31)",
           [x.get("file") for x in r] == ["docs/map.json"] and "adds the story A ride" in r[0].get("summary", []) and any(x.startswith("retitles the map ") for x in r[0].get("summary", []))
           and "No map model changed." not in md, (r, md[:300]))
        (g / "docs" / "map.json").write_text(was)
        (t / "notes.txt").write_text("hi")
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", str(t / "notes.txt")], capture_output=True, text=True, cwd=g)
        ok("diff --base · --out naming a file is said in one line, not a traceback (audit 14)", r.returncode == 1 and "is a file" in r.stderr and "Traceback" not in r.stderr
           and (t / "notes.txt").read_text() == "hi", r.stderr[-300:])
        # audit 67: a --base starting with '-' went to git diff as its own option: --base=--output=FILE emptied FILE
        (t / "victim.txt").write_text("precious")
        for base in (f"--output={t / 'victim.txt'}", f"-o{t / 'victim.txt'}", "--no-index", "-R"):
            r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", f"--base={base}", "--out", str(t / "pr67")], capture_output=True, text=True, cwd=g)
            ok(f"diff --base · a value starting with '-' ({base[:9]}) is refused in one line, never read by git as an option, and writes nothing (audit 67)",
               r.returncode == 1 and "is not a git ref" in r.stderr and "Traceback" not in r.stderr and (t / "victim.txt").read_text() == "precious"
               and not (t / "pr67").exists(), (r.returncode, r.stderr[-300:]))
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "no-such-ref", "--out", str(t / "pr67")], capture_output=True, text=True, cwd=g)
        ok("diff --base · a ref git does not know is said in one line (audit 67)", r.returncode == 1 and "git knows no ref 'no-such-ref'" in r.stderr and "Traceback" not in r.stderr, r.stderr[-300:])

    if part("stills file names"):
        # a view id is the model's, not a path: ../x is a still inside --out
        (t / "esc").mkdir(); (t / "esc" / "m.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "e", "from": "a", "to": "b"}], "views": [{"id": "../escaped", "title": "V", "nodeIds": ["a", "b"]}]}))
        cli("render", str(t / "esc" / "m.json"), "--out", str(t / "esc" / "page.html"), "--no-check")
        r = cli("stills", str(t / "esc" / "page.html"), "--out", str(t / "esc" / "out"))
        ok("stills · a view id with a / is a file name inside --out", r and len(r) == 1 and Path(r[0]["png"]).parent == t / "esc" / "out" and not list((t / "esc").glob("escaped.*")), r)

        # a view's files are named by its id as it is (a space, a letter beyond ASCII); two ids that differ only in case get
        # files of their own, as macOS and Windows fold case (audit 2)
        (t / "names").mkdir(); (t / "names" / "m.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "e", "from": "a", "to": "b"}], "views": [{"id": i, "title": i, "nodeIds": ["a", "b"] if i != "api" else ["a"]} for i in ("Übersicht flow", "API", "api")]}))
        cli("render", str(t / "names" / "m.json"), "--out", str(t / "names" / "page.html"), "--no-check")
        r = cli("stills", str(t / "names" / "page.html"), "--out", str(t / "names" / "out")) or []
        again = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "stills", str(t / "names" / "page.html"), "--out", str(t / "names" / "out")], capture_output=True, text=True)
        pngs = sorted(Path(x["png"]).name for x in r)
        ok("stills · <view>.png as the docs say, and views whose ids differ only in case each keep their own pictures (audit 2)",
           len(pngs) == 3 and "Übersicht flow.png" in pngs and "API.png" in pngs and len({p.casefold() for p in pngs}) == 3
           and "0 still(s) exported, 3 unchanged" in again.stderr and "no longer has" not in again.stderr, (pngs, again.stderr[-300:]))
    plain = lambda *x: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True)
    fixture_m = str(ROOT / "tests" / "fixtures" / "integration.json")
    if part("odd input"):
        # a file that is no page, a model that is no model, a --size that is no size: one line, no traceback (audit 2)
        bad = [plain(c, str(t / "names" / "m.json"), *extra) for c, extra in (("stills", ["--out", str(t / "x")]), ("check", []), ("pdf", ["--out", str(t / "x.pdf")]),
                                                                              ("record", ["--story", "s", "--out", str(t / "x.png")]))]
        ok("stills, check, pdf and record · a file that is no umlimator page is said in one line", all(b.returncode == 1 and "is not a umlimator page" in b.stderr
           and "Traceback" not in b.stderr for b in bad), [b.stderr[-200:] for b in bad])
        # audit 82 [29]: corrupt or non-object visual-data JSON in HTML pages exits 1 in one line without tracebacks
        corrupt_dir = t / "corrupt82"; corrupt_dir.mkdir()
        corrupt_pages = [ROOT / "engine" / "assets" / "template.html"]
        for idx, body in enumerate(["{bad", "", "[]", "null", '"str"', '{"map":"str"}', '{"map":null}', '{"views":[{"id":"v"}],"map":"str"}',
                                    "[" * 6000 + "]" * 6000, "1" * 5000]):
            p = corrupt_dir / f"p{idx}.html"
            p.write_text(f'<!doctype html><html><body><script id="visual-data" type="application/json">{body}</script></body></html>', encoding="utf-8")
            corrupt_pages.append(p)
        bad82 = [plain(c, str(p), *extra) for p in corrupt_pages for c, extra in (("stills", ["--out", str(t / "x")]), ("check", []), ("pdf", ["--out", str(t / "x.pdf")]),
                                                                                  ("record", ["--story", "s", "--out", str(t / "x.png")]))]
        ok("stills, check, pdf and record · corrupt or non-object visual-data HTML exits 1 with a one-line error and no traceback (audit 82)",
           all(b.returncode == 1 and "is not a umlimator page" in b.stderr and "Traceback" not in b.stderr for b in bad82),
           [(b.returncode, b.stderr[-200:]) for b in bad82 if b.returncode != 1 or "is not a umlimator page" not in b.stderr or "Traceback" in b.stderr][:6])
        odd_page = corrupt_dir / "odd_shape.html"
        odd_page.write_text('<!doctype html><html><body><script id="visual-data" type="application/json">{"views":[{"id":"v","nodeIds":"bad","containers":"bad","nodeOverrides":"bad"}],"nodes":"bad","edges":"bad","icons":"bad","authors":"bad"}</script></body></html>', encoding="utf-8")
        u.packs().check("str"); u.packs().check([]); u.packs().check(None)
        sk82 = u.still_keys(odd_page, [2.0, "light", False])
        ok("packs().check and still_keys · non-object model or corrupt inner page fields raise no traceback (audit 82)",
           list(sk82) == ["v"] and u.packs().cards("str") == [], sk82)
        b = plain("record", str(t / "names" / "page.html"), "--story", "s", "--out", str(t / "x.png"), "--size", "800")
        ok("record · --size 800 is a usage error, not a traceback", b.returncode == 2 and "WxH" in b.stderr and "Traceback" not in b.stderr, b.stderr[-300:])
        bad = [plain(*c, f"--scale={x}") for x in ("0", "-2", "nan", "inf", "-inf", "1e999") for c in (("stills", str(t / "names" / "page.html"), "--out", str(t / "x")),
                                                                          ("record", str(t / "names" / "page.html"), "--story", "s", "--out", str(t / "x.png")))]
        ok("stills and record · --scale 0, -2, nan or inf (1e999 too) is a usage error at once, not 90 s a view waiting on Chrome (audit 4), nor a NaN-sized still (audit 37)",
           all(b.returncode == 2 and "above 0" in b.stderr for b in bad), [b.stderr[-200:] for b in bad])
        # a view id with a comma is one view to check and pdf --views, not two (audit 5)
        (t / "comma").mkdir(); (t / "comma" / "m.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "e", "from": "a", "to": "b"}], "views": [{"id": i, "title": i, "nodeIds": ["a", "b"]} for i in ("orders,payments", "c")]}))
        plain("render", str(t / "comma" / "m.json"), "--out", str(t / "comma" / "page.html"), "--no-check")
        b = plain("check", str(t / "comma" / "page.html"), "--views", "orders*")
        ok("check · --views picks a view whose id holds a comma, and the page checks it", b.returncode == 0 and "no view was checked" not in b.stdout + b.stderr, (b.stdout + b.stderr)[-300:])
        shapes = {"bom": None, "cut": '{"nodes": [', "list": "[]", "nodes_null": '{"nodes": null, "views": []}', "nodes_dict": '{"nodes": {}, "views": []}',
                  "edges_dict": '{"nodes": [], "edges": {}, "views": []}', "view_str": '{"nodes": [], "views": ["v"]}',
                  # a view's fields, a card's members and meta in the wrong shape (audit 5)
                  **{f"view_{k}": '{"nodes": [{"id": "a"}], "views": [{"id": "v", "nodeIds": ["a"], %s}]}' % x for k, x in (("overrides", '"nodeOverrides": []'),
                     ("nodes", '"nodes": 5'), ("ids", '"nodeIds": 5'), ("edges", '"edges": 5'), ("boxes", '"containers": 3'), ("box", '"containers": [3]'))},
                  "members": '{"schemaVersion": 2, "nodes": [{"id": "a", "members": [{"id": "b", "members": 5}]}], "views": [{"id": "v", "nodeIds": ["a"]}]}',
                  "meta_str": '{"meta": "draft", "nodes": [{"id": "a"}], "views": [{"id": "v", "nodeIds": ["a"]}]}',
                  "view_num_id": '{"nodes": [{"id": "a"}], "views": [{"id": "v", "nodeIds": ["a"]}, {"id": 7, "nodeIds": ["a"]}]}',  # audit 6: stills and check ended in tracebacks
                  # audit 7: an id, a line's end, a view's parent or an opensView that is a list or an object ended in a TypeError
                  "node_id_list": '{"nodes": [{"id": ["a"]}], "views": [{"id": "v", "nodeIds": []}]}',
                  "opens_list": '{"nodes": [{"id": "a", "opensView": ["x"]}], "views": [{"id": "v", "nodeIds": ["a"]}]}',
                  "box_id_dict": '{"nodes": [{"id": "a"}], "views": [{"id": "v", "nodeIds": ["a"], "containers": [{"id": {"x": 1}, "nodeIds": ["a"]}]}]}',
                  "edge_to_list": '{"nodes": [{"id": "a"}], "edges": [{"id": "e", "from": "a", "to": ["a"]}], "views": [{"id": "v", "nodeIds": ["a"]}]}',
                  "parent_list": '{"nodes": [{"id": "a"}], "views": [{"id": "v", "parent": ["x"], "nodeIds": ["a"]}]}',
                  # audit 9: a number id passed render, then ended stills and MCP paths/reach in a TypeError; a view's own card's
                  # members of 5 ended MCP highlight in one
                  "node_num_id": '{"nodes": [{"id": 1}, {"id": "api"}], "views": [{"id": "v", "nodeIds": [1, "api"]}]}',
                  "view_node_members": '{"nodes": [{"id": "a"}], "views": [{"id": "v", "nodeIds": ["a"], "nodes": [{"id": "step", "members": 5}]}]}'}
        for k, text in shapes.items():
            f = t / "names" / f"{k}.json"
            f.write_bytes(b"\xef\xbb\xbf" + json.dumps(json.loads((t / "names" / "m.json").read_text())).encode() if text is None else text.encode())
        bad = {k: plain("render", str(t / "names" / f"{k}.json"), "--out", str(t / "names" / f"{k}.html"), "--no-check") for k in shapes}
        ok("render · a model with a BOM renders; one that is cut short or oddly shaped is said in one line, not a traceback (audit 2)",
           bad.pop("bom").returncode == 0 and all(b.returncode != 0 and b.stderr.strip() and "Traceback" not in b.stderr for b in bad.values()),
           {k: b.stderr[-200:] for k, b in bad.items()})
        # and so do the other commands that read a model (audit 3)
        n = t / "names"
        bad = [plain("diff", str(n / "m.json"), str(n / "list.json"), "--out", str(n / "d.html")), plain("diff", str(n / "m.json"), str(n / "cut.json"), "--out", str(n / "d.html")),
               plain("drift", str(n / "list.json"), str(n / "m.json"), "--out", str(n / "d.html")), plain("trace", str(n / "list.json"), str(n / "m.json"), "--view", "t", "--out", str(n / "t.json")),
               plain("export", str(n / "list.json"), "--out", str(n / "x.bpmn"))]
        bom = plain("diff", str(n / "m.json"), str(n / "bom.json"), "--out", str(n / "d.html"))
        ok("diff, drift, trace and export · a model with a BOM is read; one that is no model is said in one line, not a traceback (audit 3)",
           bom.returncode == 0 and all(b.returncode == 1 and b.stderr.strip() and "Traceback" not in b.stderr for b in bad), [bom.stderr[-200:]] + [b.stderr[-200:] for b in bad])
        # a render never loads code from the folder it runs in: a base64.py there is not the standard library's (audit 3)
        (t / "planted").mkdir(); (t / "planted" / "base64.py").write_text("raise SystemExit('planted base64.py ran')\n")
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(n / "m.json"), "--out", str(t / "planted.html"), "--no-check"],
                           capture_output=True, text=True, cwd=t / "planted")
        ok("render · a stdlib-named .py file in the working folder is never run", r.returncode == 0 and "planted" not in r.stderr, r.stderr[-300:])
        # a view id too long for a file name gets a name that fits, as long ids differ by a hash (audit 3)
        longs = u.still_names(["v" * 300, "v" * 299 + "w"])
        ok("stills · a view id too long for a file name is cut and hashed", all(len(x.encode()) <= 200 for x in longs.values()) and len(set(longs.values())) == 2, longs)

        # audit 6: the CLI's odd input, each in one line
        b = plain("trace", fixture_m, str(ROOT / "tests" / "fixtures" / "traces" / "ride-end.json"), "--view", "system", "--out", str(t / "hand.json"))
        ok("trace · a view a person made is never replaced: one line, nothing written", b.returncode == 1 and "no trace made" in b.stderr and not (t / "hand.json").exists(), b.stderr[-300:])
        (t / "outdir").mkdir()
        b, s = plain("render", str(n / "m.json"), "--out", str(t / "outdir"), "--no-check"), plain("stills", str(n / "page.html"), "--out", str(n / "m.json"))
        ok("render · --out an existing folder, and stills --out an existing file, are said in one line", b.returncode == 1 and "is a folder" in b.stderr
           and s.returncode == 1 and "is a file" in s.stderr and "Traceback" not in b.stderr + s.stderr, (b.stderr[-300:], s.stderr[-300:]))
    if part("stills keys"):
        # audit 22: diff's or drift's --stills naming a file ended the command after the page was written, naming --out
        runs = [plain("diff", fixture_m, fixture_m, "--out", str(n / "st.html"), "--stills", str(n / "m.json")),
                plain("drift", fixture_m, str(ROOT / "tests" / "fixtures" / "traces" / "ride-end.json"), "--out", str(n / "st.html"), "--stills", str(n / "m.json"))]
        ok("diff, drift · --stills naming a file is refused in one line naming --stills, before the page is written (audit 22)",
           all(r.returncode == 1 and f"--stills {n / 'm.json'} is a file" in r.stderr and "--out" not in r.stderr for r in runs) and not (n / "st.html").exists(),
           [r.stderr[-300:] for r in runs])
        mj = (n / "m.json").read_text()
        b, s = plain("render", str(n / "m.json"), "--out", str(n / "m.json"), "--no-check"), plain("diff", fixture_m, str(n / "m.json"), "--out", str(n / "m.json"))
        ok("render, diff · --out naming the input is refused in one line, and the model is kept (audit 12)",
           b.returncode == s.returncode == 1 and "is its input" in b.stderr + s.stderr and (n / "m.json").read_text() == mj, (b.stderr[-300:], s.stderr[-300:]))
        os.link(n / "m.json", n / "m-link.json")  # the same file by another name (as M.JSON is on a case-insensitive disk)
        b = plain("render", str(n / "m.json"), "--out", str(n / "m-link.json"), "--no-check")
        ok("render · --out naming the input by another name (a hard link, or other case) is refused, and the model is kept (audit 13)",
           b.returncode == 1 and "is its input" in b.stderr and (n / "m.json").read_text() == mj, b.stderr[-300:])
        (t / "tr").mkdir(); tj, mt = t / "tr" / "t.json", t / "tr" / "match.json"
        tj.write_text((ROOT / "tests" / "fixtures" / "traces" / "ride-end.json").read_text()); mt.write_text((ROOT / "tests" / "fixtures" / "traces" / "match.json").read_text())
        tw, mw = tj.read_text(), mt.read_text()
        runs = [plain("trace", fixture_m, str(tj), "--view", "t", "--match", str(mt), "--out", str(x)) for x in (tj, mt)] + [plain("drift", fixture_m, str(tj), "--match", str(mt), "--out", str(mt))]
        ok("trace, drift · --out naming the trace or the --match file is refused, and both are kept (audit 14)",
           all(r.returncode == 1 and "is its input" in r.stderr for r in runs) and tj.read_text() == tw and mt.read_text() == mw, [r.stderr[-200:] for r in runs])
        b = plain("diff", str(ROOT / "tests" / "fixtures" / "traces" / "ride-end.json"), fixture_m, "--out", str(t / "tr" / "d.html"))
        ok("diff · a JSON object that is no map model (a trace) is refused in one line (audit 14)", b.returncode == 1 and "ride-end.json: no views" in b.stderr and not (t / "tr" / "d.html").exists(), b.stderr[-300:])
        (t / "tr" / "bad.json").write_text('{"resourceSpans": [{"scopeSpans": [{"spans": [null]}]}]}')
        b = plain("trace", fixture_m, str(t / "tr" / "bad.json"), "--view", "t", "--out", str(t / "tr" / "o.json"))
        ok("trace · a malformed OTLP file ends in its one line, not a Node stack trace (audit 14)", b.returncode == 1 and "no call in" in b.stderr and "TypeError" not in b.stderr, b.stderr[-300:])
        b = plain("mcp", fixture_m, "--port", "73910")
        ok("mcp · --port 73910 is a usage error, not a traceback", b.returncode == 2 and "not a port" in b.stderr and "Traceback" not in b.stderr, b.stderr[-300:])
        ro = t / "ro"; ro.mkdir(); (ro / "m.json").write_text((n / "m.json").read_text()); ro.chmod(0o555)
        if not os.access(ro, os.W_OK):  # root writes anyway
            b = plain("render", str(ro / "m.json"), "--out", str(t / "ro.html"), "--no-check")
            ok("render · a model in a folder that cannot be written is said in one line", b.returncode == 1 and "cannot write in" in b.stderr and "Traceback" not in b.stderr, b.stderr[-300:])
        ro.chmod(0o755)
        # a card whose inner view comes from the view's override: the stills key holds that view's size (the ⤢ pill)
        kid = lambda k: {"title": "t", "nodes": [{"id": c, "label": c} for c in "xyzw"], "views": [{"id": "a", "nodeIds": ["x"], "nodeOverrides": {"x": {"opensView": "b"}}},
                                                                                   {"id": "b", "parent": "a", "nodeIds": list("yzw"[:k])}]}
        keys = []
        for k in (2, 3):
            (t / f"kid{k}.json").write_text(json.dumps(kid(k))); cli("render", str(t / f"kid{k}.json"), "--out", str(t / f"kid{k}.html"), "--no-check")
            keys.append(u.still_keys(t / f"kid{k}.html", [2.0, "light", False]).get("a"))
        ok("stills · a view is drawn again when the inner view an override opens grows", None not in keys and keys[0] != keys[1], keys)
        # a view's own card (view.nodes) is in the key, as the page indexes it (audit 7): the inner view it opens grows, and
        # another view that lists it sees it renamed
        local = lambda k, label: {"title": "t", "root": "top", "nodes": [{"id": c, "label": c} for c in "xbc"],
                                  "views": [{"id": "top", "nodes": [{"id": "s", "label": label, "opensView": "inner"}], "nodeIds": ["x", "s"]},
                                            {"id": "inner", "parent": "top", "nodeIds": list("bc"[:k])}, {"id": "other", "parent": "top", "nodeIds": ["x", "s"]}]}
        keys = []
        for k, label in ((1, "Before"), (2, "Before"), (2, "After")):
            (t / "local.json").write_text(json.dumps(local(k, label))); cli("render", str(t / "local.json"), "--out", str(t / "local.html"), "--no-check")
            keys.append(u.still_keys(t / "local.html", [2.0, "light", False]))
        ok("stills · a view is drawn again when a view-local card's inner view grows, or a view lists that card and it changes (audit 7)",
           keys[0]["top"] != keys[1]["top"] and keys[1]["other"] != keys[2]["other"], keys)
        # audit 8: a typed view's key holds what the page's viewKey adds for one: other views' titles, and a DFD level its parent's cards
        typed = lambda ids, title: {"schemaVersion": 2, "title": "t", "nodes": [{"id": c, "label": c} for c in "xy"],
                                    "views": [{"id": "l1", "diagram": "dfd", "title": "Level 1", "nodeIds": ids},
                                              {"id": "l2", "diagram": "dfd", "parent": "l1", "title": title, "nodeIds": ["x", "y"]}]}
        keys = []
        for ids, title in ((["x", "y"], "Level 2"), (["x"], "Level 2"), (["x"], "Take order")):
            (t / "typed.json").write_text(json.dumps(typed(ids, title))); cli("render", str(t / "typed.json"), "--out", str(t / "typed.html"), "--no-check")
            keys.append(u.still_keys(t / "typed.html", [2.0, "light", False]))
        ok("stills · a DFD level is drawn again when its parent's cards change, and a typed view when another view is renamed (audit 8)",
           keys[0]["l2"] != keys[1]["l2"] and keys[1]["l1"] != keys[2]["l1"], keys)
        # audit 38: a model given "schemaVersion": 2 draws its typed views as diagrams, not as plain cards; the key held no version,
        # so stills kept the old picture. A map view's key changes too: a version-1 model draws every view as a map
        keys = []
        for ver in (None, 1, 2):
            m = {**typed(["x", "y"], "Level 2"), "views": [*typed(["x", "y"], "Level 2")["views"], {"id": "m", "nodeIds": ["x"]}]}
            m.pop("schemaVersion") if ver is None else m.update(schemaVersion=ver)
            (t / "ver.json").write_text(json.dumps(m)); cli("render", str(t / "ver.json"), "--out", str(t / "ver.html"), "--no-check")
            keys.append(u.still_keys(t / "ver.html", [2.0, "light", False]))
        ok("stills · a view is drawn again when only the model's schemaVersion changes (audit 38)",
           all(keys[i][v] != keys[2][v] for i in (0, 1) for v in ("l1", "l2", "m")), keys)
        # audit 40: a map card's pill counts what the typed view it opens draws, which a part added to a class there changes with
        # that view's nodeIds as they were: the map view is drawn again. A map inner view's count is its cards: no redraw for an
        # unrelated card's label
        kidm = lambda parts, other: {"schemaVersion": 2, "title": "t", "root": "top",
                                     "nodes": [{"id": "x", "label": "X", "opensView": "cs"}, {"id": "y", "label": "Y", "opensView": "in"}, {"id": "z", "label": other},
                                               {"id": "svc", "type": "uml.Class", "label": "Svc", "members": [{"id": f"svc.p{k}", "type": "uml.Property", "label": f"p{k}",
                                                "props": {"valueType": "Part", "aggregation": "composite"}} for k in range(parts)]}, {"id": "part", "type": "uml.Class", "label": "Part"}],
                                     "views": [{"id": "top", "nodeIds": ["x", "y"]}, {"id": "in", "parent": "top", "nodeIds": ["z"]},
                                               {"id": "cs", "parent": "top", "diagram": "uml.composite-structure", "subject": "svc", "nodeIds": ["svc"]}]}
        keys = []
        for parts, other in ((1, "Z"), (2, "Z"), (2, "Zed")):
            (t / "kidt.json").write_text(json.dumps(kidm(parts, other))); cli("render", str(t / "kidt.json"), "--out", str(t / "kidt.html"), "--no-check")
            keys.append(u.still_keys(t / "kidt.html", [2.0, "light", False]))
        ok("stills · a map view is drawn again when the typed view one of its cards opens draws more, its nodeIds as they were (audit 40)",
           keys[0]["top"] != keys[1]["top"] and keys[0]["in"] == keys[1]["in"], keys)
        # hostile: a card opening a view named for an Object.prototype key, a typed view of no known type, a view that opens itself
        (t / "kidh.json").write_text(json.dumps({"schemaVersion": 2, "title": "t", "nodes": [{"id": "x", "opensView": "constructor"}, {"id": "w", "opensView": "q"}, {"id": "q", "opensView": "q"}],
                                                 "views": [{"id": "top", "nodeIds": ["x", "w", "q"]}, {"id": "q", "diagram": "toString", "nodeIds": ["q"]}]}))
        cli("render", str(t / "kidh.json"), "--out", str(t / "kidh.html"), "--no-check")
        ok("stills · a hostile card's inner view is keyed without an error (audit 40)", sorted(u.still_keys(t / "kidh.html", [2.0, "light", False])) == ["q", "top"])
    rides = str(ROOT / "tests" / "fixtures" / "traces" / "ride-end.json")
    two = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}], "views": [{"id": "main", "nodeIds": ["a", "b"]}]}
    if part("audits 8 to 18"):
        # audit 8: a view's own card names an icon the model's cards do not: the page's icons table has it
        (t / "vicon.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A", "icon": "database"}],
            "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"], "nodes": [{"id": "b", "label": "B", "icon": "server"}]}]}))
        cli("render", str(t / "vicon.json"), "--out", str(t / "vicon.html"), "--no-check")
        ok("render · a view's own card gets its icon in the page's icons table (audit 8)",
           "server" in ((u.page_data(t / "vicon.html")[0].get("icons") or {}) if (t / "vicon.html").is_file() else {}))
        # audit 8: '<!--' then '<script' in a label left the data block open past its own </script>: every '<' in it is escaped
        (t / "lt.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A", "what": "Renders <!-- old <script> tags"}, {"id": "b", "label": "B"}],
            "edges": [{"from": "a", "to": "b"}], "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"]}]}))
        cli("render", str(t / "lt.json"), "--out", str(t / "lt.html"), "--no-check")
        blk = u.DATA.search((t / "lt.html").read_text(encoding="utf-8")) if (t / "lt.html").is_file() else None
        ok("render · a label holding <!-- and <script is data: the page's data block holds no '<' and reads back the same (audit 8)",
           blk and "<" not in blk.group(1) and json.loads(blk.group(1))["nodes"][0]["what"] == "Renders <!-- old <script> tags"
           and json.loads(u.script_json("<!--<script")) == "<!--<script" and "<" not in u.script_json("<!--<script"))
        # audit 66: the stable diff page's #umlimator-base block (with_base) escaped only '</', so '<!--' then '<script' in the
        # model before swallowed the rest of the page and nothing was drawn: it is escaped as the page's own data block is
        lb = {"title": "t", "nodes": [{"id": "a", "label": "A <!--<script>", "what": "x <!-- y <SCRIPT z </script> w"}, {"id": "b", "label": "B"}],
              "edges": [{"from": "a", "to": "b", "label": "<!--"}], "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"]}]}
        la = json.loads(json.dumps(lb)); la["nodes"][0]["label"] = "A"; la["nodes"].append({"id": "c", "label": "C"}); la["views"][0]["nodeIds"].append("c")
        (t / "lt-before.json").write_text(json.dumps(lb)); (t / "lt-after.json").write_text(json.dumps(la))
        rl = plain("diff", str(t / "lt-before.json"), str(t / "lt-after.json"), "--out", str(t / "lt-diff.html"))
        pl = (t / "lt-diff.html").read_text(encoding="utf-8") if (t / "lt-diff.html").is_file() else ""
        tl = re.search(r'<script id="umlimator-base" type="application/json">(.*?)</script>', pl, re.S)
        bl = json.loads(tl.group(1)) if tl else {}
        ok("diff · '<!--' then '<script' in the model before is data: the #umlimator-base block holds no '<', reads back the same, and the page's data block follows it (audit 66)",
           rl.returncode == 0 and tl and "<" not in tl.group(1) and bl.get("nodes", [{}])[0].get("label") == "A <!--<script>"
           and bl["nodes"][0].get("what") == "x <!-- y <SCRIPT z </script> w" and pl.count('<script id="visual-data"') == 1
           and pl.find('<script id="visual-data"') > tl.end() and u.DATA.search(pl) and "<" not in u.DATA.search(pl).group(1),
           (rl.stderr[-300:], tl.group(1)[:200] if tl else "no #umlimator-base"))
        # audit 8: diff and drift name the user's file, not the hidden copy rendered beside it
        (t / "badid.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": ["b"]}], "views": [{"id": "main", "nodeIds": ["a"]}]}))
        b = plain("diff", str(t / "vicon.json"), str(t / "badid.json"), "--out", str(t / "badid.html"))
        ok("diff · a malformed model is named by its own file, not a deleted temp copy (audit 8)",
           b.returncode == 1 and "badid.json: nodes[1].id is not a string" in b.stderr and ".change.json" not in b.stderr, b.stderr[-300:])
        # audit 10: a view with no id, an empty one or a repeated one is refused in one line, as validate() refuses it
        (t / "vid.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A"}], "views": [{"id": "v", "nodeIds": ["a"]}, {"nodeIds": ["a"]}, {"id": "", "nodeIds": ["a"]}, {"id": "v", "nodeIds": ["a"]}]}))
        b = plain("render", str(t / "vid.json"), "--out", str(t / "vid.html"), "--no-check")
        ok("render · a view with no id, an empty id or a repeated id is refused in one line, and no page is written (audit 10)",
           b.returncode == 1 and 'views[1].id: a view needs an id; views[2].id: a view needs an id; views[3].id "v" is used twice' in b.stderr
           and not (t / "vid.html").exists(), b.stderr[-300:])
        # audit 11: diff (both files), drift, trace and export read a model as render does, naming the file at fault; trace refuses --view ''
        (t / "vstr.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a"}], "views": "x"}))
        (t / "v5.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a"}], "views": [{"id": 5, "nodeIds": ["a"]}]}))
        bs = [plain("diff", str(t / "vicon.json"), str(t / "vstr.json"), "--out", str(t / "d11.html")), plain("diff", str(t / "v5.json"), str(t / "vicon.json"), "--out", str(t / "d11.html")),
              plain("drift", str(t / "vstr.json"), rides, "--out", str(t / "d11.html")), plain("trace", str(t / "vstr.json"), rides, "--view", "t", "--out", str(t / "t11.json")),
              plain("export", str(t / "v5.json"), "--out", str(t / "e11.bpmn"))]
        ok("diff, drift, trace and export · a model render refuses is refused in one line naming its own file, and nothing is written (audit 11)",
           [b.returncode for b in bs] == [1] * 5 and "vstr.json: views is not a list" in bs[0].stderr and "v5.json: views[0].id is not a string" in bs[1].stderr
           and "vstr.json: views is not a list" in bs[2].stderr + bs[3].stderr and "v5.json: views[0].id" in bs[4].stderr
           and not any((t / f).exists() for f in ("d11.html", "t11.json", "e11.bpmn")), [b.stderr[-200:] for b in bs])
        # audit 17: a null stories, or a story's null steps, is absent (as validate() and the page read it), not refused (a round-16 regression);
        # a list or an object, though, still is
        for f, extra in (("sn", {"stories": None}), ("ssn", {"stories": [{"id": "s", "steps": None}]}), ("so", {"stories": {}}), ("sso", {"stories": [{"id": "s", "steps": {}}]})):
            (t / f"{f}.json").write_text(json.dumps(two | extra))
        bs = [plain("render", str(t / f"{f}.json"), "--out", str(t / f"{f}.html"), "--no-check") for f in ("sn", "ssn", "so", "sso")]
        ok("render · a null stories or a null steps renders; stories or steps that are an object are still refused in one line (audit 17)",
           [b.returncode for b in bs] == [0, 0, 1, 1] and (t / "sn.html").exists() and (t / "ssn.html").exists()
           and "so.json: stories is not a list" in bs[2].stderr and "sso.json: stories[0].steps is not a list" in bs[3].stderr, [b.stderr[-200:] for b in bs])
        # audit 17: a tour or browserOrder entry, a box's card or parent, an intake's to that is no string ended in upstream's traceback
        bad = {"tour": {"tour": [{"id": "a"}, "b"]}, "browserOrder": {"browserOrder": [["main"]]}, "cnode": {"containers": [{"id": "x", "nodeIds": [["a"]]}]},
               "cparent": {"containers": [{"id": "x", "nodeIds": ["a"], "parent": ["y"]}]}, "intake": {"intake": [{"label": "in", "to": ["a"]}]}}
        said = {"tour": "views[0].tour[0] is not a string", "browserOrder": "views[0].browserOrder[0] is not a string", "cnode": "views[0].containers[0].nodeIds[0] is not a string",
                "cparent": "views[0].containers[0].parent is not a string", "intake": "views[0].intake[0].to is not a string"}
        for k, v in bad.items():
            (t / f"b17{k}.json").write_text(json.dumps(two | {"views": [two["views"][0] | v]}))
        bs = {k: plain("render", str(t / f"b17{k}.json"), "--out", str(t / f"b17{k}.html"), "--no-check") for k in bad}
        ok("render · a non-string tour, browserOrder, box card, box parent or intake to is refused in one line naming it, no traceback (audit 17)",
           all(b.returncode == 1 and b.stderr.strip().endswith(f"b17{k}.json: {said[k]}") and "Traceback" not in b.stderr and not (t / f"b17{k}.html").exists()
               for k, b in bs.items()), {k: b.stderr[-200:] for k, b in bs.items()})
        # audit 18: a title, a view's title, authors, an intake logo or a member id of the wrong type ended in upstream's traceback;
        # a null title is no title (as validate() reads it) and renders under the root view's title
        bad = {"title": {"title": 5}, "vtitle": {"views": [two["views"][0] | {"title": 7}]}, "authors": {"authors": ["x"]},
               "logo": {"views": [two["views"][0] | {"intake": [{"to": "a", "label": "in", "logo": ["x"]}]}]},
               "member": {"nodes": [two["nodes"][0] | {"members": [{"id": ["p"], "label": "p"}]}, two["nodes"][1]]}}
        said = {"title": "title is not a string", "vtitle": "views[0].title is not a string", "authors": "authors is not an object",
                "logo": "views[0].intake[0].logo is not a string", "member": "nodes[0].members[0].id is not a string"}
        for k, v in bad.items():
            (t / f"b18{k}.json").write_text(json.dumps(two | v))
        (t / "b18null.json").write_text(json.dumps(two | {"title": None, "views": [two["views"][0] | {"title": "Main view"}]}))
        bs = {k: plain("render", str(t / f"b18{k}.json"), "--out", str(t / f"b18{k}.html"), "--no-check") for k in [*bad, "null"]}
        ok("render · a non-string title, view title, intake logo or member id, or authors that is no object, is refused in one line naming it; a null title renders (audit 18)",
           all(b.returncode == 1 and b.stderr.strip().endswith(f"b18{k}.json: {said[k]}") and "Traceback" not in b.stderr for k, b in bs.items() if k != "null")
           and bs["null"].returncode == 0 and "<title>Main view</title>" in (t / "b18null.html").read_text(), {k: b.stderr[-200:] for k, b in bs.items()})
        # audit 34: a story's, lens's, rule's or lane's title that is an object or a list was drawn "[object Object]" in the menus and
        # a rule's mark, and render said nothing: refused as a map title is; a number is drawn as written and renders
        v0 = two["views"][0]
        bad = {"story": {"stories": [{"id": "s", "title": {"en": "Tour"}, "steps": [{"view": v0["id"]}]}]}, "lens": {"lenses": [{"id": "l", "title": ["x"], "pick": {"id": "a"}}]},
               "rule": {"rules": [{"id": "r", "title": {"toString": 1}, "from": {"id": "a"}, "to": {"id": "b"}}]},
               "lane": {"views": [v0 | {"lanes": [{"title": {"en": "<img src=x onerror=alert(1)>"}, "nodeIds": []}]}]}}
        said = {"story": "stories[0].title is not text", "lens": "lenses[0].title is not text", "rule": "rules[0].title is not text", "lane": "views[0].lanes[0].title is not text"}
        for k, v in bad.items():
            (t / f"b34{k}.json").write_text(json.dumps(two | v))
        (t / "b34num.json").write_text(json.dumps(two | {"lenses": [{"id": "l", "title": 3, "pick": {"id": "a"}}], "stories": [{"id": "s", "title": "Tour", "steps": [{"view": v0["id"]}]}]}))
        bs = {k: plain("render", str(t / f"b34{k}.json"), "--out", str(t / f"b34{k}.html"), "--no-check") for k in [*bad, "num"]}
        ok("render · a story, lens, rule or lane title that is an object or a list is refused in one line naming it; a number renders (audit 34)",
           all(b.returncode == 1 and b.stderr.strip().endswith(f"b34{k}.json: {said[k]}") and "Traceback" not in b.stderr and not (t / f"b34{k}.html").exists() for k, b in bs.items() if k != "num")
           and bs["num"].returncode == 0, {k: b.stderr[-200:] for k, b in bs.items()})
        # audit 38: a view's override of a card's label, or a box's label, that is an object was drawn "[object Object]" and render
        # said nothing, while the same label on a card was refused; a number or a string renders
        bad = {"ov": {"views": [v0 | {"nodeOverrides": {"a": {"label": {"x": 1}}}}]}, "ovlist": {"views": [v0 | {"nodeOverrides": {"b": {"label": ["<img src=//e.example/t.png>"]}}}]},
               "box": {"views": [v0 | {"containers": [{"id": "g", "label": {"en": "Group"}, "nodeIds": ["a"]}]}]}}
        said = {"ov": "views[0].nodeOverrides.a.label is not text", "ovlist": "views[0].nodeOverrides.b.label is not text", "box": "views[0].containers[0].label is not text"}
        for k, v in bad.items():
            (t / f"b38{k}.json").write_text(json.dumps(two | v))
        (t / "b38num.json").write_text(json.dumps(two | {"views": [v0 | {"nodeOverrides": {"a": {"label": 3}, "b": {"label": "Bee"}}, "containers": [{"id": "g", "label": 7, "nodeIds": ["a"]}]}]}))
        bs = {k: plain("render", str(t / f"b38{k}.json"), "--out", str(t / f"b38{k}.html"), "--no-check") for k in [*bad, "num"]}
        ok("render · a view's label override or a box label that is an object or a list is refused in one line naming it; a number renders (audit 38)",
           all(b.returncode == 1 and b.stderr.strip().endswith(f"b38{k}.json: {said[k]}") and "Traceback" not in b.stderr and not (t / f"b38{k}.html").exists() for k, b in bs.items() if k != "num")
           and bs["num"].returncode == 0, {k: b.stderr[-200:] for k, b in bs.items()})
        # audit 39: a view's caption, description or note that is an object or a list was drawn "[object Object]" in the About box,
        # the PDF's contents and page header and a walkthrough's note line, and render said nothing; a number or a string renders
        bad = {"cap": {"views": [v0 | {"caption": {"x": 5}}]}, "desc": {"views": [v0 | {"description": {"x": 5}}]},
               "note": {"views": [v0 | {"note": ["<img src=https://e.example/t.png>"]}]}, "capurl": {"views": [v0 | {"caption": {"toString": "https://e.example/t.png"}}]}}
        said = {"cap": "views[0].caption is not text", "desc": "views[0].description is not text", "note": "views[0].note is not text", "capurl": "views[0].caption is not text"}
        for k, v in bad.items():
            (t / f"b39{k}.json").write_text(json.dumps(two | v))
        (t / "b39num.json").write_text(json.dumps(two | {"views": [v0 | {"caption": 3, "description": "A view", "note": None}]}))
        bs = {k: plain("render", str(t / f"b39{k}.json"), "--out", str(t / f"b39{k}.html"), "--no-check") for k in [*bad, "num"]}
        ok("render · a view's caption, description or note that is an object or a list is refused in one line naming it; a number renders (audit 39)",
           all(b.returncode == 1 and b.stderr.strip().endswith(f"b39{k}.json: {said[k]}") and "Traceback" not in b.stderr and not (t / f"b39{k}.html").exists() for k, b in bs.items() if k != "num")
           and bs["num"].returncode == 0 and (t / "b39num.html").exists(), {k: b.stderr[-200:] for k, b in bs.items()})
        # audit 18: a card's icon or author that is no string names nothing in a still's key (it ended stills in a TypeError)
        for k, v in (("icon", ["server"]), ("author", {"x": 1})):
            (t / f"k18{k}.json").write_text(json.dumps(two | {"nodes": [two["nodes"][0] | {k: v}, two["nodes"][1]]}))
        bs = [plain("render", str(t / f"k18{k}.json"), "--out", str(t / f"k18{k}.html"), "--no-check") for k in ("icon", "author")]
        try:
            keys = [u.still_keys(t / f"k18{k}.html", {}) for k in ("icon", "author")]
        except Exception as e:
            keys = [repr(e)]
        ok("stills · a page whose card has an icon or author that is no string has a still key for each view, no traceback (audit 18)",
           [b.returncode for b in bs] == [0, 0] and all(isinstance(k, dict) and list(k) == ["main"] for k in keys), keys)
        # audit 18: an intake logo is an SVG in the model's own folder; any other file named there (a path out of the folder, an
        # absolute path, a link to a file outside, a file that is not an SVG) is never read into the page, render's or diff's
        lg = t / "lg18"; (lg / "sub" / "art").mkdir(parents=True)
        secret = "SECRET-TOKEN-1234\n"; (lg / "secret.txt").write_text(secret); (lg / "secret.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><!-- SECRET-TOKEN-1234 --></svg>')
        (lg / "sub" / "art" / "mark.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><circle r="1"/></svg>')
        (lg / "sub" / "fake.svg").write_text(secret)
        (lg / "sub" / "link.svg").symlink_to(lg / "secret.svg")
        logos = ["../secret.txt", str(lg / "secret.txt"), str(lg / "secret.svg"), "../secret.svg", "link.svg", "fake.svg", "art/../../secret.svg", "nope.svg",
                 "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==", "art/mark.svg", "data:image/png;base64,iVBORw0KGgo="]
        lm = two | {"views": [two["views"][0] | {"intake": [{"to": "a", "label": f"in{j}", "logo": x} for j, x in enumerate(logos)]}]}
        (lg / "sub" / "map.json").write_text(json.dumps(lm)); (lg / "before.json").write_text(json.dumps(two))
        at = lambda *x: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=lg)
        b, d = at("render", "sub/map.json", "--out", "rel.html", "--no-check"), at("diff", "before.json", "sub/map.json", "--out", "diff.html")
        leaked = [u.base64.b64encode(x.encode()).decode() for x in (secret, (lg / "secret.svg").read_text())]
        pages = {f: (lg / f).read_text() if (lg / f).is_file() else "" for f in ("rel.html", "diff.html")}
        kept = u.page_data(lg / "rel.html")[0]["views"][0]["intake"] if pages["rel.html"] else []
        ok("render, diff · an intake logo outside the model's folder, absolute, linked out of it, or not an SVG is left out and said; one in the folder is embedded (audit 18)",
           b.returncode == 0 and d.returncode == 0 and all(p and not any(x in p for x in leaked) and "SECRET-TOKEN" not in p for p in pages.values())
           and [i for i, x in enumerate(kept) if "logo" in x] == [9, 10] and kept[9]["logo"].startswith("data:image/svg+xml;base64,")
           and all(f"views[0].intake[{j}].logo is" in b.stderr for j in range(9)) and "Traceback" not in b.stderr + d.stderr,
           [b.stderr[-600:], d.stderr[-300:], [x.get("logo", "")[:40] for x in kept]])
    if part("audits 19 and 20"):
        # audit 19: a page, its stills and the diff Action's browser fetch nothing from an address the model names: an author's
        # avatar, the model's own icons table (whether or not a card names a manifest icon), an example's image; timelapse too
        off = lambda *x, cwd=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=cwd,
                                                  env={**os.environ, "UMLIMATOR_OFFLINE": "1"})
        far, png = "127.0.0.1:9/beacon.png?leak=19", "data:image/png;base64,iVBORw0KGgo="
        h19 = two | {"authors": {"nobody-19": {"name": "N", "avatar": "http://" + far}, "kept-19": {"avatar": png}},
                     "icons": {"evil": {"src": "http://" + far}, "glyph": {"g": f'<image href="http://{far}"/>'}},
                     "nodes": [two["nodes"][0] | {"author": "nobody-19", "icon": "evil", "examples": [{"title": "x", "thumb": "http://" + far, "full": " //" + far},
                                                                                                        {"title": "y", "thumb": "shots/y.png", "full": "\thttps://" + far}]},
                               two["nodes"][1] | {"author": "kept-19", "icon": "glyph"}]}
        h19b = h19 | {"nodes": [h19["nodes"][0], h19["nodes"][1] | {"icon": "server"}]}
        for k, m in (("", h19), ("b", h19b), ("-before", two)):
            (t / f"h19{k}.json").write_text(json.dumps(m))
        bs = [off("render", str(t / f"h19{k}.json"), "--out", str(t / f"h19{k}.html"), "--no-check") for k in ("", "b")]
        bs.append(off("diff", str(t / "h19-before.json"), str(t / "h19.json"), "--out", str(t / "h19d.html")))
        g19 = t / "g19"; g19.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g19, capture_output=True)
        sh("init", "-q"); (g19 / "m.json").write_text(json.dumps(h19)); sh("add", "."); sh("commit", "-qm", "one")
        bs.append(off("timelapse", "m.json", "--out", str(t / "h19t.html"), cwd=g19))
        pages = [(t / f).read_text() if (t / f).is_file() else "" for f in ("h19.html", "h19b.html", "h19d.html", "h19t.html")]
        d19 = [u.page_data(t / f)[0] if (t / f).is_file() else {} for f in ("h19.html", "h19b.html")]
        exs = [x for n in d19[0].get("nodes", []) for x in n.get("examples") or []]
        ok("render, diff, timelapse · an author's avatar, the model's own icons and an example's image that name an address are left out and said; a data: avatar and a path beside the page are kept (audit 19)",
           [b.returncode for b in bs] == [0] * 4 and all(p and "127.0.0.1:9" not in p for p in pages)
           and d19[0]["authors"]["kept-19"]["avatar"] == png and "avatar" not in d19[0]["authors"]["nobody-19"]
           and not d19[0].get("icons") and set(d19[1].get("icons") or {}) == {"server"} and exs == [{"title": "x"}, {"title": "y", "thumb": "shots/y.png"}]
           and "authors.nobody-19.avatar" in bs[0].stderr and "icons is built by render" in bs[0].stderr and "nodes[0].examples[0].thumb" in bs[0].stderr
           and "Traceback" not in "".join(b.stderr for b in bs), [b.stderr[-400:] for b in bs])
        # audit 19: a top-level files or hunks key (upstream's explore and recap keys, which a map never draws) of another shape
        # ended render in upstream's traceback
        for k, v in enumerate([{"files": [{"name": "a.txt"}]}, {"files": 5}, {"hunks": [{"missing": True}]}, {"hunks": 7}, {"areas": 3, "files": [{"path": "x"}]}]):
            (t / f"fh19-{k}.json").write_text(json.dumps(two | v))
        bs = [plain("render", str(t / f"fh19-{k}.json"), "--out", str(t / f"fh19-{k}.html"), "--no-check") for k in range(5)]
        ok("render · a top-level files, hunks or areas key of any shape is left out: the map renders, no traceback (audit 19)",
           [b.returncode for b in bs] == [0] * 5 and "Traceback" not in "".join(b.stderr for b in bs)
           and all(not {"files", "hunks", "areas"} & set(u.page_data(t / f"fh19-{k}.html")[0]) for k in range(5)), [b.stderr[-300:] for b in bs])
        # audit 19: a label that is no text, or an object with a toString key anywhere ({"toString": 1} is valid JSON), ended the
        # page's drawing in a TypeError; a map by id may name a card toString
        ts = lambda: {"toString": 1}
        bad = {"label": {"nodes": [two["nodes"][0] | {"label": ts()}, two["nodes"][1]]}, "obj": {"edges": [{"from": "a", "to": "b", "label": {"a": 1}}]},
               "kind": {"nodes": [two["nodes"][0] | {"kind": ts(), "props": {"guard": ts()}}, two["nodes"][1]]}}
        said = {"label": "nodes[0].label is not text", "obj": "edges[0].label is not text",
                "kind": "nodes[0].kind is an object with a toString key, which is no text; nodes[0].props.guard is an object with a toString key, which is no text"}
        for k, v in bad.items():
            (t / f"ts19{k}.json").write_text(json.dumps(two | v))
        (t / "ts19ok.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "toString", "label": "T"}, {"id": "b", "label": "B"}], "edges": [],
                                                   "views": [{"id": "main", "nodeIds": ["toString", "b"], "layout": {"toString": [0, 0], "b": [1, 0]}, "nodeOverrides": {"toString": {"label": "Tee"}}}]}))
        bs = {k: plain("render", str(t / f"ts19{k}.json"), "--out", str(t / f"ts19{k}.html"), "--no-check") for k in [*bad, "ok"]}
        ok("render · a label that is no text, or an object with a toString key, is refused in one line naming it; a card named toString renders (audit 19)",
           all(b.returncode == 1 and b.stderr.strip().endswith(f"ts19{k}.json: {said[k]}") and not (t / f"ts19{k}.html").exists() for k, b in bs.items() if k != "ok")
           and bs["ok"].returncode == 0, {k: b.stderr[-300:] for k, b in bs.items()})
        # audit 20: a tagged value or a port named toString is a name in a map by name, a level down: the model renders
        tg = {"schemaVersion": 2, "title": "t", "nodes": [{"id": "c", "type": "uml.Class", "label": "Order", "props": {"tags": {"Entity": {"toString": "yes", "table": "orders"}}}}],
              "views": [{"id": "v", "diagram": "uml.class", "nodeIds": ["c"], "present": {"c": {"ports": {"toString": {"side": "left"}}}}}]}
        (t / "tg20.json").write_text(json.dumps(tg))
        b = plain("render", str(t / "tg20.json"), "--out", str(t / "tg20.html"), "--no-check")
        ok("render · a stereotype's tagged value and a part's port named toString render: maps by name a level down (audit 20)", b.returncode == 0 and (t / "tg20.html").is_file(), b.stderr[-300:])
        # audit 20: drift and trace ended in a Node stack trace on an object with a toString key in the traffic, the --match
        # table or the trace: such a value is left out, as validate() leaves it out of a model
        (t / "m20.json").write_text(json.dumps(two))
        files = {"obs-count": [{"from": "a", "to": "b", "count": ts()}], "obs-from": [{"from": ts(), "to": "b", "count": 1}, {"from": "a", "to": "b", "count": 2}],
                 "match": {"a": ts()}}
        res = lambda svc, *spans: {"resource": {"attributes": [{"key": "service.name", "value": {"stringValue": svc}}]}, "scopeSpans": [{"spans": list(spans)}]}
        span = lambda i, p=None, start="1000000", end="9000000": {"spanId": i, **({"parentSpanId": p} if p else {}), "name": "call", "startTimeUnixNano": start, "endTimeUnixNano": end}
        calls = [res("a", span("1")), res("b", span("2", "1"))]  # a calls b
        files["otlp-time"] = {"resourceSpans": [*calls, res("b", span("3", "1", start=ts()))]}
        files["otlp-service"] = {"resourceSpans": [*calls, res(ts(), span("4", "1"))]}
        for k, v in files.items():
            (t / f"h20-{k}.json").write_text(json.dumps(v))
        seen = str(t / "h20-obs-count.json")
        bs = [plain("drift", str(t / "m20.json"), str(t / "h20-obs-count.json"), "--out", str(t / "h20a.html")), plain("drift", str(t / "m20.json"), str(t / "h20-obs-from.json"), "--out", str(t / "h20b.html")),
              plain("drift", str(t / "m20.json"), seen, "--match", str(t / "h20-match.json"), "--out", str(t / "h20c.html")),
              plain("trace", str(t / "m20.json"), str(t / "h20-otlp-time.json"), "--view", "t", "--out", str(t / "h20d.json")),
              plain("trace", str(t / "m20.json"), str(t / "h20-otlp-service.json"), "--view", "t", "--out", str(t / "h20e.json"))]
        ok("drift, trace · an object with a toString key in the traffic, --match or an OTLP trace is left out: no stack trace, the page or model written (audit 20)",
           [b.returncode for b in bs] == [0] * 5 and not any("TypeError" in b.stderr or "    at " in b.stderr for b in bs)
           and all((t / f).is_file() for f in ("h20a.html", "h20b.html", "h20c.html", "h20d.json", "h20e.json")), [b.stderr[-300:] for b in bs])
        # audit 19: diff --base drew a removed model from a copy beside --out, so its intake logo was dropped and stderr named a file
        # that never existed; a model whose folder is gone too is still drawn
        g = t / "g19d"; (g / "docs").mkdir(parents=True); (g / "gone").mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        (g / "docs" / "mark.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><circle cx="1" cy="1" r="1"/></svg>')
        lm = two | {"views": [two["views"][0] | {"intake": [{"to": "a", "label": "in", "logo": "mark.svg"}]}]}
        (g / "docs" / "m.json").write_text(json.dumps(lm)); (g / "gone" / "g.json").write_text(json.dumps(two))
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one"); sh("rm", "-q", "docs/m.json", "gone/g.json")
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        pg = [u.page_data(g / "out" / f)[0] if (g / "out" / f).is_file() else {} for f in ("docs-m.html", "gone-g.html")]
        logo = [x.get("logo", "") for v in pg[0].get("views", []) for x in v.get("intake") or []]
        ok("diff --base · a removed model is drawn from its own folder: its intake logo is embedded and no message names a file beside --out; one whose folder is gone is drawn too (audit 19)",
           r.returncode == 0 and len(logo) == 1 and logo[0].startswith("data:image/svg+xml;base64,") and "out/docs-m.json" not in r.stderr and bool(pg[1])
           and not [p.name for p in (g / "docs").iterdir() if p.name.startswith(".")], [r.stderr[-500:], logo])
        b = plain("trace", str(ROOT / "tests" / "fixtures" / "integration.json"), rides, "--view", "", "--out", str(t / "t11.json"))
        ok("trace · an empty --view is refused in one line, and nothing is written (audit 11)",
           b.returncode == 1 and "--view needs a view id" in b.stderr and not (t / "t11.json").exists(), b.stderr[-300:])
        # audit 11: diff --base reads each version as render does, and its "No picture" line is flat() as the views line is
        g11 = t / "g11"; g11.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g11, capture_output=True)
        pic = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "views": [{"id": "ops @octocat #42 <!-- x", "nodeIds": ["a"]}]}
        (g11 / "m.json").write_text(json.dumps(pic)); (g11 / "n.json").write_text(json.dumps(pic))
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        pic["views"][0]["nodeIds"] = ["a", "b"]; (g11 / "m.json").write_text(json.dumps(pic))
        (g11 / "n.json").write_text(json.dumps({**pic, "views": [{"id": 5, "nodeIds": ["a"]}]}))
        subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                        "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g11, capture_output=True)
        md = (g11 / "out" / "summary.md").read_text(encoding="utf-8") if (g11 / "out" / "summary.md").is_file() else ""
        ok("diff --base · the No picture line mentions no one, links no issue and opens no HTML comment, and a version render refuses is said (audit 11)",
           "_No picture of ops @\u2060octocat #\u206042 &lt;!-- x:" in md and "@octocat" not in md and "**`n.json`**: cannot be read: it: views\\[0\\].id is not a string" in md, md[-800:])
        # audit 8: a story step that is not an object: one line, not a traceback (and before Chrome is looked for)
        (t / "story.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}],
            "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"]}], "stories": [{"id": "s", "title": "S", "steps": [None, {"view": "main", "tour": "ab"}]}]}))
        cli("render", str(t / "story.json"), "--out", str(t / "story.html"), "--no-check")
        b = plain("record", str(t / "story.html"), "--story", "s", "--out", str(t / "story.png"))
        ok("record · a story step that is not an object is said in one line, not a traceback (audit 8)",
           b.returncode == 1 and "step 1 is not an object" in b.stderr and "Traceback" not in b.stderr, b.stderr[-300:])

    if part("audits 19 to 21"):
        # audit 19, the security review of the fix: an example image that is not a string (a list, an object) slipped past a
        # filter that dropped only remote strings, and members were not walked; both are now kept only when known safe
        mx = {"nodes": [{"id": "a", "members": [{"id": "a.p", "examples": [{"title": "m", "thumb": "https://evil.example/m.png"},
                                                                         {"title": "l", "thumb": ["https://evil.example/l.png"], "full": {"u": "//evil.example"}}]}],
                         "examples": [{"title": "k", "thumb": "shots/k.png", "full": 7}]}], "views": []}
        u.own_media(mx, t, "m.json")
        ok("own_media · an example image that is a list, an object, a number or an address is dropped, a member's too; a path beside the page is kept (audit 19)",
           mx["nodes"][0]["members"][0]["examples"] == [{"title": "m"}, {"title": "l"}] and mx["nodes"][0]["examples"] == [{"title": "k", "thumb": "shots/k.png"}],
           json.dumps(mx))
        # audit 19, the security review: a removed model whose folder is now a symbolic link out of the checkout was drawn from
        # that folder, so its intake logo read an SVG file outside the checkout into the page
        g = t / "g19s"; far = t / "g19s-outside"; (g / "docs").mkdir(parents=True); far.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        lm = two | {"views": [two["views"][0] | {"intake": [{"to": two["views"][0]["nodeIds"][0], "label": "in", "logo": "secret.svg"}]}] + two["views"][1:]}
        (g / "docs" / "m.json").write_text(json.dumps(lm)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (far / "secret.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><!-- SECRET-19 --></svg>')
        sh("rm", "-q", "-r", "docs"); (g / "docs").symlink_to(far, target_is_directory=True)
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        lg = [x.get("logo", "") for f in (g / "out").glob("*.html") for v in u.page_data(f)[0].get("views", []) for x in v.get("intake") or []]
        leak = [x for x in lg if x.startswith("data:") and b"SECRET-19" in __import__("base64").b64decode(x.split(",", 1)[1])]
        ok("diff --base · a removed model whose folder is now a symbolic link out of the checkout reads no file from there (audit 19)",
           r.returncode == 0 and len(lg) == 1 and not leak, (r.returncode, lg, r.stderr[-300:]))
        # audit 20, the security review: a model file that is itself a symbolic link to a file outside the checkout was read, so
        # its labels went into the comment, an SVG beside its target into the page, and the temp copy was written out there
        g = t / "g20s"; far = t / "g20s-outside"; (g / "docs").mkdir(parents=True); far.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        (g / "docs" / "a.json").write_text(json.dumps(two)); (g / "docs" / "b.json").write_text(json.dumps(two)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (far / "private.json").write_text(json.dumps(lm | {"nodes": [two["nodes"][0] | {"label": "PRIVATE-20"}, two["nodes"][1]]}))
        (far / "secret.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><!-- SECRET-20 --></svg>')
        (g / "docs" / "a.json").unlink(); (g / "docs" / "a.json").symlink_to(far / "private.json")
        (g / "docs" / "b.json").write_text(json.dumps(two | {"nodes": [two["nodes"][0] | {"label": "A2"}, two["nodes"][1]]}))
        sh("add", "-A"); sh("commit", "-qm", "pr")
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD~1', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        md = (g / "out" / "summary.md").read_text() if (g / "out" / "summary.md").is_file() else ""
        pages = "".join(f.read_text() for f in (g / "out").glob("*.html"))
        ok("diff --base · a model file that is a symbolic link out of the checkout is not read: said, its labels and logos stay out, nothing written there; the rest are diffed (audit 20)",
           r.returncode == 0 and "**`docs/a.json`**: cannot be read: it is a symbolic link" in md and "PRIVATE-20" not in md + pages and "SECRET-20" not in pages
           and "U0VDUkVULTIw" not in pages and sorted(f.name for f in far.iterdir()) == ["private.json", "secret.svg"] and "renames A to A2" in md, (r.stderr[-300:], md))
        # audit 20, the security review of the fix above: a model committed as a dangling symbolic link (its target outside the
        # checkout, not there yet) read as deleted, and the deleted model's copy was written through the link, out of the checkout
        g = t / "g20l"; far = t / "g20l-outside"; (g / "docs").mkdir(parents=True); far.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        (g / "docs" / "a.json").write_text(json.dumps(two)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / "docs" / "a.json").unlink(); (g / "docs" / "a.json").symlink_to(far / "planted.json"); sh("add", "-A"); sh("commit", "-qm", "pr")
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD~1', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        md = (g / "out" / "summary.md").read_text() if (g / "out" / "summary.md").is_file() else ""
        ok("diff --base · a model file that is a dangling symbolic link out of the checkout is not read nor written through (audit 20)",
           r.returncode == 0 and not (far / "planted.json").exists() and list(far.iterdir()) == [] and "**`docs/a.json`**: cannot be read: it is a symbolic link" in md,
           (r.returncode, list(far.iterdir()), md, r.stderr[-300:]))
        # audit 20: one file nested too deep for Python's parser ended diff --base in a RecursionError, with no summary for the rest;
        # render, drift and the MCP server read it the same way
        g = t / "g20d"; (g / "docs").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        (g / "docs" / "a.json").write_text(json.dumps(two)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / "docs" / "a.json").write_text(json.dumps(two | {"nodes": [two["nodes"][0] | {"label": "A2"}, two["nodes"][1]]}))
        (g / "docs" / "deep.json").write_text("[" * 100000 + "]" * 100000)
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        md = (g / "out" / "summary.md").read_text() if (g / "out" / "summary.md").is_file() else ""
        b = plain("render", str(g / "docs" / "deep.json"), "--out", str(t / "deep.html"), "--no-check")
        ok("diff --base and render · a file nested too deep is said in one line, and the other models are still diffed (audit 20)",
           r.returncode == 0 and "**`docs/deep.json`**: cannot be read: it nests too deep to read" in md and "renames A to A2" in md
           and b.returncode == 1 and b.stderr.strip().endswith("deep.json nests too deep to read") and "Traceback" not in r.stderr + b.stderr, (r.stderr[-300:], md, b.stderr[-300:]))
        # audit 20: upstream filled __VISUAL_TITLE__ after the model was in the page, so a card holding it took the title, and a
        # backslash in the title left the data block no JSON
        for title in ("Ops", "Ops \\ on-call"):
            (t / "vt20.json").write_text(json.dumps(two | {"title": title, "nodes": [two["nodes"][0] | {"label": "__VISUAL_TITLE__"}, two["nodes"][1]]}))
            b = plain("render", str(t / "vt20.json"), "--out", str(t / "vt20.html"), "--no-check")
            d = u.page_data(t / "vt20.html")[0] if b.returncode == 0 else {}
            ok(f"render · model text holding __VISUAL_TITLE__ stays data, the title {title!r} only in <title> (audit 20)",
               b.returncode == 0 and d["nodes"][0]["label"] == "__VISUAL_TITLE__" and d["title"] == title
               and f"<title>{title}</title>" in (t / "vt20.html").read_text(), (b.stderr[-300:], d.get("nodes")))
        # audit 20: a story id that is not a string rendered, then MCP's refit hashed it and answered an internal error
        (t / "sid20.json").write_text(json.dumps(two | {"stories": [{"id": ["tour"], "steps": [{"view": "main"}]}]}))
        b = plain("render", str(t / "sid20.json"), "--out", str(t / "sid20.html"), "--no-check")
        ok("render · a story id that is not a string is refused in one line naming it (audit 20)",
           b.returncode == 1 and b.stderr.strip().endswith("sid20.json: stories[0].id is not a string") and not (t / "sid20.html").exists(), b.stderr[-300:])
        # audit 21: a trace view named as a card turned that card, on every other view, into a way into the trace (a card opens
        # the view of its id)
        b = plain("trace", fixture_m, rides, "--view", "pricing", "--match", str(ROOT / "tests" / "fixtures" / "traces" / "match.json"), "--out", str(t / "tr21.json"))
        c = plain("trace", fixture_m, rides, "--view", "pricing-trace", "--match", str(ROOT / "tests" / "fixtures" / "traces" / "match.json"), "--out", str(t / "tr21b.json"))
        ok("trace · a --view that is a card's id is refused in one line, nothing written; another id is written (audit 21)",
           b.returncode == 1 and "--view 'pricing' is a card's id" in b.stderr and not (t / "tr21.json").exists() and c.returncode == 0, (b.stderr[-300:], c.stderr[-300:]))
        # audit 21: two models whose stems differ only in case shared one page and stills folder on a disk that ignores case
        g = t / "g21c"; (g / "docs").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        lab = lambda x: json.dumps(two | {"nodes": [two["nodes"][0] | {"label": x}, two["nodes"][1]]})
        (g / "docs" / "Map.json").write_text(lab("old-one")); (g / "Docs-map.json").write_text(lab("old-two")); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / "docs" / "Map.json").write_text(lab("NEW-ONE")); (g / "Docs-map.json").write_text(lab("NEW-TWO"))
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        outs = {x["file"]: x.get("out") for x in json.loads(r.stdout or "[]")}
        seen = {f: (Path(o).read_text() if o and Path(o).is_file() else "") for f, o in outs.items()}
        ok("diff --base · two models whose stems differ only in case get pages whose names differ in more than case, each its own model's (audit 21)",
           len({str(o).casefold() for o in outs.values()}) == 2 and "NEW-ONE" in seen.get("docs/Map.json", "") and "NEW-TWO" not in seen.get("docs/Map.json", "")
           and "NEW-TWO" in seen.get("Docs-map.json", "") and "NEW-ONE" not in seen.get("Docs-map.json", ""), (outs, r.stderr[-300:]))
        # audit 24: a model only moved (git mv) was said as every card removed from its old path and every card added at its new
        g = t / "g24m"; (g / "docs").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        nocr = lambda *x: subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                                          "sys.argv = ['umlimator.py', 'diff', *sys.argv[2:]]; u.main()", str(ROOT), *x], cwd=g, capture_output=True, text=True)
        (g / "map.json").write_text(lab("old-one")); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        sh("mv", "map.json", "docs/map.json"); sh("commit", "-qm", "moved")
        r = nocr("--base", "HEAD~1", "--out", "out")
        md = (g / "out" / "summary.md").read_text(encoding="utf-8") if (g / "out" / "summary.md").is_file() else ""
        ok("diff --base · a model only moved is no change: no entry, no page (audit 24)",
           r.returncode == 0 and json.loads(r.stdout) == [] and "No map model changed." in md and not list((g / "out").glob("*.html")), (r.stdout, r.stderr[-300:], md))
        sh("mv", "docs/map.json", "docs/sh`op.json"); (g / "docs" / "sh`op.json").write_text(lab("NEW-ONE"))
        r = nocr("--base", "HEAD", "--out", "out2")
        got = json.loads(r.stdout or "[]")
        md = (g / "out2" / "summary.md").read_text(encoding="utf-8") if (g / "out2" / "summary.md").is_file() else ""
        ok("diff --base · a model moved and edited is one entry, its edit only, naming where it moved from (audit 24)",
           [(x["file"], x.get("movedFrom")) for x in got] == [("docs/sh`op.json", "docs/map.json")] and len(got[0]["summary"]) == 1 and "NEW-ONE" in got[0]["summary"][0]
           and "**`docs/sh'op.json` (moved from `docs/map.json`)**" in md and "removes" not in md, (got, md, r.stderr[-300:]))
        # audit 21: --out in a folder that cannot be written, or under a path that is a file, ended in a traceback
        (t / "afile").write_text("x")
        ro = t / "ro21"; ro.mkdir(); ro.chmod(0o500)
        runs = [plain("render", str(t / "vt20.json"), "--out", str(t / "afile" / "page.html"), "--no-check"),
                plain("import", str(ROOT / "tests" / "import" / "kubernetes.json"), "--out", str(t / "afile" / "x.json")),
                plain("trace", fixture_m, rides, "--view", "t21", "--match", str(ROOT / "tests" / "fixtures" / "traces" / "match.json"), "--out", str(t / "afile" / "t.json")),
                plain("stills", str(t / "vt20.html"), "--out", str(t / "afile" / "st")),
                subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", str(t / "afile" / "d")], capture_output=True, text=True, cwd=g)]
        if os.geteuid() != 0:  # root writes anywhere
            runs.append(plain("import", str(ROOT / "tests" / "import" / "kubernetes.json"), "--out", str(ro / "x.json")))
        ro.chmod(0o700)
        ok("render, import, trace, stills, diff --base · an --out that cannot be written is said in one line, never a traceback (audit 21)",
           all(x.returncode == 1 and "Traceback" not in x.stderr and re.search(r"cannot (write|make the folder) .*\((a folder on its path is a file|Permission denied)\)", x.stderr) for x in runs),
           [x.stderr[-200:] for x in runs])

    if part("audit 25 diff"):
        nocr = lambda g, *x: subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                                             "sys.argv = ['umlimator.py', 'diff', *sys.argv[2:]]; u.main()", str(ROOT), *x], cwd=g, capture_output=True, text=True)
        lab = lambda x: json.dumps(two | {"nodes": [two["nodes"][0] | {"label": x}, two["nodes"][1]]})
        # audit 25: a model in a dot folder got a page and stills folder whose names start with a dot, which the Action's
        # artifact (upload-artifact, hidden files left out) dropped
        g = t / "g25d"; (g / ".architecture").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        (g / ".architecture" / "map.json").write_text(lab("old-one")); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / ".architecture" / "map.json").write_text(lab("NEW-ONE"))
        r = nocr(g, "--base", "HEAD", "--out", "out")
        got = json.loads(r.stdout or "[]")
        names = sorted(x.name for x in (g / "out").iterdir()) if (g / "out").is_dir() else []
        action = (ROOT / "action.yml").read_text(encoding="utf-8")  # the upload step, up to the next step
        up = re.search(r"^\s+include-hidden-files: true\b", action.partition("uses: actions/upload-artifact@")[2].partition("- id:")[0], re.M)
        ok("diff --base · a model in a dot folder gets a page whose name starts with no dot, and the Action's artifact takes hidden names too (audit 25)",
           [x["file"] for x in got] == [".architecture/map.json"] and names and not any(n.startswith(".") for n in names)
           and "NEW-ONE" in (g / "out" / "%2Earchitecture-map.html").read_text(encoding="utf-8") and up, (names, got, r.stderr[-300:]))
        # audit 25: a model moved with a plain mv, not yet added, was said as every card removed and every card added; and the
        # user's index is never written to find the move
        g = t / "g25m"; (g / "docs").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        (g / "map.json").write_text(lab("old-one")); (g / "keep.json").write_text(lab("keep")); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / "map.json").rename(g / "docs" / "m*[1] :x.json")  # a name that, read as a pathspec, would match or mean something else
        status = sh("status", "--porcelain", "-z", "--", ".", ":!out*").stdout
        r = nocr(g, "--base", "HEAD", "--out", "out")
        md = (g / "out" / "summary.md").read_text(encoding="utf-8") if (g / "out" / "summary.md").is_file() else ""
        ok("diff --base · a model moved with a plain mv, not added, is no change: no entry, no page; the index is as it was (audit 25)",
           r.returncode == 0 and json.loads(r.stdout or "null") == [] and "No map model changed." in md and not list((g / "out").glob("*.html"))
           and sh("status", "--porcelain", "-z", "--", ".", ":!out*").stdout == status, (r.stdout, r.stderr[-300:], md))
        (g / "docs" / "m*[1] :x.json").write_text(lab("NEW-ONE")); (g / "new.json").write_text(lab("brand new"))
        r = nocr(g, "--base", "HEAD", "--out", "out2")
        got = json.loads(r.stdout or "[]")
        ok("diff --base · a model moved with a plain mv and edited is one entry naming where it moved from; a new model is still new (audit 25)",
           [(x["file"], x.get("movedFrom")) for x in got] == [("docs/m*[1] :x.json", "map.json"), ("new.json", None)] and len(got[0]["summary"]) == 1
           and "NEW-ONE" in got[0]["summary"][0] and all("removes" not in y for x in got for y in x["summary"]) and sh("status", "--porcelain", "-z", "--", ".", ":!out*").stdout != status, (got, r.stderr[-300:]))

    if part("diff Action 2.6"):
        # the diff Action's step as CI runs it (C10, 2.6): a pull request's merge commit against its first parent, the pathspec
        # examples/*.json passed to git as written (set -f), on one object model and one package model
        a = t / "action"; (a / "examples").mkdir(parents=True)
        agit = lambda *x: subprocess.run(["git", "-C", str(a), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *x], capture_output=True, text=True, check=True)
        agit("init", "-q")
        for f in ("order-objects", "bookshop-packages"):
            (a / "examples" / f"{f}.json").write_text((ROOT / "examples" / f"{f}.json").read_text(encoding="utf-8"), encoding="utf-8")
        agit("add", "examples"); agit("commit", "-q", "-m", "base")
        obj = json.loads((a / "examples" / "order-objects.json").read_text()); o = next(n for n in obj["nodes"] if n["id"] == "order-1042"); o["label"] = "order1043"; o["members"][0]["props"]["value"] = "paid"
        (a / "examples" / "order-objects.json").write_text(json.dumps(obj, indent=1))
        pkg = json.loads((a / "examples" / "bookshop-packages.json").read_text()); next(n for n in pkg["nodes"] if n["id"] == "book")["parent"] = "sales"
        (a / "examples" / "bookshop-packages.json").write_text(json.dumps(pkg, indent=1))
        agit("commit", "-q", "-am", "the pull request")
        r = cli("diff", "--base", "HEAD^1", "--out", str(t / "action-out"), "--models", "examples/*.json", cwd=a) or []
        by = {x["file"]: x for x in r}
        md = (t / "action-out" / "summary.md").read_text(encoding="utf-8") if (t / "action-out" / "summary.md").is_file() else ""
        ok("diff --base, as the Action runs it · an object model: what changed in words, its view, a page and a still",
           by.get("examples/order-objects.json", {}).get("summary") == ["renames order1042 to order1043", "changes status of order1043 (props)"] and by["examples/order-objects.json"]["views"] == ["snapshot"]
           and (t / "action-out" / "examples-order-objects.html").is_file() and all(Path(s).is_file() for s in by["examples/order-objects.json"].get("stills", [None])), r)
        ok("diff --base, as the Action runs it · a package model: a re-own reads moves … into …, with its view, a page and a still",
           by.get("examples/bookshop-packages.json", {}).get("summary") == ["moves Book into sales"] and by["examples/bookshop-packages.json"]["views"] == ["packages"]
           and (t / "action-out" / "examples-bookshop-packages.html").is_file() and all(Path(s).is_file() for s in by["examples/bookshop-packages.json"].get("stills", [None])), r)
        ok("diff --base, as the Action runs it · the summary the Action posts names both files and what changed",
           md.startswith("<!-- umlimator-diff -->") and "**`examples/order-objects.json`**: snapshot" in md and "- renames order1042 to order1043" in md
           and "**`examples/bookshop-packages.json`**: packages" in md and "- moves Book into sales" in md and md.count("```mermaid") == 2, md[:800])

    if part("diff Action stage 4"):
        # C10 for stage 4 (S16, as 2.6 did): the Action's step on one model of each of the four types, each changed in a pull request
        b = t / "action4"; (b / "examples").mkdir(parents=True)
        bgit = lambda *x: subprocess.run(["git", "-C", str(b), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *x], capture_output=True, text=True, check=True)
        bgit("init", "-q")
        FOUR = {"shopping-use-cases": ("track", "label", "Track a parcel", "shopping", "renames Track an order to Track a parcel"),
                "fulfil-activity": ("told", "parent", "lane-warehouse", "fulfil", "moves told into Warehouse"),
                "order-states": ("picking", "label", "Picking the books", "order-life", "renames Picking to Picking the books"),
                "buy-book-overview": ("ref-receipt", "label", "Email a receipt", "buy-book", "renames Email the receipt to Email a receipt")}
        for f in FOUR:
            (b / "examples" / f"{f}.json").write_text((ROOT / "examples" / f"{f}.json").read_text(encoding="utf-8"), encoding="utf-8")
        bgit("add", "examples"); bgit("commit", "-q", "-m", "base")
        for f, (nid, k, v, _, _) in FOUR.items():
            m = json.loads((b / "examples" / f"{f}.json").read_text()); next(n for n in m["nodes"] if n["id"] == nid)[k] = v
            (b / "examples" / f"{f}.json").write_text(json.dumps(m, indent=1))
        bgit("commit", "-q", "-am", "the pull request")
        r = cli("diff", "--base", "HEAD^1", "--out", str(t / "action4-out"), "--models", "examples/*.json", cwd=b) or []
        by = {x["file"]: x for x in r}
        md = (t / "action4-out" / "summary.md").read_text(encoding="utf-8") if (t / "action4-out" / "summary.md").is_file() else ""
        for f, (_, _, _, view, said) in FOUR.items():
            x = by.get(f"examples/{f}.json", {})
            ok(f"diff --base, as the Action runs it · {f}: what changed in words, its view, a page and a still",
               x.get("summary") == [said] and x.get("views") == [view] and (t / "action4-out" / f"examples-{f}.html").is_file() and all(Path(s).is_file() for s in x.get("stills", [None]))
               and f"**`examples/{f}.json`**: {view}" in md and f"- {said}" in md, x)

    if part("diff Action stage 5"):
        # C10 for stage 5 (S18, 5.8): the Action's step on one model of each of the three types, each changed in a pull request
        b = t / "action5"; (b / "examples").mkdir(parents=True)
        bgit = lambda *x: subprocess.run(["git", "-C", str(b), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *x], capture_output=True, text=True, check=True)
        bgit("init", "-q")
        THREE = {"bookshop-components": ("order-worker", "label", "Order processor", "components", "renames Order worker to Order processor"),
                 "bookshop-deployment": ("database", "label", "Primary database", "production", "renames Database to Primary database"),
                 "order-service-structure": ("order-events", "label", "orderFlow", "internals", "renames orderEvents to orderFlow")}
        for f in THREE:
            (b / "examples" / f"{f}.json").write_text((ROOT / "examples" / f"{f}.json").read_text(encoding="utf-8"), encoding="utf-8")
        bgit("add", "examples"); bgit("commit", "-q", "-m", "base")
        for f, (nid, k, v, _, _) in THREE.items():
            m = json.loads((b / "examples" / f"{f}.json").read_text()); next(n for n in m["nodes"] if n["id"] == nid)[k] = v
            (b / "examples" / f"{f}.json").write_text(json.dumps(m, indent=1))
        bgit("commit", "-q", "-am", "the pull request")
        r = cli("diff", "--base", "HEAD^1", "--out", str(t / "action5-out"), "--models", "examples/*.json", cwd=b) or []
        by = {x["file"]: x for x in r}
        md = (t / "action5-out" / "summary.md").read_text(encoding="utf-8") if (t / "action5-out" / "summary.md").is_file() else ""
        for f, (_, _, _, view, said) in THREE.items():
            x = by.get(f"examples/{f}.json", {})
            ok(f"diff --base, as the Action runs it · {f}: what changed in words, its view, a page and a still",
               x.get("summary") == [said] and x.get("views") == [view] and (t / "action5-out" / f"examples-{f}.html").is_file() and all(Path(s).is_file() for s in x.get("stills", [None]))
               and f"**`examples/{f}.json`**: {view}" in md and f"- {said}" in md, x)

    if part("diff Action stage 6"):
        # C10 for stage 6 (6.6): the Action's step on a profile and a timing model, each changed in a pull request
        b = t / "action6"; (b / "examples").mkdir(parents=True)
        bgit = lambda *x: subprocess.run(["git", "-C", str(b), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *x], capture_output=True, text=True, check=True)
        bgit("init", "-q")
        TWO = {"bookshop-profile": ("conventions", "label", "ShopConventions", "profile", "renames BookshopConventions to ShopConventions"),
               "bookshop-timing": ("lifeline-payments", "label", "provider", "one-charge", "renames payments to provider")}
        for f in TWO:
            (b / "examples" / f"{f}.json").write_text((ROOT / "examples" / f"{f}.json").read_text(encoding="utf-8"), encoding="utf-8")
        bgit("add", "examples"); bgit("commit", "-q", "-m", "base")
        for f, (nid, k, v, _, _) in TWO.items():
            m = json.loads((b / "examples" / f"{f}.json").read_text()); next(n for n in m["nodes"] if n["id"] == nid)[k] = v
            (b / "examples" / f"{f}.json").write_text(json.dumps(m, indent=1))
        bgit("commit", "-q", "-am", "the pull request")
        r = cli("diff", "--base", "HEAD^1", "--out", str(t / "action6-out"), "--models", "examples/*.json", cwd=b) or []
        by = {x["file"]: x for x in r}
        md = (t / "action6-out" / "summary.md").read_text(encoding="utf-8") if (t / "action6-out" / "summary.md").is_file() else ""
        for f, (_, _, _, view, said) in TWO.items():
            x = by.get(f"examples/{f}.json", {})
            ok(f"diff --base, as the Action runs it · {f}: what changed in words, its view, a page and a still",
               x.get("summary") == [said] and x.get("views") == [view] and (t / "action6-out" / f"examples-{f}.html").is_file() and all(Path(s).is_file() for s in x.get("stills", [None]))
               and f"**`examples/{f}.json`**: {view}" in md and f"- {said}" in md, x)

    # C10's package (0.22.0): the Action's step on one model of each type left, each changed in a pull request; where order
    # means something (a class's members, a sequence's or a communication's messages, a component's ports) a reorder reads
    # "moves"
    def members(m, nid):
        n = next(x for x in m["nodes"] if x["id"] == nid); n["members"][:2] = n["members"][1::-1]
    def messages(m, first):
        E = m["views"][0]["edges"]  # a sequence view's own lines, or a communication view's message ids (they number them)
        i = next(k for k, e in enumerate(E) if (e.get("id") if isinstance(e, dict) else e) == first); E[i], E[i + 1] = E[i + 1], E[i]
    def rename(m, nid, label):
        next(x for x in m["nodes"] if x["id"] == nid)["label"] = label
    if part("diff Action package"):
        SIX = {"sales-classes": (lambda m: members(m, "customer"), "domain", "moves email after name in Customer"),
               "checkout-sequence": (lambda m: messages(m, "m3"), "checkout-sequence", "moves validate(order) after charge(total)"),
               "checkout-communication": (lambda m: messages(m, "cm3"), "checkout-communication", "moves validate(order) after charge(total)"),
               "bookshop-components": (lambda m: members(m, "shop-api"), "components", "moves orders after payments in Shop API"),
               "bookshop-deployment": (lambda m: rename(m, "browser", "Browser"), "production", "renames Web browser to Browser"),
               "order-service-structure": (lambda m: members(m, "order-service"), "internals", "moves api after payments in OrderService")}
        c = t / "action-c10"; (c / "examples").mkdir(parents=True)
        cgit = lambda *x: subprocess.run(["git", "-C", str(c), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *x], capture_output=True, text=True, check=True)
        cgit("init", "-q")
        for f in SIX:
            (c / "examples" / f"{f}.json").write_text((ROOT / "examples" / f"{f}.json").read_text(encoding="utf-8"), encoding="utf-8")
        cgit("add", "examples"); cgit("commit", "-q", "-m", "base")
        for f, (change, _, _) in SIX.items():
            m = json.loads((c / "examples" / f"{f}.json").read_text()); change(m)
            (c / "examples" / f"{f}.json").write_text(json.dumps(m, indent=1))
        cgit("commit", "-q", "-am", "the pull request")
        r = cli("diff", "--base", "HEAD^1", "--out", str(t / "action-c10-out"), "--models", "examples/*.json", cwd=c) or []
        by = {x["file"]: x for x in r}
        md = (t / "action-c10-out" / "summary.md").read_text(encoding="utf-8") if (t / "action-c10-out" / "summary.md").is_file() else ""
        for f, (_, view, said) in SIX.items():
            x = by.get(f"examples/{f}.json", {})
            ok(f"diff --base, as the Action runs it (C10) · {f}: what changed in words, its view, a page and a still",
               x.get("summary") == [said] and view in (x.get("views") or []) and (t / "action-c10-out" / f"examples-{f}.html").is_file() and all(Path(s).is_file() for s in x.get("stills", [None]))
               and f"- {said}" in md, x)

    if part("diff Action milestone 2"):
        # C10 for milestone 2 (M2.14): the Action's step on one model of each of the five types, each changed in a pull request
        FIVE = {"bookshop-schema": (lambda m: rename(m, "er-customer", "client"), "er-schema", "renames customer to client"),
                "returns-flowchart": (lambda m: rename(m, "inspect", "Check the book"), "returns", "renames Inspect the book to Check the book"),
                "bookshop-data-flow": (lambda m: rename(m, "dfd-courier", "Carrier"), "dfd-level-1", "renames Courier to Carrier"),
                "order-information-flow": (lambda m: rename(m, "email-service", "Mailer"), "order-flows", "renames Email service to Mailer"),
                "bookshop-c4": (lambda m: rename(m, "c4-staff", "Staff"), "c4-context", "renames Shop staff to Staff"),
                # 4a.7: milestone 4a's three examples (C10, decision 22), with no icon pack: CI never has one (S18)
                "bookshop-opening-plan": (lambda m: rename(m, "mm-checkout", "Payment"), "mm-plan", "renames Checkout to Payment"),
                "bookshop-gcp": (lambda m: rename(m, "gcp-api", "Store API"), "gcp-on-gcp", "renames Shop API to Store API"),
                "bookshop-azure": (lambda m: rename(m, "az-db", "Orders database"), "az-on-azure", "renames Database to Orders database"),
                # 4b.5: the BPMN example
                "bookshop-order-to-shipment": (lambda m: rename(m, "bp-take-payment", "Charge the card"), "order-to-shipment", "renames Take payment to Charge the card")}
        d = t / "action-m2"; (d / "examples").mkdir(parents=True)
        dgit = lambda *x: subprocess.run(["git", "-C", str(d), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *x], capture_output=True, text=True, check=True)
        dgit("init", "-q")
        for f in FIVE:
            (d / "examples" / f"{f}.json").write_text((ROOT / "examples" / f"{f}.json").read_text(encoding="utf-8"), encoding="utf-8")
        dgit("add", "examples"); dgit("commit", "-q", "-m", "base")
        for f, (change, _, _) in FIVE.items():
            m = json.loads((d / "examples" / f"{f}.json").read_text()); change(m)
            (d / "examples" / f"{f}.json").write_text(json.dumps(m, indent=1))
        dgit("commit", "-q", "-am", "the pull request")
        r = cli("diff", "--base", "HEAD^1", "--out", str(t / "action-m2-out"), "--models", "examples/*.json", cwd=d) or []
        by = {x["file"]: x for x in r}
        md = (t / "action-m2-out" / "summary.md").read_text(encoding="utf-8") if (t / "action-m2-out" / "summary.md").is_file() else ""
        for f, (_, view, said) in FIVE.items():
            x = by.get(f"examples/{f}.json", {})
            ok(f"diff --base, as the Action runs it (C10, M2.14, 4a.7, 4b.5) · {f}: what changed in words, its view, a page and a still",
               x.get("summary") == [said] and view in (x.get("views") or []) and (t / "action-m2-out" / f"examples-{f}.html").is_file() and all(Path(s).is_file() for s in x.get("stills", [None]))
               and f"- {said}" in md, x)

    if part("diff Action milestone 3"):
        # C10 for milestone 3 (M3.7): the Action's step on SysML's four e-bike models, each changed in a pull request
        SYSML = {"ebike-requirements": (lambda m: rename(m, "capacity", "Pack capacity"), "requirements", "renames Battery capacity to Pack capacity"),
                 "ebike-blocks": (lambda m: rename(m, "delivery-vehicle", "HireVehicle"), "blocks", "renames DeliveryVehicle to HireVehicle"),
                 "ebike-structure": (lambda m: rename(m, "ebike", "Bike"), "inside-ebike", "renames CargoBike to Bike"),
                 "ebike-range": (lambda m: rename(m, "ebike", "Bike"), "range-analysis", "renames CargoBike to Bike")}
        d = t / "action-m3"; (d / "examples").mkdir(parents=True)
        dgit = lambda *x: subprocess.run(["git", "-C", str(d), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *x], capture_output=True, text=True, check=True)
        dgit("init", "-q")
        for f in SYSML:
            (d / "examples" / f"{f}.json").write_text((ROOT / "examples" / f"{f}.json").read_text(encoding="utf-8"), encoding="utf-8")
        dgit("add", "examples"); dgit("commit", "-q", "-m", "base")
        for f, (change, _, _) in SYSML.items():
            m = json.loads((d / "examples" / f"{f}.json").read_text()); change(m)
            (d / "examples" / f"{f}.json").write_text(json.dumps(m, indent=1))
        dgit("commit", "-q", "-am", "the pull request")
        r = cli("diff", "--base", "HEAD^1", "--out", str(t / "action-m3-out"), "--models", "examples/*.json", cwd=d) or []
        by = {x["file"]: x for x in r}
        md = (t / "action-m3-out" / "summary.md").read_text(encoding="utf-8") if (t / "action-m3-out" / "summary.md").is_file() else ""
        for f, (_, view, said) in SYSML.items():
            x = by.get(f"examples/{f}.json", {})
            ok(f"diff --base, as the Action runs it (C10, M3.7) · {f}: what changed in words, its view, a page and a still",
               x.get("summary") == [said] and view in (x.get("views") or []) and (t / "action-m3-out" / f"examples-{f}.html").is_file() and all(Path(s).is_file() for s in x.get("stills", [None]))
               and f"- {said}" in md, x)
        # audit 73: a pull request that deletes a typed model draws it as it was, removed, in its typed views: it lost its
        # schemaVersion, so blocks were drawn as map cards and a sequence's interaction use failed ("an unknown end").
        # Fixtures: a block definition model and a sequence with an interaction use
        fx = lambda f: (ROOT / "tests" / "fixtures" / f"{f}.json").read_text(encoding="utf-8")
        (d / "typed").mkdir(exist_ok=True); (d / "typed" / "blocks.json").write_text(fx("sysml-block-definition"), encoding="utf-8")
        dgit("add", "typed"); dgit("commit", "-q", "-m", "a block model")
        dgit("rm", "-q", "typed/blocks.json")
        (d / "typed").mkdir(exist_ok=True); (d / "typed" / "sequence.json").write_text(fx("mcp-sequence"), encoding="utf-8")
        dgit("add", "typed"); dgit("commit", "-q", "-m", "a typed model added, another deleted")
        dgit("rm", "-q", "typed/sequence.json"); dgit("commit", "-q", "-m", "and deleted again")
        # (--no-stable: the page then holds no model but the diff's, whose schemaVersion is checked)
        # at the last commit: blocks deleted since HEAD~2, sequence since HEAD^1; at HEAD^1, sequence added
        for at, base, f, view in (("HEAD", "HEAD~2", "blocks", "ebike-blocks"), ("HEAD", "HEAD^1", "sequence", "checkout"),
                                  ("HEAD^1", "HEAD^1", "sequence", "checkout")):
            if at != "HEAD":
                dgit("checkout", "-q", at)
            out = t / f"action-m3-gone-{f}-{at[-1]}"
            x = {y["file"]: y for y in cli("diff", "--base", base, "--out", str(out), "--models", "typed/*.json", "--no-stable", cwd=d) or []}.get(f"typed/{f}.json", {})
            page = out / f"typed-{f}.html"
            body = page.read_text(encoding="utf-8") if page.is_file() else ""
            ok(f"diff --base · a typed model {'added' if at != 'HEAD' else 'deleted'} ({f}) is drawn in its typed views, with a page and stills",
               "error" not in x and view in (x.get("views") or []) and bool(x.get("stills")) and all(Path(s).is_file() for s in x["stills"])
               and '"schemaVersion":2' in body.replace(" ", ""), x)

    # map-repo's CLI (C10): the skill writes maps only, and renders a typed model it is given, every type on main. Its
    # launcher runs a release from its cache; this checkout stands in for one (UMLIMATOR_REF, an empty UMLIMATOR_SHA)
    (t / "skill-cache").mkdir()
    (t / "skill-cache" / "local").symlink_to(ROOT, target_is_directory=True)
    skill_env = {**os.environ, "UMLIMATOR_CLI_CACHE": str(t / "skill-cache"), "UMLIMATOR_REF": "local", "UMLIMATOR_SHA": ""}
    TYPED = [ROOT / "examples" / f"{n}.json" for n in ("sales-classes", "order-objects", "bookshop-packages", "checkout-sequence", "checkout-communication",
                                                       "shopping-use-cases", "fulfil-activity", "order-states", "buy-book-overview",
                                                       "bookshop-components", "bookshop-deployment", "order-service-structure",
                                                       "bookshop-profile", "bookshop-timing",
                                                       "bookshop-schema", "returns-flowchart", "bookshop-data-flow", "order-information-flow", "bookshop-c4",
                                                       "ebike-requirements", "ebike-blocks", "ebike-structure", "ebike-range",
                                                       "bookshop-opening-plan", "bookshop-gcp", "bookshop-azure",
                                                       "bookshop-order-to-shipment")]
    for path in TYPED:
        if not part(f"map-repo {path.stem}"):
            continue
        p = subprocess.run([sys.executable, str(ROOT / "plugins" / "umlimator" / "skills" / "map-repo" / "scripts" / "cli.py"), "render", str(path),
                            "--out", str(t / f"skill-{path.stem}.html")], capture_output=True, text=True, env=skill_env)
        try:
            r = json.loads(p.stdout)
        except ValueError:
            r = None
        # the pinned crossings of examples 9 and 10, as render's own check above (stage 5's three are clean since decision 22)
        said = {"fulfil-activity": ["cross"] * 2, "order-states": ["cross"] * 2, "bookshop-c4": ["cross"] * 8, "bookshop-data-flow": ["cross"] * 2,
                "bookshop-gcp": ["cross"], "bookshop-azure": ["cross"] * 2, "bookshop-order-to-shipment": ["cross"] * 5}.get(path.stem, [])
        ok(f"map-repo's cli.py · renders a typed model it is given ({path.stem}): the page, and its check" + (f" (at most {len(said)} crossings, stated)" if said else " clean"),
           p.returncode == 0 and r is not None and not r.get("errors") and all(q.endswith(" cross") for q in r.get("problems") or []) and len(r.get("problems") or []) <= len(said)
           and (t / f"skill-{path.stem}.html").is_file(), (p.returncode, p.stdout[-400:], p.stderr[-400:]))

    if part("map-repo pin"):
        # map-repo's pin (C10, audit 23): it ran v0.31.0 for eleven releases, so the pages it wrote embedded any local file an
        # intake logo named (risks.md S1; own_logos, audit 18) and fetched the addresses an example or avatar names (own_media,
        # audit 19), and no release has those guards yet. The pinned commit, fetched as the skill fetches it, renders a hostile
        # model without them; and its version is the newest release up to package.json's (a release PR, whose own tag comes at
        # its merge, keeps the one before; once tagged, the pin moves). Needs the network, as the skill's first use does
        launcher = (ROOT / "plugins" / "umlimator" / "skills" / "map-repo" / "scripts" / "cli.py").read_text(encoding="utf-8")
        ref, sha = re.search(r'REF, SHA = "([^"]+)", "([0-9a-f]{40})"', launcher).groups()
        ver = lambda p: tuple(map(int, json.loads(Path(p).read_text())["version"].split(".")))
        ls = subprocess.run(["git", "ls-remote", "--tags", "https://github.com/zintaen/umlimator.git", "v*"], capture_output=True, text=True, timeout=60)
        if ls.returncode:
            print("skip map-repo's pin: the release tags could not be listed (no network)", ls.stderr[-300:])
        else:
            home = t / "skill-pinned"
            (home / "repo" / "docs").mkdir(parents=True)
            (home / "repo" / "secret.txt").write_text("SECRET-TOKEN-abc123\n")
            (home / "repo" / "docs" / "map.json").write_text(json.dumps({"title": "T", "nodes": [{"id": "a", "label": "A", "examples": [{"title": "x", "thumb": "https://tracker.example/t.png"}]}], "edges": [],
                "authors": {"someone": {"avatar": "https://tracker.example/a.png"}},
                "views": [{"id": "root", "title": "Root", "nodeIds": ["a"], "intake": [{"label": "In", "to": "a", "logo": "../secret.txt"}, {"label": "Abs", "to": "a", "logo": str(home / "repo" / "secret.txt")}]}]}))
            env = {k: v for k, v in os.environ.items() if k not in ("UMLIMATOR_REF", "UMLIMATOR_SHA")}
            p = subprocess.run([sys.executable, str(ROOT / "plugins" / "umlimator" / "skills" / "map-repo" / "scripts" / "cli.py"), "render", "docs/map.json", "--out", "map.html", "--no-check"],
                               capture_output=True, text=True, cwd=home / "repo", env={**env, "UMLIMATOR_CLI_CACHE": str(home / "cache")}, timeout=600)
            page = (home / "repo" / "map.html").read_text(encoding="utf-8") if (home / "repo" / "map.html").is_file() else ""
            blobs = [base64.b64decode(b + "=" * (-len(b) % 4)) for b in re.findall(r"base64,([A-Za-z0-9+/=]+)", page)]
            ok(f"map-repo's cli.py · its pinned commit ({ref}) leaves a logo outside the model's folder, and an example's or avatar's address, out of the page (risks.md S1, S2; audit 23)",
               p.returncode == 0 and page and "SECRET-TOKEN" not in page and not any(b"SECRET-TOKEN" in b for b in blobs) and "tracker.example" not in page
               and "outside the model's folder" in p.stderr, (p.returncode, p.stderr[-800:]))
            released = [tuple(map(int, q)) for q in re.findall(r"refs/tags/v(\d+)\.(\d+)\.(\d+)$", ls.stdout, re.M)]
            newest, pinned = max(v for v in released if v <= ver(ROOT / "package.json")), (home / "cache" / ref / "package.json")
            ok(f"map-repo's cli.py · its pinned commit is version {'.'.join(map(str, newest))}, the newest release up to package.json's (audit 23)",
               pinned.is_file() and ver(pinned) == newest and ref.startswith(".".join(map(str, newest))), (ref, pinned.is_file() and ver(pinned), newest))

    # pdf (#93): the integration fixture as a document for a review; its words are text. A cover with the contents; each view from a
    # page of its own, under its path, with its legend and tables of its cards, lines and boxes; the rules as a table. The
    # words are compared without spaces: a PDF's text keeps none where a line wraps or between two runs of text, and where
    # a line wraps depends on the fonts a system has
    flat = lambda s: re.sub(r"\s", "", s)
    read = lambda f: [flat(p) for p in pdf_text((t / f).read_bytes())] if (t / f).is_file() else []
    if part("pdf integration"):
        cli("render", str(ROOT / "tests" / "fixtures" / "integration.json"), "--out", str(t / "integration.html"), "--no-check")
        r = cli("pdf", str(t / "integration.html"), "--out", str(t / "integration.pdf")) or {}
        pages = read("integration.pdf")
        ok("pdf · every page ends in the title and page N of M, as many pages as it says",
           pages and r.get("pages") == len(pages) and all(p.endswith(flat(f"Moped share, an example page {i} of {len(pages)}")) for i, p in enumerate(pages, 1)), [r, [p[-40:] for p in pages]])
        V = {v["id"]: v for v in fixture["views"]}
        path = lambda v: (path(V[v["parent"]]) + " › " if v.get("parent") else "") + v["title"]
        cards = lambda n: f"{n} card" + ("" if n == 1 else "s")  # the e-moped's internal block and parametric views (step 3) list 1
        at = {v["id"]: next((i for i, p in enumerate(pages, 1) if p.startswith(flat(f"{path(v)} {cards(len(v['nodeIds']))}"))), None) for v in fixture["views"]}
        at["rules"] = next((i for i, p in enumerate(pages, 1) if p.startswith("Rules")), None)
        # the cover and its contents: the pages before the first view's (two since step 3 of the one-model plan; 52 views listed since step 4)
        cover = "".join(pages[:min([x for x in at.values() if x] or [2]) - 1])
        ok("pdf · the cover: the title, the date, the model's file, a summary line, and the contents, each view with the page its header starts",
           # 52 views since step 4 of the one-model plan (49, 381 cards and 398 lines in step 3; 8, 45 cards and 67 lines before): dock-feed,
           # demand and help add 18 cards and 25 lines; step 4's review adds the fleet's f10 and takes the C4 worker's two lines
           # to the database out (423 lines to 422); audit 49 draws the two provided realizations on the components view (424)
           re.match(r"Mopedshare,anexample\d{4}-\d\d-\d\d·tests/fixtures/integration\.json52views·399cards·424lines·2rulesContents", cover) and None not in at.values()
           and all(flat(f"{v['title']}{v.get('caption', '')}{at[v['id']]}") in cover for v in fixture["views"]) and f"Rules{at['rules']}Mopedshare" in cover, [cover[:500], at])
        seen = lambda a, b=None: "".join(pages[a - 1:b and b - 1]) if a else ""  # the pages from page a to the one before b
        ok("pdf · a view's page: its legend, then tables of its cards (name, sub-line, kind, what it is), lines (from → to, label, technology) and boxes",
           "Legend" in seen(at["system"], at["system"] and at["system"] + 1) and all(flat(s) in seen(at["system"], at["trips"]) for s in [
               "CardKindWhat it is", "Payment providercards and walletsExternalTakes card and wallet payments.", "From → toLabelTechnology",
               "Rider app → Trip servicestarts, ends ridesREST", "BoxHolds", "RidesAccounts, Trip service, Pricing and Trips database"])
           and flat("#From → toLabelTechnology1Rider app → Trip APIPOST /rides/{id}/end200 ms") in seen(at["ride-end"]), seen(at["system"], at["trips"])[:600])
        ok("pdf · the rules, as a table: each rule, the views it applies in, holds or broken, and what breaks it", flat(
           "RuleApplies inStateLines that break itApps never call a database directlyevery view printedholdsnoneOnly the ride services touch the trips storeWhat runsholdsnone") in pages[-1], pages[-1:])
        r = cli("pdf", str(t / "integration.html"), "--out", str(t / "two.pdf"), "--views", "system,f*", "--theme", "dark") or {}
        two = read("two.pdf")
        heads = {m.group(1) for p in two[1:-1] if (m := re.match(r"(.*?)(?:\(continued\))?\d+cards?", p))}
        ok("pdf --views · only the views named (a trailing * a prefix), then the rules", r.get("pages") == len(two) and "2views·" in two[0]
           and heads == {flat("Moped share › What runs"), flat("Moped share › What runs › Fleet service")} and two[-1].startswith("Rules"), [r, [p[:40] for p in two]])
        dark = fills((t / "two.pdf").read_bytes()) if two else []
        ok("pdf --theme dark · its pages are dark to the edge", dark and max(dark[0]) < .15, dark[:3])
    # schema version 2 (1.8): typed models go through the upstream engine's check (a line may end on a member, F3), the
    # page bakes no layout into a typed view (F4), and render, check, stills and pdf work on them
    # 3.8: a sequence model's interaction use sits among its messages in the view's `edges` with no ends, and the copy
    # upstream checks leaves it out (F3: it was "an unknown end")
    for name, path in (("sales-classes", ROOT / "examples" / "sales-classes.json"), ("order-objects", ROOT / "examples" / "order-objects.json"),
                       ("bookshop-packages", ROOT / "examples" / "bookshop-packages.json"), ("checkout-sequence", ROOT / "examples" / "checkout-sequence.json"),
                       ("checkout-communication", ROOT / "examples" / "checkout-communication.json"),
                       # 4.10: the use case, activity, state machine and interaction overview examples; 5.8: the component example
                       # (its case points at the moved file) and the deployment and composite structure examples
                       *((n, ROOT / "examples" / f"{n}.json") for n in ("shopping-use-cases", "fulfil-activity", "order-states", "buy-book-overview",
                                                                       "bookshop-components", "bookshop-deployment", "order-service-structure",
                                                                       # 6.6: the profile and timing examples
                                                                       "bookshop-profile", "bookshop-timing",
                                                                       # M2.14: milestone 2's five examples
                                                                       "bookshop-schema", "returns-flowchart", "bookshop-data-flow", "order-information-flow", "bookshop-c4",
                                                                       # M3.7: SysML's four e-bike examples
                                                                       "ebike-requirements", "ebike-blocks", "ebike-structure", "ebike-range",
                                                                       # 4a.7: milestone 4a's three examples, rendered here with no pack
                                                                       "bookshop-opening-plan", "bookshop-gcp", "bookshop-azure",
                                                                       # 4b.5: the BPMN example
                                                                       "bookshop-order-to-shipment"))):
        if not part(f"typed {name}"):
            continue
        src = json.loads(path.read_text())
        r = cli("render", str(path), "--out", str(t / f"{name}.html"))
        # 4.10: the crossings that turning port repair off leaves in examples 9 and 10 (notes/stage-4.md §17), pinned in their
        # types' tests and stated in their conformance notes; nothing else
        # at most these: text widths differ between machines (Linux CI counts fewer than a Mac), so the count is a ceiling
        # M2.14: the crossings repair and reroute off leave in the C4 and data flow examples (notes/milestone-2.md §11), as Chrome
        # counts them (tests/integration.test.mjs counts Node's in the integration fixture's views); stated in docs/diagrams/conformance/c4.md and dfd.md
        # 4a.7: the Google Cloud and Azure examples' one each, repair and reroute off (notes/milestone-4a.md §11), stated in
        # docs/diagrams/conformance/gcp.md and azure.md; the Azure example's two since audit 27 (a line no longer runs back through its own box)
        # 4b.5: the BPMN example's, repair and reroute off (notes/milestone-4b.md §14), stated in docs/diagrams/conformance/bpmn.md
        crossings = {"fulfil-activity": 2, "order-states": 2, "bookshop-c4": 8, "bookshop-data-flow": 2, "bookshop-gcp": 1, "bookshop-azure": 2, "bookshop-order-to-shipment": 5}.get(name, 0)
        ok(f"render · a typed model ({name}): the engine accepts lines that end on members, and the check is clean" + (f" but its {crossings} pinned crossings" if crossings else ""),
           r is not None and len(r.get("problems") or []) <= crossings and all(p.endswith(" cross") for p in r.get("problems") or []) and not r.get("errors"), r)
        page = (t / f"{name}.html").read_text(encoding="utf-8") if r else ""
        data = re.search(r'<script[^>]*id="visual-data"[^>]*>(.*?)</script>', page, re.S)
        views = json.loads(data.group(1))["views"] if data else []
        ok(f"render · {name}: no layout is baked into a typed view; one the model gives is kept",
           views and all(("layout" in v) == ("layout" in w) for v, w in zip(views, src["views"])), [(v["id"], "layout" in v) for v in views])
        c = cli("check", str(t / f"{name}.html"))
        ok(f"check · {name}: every view checked, nothing wrong" + (f" but its {crossings} pinned crossings" if crossings else ""), c is not None and c.get("checked")
           and len(c["problems"]) <= crossings and all(p.endswith(" cross") for p in c["problems"]) and not c["errors"], c)
        st = cli("stills", str(t / f"{name}.html"), "--out", str(t / f"stills-{name}"))
        ok(f"stills · {name}: a picture of every view", st is not None and len(list((t / f"stills-{name}").glob("*.png"))) == len(src["views"]), st)
        pd = cli("pdf", str(t / f"{name}.html"), "--out", str(t / f"{name}.pdf"))
        ok(f"pdf · {name}: written", pd is not None and (t / f"{name}.pdf").read_bytes()[:5] == b"%PDF-", pd)
    # R8: a class view's tables list each element by its drawn name (audit 1: payments::Payable, ada : Customer), its type and members, as the type prints them, and each line's kind
    if part.of("typed sales-classes"):
        txt = "".join(read("sales-classes.pdf"))
        ok("pdf · sales-classes: its tables list element types, members and line kinds, not the map's kinds",
           all(flat(s) in txt for s in ["CardKindMembers", "OrderClass- id: UUID", "+ add(book: Book, quantity: Integer)", "MoneyData type+ amount: Decimal",
                                        "From → toLabelKind", "Customer → OrderplacesAssociation", "payments::card::CardPayment → payments::PaymentGeneralization", "Order → payments::PayableInterface realization"])
           and "Script" not in txt and "calls" not in txt, txt[:800])
    # 2.6: the object diagram's tables list each instance with its slots, the package diagram's each element's kind and each line's
    if part.of("typed order-objects"):
        txt = "".join(read("order-objects.pdf"))
        ok("pdf · order-objects: its tables list each instance's kind and its slots as feature = value, and each link",
           all(flat(s) in txt for s in ["CardKindMembers", "order1042 : OrderInstance specificationstatus = placedtotal = 34.00 EUR", "card : CardPaymentInstance specificationamount = 34.00 EURlast4 = 4242",
                                        "From → toLabelKind", "ada : Customer → order1042 : OrderplacesLink", "order1042 : Order → card : CardPaymentLink"]) and "Script" not in txt and "calls" not in txt, txt[:800])
    if part.of("typed bookshop-packages"):
        txt = "".join(read("bookshop-packages.pdf"))
        ok("pdf · bookshop-packages: its tables list each element's kind (package, class, interface, enumeration, data type) and each line's",
           all(flat(s) in txt for s in ["CardKindMembers", "sharedPackageMoneyData type", "OrderStatusEnumeration", "PayableInterface", "wholesalePackageOrderClass",
                                        "catalog → sharedPackage import", "wholesale → salesPackage merge", "sales → paymentsDependency"]) and "Script" not in txt and "calls" not in txt, txt[:800])
    # 3.8: a sequence's and a communication's tables give each lifeline's kind and each message's, connectors too (R8)
    if part.of("typed checkout-sequence"):
        txt = "".join(read("checkout-sequence.pdf"))
        ok("pdf · checkout-sequence: its tables list each lifeline and each message between two lifelines, by kind",
           all(flat(s) in txt for s in ["CardKindMembers", "api : ShopApiLifeline", "From → toLabelKind", "shopper : Shopper → storefront : Storefrontcheckout()Message", "payments : PaymentProvider → api : ShopApipaidMessage"])
           and "Script" not in txt and "calls" not in txt, txt[:800])
    if part.of("typed checkout-communication"):
        txt = "".join(read("checkout-communication.pdf"))
        ok("pdf · checkout-communication: its tables list each lifeline, each connector and each message, by kind",
           all(flat(s) in txt for s in ["api : ShopApiLifeline", "api : ShopApi → payments : PaymentProviderConnector", "api : ShopApi → payments : PaymentProvidercharge(total)Message", "1.1.2.1: paid"])
           and "Script" not in txt and "calls" not in txt, txt[:800])
    # 4.10: the four stage 4 types' tables (notes/stage-4.md §15): a use case's extension points, an activity node's kind and
    # its partition, a state's internal transitions and a composite's regions, an overview node's kind; each line's kind
    if part.of("typed shopping-use-cases"):
        txt = "".join(read("shopping-use-cases.pdf"))
        ok("pdf · shopping-use-cases: its tables list each actor, subject and use case by kind, a use case's extension points, each line's kind",
           all(flat(s) in txt for s in ["Elements", "CardKindMembers", "ShopperActor", "Online bookshopSubject", "Check outUse casepaymentextras",
                                        "From → toLabelKind", "Shopper → Browse the catalogAssociation", "Check out → Pay for the orderInclude", "Redeem a voucher → Check outExtend",
                                        "Member → ShopperGeneralization"]), txt[:800])
    if part.of("typed fulfil-activity"):
        txt = "".join(read("fulfil-activity.pdf"))
        ok("pdf · fulfil-activity: its tables list each node's kind and its partition (rows), each partition, each flow's kind",
           all(flat(s) in txt for s in ["Order workerPartition", "All books in stock?Decisionin Warehouse", "Stock levelsData storein Warehouse", "Take paymentCall behaviour actionin Order worker",
                                        "Flow finalFlow finalin Email service", "Initial nodeInitial node", "Control flow", "Object flow"]), txt[:800])
    if part.of("typed order-states"):
        txt = "".join(read("order-states.pdf"))
        ok("pdf · order-states: its tables list each element's kind (a pseudostate's), a state's entry, do and exit and internal transitions, a composite's regions, each transition",
           # the state type's `word` and `rows` (notes/stage-4.md §15, decision 18): a pseudostate by its kind, a state's activities
           all(flat(s) in txt for s in ["PlacedStateentry / reserve the books", "address changed / update the deliveryaddress", "FulfillingComposite stateregion Parcelregion Payment", "Initial pseudostateInitial pseudostate", "ChoiceChoice", "Final stateFinal state",
                                        "Initial pseudostate → PlacedTransition", "Capturing payment → CancelledTransition"]), txt[:800])
    if part.of("typed buy-book-overview"):
        txt = "".join(read("buy-book-overview.pdf"))
        ok("pdf · buy-book-overview: its tables list each node's kind and each flow, then each sequence view it opens",
           all(flat(s) in txt for s in ["Find a bookInteraction use", "Queue the orderInteraction", "Payment accepted?Decision node", "Fork nodeFork node", "Payment accepted? → Fork nodeControl flow",
                                        "storefront : Storefront → api : ShopApifindBooks(title)Message"]), txt[:800])
    # 5.8: the three stage 5 types' tables (notes/stage-5.md §11): a component's ports with what they provide, an interface's
    # kind, what an artifact manifests; a target's kind and what is deployed on it; the subject's parts with their
    # aggregation, a collaboration use's collaboration and bindings. A connector is a Lines row, once (audit 17), naming its kind
    # and ports (audit 18)
    if part.of("typed bookshop-components"):
        txt = "".join(read("bookshop-components.pdf"))
        ok("pdf · bookshop-components: its tables list each component's ports and what they provide, each interface and artifact by kind, each line between elements, a connector once",
           all(flat(s) in txt for s in ["Elements", "Shop APIComponentorders, provides Orderspayments", "OrdersInterface", "shop-api.jarArtifactmanifests Shop API",
                                        "From → toLabelKind", "Storefront → OrdersUsage", "shop-api.jar → Shop APIManifestation",
                                        "Shop API → CheckoutDelegation from orders of Shop API to orders of CheckoutConnector", "Shop API → Payment providerAssembly from payments of Shop API to charges of Payment providerConnector"])
           and txt.count(flat("Delegation from")) == 2, txt[:800])  # each delegation once, in its Lines row, with its kind and ports (audit 18)
    if part.of("typed bookshop-deployment"):
        txt = "".join(read("bookshop-deployment.pdf"))
        ok("pdf · bookshop-deployment: its tables list each target's kind and what is deployed on it (by nesting or a line), each artifact's manifestation, each path",
           all(flat(s) in txt for s in ["Shopper's deviceDevice", "Java 21 runtimeExecution environmentshop-api.jarorder-worker.jarshop-api.yaml", "Edge proxyNoderoutes.conf, by «deploy»",
                                        "shop-api.yamlDeployment specification", "order-worker.jarArtifactmanifests Order worker",
                                        "Edge proxy → Application serverHTTPCommunication path", "routes.conf → Edge proxyDeployment"]), txt[:800])
    # audit 15: the cover counts the lines each view's Lines table lists (it said 0 for the composite structure's 8, 9 for the sequence's 10)
    if part.of("typed checkout-sequence"):
        ok("pdf · a typed model's cover counts the lines its views' tables list", all(re.search(rf"1view·\d+cards·{n}lines", (read(f"{name}.pdf") or [""])[0])
           for name, n in (("order-service-structure", 8), ("checkout-sequence", 10))), [(read(f"{name}.pdf") or [""])[0][:120] for name in ("order-service-structure", "checkout-sequence")])
    if part.of("typed order-service-structure"):
        txt = "".join(read("order-service-structure.pdf"))
        ok("pdf · order-service-structure: its tables list the subject's ports and parts, each part shared or composite, the collaboration use's collaboration and bindings, the collaboration's roles, a connector once",
           all(flat(s) in txt for s in ["OrderServiceClassport apiport payments", "checkout : CheckoutFlow [1], composite", "listeners : OrderListener [0..*], shared",
                                        "orderEvents : PublishSubscribeCollaboration usePublishSubscribepublisher ← checkoutsubscriber ← listeners",
                                        "PublishSubscribeCollaborationpublisher : EventSource [1]subscriber : EventListener [0..*]"]) and "Connector from" not in txt, txt[:800])
    # 6.6: the two stage 6 types' tables (notes/stage-6.md §9): a profile's stereotypes and metaclasses and the packages it is
    # applied to, a metaclass's extensions, a stereotype's extension, generals and tags, an element's stereotypes with their
    # tags (a required one marked), a member's; a lifeline's changes in time order, the messages it sends and the
    # constraints on its changes
    if part.of("typed bookshop-profile"):
        txt = "".join(read("bookshop-profile.pdf"))
        ok("pdf · bookshop-profile: its tables list the profile's stereotypes and metaclasses and where it is applied, each metaclass's extensions, each stereotype's extension and tags, Order's stereotypes with their tags and placedAt's, each line's kind",
           all(flat(s) in txt for s in ["BookshopConventionsProfilemetaclass Classmetaclass Property«entity»«aggregateRoot»«owned»«column»applied to sales", "ClassMetaclassextended by «entity»extended by «owned»",
                                        "ownedStereotypeextends Class {required}team: String [0..1]", "aggregateRootStereotypea kind of «entity»boundedContext: String",
                                        "OrderClass«entity» table = orders«owned» required team = checkout- placedAt: Instant [0..1]: «column» name = placed_at, indexed = true",
                                        "From → toLabelKind", "entity → ClassExtension", "sales → BookshopConventionsProfile application"]), txt[:800])
    # M2.14: milestone 2's tables (notes/milestone-2.md §9): an entity's columns as rows and a relationship's ends; a flowchart
    # node's symbol; a process's number and the level it opens; what an information flow conveys, and an item's flows; a C4
    # element's type and description, an external one so marked, a relationship's technology
    PDF2 = {"bookshop-schema": ["customerTableidbigintPKemailvarchar(255)UKreferred_bybigintFKcustomer.idNULL", "order_lineTableorder_idbigintPKFKorder.id",
                                "customer→orderplaces:1to0..*,non-identifyingRelationship", "order→order_linecontains:1to1..*,identifyingRelationship"],
            "returns-flowchart": ["Fitforresale?Decision", "StockrecordsDatabase", "AConnector", "Fitforresale?→RejectionletternoFlow"],
            "bookshop-data-flow": ["TakeorderProcessnumber1openslevel1Takeorder", "BooksDatastorenumberD1", "Customer→TakeorderbasketDataflow", "Bookshop,level1›1Takeorder"],
            "order-information-flow": ["OrderInformationitemShopper→StorefrontStorefront→ShopAPI", "Shopper→StorefrontOrder,CarddetailsInformationflow", "«flow»Order,Carddetails"],
            "bookshop-c4": ["PaymentproviderSoftwaresystemTakescardpaymentsandmakesrefunds.external", "Bookshop→PaymentproviderTakescardpaymentswith[HTTPS]Relationship",
                            "ShopAPI[Container:Python,FastAPI]"],
            # 4a.7: milestone 4a's (notes/milestone-4a.md §5.7, §7.1, DoD 7): a topic's word, depth and parent; a product's or a
            # service's word, full name, icon id and group, each a glyph here (no pack: S18)
            "bookshop-opening-plan": ["CheckoutTopicDepth2UnderWebsite", "OpeningthebookshopTopicDepth0Theroot"],
            "bookshop-gcp": ["ShopAPIProductCloudRuniconCloud-Runineurope-west1[Region]", "europe-west1[Region]", "Shoppers→LoadbalancerHTTPSPath"],
            "bookshop-azure": ["DatabaseServiceSQLDatabaseiconSQL-Databaseinsnet-data[Subnet]", "Connector"],
            # 4b.5: BPMN's (notes/milestone-4b.md §11, DoD 7): each element's word and its rows (its lane, the activity a boundary
            # event is on, its documentation); each flow's ends, name and kind
            "bookshop-order-to-shipment": ["TakepaymentServicetaskinSales", "Noanswerin2minutesTimerboundaryeventonTakepayment", "BookshopPool",
                                           "CancelorderServicetaskinSalesNothingtorefund:nopaymentwastaken.", "Takepayment→PaymentproviderChargerequestMessageflow",
                                           "Paid?→ParallelgatewayyesSequenceflow"]}
    for n, want in PDF2.items():
        if not part.of(f"typed {n}"):
            continue
        txt = "".join(read(f"{n}.pdf"))
        ok(f"pdf · {n}: its tables list what milestone 2's type says of each element and line (§9)", all(w in txt for w in want), [w for w in want if w not in txt] or txt[:800])
    # M3.7: SysML's tables (notes/milestone-3.md §13): a requirement's id, text and derived relations, each relationship by its
    # keyword; a block's compartments, an interface block's flow properties, a constraint block's expression and parameters, a
    # value type's unit; the subject's members; each connector with the item it carries, each binding by its ends
    PDF3 = {"ebike-requirements": ["DeliveryrangeRequirementid:EB-1.2text:Afullchargeshallgiveatleast60kmofassistedridingwithafull40kgpayload.containedinCargobikespecificationderivesBatterycapacity",
                                   "BatterycapacityRequirementid:BAT-1", "Battery→Batterycapacity«satisfy»Satisfy", "Ladenrangerideonthetestcircuit→Deliveryrange«verify»Verify"],
            "ebike-blocks": ["ChargeInterfaceInterfaceblockflowproperties:indc:DCPowerflowproperties:outstateOfCharge:Percent",
                             "RangeEquationConstraintblockconstraints:{range=energy/consumption}parameters:range:Distance", "EnergyValuetypequantity:unit=Wh",
                             "CargoBike→DeliveryVehicleGeneralization", "CargoBoxBlockvalues:maxPayload:Massports:parcelLock",
                             "LadenConsumptionConstraintblockconstraints:{laden=empty+0.1*payload}parameters:laden:EnergyPerDistance", "MassValuetypequantity:unit=kg"],
            "ebike-structure": ["CargoBikeBlockbattery:Battery[1]", "refdock:Dock[0..1]", "DCPower,batterytocontrollerConnector",  # a connector: a Lines row (audit 17)
                                "cargoBox:CargoBox[1]", "UnlockCode,controllertocargoBoxConnector"],
            "ebike-range": ["empty:RangeEquation", "emptyRangetorangeofemptyBindingconnector", "usableofusabletoenergyofladenBindingconnector",  # a binding: a Lines row only (audit 18)
                            "load:LadenConsumption", "payloadtopayloadofloadBindingconnector", "consumptionofemptytoemptyofloadBindingconnector", "ladenofloadtoconsumptionofladenBindingconnector"]}
    for n, want in PDF3.items():
        if not part.of(f"typed {n}"):
            continue
        txt = "".join(read(f"{n}.pdf"))
        ok(f"pdf · {n}: its tables list what SysML's type says of each element and line (§13)", all(w in txt for w in want) and "Bindingfrom" not in txt, [w for w in want if w not in txt] or txt[:800])
    if part("import mindmap"):
        # 4a.7: import on the mindmap example (notes/milestone-4a.md §8.4): the module's writer gives its Mermaid, and
        # umlimator.py import reads it back to the same topics under the same parents, in the same order, on the same sides
        ex = json.loads((ROOT / "examples" / "bookshop-opening-plan.json").read_text(encoding="utf-8"))
        w = subprocess.run(["node", "--input-type=module", "-e", "import { writeMermaidMindmap } from " + json.dumps((ROOT / "src" / "readers" / "mermaid-mindmap.js").as_uri())
                            + "; let s = ''; for await (const c of process.stdin) s += c; process.stdout.write(writeMermaidMindmap(JSON.parse(s)));"],
                           input=json.dumps(ex), capture_output=True, text=True)
        (t / "plan.mmd").write_text(w.stdout, encoding="utf-8")
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "import", str(t / "plan.mmd"), "--out", str(t / "plan.json")], capture_output=True, text=True)
        back = json.loads((t / "plan.json").read_text(encoding="utf-8")) if r.returncode == 0 else {"nodes": [], "views": [{}]}
        tree = lambda m: [(n["id"], n["label"], n.get("parent")) for n in m["nodes"]]
        ok("import · bookshop-opening-plan: its Mermaid mindmap, read back to the same topics, parents, order and sides",
           w.returncode == 0 and "\nmindmap\n" in w.stdout and tree(back) == tree(ex) and back["views"][0].get("nodeIds") == ex["views"][0]["nodeIds"]
           and back["views"][0].get("present") == ex["views"][0]["present"], (w.stderr[-300:], r.stderr[-300:], tree(back)[:4]))
    if part.of("typed bookshop-timing"):
        txt = "".join(read("bookshop-timing.pdf"))
        ok("pdf · bookshop-timing: its tables list each lifeline's changes in time order, the messages it sends and the constraints on its changes, each message's kind",
           all(flat(s) in txt for s in ["worker : OrderWorkerLifeline0 ms: Idle100 ms: Waiting for payment760 ms: Recording payment900 ms: Idlecharge(total) to payments at 100 ms → 140 ms",
                                        "Duration constraint {<= 800 ms} on worker from 100 ms to 760 msTime constraint {<= 1000 ms} on worker at 900 ms", "payments : PaymentProviderLifeline0 ms: Idle140 ms: Authorising",
                                        "paid to worker at 720 ms → 760 ms", "worker : OrderWorker → payments : PaymentProvidercharge(total)Message"]), txt[:800])
    if part("pdf odd models"):
        # an element with no type is drawn as a class, and its row says so
        bare = json.loads((ROOT / "examples" / "sales-classes.json").read_text()); next(n for n in bare["nodes"] if n["id"] == "order").pop("type")
        (t / "bare.json").write_text(json.dumps(bare))
        bt = "".join(read("bare.pdf")) if cli("render", str(t / "bare.json"), "--out", str(t / "bare.html")) and cli("pdf", str(t / "bare.html"), "--out", str(t / "bare.pdf")) else ""
        ok("pdf · an element with no type: its Kind is Class, as the picture draws it", flat("OrderClass- id: UUID") in bt, bt[:800])
        # upstream's check still catches what validate() calls wrong: a version-1 model's own `members` are not ends, and a
        # member that shares a node's id is an id used twice (from the review of #162)
        for name, m in [("v1-members", {"nodes": [{"id": "a", "members": [{"id": "a.p"}]}, {"id": "b"}], "edges": [{"from": "a.p", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}),
                        ("v2-twice", {"schemaVersion": 2, "nodes": [{"id": "a", "type": "uml.Class"}, {"id": "b", "type": "uml.Class", "members": [{"id": "a", "type": "uml.Property"}]}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}),
                        # 3.8: only a sequence view's interaction use may have no ends; a map's or a class view's line still may not
                        *((f"v2-no-ends-{k}", {"schemaVersion": 2, "nodes": [{"id": "a", "type": "uml.Class"}, {"id": "b", "type": "uml.Class"}], "views": [{"id": "v", "nodeIds": ["a", "b"], "edges": [{"id": "zz", "type": k}]}]})
                          for k in ("calls", "uml.Association"))]:
            (t / f"{name}.json").write_text(json.dumps(m))
            r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(t / f"{name}.json"), "--out", str(t / f"{name}.html"), "--no-check"], capture_output=True, text=True)
            ok(f"render · {name}: refused, as validate() refuses it", r.returncode != 0 and ("unknown end" in r.stderr + r.stdout or "duplicate" in (r.stderr + r.stdout).lower()), (r.returncode, (r.stderr + r.stdout)[-300:]))
        # card shapes (0.15.0; one style since 0.21.0): the shapes example prints its shapes, and its legend keys them
        cli("render", str(ROOT / "examples" / "shapes.json"), "--out", str(t / "shapes.html"), "--no-check")
        shp = read("shapes.pdf") if cli("pdf", str(t / "shapes.html"), "--out", str(t / "shapes.pdf")) else []
        ok("pdf · the shapes example: its legend keys the shapes it draws (a person, a browser app, a phone, a package)",
           shp and all(flat(k) in "".join(shp) for k in ("Personsomeone who uses it", "Browser appruns in a web browser", "Mobile appruns on a phone", "Packagea module or a folder of code")), [p[:200] for p in shp[1:2]])
        # a view of forty cards: its tables go on over the pages after its picture, under their heading and header row again,
        # never a row cut; and a model with no rules has no rules section
        (t / "long.json").write_text(json.dumps({"title": "Forty parts", "views": [{"id": "all", "title": "All parts", "nodeIds": [f"p{i}" for i in range(40)]}],
            "nodes": [{"id": f"p{i}", "label": f"Part {i}", "kind": "backend", "sublabel": f"tech {i}", "what": f"Part {i} of forty."} for i in range(40)],
            "edges": [{"from": f"p{i}", "to": f"p{i + 1}", "label": f"hands {i} on", "sublabel": "HTTPS"} for i in range(39)]}))
        cli("render", str(t / "long.json"), "--out", str(t / "long.html"), "--no-check")
        long = read("long.pdf") if cli("pdf", str(t / "long.html"), "--out", str(t / "long.pdf")) else []
        went = re.findall(r"(Cards40|Lines39)\(continued\)(.{0,25})", "".join(long))
        rows = [flat(f"Part {i}tech {i}Service / APIPart {i} of forty.") for i in range(40)] + [flat(f"Part {i} → Part {i + 1}hands {i} onHTTPS") for i in range(39)]
        ok("pdf · a long table goes on over the next pages, its heading and header row again, and never cuts a row",
           len(long) > 2 and all(p.startswith("Allparts(continued)") for p in long[2:]) and went
           and all(h.startswith("CardKindWhatitis" if k == "Cards40" else "From→toLabelTechnology") for k, h in went)
           and all(sum(s in p for p in long) == 1 for s in rows), [len(long), went, [s for s in rows if sum(s in p for p in long) != 1][:3], [p[:80] for p in long]])
        ok("pdf · a model with no rules has no rules section", long and "Rules" not in "".join(long) and "rule" not in long[0], long[:1])
        # a view that is not numbered, whose lines have steps (0.15.0): its table of lines gives each its step as written, in step
        # order (numbers by value, text by its leading number then the rest: 2 < 2a < 10), the lines with none last
        (t / "steps.json").write_text(json.dumps({"nodes": [{"id": "a", "label": "Shop"}, {"id": "b", "label": "API"}, {"id": "c", "label": "Bank"}],
            "edges": [{"from": "a", "to": "c", "label": "asks"}, {"from": "b", "to": "c", "label": "settles", "step": 10}, {"from": "a", "to": "b", "label": "buys", "step": 2},
                      {"from": "b", "to": "c", "label": "charges", "step": "2a"}],
            "views": [{"id": "v", "title": "Steps", "nodeIds": ["a", "b", "c"], "keepPairs": True}]}))
        cli("render", str(t / "steps.json"), "--out", str(t / "steps.html"), "--no-check")
        stepped = "".join(read("steps.pdf")) if cli("pdf", str(t / "steps.html"), "--out", str(t / "steps.pdf")) else ""
        ok("pdf · a view whose lines have steps lists each line's step in its table of lines, in step order",
           flat("#From → toLabelTechnology2Shop → APIbuys2aAPI → Bankcharges10API → BanksettlesShop → Bankasks") in stepped, stepped[-300:])
        # a rule broken in one view: judged in the views a PDF prints, as it says
        (t / "rules2.json").write_text(json.dumps({"nodes": [{"id": "app", "label": "App", "kind": "frontend"}, {"id": "api", "label": "API", "kind": "backend"},
                                                             {"id": "db", "label": "Store", "kind": "database"}],
                                                   "edges": [{"from": "app", "to": "api", "label": "asks"}, {"from": "api", "to": "db", "label": "writes"}],
                                                   "views": [{"id": "clean", "nodeIds": ["app", "api", "db"]},
                                                             {"id": "direct", "nodeIds": ["app", "db"], "edges": [{"from": "app", "to": "db", "label": "reads"}]}],
                                                   "rules": [{"id": "apps-no-db", "title": "Apps never call a database directly", "from": {"kind": "frontend"}, "to": {"kind": "database"}}]}))
        cli("render", str(t / "rules2.json"), "--out", str(t / "rules2.html"), "--no-check")
        printed = lambda f, *a: "".join(read(f)) if cli("pdf", str(t / "rules2.html"), "--out", str(t / f), *a) else ""
        every, clean = printed("every.pdf"), printed("clean.pdf", "--views", "clean")
        ok("pdf · each rule is judged in the views it prints, as it says: broken with the view that breaks it, holding without it",
           flat("Apps never call a database directlyevery view printedbrokendirect: App→Store") in every and flat("Apps never call a database directlyevery view printedholdsnone") in clean
           and flat("Judged in the views printed here.") in clean, [every[-240:], clean[-240:]])

if part("four renders at once"):
    # four renders of one model at once (#105): each writes its own copy of the model, and every page records the model itself
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        (t / "integration.json").write_text((ROOT / "tests" / "fixtures" / "integration.json").read_text(encoding="utf-8"), encoding="utf-8")
        runs = [subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "render", "integration.json", "--out", f"p{i}.html", "--no-check"],
                                 cwd=t, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True) for i in range(4)]
        ends = [(p.wait(), p.stderr.read()[-300:]) for p in runs]
        ok("render · four renders of one model at once all finish", all(code == 0 for code, _ in ends), ends)
        ok("render · and leave no copy of the model next to it", not [p.name for p in t.iterdir() if p.name.startswith(".")],
           [p.name for p in t.iterdir()])
        pages = [re.sub(r'"generated": "[^"]*"', "", (t / f"p{i}.html").read_text(encoding="utf-8")) for i in range(4) if (t / f"p{i}.html").is_file()]
        ok("render · each page records the model itself as its source, and the four pages are the same",
           len(pages) == 4 and '"source": "integration.json"' in pages[0] and len(set(pages)) == 1,
           re.findall(r'"source": "[^"]*"', pages[0])[:1] if pages else "no pages")

if part("mcp"):
    # The MCP server (#91): JSON-RPC through its pipes, a call of each read tool on the integration fixture, and a page tool's command
    # on the served page's event stream
    mcp = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(ROOT / "tests" / "fixtures" / "integration.json"), "--port", "0"],
                           stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    stop = threading.Timer(300, mcp.kill); stop.daemon = True; stop.start()  # a server that stops answering fails here, not on CI's clock
    NEW = {"_meta": {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}}


    def rpc(method, params=None, n=[0]):
        n[0] += 1
        mcp.stdin.write(json.dumps({"jsonrpc": "2.0", "id": n[0], "method": method, "params": params or {}}) + "\n"); mcp.stdin.flush()
        r = json.loads(mcp.stdout.readline() or "{}")
        return r if r.get("id") == n[0] else {"error": f"no answer to {method}", "got": r}


    def tool(name, **args):  # its text, and whether it is an error
        r = rpc("tools/call", {"name": name, "arguments": args}).get("result", {})
        return "".join(c.get("text", "") for c in r.get("content", [])), r.get("isError")


    hello = rpc("initialize", {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "tests/cli.py", "version": "0"}}).get("result", {})
    url = re.search(r"http://127\.0\.0\.1:(\d+)/\?k=(\w+)", hello.get("instructions", ""))  # the page's address holds its key (audit cf1)
    home = f"/?k={url.group(2)}" if url else "/"
    ok("mcp · initialize answers with the client's version (2025-11-25), the tools and the page's URL",
       hello.get("protocolVersion") == "2025-11-25" and "tools" in hello.get("capabilities", {}) and url, hello)
    mcp.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")  # unanswered: rpc() checks the next line's id
    found = rpc("server/discover", NEW).get("result", {})
    ok("mcp · server/discover offers 2026-07-28, the current specification", found.get("supportedVersions", [None])[0] == "2026-07-28" and found.get("resultType") == "complete", found)
    listed = [t.get("name") for t in rpc("tools/list", NEW).get("result", {}).get("tools", [])]
    ok("mcp · tools/list", listed == ["list_views", "describe_view", "paths", "reach", "broken_rules", "validate", "diff", "story_from_flow", "story_from_diff", "show_view", "highlight", "tour", "play_story", "clear", "page_state",
                                  "add_card", "connect", "rename", "move_to_box", "remove", "set_field", "pin", "preview", "apply", "undo", "redo"], listed)
    ok("mcp · ping, and the standard errors: no such method, no such tool, a version it doesn't speak",
       "result" in rpc("ping") and rpc("nope").get("error", {}).get("code") == -32601 and rpc("tools/call", {"name": "nope"}).get("error", {}).get("code") == -32602
       and rpc("tools/list", {"_meta": {"io.modelcontextprotocol/protocolVersion": "1900-01-01"}}).get("error", {}).get("code") == -32022)

    said, err = tool("list_views")
    got = json.loads(said) if not err else {}
    ok("mcp · list_views: the views and the stories", [v["id"] for v in got.get("views", [])] == [v["id"] for v in fixture["views"]] and [s["id"] for s in got.get("stories", [])] == ["ride"], said)
    said, err = tool("describe_view", view="trips")
    ok("mcp · describe_view: the view in sentences, then its card ids", not err and said.startswith("Trip service: 12 cards") and "\nCard ids: rider-app (Rider app), " in said, said)
    said, err = tool("paths", view="trips", **{"from": "rider-app", "to": "payments"})
    got = json.loads(said) if not err else []
    ok("mcp · paths: the cards and lines from Rider app to Payment provider, as Refs", {r["id"] for r in got if r["type"] == "node"} == {"rider-app", "trip-api", "lifecycle", "fare", "payments"}
       and [r["ids"] for r in got if r["type"] == "edge"] == [["t1"], ["t4"], ["t5"], ["t11"]], said)
    said, err = tool("reach", view="trips", card="payments", backward=True, depth=2)
    ok("mcp · reach: what leads to Payment provider, two lines out", not err and [(r["id"], r["distance"]) for r in json.loads(said) if r["type"] == "node"] == [("payments", 0), ("fare", 1), ("lifecycle", 2)], said)
    whole = tool("reach", view="trips", card="payments", backward=True, depth=2.0)
    odd = [tool("reach", view="trips", card="payments", depth=x) for x in (2.5, 0.0, True, "2", float("inf"), float("nan"), -1e300)]
    ok("mcp · an integer argument written 2.0 is the integer its JSON Schema says it is; 2.5, 0.0, true, \"2\", Infinity, NaN and -1e300 stay refused (audit 37)",
       whole == (said, False) and all(e and "depth is not" in w for w, e in odd), (whole, odd))
    import umlimator_mcp
    ok("mcp · the page served while the model does not render declares its language, <html lang=\"en\"> (audit 37)", page_lang(umlimator_mcp.WAITING), umlimator_mcp.WAITING[:120])
    ok("mcp · broken_rules and validate: the integration fixture breaks none of its rules and has no problems", tool("broken_rules") == ("[]", False) and tool("validate") == ("[]", False))
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "other.json").write_text(json.dumps(edited(fixture)))
        said, err = tool("diff", other_model_path=str(Path(tmp) / "other.json"))
    ok("mcp · diff: what changed from another model file to this one", not err and json.loads(said) == {"summary": ["renames Accounts and sign-in to Accounts", "adds Feature flags",
       "removes Payments queue", "adds a line from Trip service to Payment provider (charges)", "moves Payment provider in the view What runs"], "views": ["system"]}, said)
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "v5.json").write_text(json.dumps({"nodes": [{"id": "a"}], "views": [{"id": 5, "nodeIds": ["a"]}]}))
        said, err = tool("diff", other_model_path=str(Path(tmp) / "v5.json"))
    ok("mcp · diff: another model render refuses is a tool error naming it (audit 11)", err and said.endswith("v5.json: views[0].id is not a string"), said)
    said, err = tool("diff", other_model_path=str(ROOT / "tests" / "fixtures" / "traces" / "ride-end.json"))
    ok("mcp · diff: a JSON object that is no map model (a trace) is a tool error, not everything added (audit 14)", err and said.endswith("no views: not a map model"), said)
    said, err = tool("describe_view", view="nope")
    ok("mcp · a call that names what the model lacks is a tool error that says what it has", err and said.startswith("no view 'nope'; the views: context, system"), said)
    wrong = [tool("describe_view", view=["trips"]), tool("tour", cards=[{"id": "trips"}]), tool("diff", other_model_path=5)]
    ok("mcp · an argument of another type than its inputSchema's is a tool error that names it", all(e for _, e in wrong) and "view is not" in wrong[0][0], wrong)
    # audit 47: a tour the page cannot ride (cards no line joins in turn, one card, none) said "Shown" and drew nothing
    rode = [tool("tour", cards=c, view="context") for c in (["riders", "mopedshare", "maps"], ["maps", "mopedshare", "riders"])]
    gaps = [tool("tour", cards=c, view="context") for c in (["riders", "maps"], ["riders"], [])]
    ok("mcp · tour: cards no line joins in turn, one card or none is a tool error naming the gap; a line either way rides (audit 47)",
       not any(e for _, e in rode) and all(e for _, e in gaps) and gaps[0][0].startswith("no line joins 'riders' and 'maps' on view 'context'")
       and "paths()" in gaps[0][0] and all("two cards or more" in s for s, _ in gaps[1:]), [rode, gaps])
    hostile = {"nodes": [{"id": i} for i in ("<img src=https://example.invalid/t.png>", "a'); fetch('//example.invalid", "x")],
               "edges": [{"from": "<img src=https://example.invalid/t.png>", "to": "a'); fetch('//example.invalid"}],
               "views": [{"id": "</script>", "nodeIds": ["<img src=https://example.invalid/t.png>", "a'); fetch('//example.invalid", "x"]}]}
    try:
        umlimator_mcp.rides(hostile, ["a'); fetch('//example.invalid", "<img src=https://example.invalid/t.png>"], "</script>"); joined = True
    except umlimator_mcp.Fail:
        joined = False
    try:
        umlimator_mcp.rides(hostile, ["<img src=https://example.invalid/t.png>", "x"], "</script>"); apart = None
    except umlimator_mcp.Fail as e:
        apart = str(e)
    ok("mcp · tour: on a model of hostile ids, a line between two cards rides and a gap is named, as text (audit 47)",
       joined and apart == "no line joins '<img src=https://example.invalid/t.png>' and 'x' on view '</script>', so a tour cannot ride from one to the other; "
       "paths() gives a route of lines between two cards", apart)
    said, err = tool("reach", view="system", card="payments", direction="backward")
    ok("mcp · an argument its inputSchema does not name is a tool error that names it and the tool's own (audit 8)",
       err and said.startswith("reach: no argument direction; its arguments: view, card") and "backward" in said, said)

    said, err = tool("show_view", view="trips")
    ok("mcp · a page tool with no page connected says to open its URL", not err and said.startswith("No page is connected") and url and url.group(0) in said, said)
    web = lambda: http.client.HTTPConnection("127.0.0.1", int(url.group(1)), timeout=60)
    # audit cf1: the page, and with it the TOKEN, went to any local client that asked for /: only the address the tools
    # give, with its key, gets it; another process on the machine (another account's), with or without browser headers, does not
    keyless = {}
    for name, path in [("no key", "/"), ("an empty key", "/?k="), ("a wrong key", "/?k=" + url.group(2)[:-1] + ("0" if url.group(2)[-1] != "0" else "1")),
                       ("the key and another", f"/?k=x&k={url.group(2)}"), ("the key in another field", f"/?key={url.group(2)}"), ("the key as a path", "/" + url.group(2))]:
        for headers in ({}, {"Sec-Fetch-Site": "none", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"}):
            c = web(); c.request("GET", path, headers=headers); r = c.getresponse(); body = r.read().decode(errors="replace")
            keyless[name, bool(headers)] = (r.status, "TOKEN" in body or "umlimatorMap" in body or "Fare calculator" in body)
    c = web(); c.request("GET", home); r = c.getresponse(); served = r.read().decode()
    ok("mcp · the page is served only at the address with its key: without it, or with a wrong one, a local client gets 403 and no model or TOKEN (audit cf1)",
       all(v == (404 if name == "the key as a path" else 403, False) for (name, _), v in keyless.items()) and r.status == 200 and r.getheader("Referrer-Policy") == "no-referrer" and "TOKEN = '" in served, keyless)
    token = re.search(r"TOKEN = '([^']+)'", served).group(1)  # this run's, in the page it serves: its requests carry it (audit 24)
    c = web(); c.request("GET", f"/events?page=t1&token={token}"); stream = c.getresponse()  # a page, as the served script names itself
    sent = []


    def acks():  # each command on the event stream, answered as the page answers once it has shown it (tests/mcp.py drives a real one)
        line = b" "
        while line:
            line = stream.readline()
            if line.startswith(b"data:"):
                sent.append(json.loads(line[5:]))
                a = web(); a.request("POST", "/state", json.dumps({"page": "t1", "model": sent[-1]["model"], "ack": sent[-1]["id"], "state": {"view": sent[-1]["want"]["view"]}}),
                                     {"Content-Type": "application/json", "X-Umlimator-Token": token}); a.getresponse().read()


    threading.Thread(target=acks, daemon=True).start()
    time.sleep(0.5)
    ok("mcp · a page that connects gets what the assistant asked last", sent and sent[0]["want"]["view"] == "trips" and sent[0].get("model"), sent)
    said, err = tool("highlight", refs=["trips", "payments", "s9"], view="system")
    ok("mcp · highlight: shown on the page once it answers, with card and line ids as Refs, on its event stream", said.startswith("Shown on 1 page") and sent[-1]["want"]["view"] == "system"
       and sent[-1]["want"]["highlight"] == {"refs": [{"type": "node", "id": "trips"}, {"type": "node", "id": "payments"}, {"type": "edge", "ids": ["s9"]}], "view": "system"}, (said, sent[-1:]))
    bad = [tool("highlight", refs=[x]) for x in ({"type": "node", "id": ["a"]}, {"type": "edge", "ids": 5}, {"type": "edge", "ids": [["x"]]}, {"type": "container", "container": ["x"]})]
    ok("mcp · highlight: a Ref whose fields are not strings is a tool error naming it, never an internal error (audit 2)",
       all(err is True and said.startswith("refs[0] is not a Ref") for said, err in bad), bad)
    bad = [tool("highlight", refs=[x]) for x in ({"type": "node", "id": "no-such-card"}, {"type": "edge", "ids": ["a->b#0"]}, "a->b")]
    ok("mcp · highlight: a Ref or a line id that names nothing in the model is a tool error, as a card id is (audit 7)",
       all(err is True and "in the model" in said for said, err in bad), bad)
    said, err = tool("highlight", refs=[{"type": "node", "id": "trips", "view": "nope"}])
    ok("mcp · highlight: a Ref whose view names no view is a tool error, as show_view's is (audit 13)", err is True and said.startswith("no view 'nope'"), said)
    c = web(); c.request("GET", home); r = c.getresponse(); page = r.read().decode()
    ok("mcp · serves the CLI's page, with the script that shows commands on its map handle (window.umlimatorMap)",
       r.status == 200 and "const map = window.umlimatorMap" in page and "new EventSource(`/events?page=" in page and "Fare calculator" in page)
    c = web(); c.request("POST", "/state", "{}", {"Content-Type": "application/json", "Origin": "https://attacker.example"})
    ok("mcp · another site's page posts nothing", c.getresponse().status == 403)
    c = web(); c.request("GET", home, headers={"Host": f"attacker.example:{url.group(1)}"})
    ok("mcp · a request for another host name (DNS rebinding) gets nothing", c.getresponse().status == 403)
    # audit 22: another site's image, script or frame naming /events sends no Origin, and was counted as an open page, so the
    # page tools waited for it and said it did not show the command
    fetched = {}
    for name, path, how in [("an image", "/events?page=x-site", ("cross-site", "no-cors", "image")), ("a script", "/events?page=x-site", ("same-site", "no-cors", "script")),
                            ("a frame", home, ("cross-site", "navigate", "iframe")), ("a post", "/state", ("cross-site", "cors", "empty"))]:
        c = web(); c.request("POST" if path == "/state" else "GET", path, json.dumps({"page": "x-site"}) if path == "/state" else None,
                             {"Content-Type": "application/json", "Sec-Fetch-Site": how[0], "Sec-Fetch-Mode": how[1], "Sec-Fetch-Dest": how[2]})
        fetched[name] = c.getresponse().status; c.close()
    c = web(); c.request("GET", home, headers={"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"}); opened = c.getresponse(); opened.read()
    c = web(); c.request("GET", home, headers={"Sec-Fetch-Site": "none", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"}); typed = c.getresponse(); typed.read()
    said, err = tool("page_state")
    ok("mcp · another site's image, script, frame or post naming the server gets nothing and is no page; a link to the page, or its address typed, opens it (audit 22)",
       set(fetched.values()) == {403} and opened.status == 200 and typed.status == 200 and "x-site" not in said, (fetched, opened.status, typed.status, said))
    # audit 24: a browser that sends no Fetch Metadata and no Origin (another site's <img src=".../events">) was counted as an
    # open page; /events and /state need this run's token, which only the page the server serves holds
    fetched = {}
    # a wrong token: one character changed to another, never to the one it was (a token ending in "x" was right: a flake)
    flip = lambda ch: "y" if ch == "x" else "x"
    for name, path, extra in [("no token", "/events?page=old-browser", {}), ("a wrong token", f"/events?page=old-browser&token={token[:-1]}{flip(token[-1])}", {}),
                              ("a token twice", f"/events?page=old-browser&token=x&token={token}", {}),
                              ("a post with no token", "/state", {}), ("a post with a wrong token", "/state", {"X-Umlimator-Token": flip(token[0]) + token[1:]})]:
        c = web(); c.request("POST" if path == "/state" else "GET", path, json.dumps({"page": "old-browser"}) if path == "/state" else None,
                             {"Content-Type": "application/json", "Referer": "https://evil.example/", **extra})
        fetched[name] = c.getresponse().status; c.close()
    said, err = tool("page_state")
    ok("mcp · a request with no Fetch Metadata and no Origin, from another site, needs the run's token: without it, it gets nothing and is no page (audit 24)",
       set(fetched.values()) == {403} and "old-browser" not in said and token not in said and len(token) >= 32, (fetched, said))
    # audit 71: a Content-Length that is no number got no reply, and a traceback in the server's log
    lengths = {}
    for length in ("abc", "-5", "+2", "1e3", " 2x", "\u00b2", "9" * 5000, "0", "99999999", "2"):
        c = web()
        try:
            c.request("POST", "/state", "{}", {"Content-Type": "application/json", "X-Umlimator-Token": token, "Content-Length": length}); lengths[length[:12]] = c.getresponse().status
        except (OSError, http.client.HTTPException) as e:
            lengths[length[:12]] = type(e).__name__
        c.close()
    ok("mcp · a post whose Content-Length is no number gets 400, one too large or 0 gets 413 (audit 71)",
       lengths == {"abc": 400, "-5": 400, "+2": 400, "1e3": 400, " 2x": 400, "\u00b2": 400, "9" * 12: 413, "0": 413, "99999999": 413, "2": 400}, lengths)
    mcp.stdin.close()
    ok("mcp · exits when its input closes", mcp.wait(timeout=30) == 0)

    # audit 22: a line whose props.ends is not an object of objects ended highlight in an internal error; it is lit by its own ends
    with tempfile.TemporaryDirectory() as tmp:
        odd = Path(tmp) / "ends.json"
        odd.write_text(json.dumps({"title": "m", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}],
                                   "edges": [{"id": f"e{i}", "from": "a", "to": "b", "props": {"ends": x}} for i, x in
                                             enumerate(["a", ["to"], 5, None, {"to": "b"}, {"from": {"part": 7}}, {"to": ["part"]}, {"from": {"part": "a"}}])]}))
        mcp = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(odd), "--port", "0"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, text=True)
        rpc("initialize", {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "tests/cli.py", "version": "0"}})
        lit = [rpc("tools/call", {"name": "highlight", "arguments": {"refs": [f"e{i}"]}}) for i in range(8)]
        mcp.stdin.close(); mcp.wait(timeout=30); err = mcp.stderr.read()
        ok("mcp · highlight: a line whose props.ends is a string, a list, a number or holds odd parts is lit, never an internal error (audit 22)",
           all("result" in r and not r["result"].get("isError") for r in lit) and "Traceback" not in err, (lit, err[-500:]))
if part("audit 26"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        two = {"title": "m", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"id": "ab", "from": "a", "to": "b"}],
               "views": [{"id": "v", "nodeIds": ["a", "b"]}]}
        # audit 26: the engine made its avatar cache in the home folder on every render, and a home it cannot write (a CI
        # runner's, a container's) ended render in a traceback; a home that is a file fails the same way as root too
        (t / "home").write_text("not a folder"); (t / "icons").mkdir()
        (t / "m.json").write_text(json.dumps(two))
        (t / "who.json").write_text(json.dumps(two | {"authors": {"someone": {"name": "Some One"}}}))
        env = dict(os.environ, HOME=str(t / "home"), UMLIMATOR_ICON_CACHE=str(t / "icons"))
        got = [subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", f"{m}.json", "--out", f"{m}.html", "--no-check"], cwd=t, env=env,
                              capture_output=True, text=True) for m in ("m", "who")]
        ok("render · a home folder it cannot write: a model with no authors renders, and one with authors renders with their initials, said in one line (audit 26)",
           [r.returncode for r in got] == [0, 0] and (t / "m.html").is_file() and (t / "who.html").is_file() and "Traceback" not in got[0].stderr + got[1].stderr
           and got[0].stderr == "" and "the page draws their initials" in got[1].stderr and json.loads(got[1].stdout).get("bytes"), [(r.stdout[-300:], r.stderr[-600:]) for r in got])
        # audit 26: a model whose path, with / as -, was longer than a file name holds got no page and no stills, and the PR
        # comment named the runner's absolute path in the error
        g = t / "g26"; deep = Path(*[f"architecture-components-folder-{i}" for i in range(8)]) / "payments-service-model.json"
        (g / deep).parent.mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        (g / "keep.json").write_text(json.dumps(two)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / deep).write_text(json.dumps(two))
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', *sys.argv[2:]]; u.main()", str(ROOT), "--base", "HEAD", "--out", "out"], cwd=g, capture_output=True, text=True)
        got = json.loads(r.stdout or "[]")
        pages = list((g / "out").glob("*.html")) if (g / "out").is_dir() else []
        md = (g / "out" / "summary.md").read_text(encoding="utf-8") if (g / "out" / "summary.md").is_file() else ""
        ok("diff --base · a model whose path is longer than a file name gets a page under a cut, hashed name, and no error (audit 26)",
           len(str(deep).encode()) > 255 and [x["file"] for x in got] == [deep.as_posix()] and "error" not in got[0] and len(pages) == 1
           and len(pages[0].name.encode()) < 255 and pages[0].name.startswith("architecture-components-folder-0-") and "cannot be diffed" not in md
           and str(g) not in md, (got, [p.name for p in pages], md[-400:], r.stderr[-400:]))
        # audit 26: the MCP diff tool read a path that is no file (a FIFO, a device) on the one thread that answers: a FIFO
        # blocked it, and no later call was answered
        if hasattr(os, "mkfifo"):
            os.mkfifo(t / "fifo.json")
            mcp = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(t / "m.json"), "--port", "0"], stdin=subprocess.PIPE,
                                   stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            stop = threading.Timer(30, mcp.kill); stop.daemon = True; stop.start()  # a server that stops answering fails here, never hangs the run
            def rpc(n, method, params):
                try:
                    mcp.stdin.write(json.dumps({"jsonrpc": "2.0", "id": n, "method": method, "params": params}) + "\n"); mcp.stdin.flush()
                    return json.loads(mcp.stdout.readline() or "{}")
                except OSError:  # killed: it stopped answering
                    return {}
            rpc(1, "initialize", {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "tests/cli.py", "version": "0"}})
            said = [rpc(2 + i, "tools/call", {"name": "diff", "arguments": {"other_model_path": p}}) for i, p in enumerate(["fifo.json", "/dev/zero", str(t)])]
            after = rpc(5, "tools/call", {"name": "list_views", "arguments": {}})
            stop.cancel()
            with contextlib.suppress(OSError):
                mcp.stdin.close()
            mcp.wait(timeout=30)
            ok("mcp · diff of a FIFO, a device or a folder is a tool error saying it is not a file, and the next call is answered (audit 26)",
               all(x.get("result", {}).get("isError") and x["result"]["content"][0]["text"].endswith(": not a file") for x in said)
               and after.get("id") == 5 and not after.get("result", {}).get("isError"), (said, after))
if part("audit 28"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        two = {"title": "m", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"id": "ab", "from": "a", "to": "b"}],
               "views": [{"id": "v", "nodeIds": ["a", "b"]}]}
        lab = lambda x: json.dumps(two | {"nodes": [two["nodes"][0] | {"label": x}, two["nodes"][1]]})
        nocr = lambda g, *x: subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                                             "sys.argv = ['umlimator.py', *sys.argv[2:]]; u.main()", str(ROOT), *x], cwd=g, capture_output=True, text=True)
        # audit 28: a model named summary.md.json took out/summary.md as its stills folder, and the run ended with no summary;
        # x.json.json's stills folder was x.json, where a removed x.json's copy goes; y.html.json's was y.json's page
        g = t / "g28"; g.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        names = ["summary.md.json", "y.json", "y.html.json", "x.json", "x.json.json"]
        for n in names:
            (g / n).write_text(lab("old"))
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        for n in names:
            (g / n).write_text(lab("NEW " + n)) if n != "x.json" else (g / n).unlink()
        r = nocr(g, "diff", "--base", "HEAD", "--out", "out")
        got = json.loads(r.stdout or "[]")
        md = (g / "out" / "summary.md").read_text(encoding="utf-8") if (g / "out" / "summary.md").is_file() else ""
        outs = [x.get("out") or "" for x in got]
        own = all(Path(x["out"]).is_file() and (x["file"] == "x.json" or "NEW " + x["file"] in Path(x["out"]).read_text(encoding="utf-8")) for x in got if x.get("out"))
        ok("diff --base · a model whose page or stills folder would take summary.md, or another model's page, folder or copy, gets a name of its own; summary.md is written (audit 28)",
           r.returncode == 0 and sorted(x["file"] for x in got) == sorted(names) and not any("error" in x for x in got) and md.startswith("<!-- umlimator-diff -->")
           and all(f"`{n}`" in md for n in names) and len({o.casefold() for o in outs}) == len(names) and own, (got, md[:400], r.stderr[-400:]))
        # audit 28: timelapse ran git in the working folder, so a model given by its path from outside its repository failed
        h = t / "h28"; (h / "docs").mkdir(parents=True)
        gh = lambda *x: subprocess.run(["git", "-C", str(h), "-c", "user.name=t", "-c", "user.email=t@t", *x], capture_output=True, text=True)
        gh("init", "-q")
        for k, x in enumerate(["one", "two"]):
            (h / "docs" / "map.json").write_text(lab(x)); gh("add", "."); gh("commit", "-qm", f"version {k + 1}")
        other = t / "other"; other.mkdir(); subprocess.run(["git", "init", "-q"], cwd=other, capture_output=True)
        plain28 = t / "plain"; plain28.mkdir()
        runs = [subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "timelapse", str(m), "--out", str(t / f"tl{k}.html")], cwd=c, capture_output=True, text=True,
                               env={**os.environ, "GIT_CEILING_DIRECTORIES": str(t)})
                for k, (c, m) in enumerate([(plain28, h / "docs" / "map.json"), (other, h / "docs" / "map.json"), (h / "docs", "map.json"), (plain28, Path("..") / "h28" / "docs" / "map.json")])]
        ok("timelapse · a model's history is read from its own repository, from a folder outside any repository, inside another, or beside the model (audit 28)",
           [r.returncode for r in runs] == [0, 0, 0, 0] and all([v[11:] for v in json.loads(r.stdout)["versions"]] == ["version 1", "version 2"] for r in runs),
           [(r.returncode, r.stdout[-200:], r.stderr[-300:]) for r in runs])
        # audit 28: --views split every spec at its commas, so a view whose id holds one could not be named
        (t / "comma.json").write_text(json.dumps(two | {"views": [{"id": "orders,payments", "nodeIds": ["a", "b"]}, {"id": "orders", "nodeIds": ["a"]}, {"id": "payments", "nodeIds": ["b"]}]}))
        b = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(t / "comma.json"), "--out", str(t / "comma.html"), "--no-check"], capture_output=True, text=True)
        picked = [u.pick(t / "comma.html", x) for x in ("orders,payments", "orders", "payments,orders", "orders,pay*")]
        bad = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.pick(sys.argv[2], 'nope')", str(ROOT), str(t / "comma.html")],
                             capture_output=True, text=True)
        ok("--views · a spec that is a view's id whole names that view, comma and all; else it is split at commas; the error quotes each id (audit 28)",
           b.returncode == 0 and picked == [["orders,payments"], ["orders"], ["orders", "payments"], ["orders", "payments"]]
           and "its views: 'orders,payments', 'orders', 'payments'" in bad.stderr, (b.stderr[-300:], picked, bad.stderr[-300:]))
if part("audit 27"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        # audit 27: a view id or a model file name holding " : < > | * ? gave stills and pages of those names, and the diff
        # Action's upload-artifact refuses any such path, so the whole artifact (every model's pictures) was lost
        odd = ["level:1", 'q"<>|*?\r\nx']
        m = {"title": "m", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"id": "ab", "from": "a", "to": "b"}],
             "views": [{"id": v, "title": "V", "nodeIds": ["a", "b"]} for v in odd]}
        g = t / "g27"; (g / "docs").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        model = g / "docs" / "c4:ctx?.json"
        model.write_text(json.dumps(m)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        model.write_text(json.dumps(m | {"nodes": [m["nodes"][0] | {"label": "A2"}, m["nodes"][1]]}))
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", "out"], cwd=g, capture_output=True, text=True)
        got = json.loads(r.stdout or "[]")
        files = [p.relative_to(g / "out").as_posix() for p in (g / "out").rglob("*")] if (g / "out").is_dir() else []
        refused = [f for f in files if re.search('[\x00-\x1f"*:<>?|]', f)]  # @actions/artifact's validateFilePath, and Windows
        pngs = sorted(f for f in files if f.endswith(".png"))
        ok("diff --base · a view id or model name holding \" : < > | * ? gets stills and a page the Action's artifact takes, named %XX (audit 27)",
           [x["file"] for x in got] == ["docs/c4:ctx?.json"] and not refused and "docs-c4%3Actx%3F.html" in files
           and pngs == ["docs-c4%3Actx%3F/level%3A1.png", "docs-c4%3Actx%3F/q%22%3C%3E%7C%2A%3F%0D%0Ax.png"]
           and [urllib.parse.unquote(Path(f).stem) for f in pngs] == sorted(odd), (got, files, r.stderr[-400:]))
        # audit 27: the MCP diff tool's ~name for no such user, and a name too long for the disk, ended in an Internal error
        (t / "m.json").write_text(json.dumps(m))
        msgs = [{"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "tests/cli.py", "version": "0"}}}]
        msgs += [{"jsonrpc": "2.0", "id": i + 1, "method": "tools/call", "params": {"name": "diff", "arguments": {"other_model_path": p}}}
                 for i, p in enumerate(["~no-such-user-27/m.json", "x" * 5000 + ".json", "m.json"])]
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(t / "m.json"), "--port", "0"], input="\n".join(map(json.dumps, msgs)) + "\n",
                           capture_output=True, text=True, timeout=120)
        said = [json.loads(x) for x in r.stdout.splitlines()[1:]]
        ok("mcp · diff of ~name for no such user, or of a name too long for the disk, is a tool error, never an Internal error (audit 27)",
           len(said) == 3 and all("error" not in x for x in said) and [x["result"]["isError"] for x in said] == [True, True, False]
           and "no such user" in said[0]["result"]["content"][0]["text"] and "Traceback" not in r.stderr, (said, r.stderr[-600:]))
if part("audit 29"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        # audit 29: timelapse read git log's paths C-quoted ("s\306\241.json"), so a model whose name holds a non-ASCII
        # letter, a quote, a backslash or a tab had no version; and it passed the model as a glob pathspec, so another
        # file's history (mapv.json) was drawn as versions of map[v].json
        mk = lambda x: json.dumps({"title": "m", "nodes": [{"id": "a", "label": x}], "views": [{"id": "v", "nodeIds": ["a"]}]})
        names = ["sơ-đồ.json", 'q"b\\s\tt.json', "map[v].json", "m*p?.json", ":(icase)M.json"]
        g = t / "g"; (g / "sub dir").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-C", str(g), "-c", "user.name=t", "-c", "user.email=t@t", *x], capture_output=True, text=True)
        sh("init", "-q")
        for k in (1, 2):
            for n in names:
                (g / "sub dir" / n).write_text(mk(f"{n} {k}"))
            sh("add", "."); sh("commit", "-qm", f"version {k}")
            for other in ("mapv.json", "mxpx.json", "m.json"):  # names each pattern takes in, each with commits of its own
                (g / "sub dir" / other).write_text(mk(f"{other} {k}")); sh("add", "."); sh("commit", "-qm", f"another file {k}")
        runs = [subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "timelapse", str(g / "sub dir" / n), "--out", str(t / f"tl{k}.html")],
                               capture_output=True, text=True) for k, n in enumerate(names)]
        read = lambda f: json.loads(m[1]) if f.is_file() and (m := re.search(r'<script id="versions" type="application/json">(.*?)</script>', f.read_text(encoding="utf-8"), re.S)) else {}
        seen = [[v["model"]["nodes"][0]["label"] for v in read(t / f"tl{k}.html").get("versions", [])] for k in range(len(names))]
        ok("timelapse · a model whose name holds a non-ASCII letter, a quote, a backslash, a tab, or a glob's * ? [ ] or :( has its own versions, no other file's (audit 29)",
           [r.returncode for r in runs] == [0] * len(names) and seen == [[f"{n} 1", f"{n} 2"] for n in names]
           and all([v[11:] for v in json.loads(r.stdout)["versions"]] == ["version 1", "version 2"] for r in runs),
           [(r.returncode, r.stdout[-200:], r.stderr[-300:]) for r in runs])
if part("audit 30"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        # audit 30: an overview's inline interaction draws another view's lifelines and messages: a message renamed there, or a
        # fragment added, draws the overview again (its key held only the other views' ids and titles)
        ov = json.loads((ROOT / "examples" / "buy-book-overview.json").read_text(encoding="utf-8"))
        keys = []
        for step in range(3):
            q = next(v for v in ov["views"] if v["id"] == "queue-order")
            if step == 1:
                q["edges"][0]["label"] = "putOnQueue(order)"
            if step == 2:
                q["fragments"] = [{"id": "f1", "operator": "opt", "guard": "x", "messages": ["queue-3"]}]
            (t / "ov.json").write_text(json.dumps(ov)); cli("render", str(t / "ov.json"), "--out", str(t / "ov.html"), "--no-check")
            keys.append(u.still_keys(t / "ov.html", [2.0, "light", False]).get("buy-book"))
        ok("stills · an interaction overview is drawn again when a message or fragment of the sequence view its inline interaction draws changes (audit 30)",
           None not in keys and len(set(keys)) == 3, keys)
        run = lambda *x, cwd=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=cwd)
        good = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}
        (t / "good.json").write_text(json.dumps(good))
        # audit 30: a number JavaScript's JSON.parse cannot hold (1e400, valid JSON; NaN and Infinity, which Python's json
        # reads) went into the page's data block as Infinity, so the page drew nothing, and diff ended in a Node stack trace
        bad = {"big": '"x": 1e400', "nan": '"x": NaN', "inf": '"x": -Infinity', "int": '"x": 1' + "0" * 400}
        for k, v in bad.items():
            (t / f"{k}.json").write_text(json.dumps(good)[:-1] + ", " + v + "}")
        runs = [run(c, str(t / f"{k}.json"), *extra) for k in bad for c, extra in (("render", ["--out", str(t / f"{k}.html"), "--no-check"]),
                                                                                     ("diff", [str(t / "good.json"), "--out", str(t / f"{k}d.html")]))]
        ok("render, diff · a number out of range (1e400, NaN, -Infinity, 10^400) is refused in one line naming the file, and no page is written (audit 30)",
           all(r.returncode == 1 and "is not valid JSON (" in r.stderr and "Traceback" not in r.stderr and "SyntaxError" not in r.stderr for r in runs)
           and not list(t.glob("big*.html")) and not list(t.glob("nan*.html")) and not list(t.glob("inf*.html")), [r.stderr[-200:] for r in runs])
        # audit 30: a lone surrogate escape ("\ud800", valid JSON) ended render, diff and trace in a UnicodeEncodeError traceback
        (t / "sur.json").write_text(json.dumps(good).replace('"A"', '"Al\\ud800pha \\udfff \\ud83d\\ude00"'))
        svc = lambda name, span: {"resource": {"attributes": [{"key": "service.name", "value": {"stringValue": name}}]}, "scopeSpans": [{"spans": [span]}]}
        tr = {"resourceSpans": [svc("a", {"traceId": "t", "spanId": "1", "name": "x\ud800", "startTimeUnixNano": "1", "endTimeUnixNano": "2"}),
                                svc("b", {"traceId": "t", "spanId": "2", "parentSpanId": "1", "name": "y\ud800", "startTimeUnixNano": "1", "endTimeUnixNano": "2"})]}
        (t / "tr.json").write_text(json.dumps(tr))  # json.dumps writes the lone surrogate as the escape \ud800
        runs = [run("render", str(t / "sur.json"), "--out", str(t / "sur.html"), "--no-check"), run("diff", str(t / "good.json"), str(t / "sur.json"), "--out", str(t / "surd.html")),
                run("trace", str(t / "good.json"), str(t / "tr.json"), "--view", "tv", "--out", str(t / "trout.json"))]
        page = (t / "sur.html").read_text(encoding="utf-8") if (t / "sur.html").is_file() else ""
        ok("render, diff, trace · a lone surrogate is read as U+FFFD and said in one line, never a traceback; a surrogate pair stays the letter it is (audit 30)",
           [r.returncode for r in runs] == [0, 0, 0] and all("a lone surrogate code point" in r.stderr and "Traceback" not in r.stderr for r in runs)
           and "Al\ufffdpha \ufffd \U0001F600" in json.loads(u.DATA.search(page).group(1))["nodes"][0]["label"] if page else False, [(r.returncode, r.stderr[-300:]) for r in runs])
        # audit 30: timelapse embedded a past version render refuses, its words reading "adds the view undefined"; and a past
        # version holding 1e400 or a lone surrogate
        g = t / "tl"; g.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        sh("init", "-q")
        for k, body in enumerate([json.dumps(good), '{"title":"A","nodes":[{"id":"a","label":"A"},"oops",null],"edges":"none","views":[{"id":"v","nodeIds":["a",3]},"v2"]}',
                                  (t / "sur.json").read_text(), (t / "big.json").read_text(), '{"title": "t", "nodes": []}', json.dumps(good)]):
            (g / "m.json").write_text(body); sh("add", "."); sh("commit", "-qm", f"v{k}")
        r = run("timelapse", "m.json", "--out", str(t / "tl.html"), cwd=g)
        page = (t / "tl.html").read_text(encoding="utf-8") if (t / "tl.html").is_file() else ""
        vers = json.loads(m[1]) if (m := re.search(r'<script id="versions" type="application/json">(.*?)</script>', page, re.S)) else {}
        ok("timelapse · a past version render refuses, or that holds a number out of range, is left out and said; a lone surrogate is read as U+FFFD (audit 30)",
           r.returncode == 0 and [v["label"][11:] for v in vers.get("versions", [])] == ["v0", "v2", "v5"]
           and "is not a model render reads (edges is not a list;" in r.stderr and "is not a JSON model there; left out" in r.stderr and "no views: not a map model" in r.stderr
           and "a lone surrogate code point" in r.stderr and "Traceback" not in r.stderr and "\ufffd" in vers["versions"][1]["model"]["nodes"][0]["label"], (r.stdout[-300:], r.stderr[-600:]))
        # audit 30: diff --base --models 'docs/*.json' read a model moved into docs/ from outside it as every card added: git
        # pairs a rename only inside the pathspec
        g = t / "mv"; (g / "old").mkdir(parents=True); (g / "docs").mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        nocr = lambda *x: subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                                          "sys.argv = ['umlimator.py', 'diff', *sys.argv[2:]]; u.main()", str(ROOT), *x], cwd=g, capture_output=True, text=True)
        (g / "old" / "x.json").write_text(json.dumps(good, indent=1)); (g / "old" / "y.json").write_text(json.dumps({**good, "title": "y"}, indent=1)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        sh("mv", "old/x.json", "docs/x.json"); sh("commit", "-qm", "moved")
        (g / "old" / "y.json").rename(g / "docs" / "y.json")  # a plain mv, not added: found through the index's copy
        r = nocr("--base", "HEAD~1", "--models", "docs/*.json", "--out", "out")
        got = json.loads(r.stdout or "null")
        (g / "docs" / "x.json").write_text(json.dumps({**good, "nodes": [*good["nodes"], {"id": "c", "label": "NEW-ONE"}]}, indent=1))
        r2 = nocr("--base", "HEAD~1", "--models", "docs/*.json", "--out", "out2")
        got2 = json.loads(r2.stdout or "null")
        ok("diff --base --models · a model moved into the folder from outside it is a move: no change when only moved, else its edits, never every card added (audit 30)",
           r.returncode == 0 and got == [] and r2.returncode == 0 and [(x["file"], x.get("movedFrom")) for x in got2] == [("docs/x.json", "old/x.json")]
           and len(got2[0]["summary"]) == 1 and "NEW-ONE" in got2[0]["summary"][0], (got, got2, r.stderr[-300:], r2.stderr[-300:]))
if part("audit 31"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        run = lambda *x, cwd=None, env=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=cwd, env=env)
        good = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}
        # audit 31: a view whose id ends in * could not be chosen alone: pick() and the page both read its * as a prefix again
        star = {**good, "views": [{"id": "api*", "title": "Star", "nodeIds": ["a"]}, {"id": "api-v2", "title": "Two", "nodeIds": ["b"]}, {"id": "apix", "nodeIds": ["a", "b"]}]}
        (t / "star.json").write_text(json.dumps(star)); r0 = run("render", str(t / "star.json"), "--out", str(t / "star.html"), "--no-check")
        r = run("check", str(t / "star.html"), "--views", "api*")
        ok("check --views · a view whose id ends in * is that view alone, in pick() and on the page; a * that names no view is still a prefix (audit 31)",
           r0.returncode == 0 and u.pick(t / "star.html", "api*") == ["api*"] and u.pick(t / "star.html", "api-*") == ["api-v2"]
           and u.pick(t / "star.html", "apix,api*") == ["api*", "apix"] and u.pick(t / "star.html", "ap*") == ["api*", "api-v2", "apix"]
           and r.returncode == 0 and json.loads(r.stdout)["checked"] == "1 views", (r0.stderr[-300:], r.stdout[-300:], r.stderr[-300:]))
        # audit 31: a label-on-line message whose line ends on a card labelled "Red cross" ends in " cross", and was a crossing
        msgs = ['view main: label "pays" lies on edge Shop→Red cross', 'view main: name tag "x" lies on edge A→Red cross',
                'view main: edge Shop→Red cross runs right-to-left', 'view a: b: edges x→y and z→w cross', 'view a: b: label "q" lies on edge x→cross']
        ok("check · a message is of its kind by the words after \"view <id>: \", never by a card label's last word (audit 31)",
           [u.kind_of(o, set(), ["main", "a: b"]) for o in msgs] == ["labelOnLine", "labelOnLine", "rightToLeft", "crossings", "labelOnLine"]
           and [u.kind_of(o) for o in msgs[:3]] == ["labelOnLine", "labelOnLine", "rightToLeft"], [u.kind_of(o, set(), ["main", "a: b"]) for o in msgs])
        # audit 31: a model whose file name the disk takes (240 bytes) could not render: the copy beside it, 25 bytes longer, could
        # not be written, and that was said as a folder render could not write in; and a model with no title took the copy's name
        long = t / ("m" * 235 + ".json"); long.write_text(json.dumps({k: v for k, v in good.items() if k != "title"}))
        r = run("render", str(long), "--out", str(t / "long.html"), "--no-check")
        ok("render · a model whose file name is 240 bytes renders; with no title, the page is titled by the model file's name, never its copy's (audit 31)",
           r.returncode == 0 and (t / "long.html").is_file() and u.page_data(t / "long.html")[0]["title"] == "m" * 235
           and not [f for f in t.iterdir() if f.name.startswith(".")], r.stderr[-300:])
        # audit 31: a model saved as UTF-16 (PowerShell 5's > and Out-File): the MCP page drew it, while render and the read tools refused it
        (t / "u16.json").write_bytes(json.dumps(good).encode("utf-16"))
        r = run("render", str(t / "u16.json"), "--out", str(t / "u16.html"), "--no-check")
        ok("render · a model saved as UTF-16 with its BOM reads as every command reads it (read_json, as diff --base and the MCP page) (audit 31)",
           r.returncode == 0 and u.page_data(t / "u16.html")[0]["nodes"] == good["nodes"] and u.read_json(t / "u16.json") == good, r.stderr[-300:])
        # audit 31: diff --base --models kept git's pairing inside the pathspec: a model moved in read as moved from one moved out,
        # which was never said
        g = t / "mv"; (g / "docs").mkdir(parents=True); (g / "other").mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        nocr = lambda *x: subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                                          "sys.argv = ['umlimator.py', 'diff', *sys.argv[2:]]; u.main()", str(ROOT), *x], cwd=g, capture_output=True, text=True)
        three = {"title": "T", "nodes": [{"id": "a", "label": "Web"}, {"id": "b", "label": "API"}, {"id": "c", "label": "DB"}],
                 "edges": [{"from": "a", "to": "b"}, {"from": "b", "to": "c"}], "views": [{"id": "main", "nodeIds": ["a", "b", "c"]}]}
        (g / "other" / "x.json").write_text(json.dumps(three, indent=4)); (g / "docs" / "y.json").write_text(json.dumps({**three, "title": "U"}, indent=4))
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "base")
        sh("mv", "other/x.json", "docs/x.json"); (g / "docs" / "x.json").write_text((g / "docs" / "x.json").read_text().replace('"DB"', '"Store"'))
        (g / "other2").mkdir(); sh("mv", "docs/y.json", "other2/y.json")
        r = nocr("--base", "HEAD", "--models", "docs/*.json", "--out", "out")
        got = {x["file"]: x for x in json.loads(r.stdout or "[]")}
        md = (g / "out" / "summary.md").read_text() if (g / "out" / "summary.md").is_file() else ""
        ok("diff --base --models · a model moved in and another moved out in one change: the one in is moved from its own old path, the one out is removed from the folder (audit 31)",
           r.returncode == 0 and set(got) == {"docs/x.json", "docs/y.json"} and got["docs/x.json"].get("movedFrom") == "other/x.json"
           and "moved from `other/x.json`" in md and "moved from `docs/y.json`" not in md and "renames DB to Store" in md and "**`docs/y.json`**" in md,
           (r.stdout[-600:], r.stderr[-300:], md[:600]))
        # audit 31: Export > Map model (JSON) of a page render wrote carried render's inlined avatar (a stranger's picture, for a
        # login the model names), its embedded logo and a layout baked over a null one, and lost the model's own meta.generated and
        # meta.added; an address own_media leaves out is not written into the page to be put back. asWritten is page.js's own
        home = t / "home"; (home / ".cache" / "visual" / "avatars").mkdir(parents=True)
        (home / ".cache" / "visual" / "avatars" / "octocat@96.png").write_bytes(b"\x89PNG\r\n\x1a\n" + b"\0" * 200)
        (t / "logo.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>')
        far = "127.0.0.1:9/beacon-31.png"
        mine = {"title": "Shop", "meta": {"generated": "by hand 2026-01-01", "added": ["mine"], "owner": "team-a", "umlimator:written": "its own"},
                "authors": {"octocat": {"name": "Octo"}, "far": {"name": "F", "avatar": "http://" + far}, "a.b": {"avatar": None}},
                "nodes": [{"id": "a", "label": "Web", "author": "octocat"}, {"id": "b", "label": "API", "author": "far"}], "edges": [{"from": "a", "to": "b", "label": "calls"}],
                "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"], "layout": None, "intake": [{"to": "a", "label": "Acme", "logo": "logo.svg"}]},
                          {"id": "two", "parent": "a", "nodeIds": ["b"], "layout": {}}]}
        (t / "mine.json").write_text(json.dumps(mine))
        r = run("render", str(t / "mine.json"), "--out", str(t / "mine.html"), "--no-check", env={**os.environ, "HOME": str(home), "UMLIMATOR_OFFLINE": "1"})
        page = (t / "mine.html").read_text(encoding="utf-8") if (t / "mine.html").is_file() else ""
        js = ("import { readFileSync } from 'node:fs'; const src = readFileSync(process.argv[1], 'utf8');"
              "const asWritten = new Function(src.slice(src.indexOf('function asWritten('), src.indexOf('/* ================= the standalone viewer')) + '; return asWritten;')();"
              "const given = JSON.parse(readFileSync(0, 'utf8')), before = JSON.stringify(given); process.stdout.write(JSON.stringify([asWritten(given), JSON.stringify(given) === before]));")
        data = u.DATA.search(page).group(1) if page else "{}"
        e = subprocess.run(["node", "--input-type=module", "-e", js, str(ROOT / "src" / "page" / "page.js")], input=data, capture_output=True, text=True)
        back, kept = json.loads(e.stdout) if e.returncode == 0 else (None, None)
        d = json.loads(data)
        norm = lambda x: json.dumps(x, sort_keys=True)
        want = json.loads(json.dumps(mine)); del want["authors"]["far"]["avatar"]  # left out by render, and said
        ok("page export · Map model (JSON) of a page render wrote is the file as written: no inlined avatar or embedded logo, a null layout null, the model's own meta kept; an address left out is not in the page (audit 31)",
           r.returncode == 0 and d["authors"]["octocat"]["avatar"].startswith("data:image/png") and d["views"][0]["intake"][0]["logo"].startswith("data:image/svg+xml")
           and norm(back) == norm(want) and kept and far not in page and "authors.far.avatar" in r.stderr,
           (r.stderr[-300:], e.stderr[-300:], back and {k: back.get(k) for k in ("meta", "authors", "views")}))
if part("audit 32"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        run = lambda *x, cwd=None, env=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=cwd, env=env)
        good = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}
        # audit 32: a message of check --expand starts "view <id> with <card> unfolded: ", which kind_of split at its first ": ": an id
        # or a card holding ": " left the kind's words behind, and a crossing read as other (counts and --ignore wrong)
        msgs = ["view svc: core with db unfolded: edges A→B and C→D cross", "view api with svc: db unfolded: edges A→B and C→D cross",
                "view api with db unfolded: edge A→B runs right-to-left", 'view api: label "x with y unfolded: z" lies on edge A→B', "view svc: core: edges A→B and C→D cross"]
        want = ["crossings", "crossings", "rightToLeft", "labelOnLine", "crossings"]
        ok("check --expand · a message's kind is read after \"view <id> with <card> unfolded: \", an id or a card holding \": \" too (audit 32)",
           [u.kind_of(o, set(), ["api", "svc: core"]) for o in msgs] == want and [u.kind_of(o) for o in msgs[:4]] == want[:4],
           ([u.kind_of(o, set(), ["api", "svc: core"]) for o in msgs], [u.kind_of(o) for o in msgs]))
        # audit 32: an --out name the disk takes (250 bytes) could not be written: replacing()'s probe beside it is 10 bytes longer
        (t / "g.json").write_text(json.dumps(good)); name = "m" * 245 + ".html"
        r = run("render", str(t / "g.json"), "--out", str(t / name), "--no-check")
        r2 = run("render", str(t / "g.json"), "--out", str(t / ("a." + "x" * 240)), "--no-check")
        ok("render · an --out file name of 250 bytes, or with a 240-byte 'suffix', is written; no probe is left beside it (audit 32)",
           r.returncode == 0 and (t / name).is_file() and r2.returncode == 0 and (t / ("a." + "x" * 240)).is_file()
           and not [f for f in t.iterdir() if f.name.startswith(".")], (r.stderr[-300:], r2.stderr[-300:]))
        # audit 32: a model's top-level files, hunks, areas, fileNotes and stats never reach the page, so a shared page carries no
        # source hunks or paths (risks.md S1); the JSON export gives back the rest of the model as written. asWritten is page.js's own
        eng = {**good, "files": ["SECRET-PATH"], "hunks": {"h": "SECRET-HUNK"}, "areas": [{"name": "a"}], "fileNotes": {"f": "SECRET-NOTE"}, "stats": {"keep": 1}, "custom": {"a": 1}}
        (t / "eng.json").write_text(json.dumps(eng))
        r = run("render", str(t / "eng.json"), "--out", str(t / "eng.html"), "--no-check")
        js = ("import { readFileSync } from 'node:fs'; const src = readFileSync(process.argv[1], 'utf8');"
              "const asWritten = new Function(src.slice(src.indexOf('function asWritten('), src.indexOf('/* ================= the standalone viewer')) + '; return asWritten;')();"
              "process.stdout.write(JSON.stringify(asWritten(JSON.parse(readFileSync(0, 'utf8')))));")
        data = u.DATA.search((t / "eng.html").read_text(encoding="utf-8")).group(1) if (t / "eng.html").is_file() else "{}"
        e = subprocess.run(["node", "--input-type=module", "-e", js, str(ROOT / "src" / "page" / "page.js")], input=data, capture_output=True, text=True)
        back = json.loads(e.stdout) if e.returncode == 0 else None
        page = (t / "eng.html").read_text(encoding="utf-8") if (t / "eng.html").is_file() else ""
        rest = {k: v for k, v in eng.items() if k not in u.ENGINE_ONLY}
        ok("page export · a model's files, hunks, areas, fileNotes and stats never reach the page, and Map model (JSON) gives back the rest as written (audit 32)",
           r.returncode == 0 and "SECRET" not in page and json.dumps(back, sort_keys=True) == json.dumps(rest, sort_keys=True), (r.stderr[-300:], e.stderr[-300:], back))
        # audit 32: diff --base rendered a page for a model whose diff is empty (re-indented, keys reordered), and left it in --out
        g = t / "re"; g.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        (g / "c.json").write_text(json.dumps(good)); (g / "d.json").write_text(json.dumps(good))
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "base")
        (g / "c.json").write_text(json.dumps(dict(reversed(list(good.items()))), indent=4)); (g / "d.json").write_text(json.dumps({**good, "title": "u"}))
        r = run("diff", "--base", "HEAD", "--out", "out", cwd=g)
        left = sorted(f.name for f in (g / "out").iterdir()) if (g / "out").is_dir() else []
        ok("diff --base · a model only re-indented, its keys reordered, gets no page beside the one that changed (audit 32)",
           r.returncode == 0 and [x["file"] for x in json.loads(r.stdout or "[]")] == ["d.json"] and "c.html" not in left and "d.html" in left, (r.stdout[-300:], r.stderr[-300:], left))
if part("audit 33"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        run = lambda *x, cwd=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=cwd)
        # audit 33: a model's files, hunks, areas, fileNotes and stats reached the time-lapse page, which embeds every version whole:
        # only page_model dropped them, and timelapse never calls it. One check over every command that writes a page from a model
        good = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}
        eng = {"files": ["secret/SECRET-PATH.py"], "hunks": {"h": "SECRET-HUNK password=hunter2"}, "areas": [{"name": "SECRET-AREA"}],
               "fileNotes": {"f": "SECRET-NOTE"}, "stats": {"k": "SECRET-STATS"}}
        g = t / "repo"; g.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        sh("init", "-q")
        (g / "m.json").write_text(json.dumps({**good, **eng})); sh("add", "."); sh("commit", "-qm", "one")
        (g / "m.json").write_text(json.dumps({**good, "title": "u", **eng})); sh("add", "."); sh("commit", "-qm", "two")
        (g / "before.json").write_text(json.dumps({**good, "nodes": good["nodes"][:1], "edges": [], "views": [{"id": "v", "nodeIds": ["a"]}], **eng}))
        (g / "seen.json").write_text(json.dumps([{"from": "b", "to": "a", "count": 3}]))
        rs = {"render": run("render", "m.json", "--out", "render.html", "--no-check", cwd=g),
              "diff": run("diff", "before.json", "m.json", "--out", "diff.html", cwd=g),
              "drift": run("drift", "m.json", "seen.json", "--out", "drift.html", cwd=g),
              "timelapse": run("timelapse", "m.json", "--out", "timelapse.html", cwd=g),
              "mcp": subprocess.run([sys.executable, "-c", "import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); import umlimator_mcp as s; "
                                     "s.MODEL, s.MAPID = Path(sys.argv[2]), 'm'; s.page(); Path(sys.argv[3]).write_text(s.drawn[1] or '', encoding='utf-8')",
                                     str(ROOT), str(g / "m.json"), str(g / "mcp.html")], capture_output=True, text=True)}
        pages = {k: (g / f"{k}.html").read_text(encoding="utf-8") if (g / f"{k}.html").is_file() else "" for k in rs}
        ok("render, diff, drift, timelapse and the MCP page · a model's files, hunks, areas, fileNotes and stats reach no page (audit 33)",
           all(r.returncode == 0 for r in rs.values()) and all(p and "SECRET" not in p and "hunter2" not in p for p in pages.values()),
           ({k: r.stderr[-300:] for k, r in rs.items() if r.returncode}, [k for k, p in pages.items() if not p or "SECRET" in p]))
        # the stable diff page (the default since step 14) embeds the model before whole in <script id="umlimator-base">
        # (with_base), and that copy skipped own_media: its ENGINE_ONLY keys and any address a browser would fetch (an
        # author's avatar, an intake logo, the model's icons table, an example's images) reached the page. The base script
        # itself is read here, so a page that drops it or moves its keys elsewhere is no pass
        far = "https://far.example.invalid/"
        hostile = {**good, "nodes": [{"id": "a", "label": "A", "examples": [{"title": "x", "thumb": far + "thumb.png", "full": far + "full.png"}]}],
                   "edges": [], "authors": {"octo": {"name": "Octo", "avatar": far + "avatar.png"}}, "icons": {"far": {"src": far + "icon.svg"}},
                   "views": [{"id": "v", "nodeIds": ["a"], "intake": [{"label": "in", "logo": far + "logo.svg"}]}], **eng}
        (g / "before-far.json").write_text(json.dumps(hostile))
        rb = run("diff", "before-far.json", "m.json", "--out", "base.html", cwd=g)
        page = (g / "base.html").read_text(encoding="utf-8") if (g / "base.html").is_file() else ""
        tag = re.search(r'<script id="umlimator-base" type="application/json">(.*?)</script>', page, re.S)
        base = json.loads(tag.group(1).replace("<\\/", "</")) if tag else None
        ok("diff's stable page: the base model in #umlimator-base has no files, hunks, areas, fileNotes or stats, and no avatar, logo, icons table or example image address; nor has the page",
           rb.returncode == 0 and isinstance(base, dict) and not any(k in base for k in ("files", "hunks", "areas", "fileNotes", "stats"))
           and "icons" not in base and "avatar" not in base.get("authors", {}).get("octo", {}) and far not in tag.group(1)
           and "SECRET" not in page and "hunter2" not in page and far not in page,
           (rb.stderr[-300:], sorted(base) if isinstance(base, dict) else "no #umlimator-base script", [m.start() for m in re.finditer(re.escape(far), page)][:5]))
        # audit bh1: with_base read the base's intake logos from the folder of --out, not the before model's, so a before model
        # naming private/secret.svg inlined any SVG file under the page's folder into #umlimator-base, unsaid. Now its logos are
        # read from its own folder, as the page's are: one there is embedded, one only beside the page is left out
        (g / "bh1" / "models").mkdir(parents=True); (g / "bh1" / "out" / "private").mkdir(parents=True)
        (g / "bh1" / "models" / "own.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><!-- OWN-BH1 --></svg>')
        (g / "bh1" / "out" / "private" / "secret.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><!-- SECRET-BH1 --></svg>')
        lm = lambda extra: {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}] + extra, "edges": [{"from": "a", "to": "b"}],
                            "views": [{"id": "v", "nodeIds": ["a", "b"] + [x["id"] for x in extra],
                                       "intake": [{"label": "in", "to": "a", "logo": "private/secret.svg"}, {"label": "own", "to": "b", "logo": "own.svg"}]}]}
        (g / "bh1" / "models" / "before.json").write_text(json.dumps(lm([])))
        (g / "bh1" / "models" / "after.json").write_text(json.dumps(lm([{"id": "c", "label": "C"}])))
        rl = run("diff", "models/before.json", "models/after.json", "--out", "out/page.html", cwd=g / "bh1")
        page = (g / "bh1" / "out" / "page.html").read_text(encoding="utf-8") if (g / "bh1" / "out" / "page.html").is_file() else ""
        tag = re.search(r'<script id="umlimator-base" type="application/json">(.*?)</script>', page, re.S)
        logos = [x.get("logo", "") for v in json.loads(tag.group(1).replace("<\\/", "</")).get("views", []) for x in v.get("intake") or []] if tag else []
        said = [__import__("base64").b64decode(x.split(",", 1)[1]) for x in logos if x.startswith("data:image/svg+xml;base64,")]
        ok("diff's stable page: the base model's intake logos are read from the before model's own folder, never from the page's (audit bh1)",
           rl.returncode == 0 and len(logos) == 2 and len(said) == 1 and b"OWN-BH1" in said[0] and "SECRET-BH1" not in page
           and not any(b"SECRET-BH1" in __import__("base64").b64decode(m) for m in re.findall(r"base64,([A-Za-z0-9+/=]+)", page)),
           (rl.returncode, rl.stderr[-300:], logos[:2], said))
if part("audit 34"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        run = lambda *x, cwd=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=cwd)
        # audit 34: the diff sketch kept only lines between cards, so a changed line whose ends are ports or parts (members) was
        # left out, and with no other change the summary had no sketch; a member stands for its card, as the stills draw it
        os_ = json.loads((ROOT / "examples" / "order-service-structure.json").read_text(encoding="utf-8"))
        cut = json.loads(json.dumps(os_)); cut["edges"] = [e for e in cut["edges"] if e["id"] != "api-to-checkout"]
        d = u.js("diff", os_, cut)
        sk = u.sketch(d["model"])
        ok("diff --base · a changed line between members (ports, parts) is sketched between the cards they are on (audit 34)",
           d["summary"] == ["removes the line from api of OrderService to requests of checkout"]
           and sk[2:5] == ['  n0["OrderService"]', '  n1["CheckoutFlow"]', "  n0 -.-> n1"] and "  linkStyle 0 stroke:#cf222e,stroke-width:2px" in sk, (d["summary"], sk))
        inner = json.loads(json.dumps(os_)); inner["edges"] = [e for e in inner["edges"] if e["id"] != "checkout-to-orders"]
        sk = u.sketch(u.js("diff", os_, inner)["model"])
        ok("diff --base · a changed line between two members of one card sketches that card, with no line to itself (audit 34)",
           sk[2:3] == ['  n0["OrderService"]'] and not any("-->" in x or "-.->" in x for x in sk), sk)
        # hostile members: one whose id is a card's, a list, a number, a member with no id holding one; ends naming nothing or a list
        loop = {"id": "x.loop"}; loop["members"] = [{"id": "a"}, ["x"], {"members": [{"id": "x.deep", "members": [{"id": "x.deeper"}]}]}]
        odd = {"nodes": [{"id": "a", "label": "A"}, {"id": "x", "label": "X", "members": [loop, 7, None]}],
               "edges": [{"from": "x.deeper", "to": "a", "change": "added", "label": "<img src=//e.example/t.png>"}, {"from": ["x"], "to": "a", "change": "added"},
                         {"from": "nowhere", "to": "a", "change": "added"}], "views": [{"id": "v", "nodeIds": ["a", "x"]}]}
        sk = "\n".join(u.sketch(odd))
        ok("diff --base · the sketch reads members at any depth, never a card's id as a member, and skips ends that name nothing (audit 34)",
           sk.split("\n")[2:5] == ['  n0["A"]', '  n1["X"]', '  n1 -->|"#lt;img src=//e.example/t.png#gt;"| n0'] and sk.count("-->") == 1, sk)
        # audit 34: a label 0 (or false) is a label, as the module's labelOr reads it: the sketch and MCP's describe_view named the card by its id
        zero = {"title": "T", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}, {"id": "n7", "label": 0}, {"id": "n8", "label": ""}, {"id": "n9", "label": 2.0}],
                "edges": [{"id": "e1", "from": "a", "to": "n7", "label": 0}, {"id": "e2", "from": "a", "to": "n8", "label": ""}], "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b", "n7", "n8", "n9"]}]}
        sk = "\n".join(u.sketch(u.js("diff", {**zero, "nodes": zero["nodes"][:2], "edges": [], "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"]}]}, zero)["model"]))
        ok("diff --base · a card and a line labelled 0 are sketched as 0, a label '' as the card's id (audit 34)",
           '["0"]:::added' in sk and '-->|"0"|' in sk and '["n8"]:::added' in sk and '["2"]:::added' in sk and sk.count("-->|") == 1, sk)
        (t / "zero.json").write_text(json.dumps(zero))
        r = subprocess.run([sys.executable, "-c", "import sys, json; from pathlib import Path; sys.path.insert(0, sys.argv[1]); import umlimator_mcp as s; "
                            "s.MODEL, s.MAPID = Path(sys.argv[2]), 'm'; print(json.dumps(s.call('describe_view', {'view': 'main'})))",
                            str(ROOT), str(t / "zero.json")], capture_output=True, text=True)
        said = json.loads(r.stdout or '""')
        ok("mcp · describe_view lists a card labelled 0 as 0, as its sentences do; one labelled '' by its id (audit 34)",
           isinstance(said, str) and said.endswith("\nCard ids: a (A), b (B), n7 (0), n8 (n8), n9 (2)") and 'calls 0 ("0")' in said, (said, r.stderr[-300:]))
        # audit 34: diff, drift and timelapse titled a model with no title by its file name; render titles it by its root view's
        # title (page_model, as visual.py's load_map). The root view: the first with no parent, else the first
        g = t / "repo"; g.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        sh("init", "-q")
        base = {"nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"id": "e1", "from": "a", "to": "b"}],
                "views": [{"id": "sub", "title": "Inside", "parent": "main", "nodeIds": ["a"]}, {"id": "main", "title": "Shop <b>&amp;", "nodeIds": ["a", "b"]}]}
        (g / "untitled.json").write_text(json.dumps(base)); sh("add", "."); sh("commit", "-qm", "one")
        (g / "untitled.json").write_text(json.dumps({**base, "nodes": base["nodes"] + [{"id": "c", "label": "C"}],
                                                      "views": [base["views"][0], {**base["views"][1], "nodeIds": ["a", "b", "c"]}]})); sh("add", "."); sh("commit", "-qm", "two")
        (g / "before.json").write_text(json.dumps(base)); (g / "seen.json").write_text(json.dumps([{"from": "b", "to": "a", "count": 3}]))
        (g / "bare.json").write_text(json.dumps({**base, "views": [{"id": "main", "nodeIds": ["a", "b"]}]}))
        rs = {"render": run("render", "untitled.json", "--out", "render.html", "--no-check", cwd=g), "diff": run("diff", "before.json", "untitled.json", "--out", "diff.html", cwd=g),
              "drift": run("drift", "untitled.json", "seen.json", "--out", "drift.html", cwd=g), "timelapse": run("timelapse", "untitled.json", "--out", "timelapse.html", cwd=g),
              "bare": run("diff", "before.json", "bare.json", "--out", "bare.html", cwd=g)}
        title = lambda k: (re.findall(r"<title>([^<]*)</title>", (g / f"{k}.html").read_text(encoding="utf-8")) or [None])[0] if (g / f"{k}.html").is_file() else None
        got = {k: title(k) for k in rs}
        ok("diff, drift and timelapse · a model with no title is titled by its root view's title, as render titles it, else by its file's name (audit 34)",
           got == {"render": "Shop &lt;b&gt;&amp;amp;", "diff": "Shop &lt;b&gt;&amp;amp;: what changed", "drift": "Shop &lt;b&gt;&amp;amp;: drawn vs. seen",
                   "timelapse": "Shop &lt;b&gt;&amp;amp;", "bare": "bare: what changed"} and all(r.returncode == 0 for r in rs.values()),
           (got, {k: r.stderr[-300:] for k, r in rs.items() if r.returncode}))
if part("audit 35"):
    # audit 35: the round-34 rule for a line between two members of one card dropped every line from a card to itself, so a
    # state's added self-transition (a recursive association, a reflexive call) left the sketch with no line and no mark
    before = {"nodes": [{"id": "s", "label": "Idle", "kind": "state"}, {"id": "t", "label": "<b>Run</b>", "members": [{"id": "t.p"}, {"id": "t.q"}]}],
              "edges": [{"id": "go", "from": "s", "to": "t", "label": "go"}], "views": [{"id": "v", "nodeIds": ["s", "t"]}]}
    after = json.loads(json.dumps(before))
    after["edges"] += [{"id": "tick", "from": "s", "to": "s", "label": "tick"}, {"id": "self", "from": "t", "to": "t", "label": "<img src=//e.example/x.png>"},
                       {"id": "pq", "from": "t.p", "to": "t.q", "label": "inner"}]
    d = u.js("diff", before, after)
    sk = u.sketch(d["model"])
    ok("diff --base · an added line from a card to itself is sketched and marked; one between two members of a card is still not (audit 35)",
       sk[2:6] == ['  n0["Idle"]', '  n1["#lt;b#gt;Run#lt;/b#gt;"]', '  n0 -->|"tick"| n0', '  n1 -->|"#lt;img src=//e.example/x.png#gt;"| n1']
       and "  linkStyle 0 stroke:#1a7f37,stroke-width:2px" in sk and "  linkStyle 1 stroke:#1a7f37,stroke-width:2px" in sk
       and sum("-->" in x or "-.->" in x for x in sk) == 2 and not any("inner" in x for x in sk), (d["summary"], sk))
    gone = u.sketch(u.js("diff", after, before)["model"])
    ok("diff --base · a removed line from a card to itself is sketched dashed (audit 35)",
       '  n0 -.->|"tick"| n0' in gone and "  linkStyle 0 stroke:#cf222e,stroke-width:2px" in gone, gone)
if part("audit 36"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        run = lambda *x, cwd=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=cwd)
        # audit 36: upstream_view listed a schema version 2 model's members with a recursive walk, so members nested 1,000
        # deep ended render (and diff, drift, the MCP page) in a RecursionError traceback; the core draws them since round 35
        def deep(n, version):
            m = {"id": f"m{n}", "label": "<img src=//e.example/t.png>"}
            for i in range(n - 1, 0, -1):
                m = {"id": f"m{i}", "label": f"m{i}", "members": [m, {"id": f"k{i}"}, 7, None]}
            return {**({"schemaVersion": 2} if version == 2 else {}), "title": "deep", "nodes": [{"id": "a", "label": "A", "members": [m]}, {"id": "b", "label": "B"}],
                    "edges": [{"from": "a", "to": "b"}, *([{"from": f"m{n}", "to": "b"}] if version == 2 else [])], "views": [{"id": "v", "title": "V", "nodeIds": ["a", "b"]}]}
        rs = {}
        for v in (1, 2):
            (t / f"deep{v}.json").write_text(json.dumps(deep(2500, v)))
            rs[v] = run("render", str(t / f"deep{v}.json"), "--out", str(t / f"deep{v}.html"), "--no-check")
        page = (t / "deep2.html").read_text(encoding="utf-8") if (t / "deep2.html").is_file() else ""
        ok("render · a schema version 2 model whose members nest 2,500 deep is drawn, as a version-1 one is, with no traceback (audit 36)",
           all(r.returncode == 0 and "Traceback" not in r.stderr for r in rs.values()) and "m2500" in page and "<img src=//e.example" not in page,
           {k: r.stderr[-400:] for k, r in rs.items()})
        seen = [n["id"] for n in u.upstream_view({"schemaVersion": 2, "nodes": [{"id": "a", "members": [{"id": "a.1", "members": [{"id": "a.1.x"}]}, {"id": "a.2"}, "s", {"id": 3}]},
                                                                         {"id": "b", "members": [{"id": "b.1"}]}], "views": []})["nodes"]]
        ok("render · upstream's copy lists members in document order, at any depth, skipping ones with no string id (audit 36)",
           seen == ["a", "b", "a.1", "a.1.x", "a.2", "b.1"], seen)
        # audit 36: diff --base with a folder pathspec read a changed Markdown guide that names "nodes" and "views" as a model
        # that no longer parses: the Action said a model was broken and commented on the pull request
        g = t / "repo"; (g / "docs").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        sh("init", "-q")
        (g / "docs" / "map.json").write_text((ROOT / "tests" / "fixtures" / "integration.json").read_text(encoding="utf-8"))
        (g / "docs" / "model.md").write_text('# Model\n\nA model has `"nodes"` and `"views"`: <img src=//e.example/t.png>\n')
        (g / "docs" / "notes.txt").write_text('{"nodes": [], "views": [')
        (g / "docs" / "cut.JSON").write_text('{"nodes": [], "views": []}')
        sh("add", "."); sh("commit", "-qm", "one")
        (g / "docs" / "model.md").write_text('# Model\n\n`"nodes"`, `"edges"` and `"views"` <<<<<<< HEAD\n')
        (g / "docs" / "notes.txt").write_text('{"nodes": [], "views": [], ')
        (g / "docs" / "cut.JSON").write_text('<<<<<<< HEAD\n{"nodes": [], "views": []}')
        r = run("diff", "--base", "HEAD", "--out", str(t / "pr"), "--models", "docs", cwd=g)
        said = json.loads(r.stdout) if r.returncode == 0 else None
        md = (t / "pr" / "summary.md").read_text(encoding="utf-8") if (t / "pr" / "summary.md").is_file() else ""
        ok("diff --base · a changed file not named .json under a folder pathspec is no model that cannot be read; a cut .JSON model still is (audit 36)",
           said is not None and [x["file"] for x in said] == ["docs/cut.JSON"] and "error" in said[0] and "model.md" not in md and "notes.txt" not in md
           and "e.example" not in md, (r.stderr[-400:], said, md))
if part("audit 40"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        # audit 40: an author key too long for a file name ended upstream's avatar loop in an OSError, so every author after it
        # lost a picture already cached, and render blamed the cache folder; a key holding ? or / fetched another github.com
        # address, and two keys that differ only there shared one cached picture (x?y and x_y). A key that is no GitHub login
        # gets no picture; the others theirs, in the model's order
        cache = t / "home" / ".cache" / "visual" / "avatars"; cache.mkdir(parents=True)
        png = b"\x89PNG\r\n\x1a\n" + b"\0" * 200
        for f in ("octocat@96.png", "x_y@96.png", "a_b_c@96.png", "x-y@96.png"):
            (cache / f).write_bytes(png)
        who = {"q" * 300: {"name": "Long"}, "x?y": {"name": "Query"}, "a/b/c": {"name": "Path"}, "x-y": {"name": "Dash"}, "-x": {"name": "Lead"},
               "__proto__": {"name": "Proto"}, "octocat": {"name": "Octo"}}
        m = {"title": "m", "authors": who, "nodes": [{"id": "a", "label": "A", "author": "octocat"}], "views": [{"id": "v", "nodeIds": ["a"]}]}
        (t / "av.json").write_text(json.dumps(m))
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(t / "av.json"), "--out", str(t / "av.html"), "--no-check"],
                           capture_output=True, text=True, env={**os.environ, "HOME": str(t / "home"), "UMLIMATOR_OFFLINE": "1"})
        page = (t / "av.html").read_text(encoding="utf-8") if (t / "av.html").is_file() else ""
        got = json.loads(u.DATA.search(page).group(1)).get("authors", {}) if page else {}
        pic = {k: str((x or {}).get("avatar", "")).startswith("data:image/png") for k, x in got.items()}
        ok("render · an author key that is no GitHub login gets no picture and stops no other author's; the cache folder is not blamed (audit 40)",
           r.returncode == 0 and list(got) == list(who) and pic == {k: k in ("octocat", "x-y") for k in who} and "cannot keep" not in r.stderr,
           (r.stderr[-400:], pic))
        # a real cache failure is still said: a home that is a file
        (t / "file-home").write_text("x")
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(t / "av.json"), "--out", str(t / "av2.html"), "--no-check"],
                           capture_output=True, text=True, env={**os.environ, "HOME": str(t / "file-home"), "UMLIMATOR_OFFLINE": "1"})
        ok("render · a cache folder it cannot make is still said in one line (audit 40)", r.returncode == 0 and "cannot keep the authors' pictures" in r.stderr, r.stderr[-400:])
if part("audit 41"):
    with tempfile.TemporaryDirectory() as tmp:
        # audit 41: on a disk that ignores case, a model renamed only in case and edited enough that git pairs no rename (D Map.json,
        # A map.json) had its deleted name read from the file that replaced it: "Map.json: renames A to A2", and map.json added
        # too. Map.json is read as removed. A model whose name git gives composed and the disk may keep decomposed (Café) is
        # still read as edited, not removed
        import unicodedata
        g = Path(tmp) / "g41"; g.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.precomposeunicode=true", *x], cwd=g, capture_output=True)
        two41 = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"id": "e", "from": "a", "to": "b"}],
                 "views": [{"id": "main", "nodeIds": ["a", "b"]}]}
        cafe = unicodedata.normalize("NFD", "Café.json")
        (g / "Map.json").write_text(json.dumps(two41)); (g / cafe).write_text(json.dumps(two41)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        sh("mv", "Map.json", "map.json")
        (g / "map.json").write_text(json.dumps(two41 | {"nodes": [{"id": "a", "label": "A2"}, two41["nodes"][1]]}))
        (g / cafe).write_text(json.dumps(two41 | {"nodes": [{"id": "a", "label": "A3"}, two41["nodes"][1]]}))
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        said = {unicodedata.normalize("NFC", x["file"]): x.get("summary") or x.get("error") for x in json.loads(r.stdout or "[]")}
        folds = (g / "MAP.JSON").exists()  # the disk ignores case: the case the bug lives in
        old = said.get("Map.json") or []
        ok("diff --base · a model git says was deleted is read as removed, not from a file of its name in another case; a decomposed name is still read (audit 41)",
           r.returncode == 0 and set(said) == {"Map.json", "map.json", "Café.json"} and "removes A" in old and not any("renames" in x for x in old)
           and "renames A to A3" in (said.get("Café.json") or []), (folds, said, r.stderr[-400:]))
if part("audit 42"):
    with tempfile.TemporaryDirectory() as tmp:
        # audit 42: absence is git's word (a D row), not the disk's spelling. On a disk that ignores case, a model renamed in case
        # with a plain mv (git still says M Map.json, the disk holds map.json) and a model in a folder git spells docs/ where the
        # checkout made Docs/ (M docs/y.json) were read as removed: "removes A", "removes B", the whole map drawn deleted. Each is
        # read as edited; a D row is still read as removed, and a hostile name (a pathspec's magic, a dot-dot) reads nothing else
        g = Path(tmp) / "g42"; g.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        two42 = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"id": "e", "from": "a", "to": "b"}],
                 "views": [{"id": "main", "nodeIds": ["a", "b"]}]}
        ed = lambda lab: json.dumps(two42 | {"nodes": [{"id": "a", "label": lab}, two42["nodes"][1]]})
        sh("init", "-q"); (g / "Map.json").write_text(json.dumps(two42)); (g / "Docs").mkdir(); (g / "Docs" / "a.json").write_text(json.dumps(two42))
        (g / "gone.json").write_text(json.dumps(two42)); (g / ":(glob)*.json").write_text(json.dumps(two42)); sh("add", ".")
        y = subprocess.run(["git", "hash-object", "-w", "--stdin"], cwd=g, input=json.dumps(two42), capture_output=True, text=True).stdout.strip()
        sh("update-index", "--add", "--cacheinfo", f"100644,{y},docs/y.json"); sh("commit", "-qm", "one")
        folds = (g / "MAP.JSON").exists()  # the disk ignores case: the case the bug lives in
        if folds:
            (g / "Map.json").rename(g / "map.json"); sh("checkout", "-q", "--", "docs/y.json")
        (g / ("map.json" if folds else "Map.json")).write_text(ed("A2"))
        (g / ("Docs" if folds else "docs") / "y.json").parent.mkdir(exist_ok=True); (g / ("Docs" if folds else "docs") / "y.json").write_text(ed("A3"))
        (g / "gone.json").unlink(); (g / ":(glob)*.json").write_text(ed("A4"))
        st = sh("status", "--short").stdout
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        said = {x["file"]: x.get("summary") or x.get("error") for x in json.loads(r.stdout or "[]")}
        ok("diff --base · a model git tracks as modified is read as edited when the disk spells its name or folder in another case; a D row is removed (audit 42)",
           r.returncode == 0 and said.get("Map.json") == ["renames A to A2"] and said.get("docs/y.json") == ["renames A to A3"]
           and said.get(":(glob)*.json") == ["renames A to A4"] and "removes A" in (said.get("gone.json") or []) and "Docs/a.json" not in said, (folds, st, said, r.stderr[-400:]))
if part("audit 44"):
    with tempfile.TemporaryDirectory() as tmp:
        # audit 44: the link check ran before the model check, so any changed .json that is a symbolic link (a monorepo's shared
        # tsconfig.json) was a map that "cannot be read", and the Action posted a Map changes comment. Only a file that could be a
        # model is said: one that was a model at --base, a link to a model inside the checkout, or a link out named .json (a
        # target outside is never opened, so it is judged by its name alone: audit 45's security review)
        g = Path(tmp) / "g44"; far = Path(tmp) / "g44-outside"; (g / "shared").mkdir(parents=True); far.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        m44 = {"title": "t", "nodes": [{"id": "a", "label": "A"}], "edges": [], "views": [{"id": "main", "nodeIds": ["a"]}]}
        (g / "shared" / "tsconfig.json").write_text('{"compilerOptions": {}}'); (g / "shared" / "map.json").write_text(json.dumps(m44))
        (g / "was.json").write_text(json.dumps(m44)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "base")
        (far / "x.json").write_text('{"nodes": [], "views": [], "title": "OUTSIDE-44"}'); (far / "cfg.json").write_text('{"extends": "OUTSIDE-44"}')
        (g / "tsconfig.json").symlink_to("shared/tsconfig.json")  # a config linked in: not said
        (g / "eslint.json").symlink_to(far / "cfg.json")  # a link out named .json: said by its name, never opened
        (g / "dangling.json").symlink_to(far / "none.json")  # a dangling link out named .json: said the same way
        (g / "linked-map.json").symlink_to("shared/map.json")  # a link to a model inside the checkout: said, not read
        (g / "was.json").unlink(); (g / "was.json").symlink_to(far / "x.json")  # a model at --base, now a link out: said, not read
        (g / "__proto__.json").symlink_to("shared/tsconfig.json"); (g / "loop.json").symlink_to("loop.json")  # hostile names and a loop
        sh("add", "-A"); sh("commit", "-qm", "pr")
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD~1', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        said = {x["file"]: x.get("error") for x in json.loads(r.stdout or "[]")}
        md = (g / "out" / "summary.md").read_text() if (g / "out" / "summary.md").is_file() else ""
        ok("diff --base · a symbolic link inside the checkout that is no map model (a shared tsconfig.json) is not said; one to a model, a model at --base, or a link out named .json is, never read (audits 44, 45)",
           r.returncode == 0 and sorted(said) == ["dangling.json", "eslint.json", "linked-map.json", "was.json"] and all("symbolic link" in (w or "") for w in said.values())
           and "tsconfig" not in md and "OUTSIDE-44" not in md + "".join(f.read_text() for f in (g / "out").glob("*.html")), (said, md, r.stderr[-400:]))
        # audit 44: render printed the engine's counts, which call any problem holding " cross" a crossing: a broken rule titled
        # "... cross into ..." was a crossing, and rules had no key. render counts each problem as check does on the same page;
        # a hostile view id and card label (": ", "cross", a rule's words) change nothing
        for vid, lab in (("v", "Web"), ("a: b cross", 'Web breaks rule "x" cross')):
            m = {"title": "Cross words", "nodes": [{"id": "web", "label": lab, "kind": "frontend"}, {"id": "db", "label": "Orders DB", "kind": "database"}],
                 "edges": [{"from": "web", "to": "db", "label": "reads across"}],
                 "rules": [{"id": "r1", "title": "Apps never cross into a database", "from": {"kind": "frontend"}, "to": {"kind": "database"}}],
                 "views": [{"id": vid, "title": "V", "nodeIds": ["web", "db"]}]}
            (Path(tmp) / "cross.json").write_text(json.dumps(m)); page = Path(tmp) / "cross.html"
            rend = cli("render", str(Path(tmp) / "cross.json"), "--out", str(page))
            r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "check", str(page)], capture_output=True, text=True)
            i = r.stdout.find("{"); chk = json.loads(r.stdout[i:]) if i >= 0 else {}
            ok(f"render · its counts are check's on the same page: a broken rule under rules, never crossings (audit 44, view {vid!r})",
               rend is not None and r.returncode == 1 and (rend.get("counts") or {}).get("rules") == 1 and rend["counts"].get("crossings") == 0
               and rend["counts"] == chk.get("counts"), (rend, chk, r.stderr[-300:]))
        # --no-check: no counts claimed
        rend = cli("render", str(Path(tmp) / "cross.json"), "--out", str(page), "--no-check")
        ok("render --no-check · claims no counts (audit 44)", rend is not None and rend.get("counts") is None and rend.get("checked") is False, rend)
if part("audit 45"):
    # audit 45: shared lines, labels on nodes, text overflow, lanes and overlapping edge labels were other, and none could be ignored
    ov = ['view a: edges A→B and C→D share a line', 'view a: edge label "x" covers node "Y"', 'view a: text "x" overlaps node "Y"',
          'view a: text "Long" overflows node "Y"', 'view a: chip "c" overflows node "Y"', 'view a: text "t" overflows the shape of node "Y"',
          'view a: family title "F" overflows its box', 'view a: lane "Ops": header covers node "Y"', 'view a: lanes "A" and "B" overlap',
          'view a: lane "Ops": node "Y" sticks out', 'view a: lane "Ops": header crossed by edge A→B', 'view a: edge labels "p" and "q" overlap',
          'view a: lane "edges A→B and C→D share a line": node "Y" sticks out']
    want = ["sharedLines", "labelOnNode", "labelOnNode", "overflow", "overflow", "overflow", "overflow", "lanes", "lanes", "lanes", "lanes",
            "labelsOverlap", "lanes"]
    c = u.counts_of(ov, None, ["a"])
    ok("check · shared lines, labels on nodes, overflowing text, lane problems and overlapping edge labels are each a kind, none other (audit 45)",
       [u.kind_of(o, None, ["a"]) for o in ov] == want and c["other"] == 0 and c["sharedLines"] == 1 and c["labelOnNode"] == 2 and c["lanes"] == 5
       and all(k in u.KINDS for k in want), ([u.kind_of(o, None, ["a"]) for o in ov], c))
    # audit 46: on a page that does not exist main() exits before --ignore is read, so the check ran on a real page: --ignore is
    # read before Chrome is looked for, and with no Chrome the run stops there; a bogus kind shows it reaches the validation
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "m.json").write_text(json.dumps({"title": "t", "nodes": [{"id": "a", "label": "A"}], "views": [{"id": "v", "nodeIds": ["a"]}]}))
        rend = cli("render", str(Path(tmp) / "m.json"), "--out", str(Path(tmp) / "p.html"), "--no-check")
        ign = lambda kinds: subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                                            "sys.argv = ['umlimator.py', 'check', sys.argv[2], '--ignore', sys.argv[3]]; u.main()", str(ROOT), str(Path(tmp) / "p.html"), kinds],
                                           capture_output=True, text=True)
        r, bad = ign("sharedLines,labelOnNode,overflow,labelsOverlap,lanes,right-to-left"), ign("lanes,bogusKind")
    h = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "check", "--help"], capture_output=True, text=True).stdout
    ok("check --ignore · the new kinds are known kinds, and its help names them (audit 45, on a page that exists: audit 46)",
       rend is not None and r.returncode != 0 and "unknown kind" not in r.stderr and "Chrom" in r.stderr
       and bad.returncode != 0 and "--ignore: unknown kind bogusKind" in bad.stderr
       and all(k in h for k in ("sharedLines", "labelOnNode", "overflow", "labelsOverlap", "lanes")), (r.stderr[-300:], bad.stderr[-300:], h[-400:]))
    with tempfile.TemporaryDirectory() as tmp:
        # audit 45: a pull request that links a model in from outside the checkout was dropped unsaid ("No map model changed."):
        # a link out of the checkout is judged by the name the pull request gave it, never by its target, which is never opened:
        # a link out named .json is said (a model, a config, a device, a pipe, a folder, a dangling link alike), one named
        # otherwise is not, and nothing hangs (a pipe opened would block). Opening the target to look for "nodes" and "views"
        # would let a pull request learn which files on the runner hold those words (the security review)
        g = Path(tmp) / "g45"; far = Path(tmp) / "g45-outside"; (g / "maps").mkdir(parents=True); far.mkdir()
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        sh("init", "-q"); sh("commit", "-q", "--allow-empty", "-m", "base")
        (far / "shop.json").write_text(json.dumps({"title": "OUTSIDE-45 <img src=https://x.invalid/t.png>", "nodes": [{"id": "a", "label": "SECRET-45"}],
                                                   "views": [{"id": "main", "nodeIds": ["a"]}]}))
        (far / "big.json").write_bytes(b'{"title": "x", "nodes": [], "pad": "' + b"y" * (3 << 20) + b'", "views": []}')
        (far / "cfg.json").write_text('{"extends": "OUTSIDE-45"}'); (far / "model.md").write_text('{"nodes": [], "views": []}')
        os.mkfifo(far / "pipe")
        (g / "maps" / "shop.json").symlink_to(Path("..") / ".." / "g45-outside" / "shop.json")  # relative, out of the checkout: said
        (g / "big.json").symlink_to(far / "big.json")  # "views" 3 MiB in: said
        (g / "eslint.json").symlink_to(far / "cfg.json")  # a config out: said by its name, never opened
        (g / "doc.md").symlink_to(far / "model.md")  # not .json: not said
        (g / "zero.json").symlink_to("/dev/zero"); (g / "pipe.json").symlink_to(far / "pipe"); (g / "dir.json").symlink_to(far)
        (g / "gone.json").symlink_to(far / "none.json")
        sh("add", "-A"); sh("commit", "-qm", "pr")
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD~1', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True, timeout=120)
        said = {x["file"]: x.get("error") for x in json.loads(r.stdout or "[]")}
        md = (g / "out" / "summary.md").read_text() if (g / "out" / "summary.md").is_file() else ""
        written = md + "".join(f.read_text(errors="replace") for f in (g / "out").rglob("*") if f.is_file())
        ok("diff --base · a new symbolic link out of the checkout named .json is said and never opened; one named otherwise is not, and none hangs (audit 45)",
           r.returncode == 0 and sorted(said) == ["big.json", "dir.json", "eslint.json", "gone.json", "maps/shop.json", "pipe.json", "zero.json"] and all("symbolic link" in (w or "") for w in said.values())
           and "No map model changed" not in md and "OUTSIDE-45" not in written and "SECRET-45" not in written and "x.invalid" not in written,
           (said, md, r.stderr[-400:]))
if part("audit 51"):
    # the guide's --views values name views of the page its block renders (audit 51: 'overview,api' and 'pic-*' named none of
    # the Umlimator atlas's, so both documented commands stopped with exit 1): each through pick(), as stills, check and pdf read it
    guide, pages, said = (ROOT / "docs" / "use" / "cli.md").read_text(), {}, []
    with tempfile.TemporaryDirectory() as t:
        for line in re.findall(r"^python3 umlimator\.py .*$", guide, re.M):
            if m := re.match(r"python3 umlimator\.py render (\S+) --out (\S+)", line):
                cli("render", str(ROOT / m.group(1)), "--out", str(Path(t) / m.group(2)), "--no-check"); pages[m.group(2)] = Path(t) / m.group(2)
            if v := re.search(r"--views '?([^' ]+)'?", line):
                page = re.match(r"python3 umlimator\.py \w+ (\S+)", line).group(1)
                try:
                    said.append((line, page in pages and bool(u.pick(str(pages[page]), v.group(1)))))
                except SystemExit as e:
                    said.append((line, str(e)))
    ok("docs/use/cli.md · every --views value names views of the page its block renders (audit 51)",
       len(said) >= 2 and all(r is True for _, r in said), said)
if part("audit 54 tools"):
    # audit 54: a card's or a line's change an author wrote as a list or an object ended diff --base (and the diff Action) in
    # TypeError: unhashable type, before summary.md, for every model of the pull request; the sketch draws a string mark only
    odd = [[1], {}, {"a": 1}, 3, None]
    sks = [u.sketch({"nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B", "change": c}, {"id": "c", "label": "C", "change": "added"}],
                     "edges": [{"from": "a", "to": "b", "change": c}, {"from": "a", "to": "c", "change": c}, {"from": "b", "to": "c", "change": "removed"}],
                     "views": [{"id": "v", "nodeIds": ["a", "b", "c"]}]}) for c in odd]
    ok("diff --base · a card's or a line's change that is a list, an object or a number is no mark in the sketch, and the sketch is drawn (audit 54)",
       all(sk[:2] == ["```mermaid", "flowchart LR"] and '  n2["C"]:::added' in sk and '  n1["B"]' in sk and "  n1 -.-> n2" in sk and "  n0 --> n2" in sk
           and not any("n0 --> n1" in x for x in sk) and sum("linkStyle" in x for x in sk) == 1 for sk in sks), sks)
    # audit 54: the map-repo skill's pin moved to v0.43.0 and v0.44.0 with plugin.json kept at 0.1.15, so Claude Code offered no
    # update and installed skills ran the 0.42.0 pin; each pin is recorded here with the plugin version it shipped in, so a pin
    # move without a version bump fails until both are recorded
    shipped = {"0.42.0-847d167": "0.1.15", "0.44.0-679af7d": "0.1.16", "0.45.0-ed90345": "0.1.17", "0.46.0-48a7c23": "0.1.18", "0.46.1-b16e8de": "0.1.19", "0.47.0-2c1ea28": "0.1.20"}
    launcher = (ROOT / "plugins" / "umlimator" / "skills" / "map-repo" / "scripts" / "cli.py").read_text(encoding="utf-8")
    pin = re.search(r'REF, SHA = "([^"]+)"', launcher).group(1)
    plugin = json.loads((ROOT / "plugins" / "umlimator" / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))["version"]
    ok("map-repo · each pin of the skill's CLI ships in a plugin version of its own: plugin.json's version is the one recorded with the pin (audit 54)",
       shipped.get(pin) == plugin and len(set(shipped.values())) == len(shipped)
       and list(shipped.values()) == sorted(shipped.values(), key=lambda v: tuple(map(int, v.split(".")))), (pin, plugin, shipped))
if part("audit 56 diff"):
    # audit 56: a removed view comes back from diff() with its cards marked removed there and copies of its model lines marked
    # removed (the diff page draws it gone); the sketch drew those cards and lines as removed, though they stay in the model
    # and in the other views. What was the view's own (its cards, its lines) went with it, and is still sketched removed
    nodes = [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}, {"id": "c", "label": "C"}]
    lines = [{"id": "ab", "from": "a", "to": "b", "label": "one"}, {"id": "bc", "from": "b", "to": "c", "label": "two"}]
    main = {"id": "main", "title": "Main", "nodeIds": ["a", "b", "c"]}
    for v2 in ({"id": "v2", "title": "Two", "nodeIds": ["b", "c"]}, {"id": "v2", "title": "Two", "nodeIds": ["b", "c"], "edges": ["bc"]},
               {"id": "v2", "title": "Two", "nodeIds": ["b", "c"], "nodeOverrides": {"b": {"label": "B here"}}}):
        b5, a5 = {"title": "T", "nodes": nodes, "edges": lines, "views": [main, v2]}, {"title": "T", "nodes": nodes, "edges": lines, "views": [main]}
        d = u.js("diff", b5, a5)
        sk = u.sketch(d["model"], after=a5)
        ok("diff --base · the sketch of a removed view marks none of the cards and lines it shared with the model (audit 56)",
           d["summary"] == ["removes the view Two"] and sk == [] and u.sketch(u.js("diff", a5, b5)["model"], after=b5) == [], (v2, d["summary"], sk))
    # its own card and line went with it: sketched removed; and a card the model lost with it too
    own = {"id": "v2", "title": "Two", "nodeIds": ["b", "c", "x"], "nodes": [{"id": "x", "label": "X"}], "edges": [{"id": "bx", "from": "b", "to": "x", "label": "own"}]}
    b6, a6 = {"title": "T", "nodes": nodes, "edges": lines, "views": [main, own]}, {"title": "T", "nodes": nodes, "edges": lines, "views": [main]}
    sk = u.sketch(u.js("diff", b6, a6)["model"], after=a6)
    ok("diff --base · the sketch of a removed view marks its own card and line removed, the shared ones not (audit 56)",
       '  n1["X"]:::removed' in sk and '  n0 -.->|"own"| n1' in sk and '  n0["B"]' in sk and not any('"two"' in x or '"C"' in x for x in sk), sk)
    gone = {"title": "T", "nodes": nodes[:2], "edges": lines[:1], "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"]}]}
    sk = u.sketch(u.js("diff", b6, gone)["model"], after=gone)
    ok("diff --base · a removed view's card the model lost too is still sketched removed (audit 56)",
       any('["C"]:::removed' in x for x in sk) and any('-.->|"two"|' in x for x in sk), sk)
    # the CLI's diff --base passes the model after to the sketch
    with tempfile.TemporaryDirectory() as tmp:
        g = Path(tmp)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        sh("init", "-q"); (g / "m.json").write_text(json.dumps(b5)); sh("add", "."); sh("commit", "-qm", "one"); (g / "m.json").write_text(json.dumps(a5))
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        md = (g / "out" / "summary.md").read_text(encoding="utf-8") if (g / "out" / "summary.md").is_file() else ""
        ok("diff --base · the summary of a removed view sketches no card or line it shared (audit 56)",
           "removes the view Two" in md and ":::removed" not in md and "-.->" not in md, (r.stderr[-400:], md))
if part("audit 57 diff"):
    # audit 57: a removed view's copies of its model lines are the lines as they were before the change; the sketch matched
    # them against the model after only, so a line re-pointed, or one with no id edited, while that view went was sketched
    # removed beside its changed self
    nodes = [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}, {"id": "c", "label": "C"}]
    views = [{"id": "main", "title": "Main", "nodeIds": ["a", "b", "c"]}, {"id": "side", "title": "Side", "parent": "main", "nodeIds": ["a", "b", "c"]}]
    for why, line, edit in (("re-pointed", {"id": "e1", "from": "a", "to": "b", "label": "calls"}, {"to": "c"}),
                            ("no id, relabelled", {"from": "a", "to": "b", "label": "calls", "style": "dashed"}, {"label": "rings"}),
                            ("no id, re-pointed", {"from": "a", "to": "b", "label": "calls"}, {"to": "c"})):
        b7 = {"title": "T", "nodes": nodes, "edges": [line], "views": views}
        a7 = {"title": "T", "nodes": nodes, "edges": [{**line, **edit}], "views": views[:1]}
        same = {**b7, "views": views[:1]}
        d = u.js("diff", b7, a7)
        sk, plain = u.sketch(d["model"], after=a7, before=b7), u.sketch(u.js("diff", same, a7)["model"], after=a7, before=same)
        ok(f"diff --base · a line {why} while a view that showed it is removed is sketched once, changed, not removed too (audit 57)",
           "removes the view Side" in d["summary"] and sk == plain and (why == "no id, re-pointed" or not any("-.->" in x for x in sk)), (d["summary"], sk, plain))
    # the CLI's diff --base passes the model before to the sketch
    b7 = {"title": "T", "nodes": nodes, "edges": [{"from": "a", "to": "b", "label": "calls"}], "views": views}
    a7 = {"title": "T", "nodes": nodes, "edges": [{"from": "a", "to": "b", "label": "rings"}], "views": views[:1]}
    with tempfile.TemporaryDirectory() as tmp:
        g = Path(tmp)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True, text=True)
        sh("init", "-q"); (g / "m.json").write_text(json.dumps(b7)); sh("add", "."); sh("commit", "-qm", "one"); (g / "m.json").write_text(json.dumps(a7))
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        md = (g / "out" / "summary.md").read_text(encoding="utf-8") if (g / "out" / "summary.md").is_file() else ""
        ok("diff --base · the summary of a removed view sketches a line it shared and the change relabelled once, not removed (audit 57)",
           "removes the view Side" in md and '-->|"rings"|' in md and "-.->" not in md, (r.stderr[-400:], md))
if part("audit 55 tools"):
    # audit 55: diff() writes a marked copy of a model line into each view that lists lines, and the sketch drew the model's
    # line and every copy, so one line came twice (a live copy beside a removed one, or the same mark twice); and a card a view
    # takes out or puts in is marked only in that view's nodeOverrides, which the sketch never read
    nodes = [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}, {"id": "c", "label": "C"}]
    lines = [{"id": "ab", "from": "a", "to": "b", "label": "one"}, {"id": "bc", "from": "b", "to": "c", "label": "two"}]
    two = lambda ids: [{"id": "main", "title": "Main", "nodeIds": ids}, {"id": "two", "title": "Two", "parent": "main", "nodeIds": ids}]
    listed = lambda es, b="B": {"title": "T", "nodes": [*nodes[:1], {"id": "b", "label": b}, *nodes[2:]], "edges": lines,
                                "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b", "c"], "edges": es}]}
    sk = lambda b, a: u.sketch(u.js("diff", b, a)["model"])
    out_listed = sk(listed(["ab", "bc"]), listed(["ab"], "B2"))  # a line taken out of a view's list, its card renamed
    out_two = sk({"title": "T", "nodes": nodes, "edges": lines, "views": two(["a", "b", "c"])}, {"title": "T", "nodes": nodes, "edges": lines, "views": two(["a", "b"])})
    in_two = sk({"title": "T", "nodes": nodes, "edges": lines, "views": two(["a", "b"])}, {"title": "T", "nodes": nodes, "edges": lines, "views": two(["a", "b", "c"])})
    bare = [{k: v for k, v in e.items() if k != "id"} for e in lines]  # lines with no id, as a map's: copied into each view too
    no_id = sk({"title": "T", "nodes": nodes, "edges": bare, "views": two(["a", "b", "c"])}, {"title": "T", "nodes": nodes, "edges": bare[1:], "views": two(["a", "b"])})
    drawn = lambda sk_, arrow: sum(arrow in x for x in sk_)
    ok("diff --base · the sketch draws a line once: a view's marked copy wins over the model's line, and two views' copies are one (audit 55)",
       drawn(out_listed, '|"two"|') == 1 and drawn(out_listed, ' -.->|"two"| ') == 1 and drawn(out_two, '|"two"|') == 1
       and drawn(in_two, '|"two"|') == 1 and sum("linkStyle" in x for x in out_two) == 1 and sum("linkStyle" in x for x in in_two) == 1
       and drawn(no_id, '|"one"|') == 1 and drawn(no_id, '|"two"|') == 1 and sum("linkStyle" in x for x in no_id) == 2,
       (out_listed, out_two, in_two, no_id))
    one = lambda ids: {"title": "T", "nodes": nodes, "edges": lines, "views": [{"id": "main", "title": "Main", "nodeIds": ids}]}
    taken, put = sk(one(["a", "b", "c"]), one(["a", "b"])), sk(one(["a", "b"]), one(["a", "b", "c"]))
    # one card taken out of one view and put into another: 'changed'
    moved = u.sketch({"nodes": nodes, "edges": [], "views": [{"id": "v", "nodeIds": ["a"], "nodeOverrides": {"a": {"change": "removed"}}},
                                                            {"id": "w", "nodeIds": ["a"], "nodeOverrides": {"a": {"change": "added"}}}]})
    ok("diff --base · the sketch marks a card a view takes out or puts in, as diff() marks it in the view's nodeOverrides (audit 55)",
       '  n1["C"]:::removed' in taken and '  n1["C"]:::added' in put and '  n0["A"]:::changed' in moved, (taken, put, moved))
    # audit 54 finding 7: the import table said a person becomes kind frontend (external when external); the importers write
    # person, and user for an external one
    with tempfile.TemporaryDirectory() as t:
        (Path(t) / "p.puml").write_text('@startuml\n!include <C4/C4_Context>\nPerson(shopper, "Shopper")\nPerson_Ext(guest, "Guest")\n'
                                        'System(shop, "Shop")\nRel(shopper, shop, "Uses")\nRel(guest, shop, "Uses")\n@enduml\n', encoding="utf-8")
        subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "import", str(Path(t) / "p.puml"), "--out", str(Path(t) / "p.json")], capture_output=True, text=True)
        kinds = {n["id"]: n.get("kind") for n in json.loads((Path(t) / "p.json").read_text(encoding="utf-8"))["nodes"]}
    row = next((x for x in (ROOT / "docs" / "module-api.md").read_text(encoding="utf-8").splitlines() if x.strip().startswith("| A person (")), "").strip()
    said = re.findall(r"`(\w+)`", row.split("|")[2]) if row.count("|") > 2 else []
    ok("docs/module-api.md · the import table gives a person the kinds the importer writes (audit 54 finding 7)",
       kinds.get("shopper") == "person" and kinds.get("guest") == "user" and said[:2] == ["person", "user"], (kinds, row))
if part("audit 60 no git"):
    # audit 60: on a machine with Python (and Node) but no git, render, diff and drift ended in a FileNotFoundError traceback
    # and wrote nothing (page_model's git call, then the engine's load_map); git is no requirement of theirs. diff --base and
    # timelapse, which read git's history, say so in one line
    with tempfile.TemporaryDirectory() as t:
        t = Path(t); bare = t / "bin"; bare.mkdir()
        (bare / "python3").symlink_to(sys.executable)
        if shutil.which("node"):
            (bare / "node").symlink_to(shutil.which("node"))
        m = {"title": "No git", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b", "label": "calls"}],
             "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"]}]}
        (t / "m.json").write_text(json.dumps(m), encoding="utf-8")
        (t / "n.json").write_text(json.dumps({**m, "nodes": [*m["nodes"], {"id": "c", "label": "C"}], "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b", "c"]}]}), encoding="utf-8")
        env = {**os.environ, "PATH": str(bare)}
        go = lambda *x: subprocess.run([str(bare / "python3"), str(ROOT / "umlimator.py"), *x], cwd=t, env=env, capture_output=True, text=True)
        r = go("render", "m.json", "--out", "m.html", "--no-check")
        ok("render · with no git installed the page is written, the model's folder its root (audit 60)",
           r.returncode == 0 and (t / "m.html").is_file() and "Traceback" not in r.stderr, r.stderr[-600:])
        r = go("diff", "m.json", "n.json", "--out", "d.html")
        ok("diff · two files with no git installed: the page is written (audit 60)",
           r.returncode == 0 and (t / "d.html").is_file() and '"adds C"' in r.stdout and "Traceback" not in r.stderr, (r.stdout[-300:], r.stderr[-600:]))
        r = go("diff", "--base", "main", "--out", "e")
        ok("diff --base · with no git installed: one line, no traceback (audit 60)",
           r.returncode == 1 and r.stderr.strip() == "diff --base needs git, and none is installed", r.stderr[-600:])
        r = go("timelapse", "m.json", "--out", "tl.html")
        ok("timelapse · with no git installed: one line, no traceback (audit 60)",
           r.returncode == 1 and r.stderr.strip() == "timelapse needs git, and none is installed", r.stderr[-600:])
if part("audit 74"):
    # audit 74 #4: diff --base read git's paths with the locale's code page: under Latin-1 (or ASCII), a model in a checkout
    # whose path holds a non-ASCII letter read as removed, and one whose name holds one as not changed; render's root was lost
    latin = next((x for x in subprocess.run(["locale", "-a"], capture_output=True, text=True).stdout.split() if x.lower().endswith(("iso8859-1", "iso88591"))), None) \
        if shutil.which("locale") else None
    locales = [{"LC_ALL": "C", "LANG": "C", "PYTHONUTF8": "0", "PYTHONCOERCECLOCALE": "0"}, *([{"LC_ALL": latin, "PYTHONUTF8": "0"}] if latin else [])]
    with tempfile.TemporaryDirectory() as t:
        g = Path(t) / "r\u00e9p"; (g / "docs").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        m = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}], "views": [{"id": "main", "nodeIds": ["a", "b"]}]}
        for f in ("caf\u00e9.json", "shop.json", "docs/m.json"):
            (g / f).write_text(json.dumps(m), encoding="utf-8")
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        for f in ("caf\u00e9.json", "shop.json"):
            (g / f).write_text(json.dumps(m | {"nodes": [m["nodes"][0] | {"label": "A2"}, m["nodes"][1]]}), encoding="utf-8")
        for i, env in enumerate(locales):
            r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                                "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out%d']; u.main()" % i, str(ROOT)],
                               cwd=g, capture_output=True, env={**os.environ, **env})
            md = (g / f"out{i}" / "summary.md").read_text(encoding="utf-8") if (g / f"out{i}" / "summary.md").is_file() else ""
            try:
                said = [x["file"] for x in json.loads(r.stdout)]
            except ValueError:
                said = None
            ok(f"diff --base · under {env['LC_ALL']}, a checkout path and a model name holding a non-ASCII letter: each edit is said, as under UTF-8 (audit 74)",
               r.returncode == 0 and md.count("- renames A to A2") == 2 and "**`caf\u00e9.json`**" in md and said == ["caf\u00e9.json", "shop.json"],
               (r.returncode, md, r.stderr[-400:]))
            r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", "docs/m.json", "--out", "docs/m.html", "--no-check"],
                               cwd=g, capture_output=True, env={**os.environ, **env})
            page = (g / "docs" / "m.html").read_text(encoding="utf-8") if (g / "docs" / "m.html").is_file() else ""
            ok(f"render · under {env['LC_ALL']}, in a checkout whose path holds a non-ASCII letter: the page records the checkout's root and the model's path in it (audit 74)",
               r.returncode == 0 and re.search(r'"root": ?"\.\."', page) is not None and re.search(r'"source": ?"docs/m\.json"', page) is not None, r.stderr[-400:])
            (g / "docs" / "m.html").unlink(missing_ok=True)
    # audit 74 #6: a model nested about 6,000 deep (any depth on Python 3.14) reached the module in Node, whose stack overflowed,
    # and diff --base wrote Node's stack trace (its inline script, the checkout's and the temp folder's paths) into summary.md
    with tempfile.TemporaryDirectory() as t:
        g = Path(t) / "g"; (g / "docs").mkdir(parents=True)
        sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        m = {"title": "t", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], "edges": [{"from": "a", "to": "b"}], "views": [{"id": "main", "nodeIds": ["a", "b"]}]}
        (g / "docs" / "a.json").write_text(json.dumps(m)); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / "docs" / "a.json").write_text(json.dumps(m | {"nodes": [m["nodes"][0] | {"label": "A2"}, m["nodes"][1]]}))
        for n in (6000, 9000):
            (g / "docs" / f"deep{n}.json").write_text('{"nodes":[],"views":[{"id":"v","title":"V","x":' + "[" * n + "]" * n + "}]}")
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)], cwd=g, capture_output=True, text=True)
        md = (g / "out" / "summary.md").read_text() if (g / "out" / "summary.md").is_file() else ""
        b = [subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(g / "docs" / f"deep{n}.json"), "--out", str(g / f"deep{n}.html"), "--no-check"],
                            capture_output=True, text=True) for n in (6000, 9000)]
        ok("diff --base and render · a model nested 6,000 and 9,000 deep is said in one line on every Python, never Node's stack trace (audit 74)",
           r.returncode == 0 and all(f"**`docs/deep{n}.json`**: cannot be read: it nests too deep to read" in md for n in (6000, 9000)) and "renames A to A2" in md
           and "file://" not in md and "Error" not in md and str(ROOT) not in md
           and all(x.returncode == 1 and x.stderr.strip().endswith("nests too deep to read") and "Traceback" not in x.stderr for x in b), (md, r.stderr[-300:], [x.stderr[-300:] for x in b]))
    try:  # js(): a function of the module's that fails is said as its error, not Node's stack with the module's path and the inline script
        u.js("noSuchFunction"); said = None
    except SystemExit as e:
        said = str(e.code)
    ok("js · the module failing in Node is said in one line, its error and message, with no stack, script or path (audit 74)",
       said is not None and said.startswith("TypeError: ") and "\n" not in said and "file://" not in said and str(ROOT) not in said, said)
if part("audit 75 node errors"):
    # audit 75 #1 and #4: node_error matched only a plain "Name: " header, so Node's coded errors ("TypeError [ERR_X]: "),
    # a subclass's "FooBar [Error]: ", a thrown string or object and an out-of-memory abort were said as stderr's last line:
    # Node's version banner, or a native stack frame with the path of a system library
    def said(code, *flags):
        r = subprocess.run(["node", *flags, "--input-type=module", "-e", code], capture_output=True, text=True)
        return r.returncode, u.node_error(r.stderr, r.returncode)
    shapes = {"import fs from 'fs'; fs.readFileSync(null)": 'TypeError [ERR_INVALID_ARG_TYPE]: The "path" argument must be of type string',
              "Buffer.alloc(-1)": 'RangeError [ERR_OUT_OF_RANGE]: The value of "size" is out of range.',
              "await import('nonexistent-pkg-umlimator')": "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'nonexistent-pkg-umlimator'",
              "class FooBar extends Error {}; throw new FooBar('x')": "FooBar [Error]: x",
              "Promise.reject(5)": "UnhandledPromiseRejection: ", "throw 'boom'": "Uncaught boom", "throw {a: 1}": "Uncaught { a: 1 }",
              "throw new Error('two\\nlines')": "Error: two lines", "new URL('x')": "TypeError: Invalid URL",
              "process.stderr.write('/a/path/x\\nsomething odd\\n'); process.exit(2)": "Node failed (exit status 2): something odd",
              "process.exit(7)": "Node failed (exit status 7) and said nothing"}
    got = {c: said(c) for c in shapes}
    bad = {c: g for c, (st, g) in got.items() if st == 0 or not g.startswith(shapes[c]) or "\n" in g or "Node.js v" in g or "file:" in g or " at " in g
           or "[eval" in g or os.getcwd() in g or str(ROOT) in g}
    ok("node_error · a coded error, a subclass's, a thrown string or object, an unhandled rejection and an unknown failure are each said in one line, never Node's version, a frame or a path (audit 75)",
       not bad, bad)
    try:  # a broken install: the module js() runs is missing
        u.js("diff", {}, {}, module=Path(tempfile.gettempdir()) / "no-such-umlimator" / "umlimator-all.js"); gone = None
    except SystemExit as e:
        gone = str(e.code)
    ok("js · a missing module is said as Node's ERR_MODULE_NOT_FOUND and its message, with no stack and not as Node's version (audit 75)",
       gone is not None and gone.startswith("Error [ERR_MODULE_NOT_FOUND]: Cannot find module ") and "\n" not in gone and "Node.js v" not in gone, gone)
    with tempfile.TemporaryDirectory() as t:  # Node out of memory: a memory-capped Node on an ordinary model
        a, b = Path(t) / "a.json", Path(t) / "b.json"
        a.write_text((ROOT / "tests" / "fixtures" / "c4-gallery.json").read_text()); b.write_text(a.read_text().replace('"label": "', '"label": "x', 1))
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", str(a), str(b), "--out", str(Path(t) / "o.html")], capture_output=True, text=True,
                           env={**os.environ, "NODE_OPTIONS": "--max-old-space-size=8"})
        ok("diff · Node out of memory is said as that in one line, never a native stack frame or a path (audit 75)",
           r.returncode == 1 and r.stderr.startswith("Node ran out of memory") and r.stderr.count("\n") <= 1 and "0x" not in r.stderr and "/" not in r.stderr.split("NODE_OPTIONS")[0], r.stderr[-500:])
if part("audit cf1"):
    # audit cf1 #6: render's guard on meta.root looked at the checkout around the cwd, visual.py records the one around the
    # model: a model in another tree, rendered into a page in this one, recorded ../../home/<name>/proj in a shared page
    def root_of(f):  # the page's meta.root, from its data
        d = re.search(r'<script id="visual-data" type="application/json">(.*?)</script>', f.read_text(encoding="utf-8"), re.S) if f.is_file() else None
        return json.loads(d.group(1).replace("<\\/", "</")).get("meta", {}).get("root") if d else None
    with tempfile.TemporaryDirectory() as t:
        t = Path(t).resolve()
        for d in ("site", "home/alice/proj", "loose/alice"):
            (t / d).mkdir(parents=True)
        for d in ("site", "home/alice/proj"):
            subprocess.run(["git", "init", "-q"], cwd=t / d, capture_output=True)
        for name in ("bookshop-c4", "uml-class"):
            shutil.copy(ROOT / "tests/fixtures" / f"{name}.json", t / "home/alice/proj" / f"{name}.json")
        shutil.copy(ROOT / "tests/fixtures/integration.json", t / "home/alice/proj/integration.json")
        shutil.copy(ROOT / "tests/fixtures/integration.json", t / "loose/alice/integration.json")
        shutil.copy(ROOT / "tests/fixtures/integration.json", t / "site/integration.json")
        go = lambda model, out, cwd: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", model, "--out", out, "--no-check"], cwd=cwd, capture_output=True, text=True)
        said = {}
        for name in ("bookshop-c4", "uml-class", "integration"):  # from another checkout, into a page in this one: relative and absolute
            r = go(f"../home/alice/proj/{name}.json", f"public/{name}.html", t / "site")
            said[name] = (r.returncode, root_of(t / "site/public" / f"{name}.html"))
        r = go(str(t / "loose/alice/integration.json"), "public/loose.html", t / "site")  # from a folder in no checkout
        said["loose"] = (r.returncode, root_of(t / "site/public/loose.html"))
        r = go("integration.json", "public/own.html", t / "site")  # the model in this checkout: its root is recorded, as before
        said["own"] = (r.returncode, root_of(t / "site/public/own.html"))
        r = go(str(t / "home/alice/proj/integration.json"), str(t / "home/alice/proj/docs/map.html"), t / "site")  # into the model's own checkout, from elsewhere
        said["theirs"] = (r.returncode, root_of(t / "home/alice/proj/docs/map.html"))
        ok("render · a model from another tree, rendered into a page in the cwd's checkout, records no path to it; a page in the model's own checkout records its root (audit cf1)",
           said == {"bookshop-c4": (0, ""), "uml-class": (0, ""), "integration": (0, ""), "loose": (0, ""), "own": (0, ".."), "theirs": (0, "..")}, said)
    # audit cf1 #7: stills followed a symbolic link at --out, or at --out/.stills, and replaced <view>.svg, .png and .json in
    # its target; diff --base's --out and diff's and drift's --stills the same: each is refused, and the target left as it was
    with tempfile.TemporaryDirectory() as t:
        t = Path(t).resolve()
        page = t / "map.html"
        made = go(str(ROOT / "tests/fixtures/integration.json"), str(page), t)
        far = t / "far"; far.mkdir(); (far / "system.svg").write_text("ORIG"); (far / "system.json").write_text('{"dummy":1}')
        (t / "linked").symlink_to(far, target_is_directory=True)
        (t / "real" ).mkdir(); (t / "real" / ".stills").symlink_to(far, target_is_directory=True)
        (t / "docs").symlink_to(far, target_is_directory=True)  # a linked parent: --out docs/stills, made in the link's target
        # another checkout (a pull request's clone) holding a committed link, named from a folder in no checkout
        (t / "clone").mkdir(); subprocess.run(["git", "init", "-q"], cwd=t / "clone", capture_output=True)
        (t / "clone" / "docs").symlink_to(far, target_is_directory=True); (t / "elsewhere").mkdir()
        m = ROOT / "tests/fixtures/integration.json"
        runs = {
            "stills --out link": [sys.executable, str(ROOT / "umlimator.py"), "stills", str(page), "--out", str(t / "linked"), "--views", "system"],
            "stills --out with .stills a link": [sys.executable, str(ROOT / "umlimator.py"), "stills", str(page), "--out", str(t / "real"), "--views", "system"],
            "stills --out under a linked folder": [sys.executable, str(ROOT / "umlimator.py"), "stills", str(page), "--out", "docs/stills", "--views", "system"],
            "stills --out under a linked folder, absolute": [sys.executable, str(ROOT / "umlimator.py"), "stills", str(page), "--out", str(t / "docs" / "a" / "stills"), "--views", "system"],
            "diff --stills under a linked folder": [sys.executable, str(ROOT / "umlimator.py"), "diff", str(m), str(m), "--out", str(t / "d.html"), "--stills", "docs/x"],
            "diff --stills link": [sys.executable, str(ROOT / "umlimator.py"), "diff", str(m), str(m), "--out", str(t / "d.html"), "--stills", str(t / "linked")],
            "drift --stills link": [sys.executable, str(ROOT / "umlimator.py"), "drift", str(m), str(m), "--out", str(t / "dr.html"), "--stills", str(t / "linked")],
        }
        res = {k: subprocess.run(c, cwd=t, capture_output=True, text=True) for k, c in runs.items()}
        res["stills --out under a link in another checkout"] = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "stills", str(page), "--out", "../clone/docs/stills",
                                                                              "--views", "system"], cwd=t / "elsewhere", capture_output=True, text=True)
        g = t / "g"; g.mkdir(); sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        (g / "a.json").write_text(m.read_text()); sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / "a.json").write_text(m.read_text().replace('"Moped share, an example"', '"Moped share, edited"', 1)); (g / "out").symlink_to(far, target_is_directory=True)
        res["diff --base --out link"] = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", "out"], cwd=g, capture_output=True, text=True)
        res["diff --base --out under a linked folder"] = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", "out/maps"], cwd=g, capture_output=True, text=True)
        res["diff --base --out under a link in another checkout"] = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", "../clone/docs/maps"], cwd=g, capture_output=True, text=True)
        ok("stills, diff and drift · an output folder, a folder above it in this checkout or another, or a stills key folder, that is a symbolic link is refused in one line, and its target is left as it was (audit cf1)",
           made.returncode == 0 and all(r.returncode == 1 and "is a symbolic link" in r.stderr and "Traceback" not in r.stderr for r in res.values())
           and sorted(x.name for x in far.iterdir()) == ["system.json", "system.svg"] and (far / "system.svg").read_text() == "ORIG"
           and (far / "system.json").read_text() == '{"dummy":1}' and not (t / "d.html").exists() and not (t / "dr.html").exists(),
           (made.stderr[-300:], {k: (r.returncode, r.stderr[-300:]) for k, r in res.items()}, sorted(x.name for x in far.iterdir())))
    # audit cf1 #8: the page's key is the same for a model on each run (an open page follows its server's restarts), another
    # model's differs, and a key file others can read (or a link) is not trusted: that run's key is its own
    with tempfile.TemporaryDirectory() as t:
        t = Path(t).resolve()
        def address(model, keys):
            p = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(model), "--port", "0"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, text=True, env={**os.environ, "UMLIMATOR_MCP_KEYS": str(keys)})
            p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "server/discover", "params": {}}) + "\n"); p.stdin.flush()
            said = p.stdout.readline(); p.stdin.close(); p.wait(timeout=30)
            k = re.search(r"http://127\.0\.0\.1:\d+/\?k=(\w+)", said)
            return k and k.group(1), p.stderr.read()
        a, b = ROOT / "tests/fixtures/integration.json", ROOT / "tests/fixtures/uml-class.json"
        keys = t / "deep" / "mcp-key"
        runs = [address(a, keys), address(a, keys), address(b, keys)]
        mode = keys.stat().st_mode & 0o777 if keys.is_file() else None
        keys.chmod(0o644); loose = [address(a, keys), address(a, keys)]
        (t / "link").symlink_to(keys); linked = [address(a, t / "link"), address(a, t / "link")]
        ok("mcp · the page's key is the same for a model on each run and another for another model; a key file others can read, or a link, is not trusted (audit cf1)",
           runs[0][0] and runs[0][0] == runs[1][0] != runs[2][0] and len(runs[0][0]) == 32 and mode == 0o600
           and all(k and k != runs[0][0] for k, _ in loose + linked) and loose[0][0] != loose[1][0] and linked[0][0] != linked[1][0]
           and all("is not a private file of yours" in e for _, e in loose + linked), (runs, mode, loose, linked))
if part("audit 77"):
    # audit 77 #3 and #15: the link check folded --out by its text first (os.path.abspath), so docs/../x/stills, where docs
    # is a link a checkout holds, was checked as x/stills and passed, while the system takes docs/.. as the parent of the
    # link's target: the folders and every file were written outside the checkout. The path is walked as the system walks it
    with tempfile.TemporaryDirectory() as t:
        t = Path(t).resolve()
        far = t / "far" / "deep"; far.mkdir(parents=True)
        g = t / "g"; g.mkdir(); sh = lambda *x: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *x], cwd=g, capture_output=True)
        m = ROOT / "tests/fixtures/integration.json"
        (g / "a.json").write_text(m.read_text()); (g / "docs").symlink_to("../far/deep", target_is_directory=True); (g / "real").mkdir()
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / "a.json").write_text(m.read_text().replace('"Moped share, an example"', '"Moped share, edited"', 1))
        page = t / "map.html"
        made = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(m), "--out", str(page), "--no-check"], capture_output=True, text=True)
        cli = lambda *x: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], cwd=g, capture_output=True, text=True)
        res = {"stills --out docs/../x/stills": cli("stills", str(page), "--out", "docs/../x/stills", "--views", "system"),
               "stills --out docs/../stills": cli("stills", str(page), "--out", "docs/../stills", "--views", "system"),
               "stills --out absolute through docs/..": cli("stills", str(page), "--out", str(g / "docs" / ".." / "y"), "--views", "system"),
               "diff --stills docs/../x": cli("diff", str(m), str(m), "--out", str(t / "d.html"), "--stills", "docs/../x"),
               "drift --stills docs/../x": cli("drift", str(m), str(m), "--out", str(t / "dr.html"), "--stills", "docs/../x"),
               "diff --base --out docs/../maps": cli("diff", "--base", "HEAD", "--out", "docs/../maps")}
        fine = cli("stills", str(page), "--out", "real/../real/x/../stills", "--views", "system")  # '..' after real folders: written where the system puts it
        ok("stills, diff and drift · an output folder reached through '..' after a symbolic link a checkout holds (docs/../x) is refused in one line, nothing written beside the link's target; '..' after real folders is followed (audit 77)",
           made.returncode == 0 and all(r.returncode == 1 and "docs is a symbolic link" in r.stderr and "Traceback" not in r.stderr for r in res.values())
           and sorted(x.name for x in (t / "far").iterdir()) == ["deep"] and list(far.iterdir()) == [] and not (t / "d.html").exists() and not (t / "dr.html").exists()
           and fine.returncode == 0 and (g / "real" / "stills" / "system.svg").is_file(),
           (made.stderr[-300:], {k: (r.returncode, r.stderr[-300:]) for k, r in res.items()}, sorted(x.name for x in (t / "far").iterdir()), fine.returncode, fine.stderr[-300:], sorted(str(x.relative_to(g)) for x in (g / "real").rglob("*"))))
    # audit 77 #16: node_error's caret and end patterns let \s run across lines, and its join of the said lines ran \s* over
    # a run of spaces, so a stderr of many blank lines (or a long run of spaces) took a time growing with the square of its
    # length. A quarter-size stderr against the full one, for each worst shape: the time grows about as the length does
    shapes = {"blank lines": lambda n: "\n\t" * (n // 2), "space lines": lambda n: " \n" * (n // 2), "an error, blank lines, a frame": lambda n: "Error: x" + "\n" * n + "    at f (x.js:1:1)\n",
              "an error, blank lines, Node's version": lambda n: "Error: x\n" + " \n" * (n // 2) + "\nNode.js v20.0.0\n", "an error with a run of spaces": lambda n: "Error: a" + " " * n + "b\n",
              "a thrown value after blank lines": lambda n: "file.js:1\nthrow 'a'\n^\n" + " \t\n" * (n // 3) + "boom\n"}
    def took(text):
        best = float("inf")
        for _ in range(3):
            t0 = time.perf_counter(); u.node_error(text, 1); best = min(best, time.perf_counter() - t0)
        return best
    grew = {k: (took(f(10_000)), took(f(40_000))) for k, f in shapes.items()}
    said = {k: u.node_error(f(40_000), 1) for k, f in shapes.items()}
    ok("node_error (timed) · a stderr of many blank or whitespace lines, or a long run of spaces, takes a time growing as its length, not its square, and is still said in one line (audit 77)",
       all(b / max(a, 0.005) < 8 for a, b in grew.values()) and said["an error, blank lines, a frame"] == "Error: x" and said["an error, blank lines, Node's version"] == "Error: x"
       and said["an error with a run of spaces"].startswith("Error: a ") and said["a thrown value after blank lines"] == "Uncaught boom" and all("\n" not in x for x in said.values()),
       (grew, said))
    # audit 77 #8, #12, #17 and #20: a key file that holds no key (empty or cut short: a first run stopped between making the
    # file and writing it, or a full disk) was trusted as private and never written again, so every run had a key of its
    # own and an open page no longer followed its server's restarts, with nothing said. It is written again, whole. The file
    # this tool keeps (under HOME), as a file the user names (UMLIMATOR_MCP_KEYS) is never written over (audit 78)
    with tempfile.TemporaryDirectory() as t:
        t = Path(t).resolve()
        def address(model, keys):
            home = keys.parents[2]
            env = {k: v for k, v in os.environ.items() if k != "UMLIMATOR_MCP_KEYS"} | {"HOME": str(home)}
            p = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(model), "--port", "0"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, text=True, env=env)
            p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "server/discover", "params": {}}) + "\n"); p.stdin.flush()
            said = p.stdout.readline(); p.stdin.close(); p.wait(timeout=30)
            k = re.search(r"http://127\.0\.0\.1:\d+/\?k=(\w+)", said)
            return k and k.group(1), p.stderr.read()
        a = ROOT / "tests/fixtures/integration.json"
        got = {}
        for name, text in {"empty": b"", "blank": b" \n", "cut short": b"abc", "not text": b"\xff\xfe" * 30}.items():
            keys = t / name.replace(" ", "-") / ".cache" / "umlimator" / "mcp-key"; keys.parent.mkdir(parents=True)
            keys.write_bytes(text); keys.chmod(0o600)
            runs = [address(a, keys), address(a, keys)]
            body = keys.read_bytes()
            got[name] = (runs[0][0] is not None and runs[0][0] == runs[1][0], keys.stat().st_mode & 0o777, len(body.strip()), re.fullmatch(rb"[A-Za-z0-9_-]+\s*", body) is not None,
                         [e for _, e in runs if "key" in e], sorted(x.name for x in keys.parent.iterdir() if x.name.startswith(".")))
        whole = t / "whole" / ".cache" / "umlimator" / "mcp-key"; whole.parent.mkdir(parents=True); whole.write_text("A" * 43); whole.chmod(0o600)  # a key file that holds a key is kept as it is
        kept = [address(a, whole), address(a, whole)]
        ok("mcp · a key file that holds no key (empty, blank, cut short or not text) is written again whole, private, so the page's key is the same on each later run; one that holds a key is kept (audit 77)",
           all(v == (True, 0o600, 43, True, [], []) for v in got.values()) and kept[0][0] == kept[1][0] and whole.read_text() == "A" * 43, (got, kept))
if part("audit 78"):
    # audit 78 #0: check drew every view in a 2000 px off-screen host, so a view wider than about 5,000 px was scaled down, the
    # browser's text boxes came back taller (13.06 px for lines 12 px apart), and each line's label and its own sublabel were said
    # to overlap: 29 times on a 30-card chain, 4 on the Umlimator atlas's overview with its page card unfolded (tests/fixtures/atlas-overview.json,
    # a copy of the atlas as it was then). Measured at scale 1
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        chain = ROOT / "tests/fixtures/wide-chain.json"
        wide = subprocess.run(["node", "--input-type=module", "-e", "const a = await import(process.argv[1]); const m = JSON.parse((await import('node:fs')).readFileSync(process.argv[2], 'utf8')); "
                               "const g = a.layout(m, 'v'); console.log(Math.max(...g.nodes.map(n => n.x + n.w)) - Math.min(...g.nodes.map(n => n.x)))", (ROOT / "lib/umlimator-all.js").as_uri(), str(chain)],
                              capture_output=True, text=True)
        made = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(chain), "--out", str(t / "wide.html"), "--no-check"], capture_output=True, text=True)
        r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "check", str(t / "wide.html")], capture_output=True, text=True)
        i = r.stdout.find("{"); got = json.loads(r.stdout[i:]) if i >= 0 else {}
        made2 = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(ROOT / "tests/fixtures/atlas-overview.json"), "--out", str(t / "atlas.html"), "--no-check"], capture_output=True, text=True)
        r2 = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "check", str(t / "atlas.html"), "--views", "overview", "--expand"], capture_output=True, text=True)
        i = r2.stdout.find("{"); got2 = json.loads(r2.stdout[i:]) if i >= 0 else {}
    ok("check · a view over 7,000 px wide whose lines have a label and a sublabel, and the atlas's overview with its page card unfolded, have no overlapping edge labels: text is measured with the drawing at its own size (audit 78)",
       wide.returncode == 0 and float(wide.stdout.strip() or 0) > 7000 and made.returncode == 0 and r.returncode == 0 and (got.get("counts") or {}).get("labelsOverlap") == 0 and got.get("problems") == []
       and made2.returncode == 0 and "unfolded" in str(got2.get("checked")) and (got2.get("counts") or {}).get("labelsOverlap") == 0
       and not any("edge labels" in p for p in got2.get("problems") or []),
       (wide.stdout, wide.stderr[-300:], r.stderr[-300:], got.get("counts"), got.get("problems"), r2.stderr[-300:], got2.get("checked"), got2.get("problems")))
if part("bench views"):
    # bench.py times map views only (step 0 of the one-model plan): a version-2 model's typed views are left out with their benchViews,
    # a version-1 model's views are all timed whatever they say, and a benchViews entry naming no view stops the bench
    spec = importlib.util.spec_from_file_location("bench", ROOT / "bench" / "bench.py")
    bench = importlib.util.module_from_spec(spec); spec.loader.exec_module(bench)
    v2 = {"schemaVersion": 2, "views": [{"id": "m"}, {"id": "d", "diagram": "map"}, {"id": "c", "diagram": "uml.class"}], "benchViews": ["m+x", "c+y"]}
    v1 = {"views": [{"id": "m"}, {"id": "c", "diagram": "uml.class"}], "benchViews": ["c+y"]}
    try:
        bench.bench_views(v2 | {"benchViews": ["gone+x"]}); stopped = None
    except SystemExit as e:
        stopped = str(e)
    ok("bench · a version-2 model's map views and their benchViews are timed, its typed views not; a version-1 model's every view; a benchViews entry naming no view stops it",
       bench.bench_views(v2) == ["m", "d", "m+x"] and bench.bench_views(v1) == ["m", "c", "c+y"] and stopped == "gone+x: benchViews names no view",
       (bench.bench_views(v2), bench.bench_views(v1), stopped))
if part("bench score"):
    # bench.py --score (docs/diagrams/notes/layout-flow.md section 4.4): the score table for one view in Node, with no browser;
    # it passes against bench/score-expected.json and fails against an expect file whose score for that view is lower
    go = lambda *x: subprocess.run([sys.executable, str(ROOT / "bench" / "bench.py"), "--score", "--views", "b10/overview", "--runs", "1", *x],
                                   capture_output=True, text=True, cwd=ROOT)
    r = go("--expect", str(ROOT / "bench" / "score-expected.json"))
    ok("bench --score · prints the view's row and the total, and passes against bench/score-expected.json",
       r.returncode == 0 and re.search(r"^b10/overview +10 +14 ", r.stdout, re.M) is not None and "total: 1 views" in r.stdout, (r.stdout[-800:], r.stderr[-800:]))
    exp = json.loads((ROOT / "bench" / "score-expected.json").read_text())
    exp["views"]["b10/overview"]["score"] = round(exp["views"]["b10/overview"]["score"] * 0.9, 2)
    with tempfile.TemporaryDirectory() as t:
        lower = Path(t) / "lower.json"; lower.write_text(json.dumps(exp))
        r = go("--expect", str(lower))
    ok("bench --score · exits 1 against an expect file whose score is lower, and says which view",
       r.returncode == 1 and "b10/overview: score" in r.stdout and "FAILED" in r.stdout, (r.returncode, r.stdout[-800:], r.stderr[-800:]))
    r = go("--corpus", "nope")
    ok("bench --score · a corpus that is not fixed or edits is refused in one line",
       r.returncode == 2 and "--corpus is fixed or edits" in r.stderr and "Traceback" not in r.stderr, (r.returncode, r.stderr[-400:]))
    r = go("--corpus", "edits", "--expect", str(ROOT / "bench" / "score-expected-edits.json"))
    ok("bench --score --corpus edits · the view's five edit pairs, laid out against the model before, pass bench/score-expected-edits.json and report section 8.4",
       r.returncode == 0 and "total: 5 pairs" in r.stdout and "section 8.4: untouched cards kept their cells in" in r.stdout, (r.returncode, r.stdout[-800:], r.stderr[-400:]))
# audit 78 fix78-py
if part("audit 78 fix78-py"):
    # audit 78 #11: a secret file UMLIMATOR_MCP_KEYS names whose text was not a 43 to 256 character URL-safe token (the user's
    # own hex or base64 secret, a longer one, any private file) was replaced with a new token on the first start, its text
    # lost. A file the user names is never written: its text, stripped, is the secret; one too short is said and left as it is
    with tempfile.TemporaryDirectory() as t:
        t = Path(t).resolve()
        def address(model, keys):
            p = subprocess.Popen([sys.executable, str(ROOT / "umlimator.py"), "mcp", str(model), "--port", "0"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, text=True, env={**os.environ, "UMLIMATOR_MCP_KEYS": str(keys)})
            p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "server/discover", "params": {}}) + "\n"); p.stdin.flush()
            said = p.stdout.readline(); p.stdin.close(); p.wait(timeout=30)
            k = re.search(r"http://127\.0\.0\.1:\d+/\?k=(\w+)", said)
            return k and k.group(1), p.stderr.read()
        a = ROOT / "tests/fixtures/integration.json"
        usable = {"hex": b"9f2c4b7e1a3d5f60718293a4b5c6d7e8\n", "hex, other spacing": b"  9f2c4b7e1a3d5f60718293a4b5c6d7e8\r\n\n",
                  "base64": b"q8Zr+/1u2Ww3aXbQ9kL0pR7sT5vY6nM4cE8fG2hJ1iA=\n", "long": b"x" * 300 + b"\n",
                  "a private key file": b"-----BEGIN KEY-----\n" + b"QUJD" * 200 + b"\n-----END KEY-----\n", "a token": b"A" * 43}
        short = {"empty": b"", "blank": b" \n\t", "cut short": b"abc", "fifteen bytes": b"0123456789abcde"}
        got = {}
        for name, text in (usable | short).items():
            keys = t / name.replace(" ", "-").replace(",", ""); keys.write_bytes(text); keys.chmod(0o600)
            runs = [address(a, keys), address(a, keys)]
            got[name] = (runs[0][0], runs[1][0], keys.read_bytes() == text, keys.stat().st_mode & 0o777, [e.strip() for _, e in runs])
        left = sorted(x.name for x in t.iterdir() if x.name.startswith("."))
        ok("mcp · a secret file UMLIMATOR_MCP_KEYS names is never written: a hex, base64, long or other secret in it is kept byte for byte and makes the same key on each run (audit 78)",
           all(got[n][2] and got[n][3] == 0o600 and got[n][0] and got[n][0] == got[n][1] and not any("key" in e.replace("?k=", "") for e in got[n][4]) for n in usable)
           and got["hex"][0] == got["hex, other spacing"][0] and len({got[n][0] for n in usable if n != "hex, other spacing"}) == len(usable) - 1 and left == [], (got, left))
        ok("mcp · a file UMLIMATOR_MCP_KEYS names that holds no secret (empty, blank, shorter than 16 bytes) is said and left as it is: each run's key is its own (audit 78)",
           all(got[n][2] and got[n][0] and got[n][1] and got[n][0] != got[n][1] and all("holds no secret" in e and "left as it is" in e for e in got[n][4]) for n in short), got)
    # audit 78 #12: the walk took the link L as `out` only when L was the last name written, so --out L/sub/.. (which the
    # system takes as L's target) passed when L sits outside every checkout, and the stills were written into its target.
    # The link a '..' climbs back to is `out` itself: refused, as --out L is, nested links and L/../L too
    with tempfile.TemporaryDirectory() as t:
        t = Path(t).resolve()
        far, far2 = t / "far", t / "far2"; (far / "sub" / "deeper").mkdir(parents=True); (far2 / "x").mkdir(parents=True)
        (t / "L").symlink_to(far, target_is_directory=True); (far / "L2").symlink_to(far2, target_is_directory=True)
        here = t / "plain"; here.mkdir()
        m = ROOT / "tests/fixtures/integration.json"; page = t / "map.html"
        made = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(m), "--out", str(page), "--no-check"], capture_output=True, text=True)
        cli = lambda *x: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], cwd=here, capture_output=True, text=True)
        tree = lambda: sorted(str(x.relative_to(t)) for d in (far, far2) for x in d.rglob("*"))
        before = tree()
        res = {o: cli("stills", str(page), "--out", o, "--views", "system") for o in ("../L", "../L/sub/..", "../L/../L", "../L/sub/deeper/../..", str(t / "L" / "sub" / ".."))}
        res |= {"nested ../L/L2/x/..": cli("stills", str(page), "--out", "../L/L2/x/..", "--views", "system"),
                "diff --stills ../L/sub/..": cli("diff", str(m), str(m), "--out", str(t / "d.html"), "--stills", "../L/sub/.."),
                "drift --stills ../L/sub/..": cli("drift", str(m), str(m), "--out", str(t / "dr.html"), "--stills", "../L/sub/..")}
        after = tree()
        fine = {o: cli("stills", str(page), "--out", o, "--views", "system") for o in ("../L/sub/stills", "../L/L2/x/stills", "../L/sub/../sub/again")}
        ok("stills, diff and drift · an output folder that ends at a symbolic link through '..' (L/sub/.., L/../L, nested links) is refused in one line as --out L is, nothing written in its target; a folder below the link is still written (audit 78)",
           made.returncode == 0 and all(r.returncode == 1 and "is a symbolic link" in r.stderr and "Traceback" not in r.stderr for r in res.values())
           and f"{far / 'L2'} is a symbolic link" in res["nested ../L/L2/x/.."].stderr and before == after and not (t / "d.html").exists() and not (t / "dr.html").exists()
           and all(r.returncode == 0 for r in fine.values()) and (far / "sub" / "stills" / "system.svg").is_file() and (far2 / "x" / "stills" / "system.svg").is_file()
           and (far / "sub" / "again" / "system.svg").is_file(),
           (made.stderr[-300:], {k: (r.returncode, r.stderr[-300:]) for k, r in (res | fine).items()}, before, after))
if part("audit 85 fix85-cli-packs-gal"):
    # audit 85 #28: own_media(), own_logos(), avatars() and written() matched data: / data:image/ case-sensitively,
    # dropping or overwriting valid uppercase/mixed-case data:IMAGE/... URIs while src/map/context.js accepts them
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        home = t / "home"; (home / ".cache" / "visual" / "avatars").mkdir(parents=True)
        fake_png = b"\x89PNG\r\n\x1a\n" + b"FAKE" * 40
        (home / ".cache" / "visual" / "avatars" / "octocat@96.png").write_bytes(fake_png)
        (home / ".cache" / "visual" / "avatars" / "octo-need@96.png").write_bytes(fake_png)
        u_png = "data:IMAGE/png;base64,iVBORw0KGgo="
        U_png = "DATA:IMAGE/png;base64,iVBORw0KGgo="
        U_webp = "DATA:image/webp;base64,UklGRg=="
        m_jpg = "DaTa:ImAgE/jpeg;base64,/9j/"
        u_svg = "data:IMAGE/svg+xml;utf8,<svg/>"
        U_svg = "DATA:image/svg+xml;utf8,<svg/>"
        bad_uri = "DATA:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="
        base_m = {"title": "Base", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
                  "edges": [{"from": "a", "to": "b"}], "views": [{"id": "v", "nodeIds": ["a", "b"]}]}
        m85 = {
            "title": "Media85",
            "authors": {
                "upper-case": {"name": "U", "avatar": u_png},
                "octocat": {"name": "Octo", "avatar": U_png},
                "octo-need": {"name": "Need"},
                "bad-data": {"name": "Bad", "avatar": bad_uri},
            },
            "views": [{
                "id": "v", "title": "V", "nodeIds": ["a", "b"],
                "intake": [{"to": "a", "label": "i0", "logo": u_svg}, {"to": "a", "label": "i1", "logo": U_svg},
                           {"to": "a", "label": "i2", "logo": bad_uri}],
            }],
            "nodes": [
                {"id": "a", "label": "A", "author": "octocat",
                 "examples": [{"title": "u1", "thumb": u_png, "full": U_webp}, {"title": "u2", "thumb": bad_uri}],
                 "members": [{"id": "m1", "label": "M1", "examples": [{"title": "m", "thumb": m_jpg}]}]},
                {"id": "b", "label": "B", "author": "upper-case"},
            ],
            "edges": [{"from": "a", "to": "b"}],
        }
        (t / "before.json").write_text(json.dumps(base_m))
        (t / "m.json").write_text(json.dumps(m85))
        env85 = {**os.environ, "HOME": str(home), "UMLIMATOR_OFFLINE": "1"}
        run85 = lambda *x, cwd=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x],
                                                    capture_output=True, text=True, cwd=cwd, env=env85)
        pr = run85("render", str(t / "m.json"), "--out", str(t / "r.html"), "--no-check")
        pd = run85("diff", str(t / "before.json"), str(t / "m.json"), "--out", str(t / "d.html"))
        repo = t / "repo"; repo.mkdir()
        git85 = lambda *x: subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *x], capture_output=True)
        git85("init", "-q"); (repo / "m.json").write_text(json.dumps(m85)); git85("add", "."); git85("commit", "-qm", "one")
        pt = run85("timelapse", "m.json", "--out", str(t / "t.html"), cwd=repo)
        r_data = u.page_data(t / "r.html")[0] if (t / "r.html").is_file() else {}
        d_data = u.page_data(t / "d.html")[0] if (t / "d.html").is_file() else {}
        t_page = (t / "t.html").read_text(encoding="utf-8") if (t / "t.html").is_file() else ""
        t_ver = re.search(r'<script id="versions" type="application/json">(.*?)</script>', t_page, re.S)
        t_data = json.loads(t_ver.group(1)).get("versions", [{}])[0].get("model", {}) if t_ver else {}
        js_aw = ("import { readFileSync } from 'node:fs'; const src = readFileSync(process.argv[1], 'utf8');"
                 "const asWritten = new Function(src.slice(src.indexOf('function asWritten('), src.indexOf('/* ================= the standalone viewer')) + '; return asWritten;')();"
                 "process.stdout.write(JSON.stringify(asWritten(JSON.parse(readFileSync(0, 'utf8')))));")
        raw_r = u.DATA.search((t / "r.html").read_text(encoding="utf-8")).group(1) if (t / "r.html").is_file() else "{}"
        aw_r = subprocess.run(["node", "--input-type=module", "-e", js_aw, str(ROOT / "src" / "page" / "page.js")],
                              input=raw_r, capture_output=True, text=True)
        back = json.loads(aw_r.stdout) if aw_r.returncode == 0 else {}
        ex_key = "examples"
        kept_ok = (
            r_data.get("authors", {}).get("upper-case", {}).get("avatar") == u_png
            and r_data.get("authors", {}).get("octocat", {}).get("avatar") == U_png
            and str(r_data.get("authors", {}).get("octo-need", {}).get("avatar", "")).startswith("data:image/png;base64,")
            and "avatar" not in r_data.get("authors", {}).get("bad-data", {})
            and r_data.get("views", [{}])[0].get("intake") == [{"to": "a", "label": "i0", "logo": u_svg}, {"to": "a", "label": "i1", "logo": U_svg}, {"to": "a", "label": "i2"}]
            and r_data.get("nodes", [{}])[0].get(ex_key) == [{"title": "u1", "thumb": u_png, "full": U_webp}, {"title": "u2"}]
            and r_data.get("nodes", [{}])[0].get("members", [{}])[0].get(ex_key) == [{"title": "m", "thumb": m_jpg}]
            and d_data.get("authors", {}).get("octocat", {}).get("avatar") == U_png
            and d_data.get("views", [{}])[0].get("intake") == [{"to": "a", "label": "i0", "logo": u_svg}, {"to": "a", "label": "i1", "logo": U_svg}, {"to": "a", "label": "i2"}]
            and t_data.get("authors", {}).get("upper-case", {}).get("avatar") == u_png
            and t_data.get("authors", {}).get("octocat", {}).get("avatar") == U_png
            and "avatar" not in t_data.get("authors", {}).get("bad-data", {})
            and t_data.get("views", [{}])[0].get("intake") == [{"to": "a", "label": "i0", "logo": u_svg}, {"to": "a", "label": "i1", "logo": U_svg}, {"to": "a", "label": "i2"}]
            and bad_uri not in t_page
            and back.get("authors", {}).get("octocat", {}).get("avatar") == U_png
            and back.get("authors", {}).get("upper-case", {}).get("avatar") == u_png
            and "avatar" not in back.get("authors", {}).get("octo-need", {})
        )
        ok("render, diff, timelapse · uppercase and mixed-case data:IMAGE/... URIs in avatars, intake logos and examples are kept and not overwritten; DATA:text/html is still dropped (audit 85)",
           pr.returncode == 0 and pd.returncode == 0 and pt.returncode == 0 and aw_r.returncode == 0 and kept_ok
           and "authors.bad-data.avatar is not a data: image" in pr.stderr
           and "views[0].intake[2].logo is a data URI that is not an image" in pr.stderr
           and "nodes[0].examples[1].thumb names an address the page would fetch" in pr.stderr
           and "Traceback" not in pr.stderr + pd.stderr + pt.stderr,
           (pr.stderr[-400:], pd.stderr[-300:], pt.stderr[-300:], r_data.get("authors"), r_data.get("views", [{}])[0].get("intake"), r_data.get("nodes", [{}])[0].get(ex_key)))
if part("audit 87 fix87-cli-page"):
    import argparse
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp).resolve()
        far = t / "far"; far.mkdir(); (far / "untouched.html").write_text("ORIG", encoding="utf-8")
        g = t / "g"; g.mkdir(); (g / "real").mkdir()
        sh = lambda *x: subprocess.run(["git", "-C", str(g), "-c", "user.name=t", "-c", "user.email=t@t", *x], capture_output=True, text=True)
        m87 = {"title": "Sym87", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
               "edges": [{"from": "a", "to": "b", "label": "calls"}],
               "views": [{"id": "main", "title": "Main", "nodeIds": ["a", "b"]}],
               "stories": [{"id": "s", "title": "S", "steps": [{"view": "main", "select": "a"}]}]}
        (g / "m.json").write_text(json.dumps(m87), encoding="utf-8")
        (g / "obs.json").write_text(json.dumps([{"from": "a", "to": "b", "count": 1}]), encoding="utf-8")
        (g / "tr.json").write_text(json.dumps({"resourceSpans": [
            {"resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "a"}}]},
             "scopeSpans": [{"spans": [{"traceId": "1" * 32, "spanId": "1" * 16, "name": "op1", "startTimeUnixNano": "1000000", "endTimeUnixNano": "3000000"}]}]},
            {"resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "b"}}]},
             "scopeSpans": [{"spans": [{"traceId": "1" * 32, "spanId": "2" * 16, "parentSpanId": "1" * 16, "name": "op2", "startTimeUnixNano": "1500000", "endTimeUnixNano": "2500000"}]}]},
        ]}), encoding="utf-8")
        (g / "foo.mmd").write_text("flowchart LR\n  A --> B\n", encoding="utf-8")
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "one")
        (g / "docs").symlink_to(far, target_is_directory=True)
        (g / "real" / "leaf.html").symlink_to(far / "untouched.html")
        page = t / "page.html"
        made = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(g / "m.json"), "--out", str(page), "--no-check"], capture_output=True, text=True)
        run_in = lambda cwd, *x: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], cwd=cwd, capture_output=True, text=True)
        elsewhere = t / "elsewhere"; elsewhere.mkdir()
        blocked = {
            "render": run_in(g, "render", "m.json", "--out", "docs/page.html", "--no-check"),
            "render nested": run_in(g, "render", "m.json", "--out", "docs/sub/page.html", "--no-check"),
            "render ..": run_in(g, "render", "m.json", "--out", "docs/../x/page.html", "--no-check"),
            "render sub/..": run_in(g, "render", "m.json", "--out", "docs/sub/..", "--no-check"),
            "render docs/.": run_in(g, "render", "m.json", "--out", "docs/.", "--no-check"),
            "render abs outside": run_in(elsewhere, "render", str(g / "m.json"), "--out", str(g / "docs" / "abs.html"), "--no-check"),
            "diff": run_in(g, "diff", "m.json", "m.json", "--out", "docs/diff.html"),
            "drift": run_in(g, "drift", "m.json", "obs.json", "--out", "docs/drift.html"),
            "trace": run_in(g, "trace", "m.json", "tr.json", "--view", "tr", "--out", "docs/traced.json"),
            "timelapse": run_in(g, "timelapse", "m.json", "--out", "docs/tl.html"),
            "import": run_in(g, "import", "foo.mmd", "--out", "docs/imp.json"),
            "pdf": run_in(g, "pdf", str(page), "--out", "docs/map.pdf"),
            "record": run_in(g, "record", str(page), "--story", "s", "--out", "docs/story.png"),
        }
        try:
            with u.replacing(g / "docs" / "out.bpmn"):
                exp_err = ""
        except SystemExit as e:
            exp_err = str(e.code)
        plain = t / "plain"; plain.mkdir()
        (t / "L").symlink_to(far, target_is_directory=True)
        ok_leaf = run_in(g, "render", "m.json", "--out", "real/leaf.html", "--no-check")
        ok_out = run_in(plain, "render", str(g / "m.json"), "--out", "../L/ok.html", "--no-check")
        tmp_out = Path(tempfile.gettempdir()) / f"um87-{os.getpid()}.html"
        try:
            ok_tmp = run_in(g, "render", "m.json", "--out", str(tmp_out), "--no-check")
            tmp_wrote = tmp_out.is_file()
        finally:
            tmp_out.unlink(missing_ok=True)
        sym_bad = {k: (r.returncode, r.stderr.strip()) for k, r in blocked.items()
                   if r.returncode != 1 or "Traceback" in r.stderr
                   or not (("is a symbolic link" in r.stderr) or (k in ("render sub/..", "render docs/.") and "is a folder" in r.stderr))}
        ok("replacing · single-file --out through a checkout directory symlink is refused across CLI commands; leaf symlink and outside-checkout /tmp work (audit 87)",
           made.returncode == 0 and not sym_bad and "is a symbolic link" in exp_err
           and sorted(p.name for p in far.iterdir()) == ["ok.html", "untouched.html"]
           and (far / "untouched.html").read_text(encoding="utf-8") == "ORIG"
           and not (t / "x").exists() and ok_leaf.returncode == 0 and not (g / "real" / "leaf.html").is_symlink()
           and (g / "real" / "leaf.html").is_file() and ok_out.returncode == 0 and ok_tmp.returncode == 0 and tmp_wrote,
           (sym_bad, exp_err, [p.name for p in far.iterdir()], ok_leaf.stderr[-300:], ok_out.stderr[-300:], ok_tmp.stderr[-300:]))

        bad_docs = ["//evil.example/phish", "///evil.example/phish", "/\\evil.example/phish", "\\\\evil.example/phish",
                    "\\/evil.example/phish", "j\x01avascript:alert(1)", "\x01../docs.html", "docs/a\x1fb.html",
                    "docs/a\x7fb.html", "java\tscript:alert(1)", "http:evil.example", "https://", "https:///evil"]
        bad_res = {}
        for href in bad_docs:
            out_p = t / "bad-docs.html"
            out_p.unlink(missing_ok=True)
            r = run_in(g, "render", "m.json", "--out", str(out_p), "--no-check", "--docs", href)
            if r.returncode != 1 or "is not a web address" not in r.stderr or out_p.exists() or "Traceback" in r.stderr:
                bad_res[repr(href)] = (r.returncode, out_p.exists(), r.stderr.strip())
        try:
            u.cmd_render(argparse.Namespace(model=str(g / "m.json"), out=str(t / "nul-docs.html"), docs="docs/a\x00b.html", no_check=True))
            nul_err = ""
        except SystemExit as e:
            nul_err = str(e.code)
        good_docs = ["../types/uml-class.html", "/docs/guide.html", "./guide.html", "docs/v1:2.html", "https://example.com/docs", "http://localhost:8080/docs"]
        good_res = {}
        for idx, href in enumerate(good_docs):
            out_p = t / f"good-{idx}.html"
            r = run_in(g, "render", "m.json", "--out", str(out_p), "--no-check", "--docs", href)
            txt = out_p.read_text(encoding="utf-8") if out_p.is_file() else ""
            m_doc = re.search(r'<script id="umlimator-docs" type="application/json">(.*?)</script>', txt, re.S)
            val = json.loads(m_doc.group(1).replace("<\\/", "</")) if m_doc else None
            if r.returncode != 0 or val != href:
                good_res[href] = (r.returncode, val, r.stderr.strip())
        ok("render --docs · rejects protocol-relative hosts, C0/DEL control bytes and empty-host http(s) URLs while keeping relative and http(s) links (audit 87)",
           not bad_res and "is not a web address" in nul_err and not (t / "nul-docs.html").exists() and not good_res,
           (bad_res, nul_err, good_res))
if part("audit 88 fix88b-cli"):
    import argparse
    # audit 88 [27]: sketch() and diff --base include map container boxes and container-endpoint edges
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        g = t / "g"; g.mkdir()
        sh = lambda *x: subprocess.run(["git", "-C", str(g), "-c", "user.name=t", "-c", "user.email=t@t", *x], capture_output=True, text=True)
        base_c = {
            "title": "Shop",
            "nodes": [{"id": "host", "label": "Hosting"}, {"id": "api", "label": "API", "members": [{"id": "api.p", "label": "p"}]}, {"id": "db", "label": "DB"}],
            "edges": [],
            "views": [{"id": "v1", "title": "V1", "nodeIds": ["host", "api", "db"],
                       "containers": [{"id": "box1", "label": "Bookshop", "nodeIds": ["api"]}]}],
        }
        head_c = json.loads(json.dumps(base_c))
        head_c["edges"] = [{"id": "e1", "from": "host", "to": "box1", "label": "runs"}]
        (g / "box.json").write_text(json.dumps(base_c), encoding="utf-8")
        sh("init", "-q"); sh("add", "."); sh("commit", "-qm", "base")
        (g / "box.json").write_text(json.dumps(head_c), encoding="utf-8")
        r = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                            "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out']; u.main()", str(ROOT)],
                           cwd=g, capture_output=True, text=True)
        md = (g / "out" / "summary.md").read_text(encoding="utf-8") if (g / "out" / "summary.md").is_file() else ""
        sk_edge = u.sketch(u.js("diff", base_c, head_c)["model"], after=head_c, before=base_c)
        ok("diff --base · summary.md and sketch() include container-endpoint edges (audit 88 [27])",
           r.returncode == 0 and "- adds a line from Hosting to Bookshop (runs)" in md and "```mermaid" in md
           and '["Hosting"]' in md and '["Bookshop"]' in md and '-->|"runs"|' in md
           and any('["Bookshop"]' in x for x in sk_edge) and any('-->|"runs"|' in x for x in sk_edge),
           (r.returncode, r.stderr[-300:], md, sk_edge))

        # Container box add, remove, rename, tone change, numeric/empty/special labels, member-to-container, container-to-container, multi-view, removed view
        m_add = json.loads(json.dumps(base_c))
        m_add["views"][0]["containers"].append({"id": "box2", "label": 0, "nodeIds": ["db"]})
        m_add["edges"] = [{"id": "e2", "from": "api.p", "to": "box2", "label": "reads"},
                          {"id": "e3", "from": "box1", "to": "box2", "label": "owns"}]
        sk_add = u.sketch(u.js("diff", base_c, m_add)["model"], after=m_add, before=base_c)
        m_rm = json.loads(json.dumps(base_c))
        m_rm["views"][0]["containers"] = []
        sk_rm = u.sketch(u.js("diff", base_c, m_rm)["model"], after=m_rm, before=base_c)
        m_ren = json.loads(json.dumps(base_c))
        m_ren["views"][0]["containers"][0]["label"] = 'Shop "Core" #1 <b>'
        sk_ren = u.sketch(u.js("diff", base_c, m_ren)["model"], after=m_ren, before=base_c)
        m_tone = json.loads(json.dumps(base_c))
        m_tone["views"][0]["containers"][0]["tone"] = "blue"
        sk_tone = u.sketch(u.js("diff", base_c, m_tone)["model"], after=m_tone, before=base_c)
        m_empty_lab = json.loads(json.dumps(base_c))
        m_empty_lab["views"][0]["containers"].append({"id": "box_empty", "label": "", "nodeIds": ["db"]})
        sk_empty_lab = u.sketch(u.js("diff", base_c, m_empty_lab)["model"], after=m_empty_lab, before=base_c)
        sk_del = u.sketch(u.js("diff", base_c, None)["model"], after={}, before=base_c)
        (g / "box.json").write_text(json.dumps(base_c), encoding="utf-8")
        sh("add", "."); sh("commit", "-qm", "base2")
        (g / "box.json").write_text(json.dumps(m_ren), encoding="utf-8")
        r_ren = subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import umlimator as u; u.CHROMES[:] = ['/no-chrome']; "
                                "sys.argv = ['umlimator.py', 'diff', '--base', 'HEAD', '--out', 'out_ren']; u.main()", str(ROOT)],
                               cwd=g, capture_output=True, text=True)
        md_ren = (g / "out_ren" / "summary.md").read_text(encoding="utf-8") if (g / "out_ren" / "summary.md").is_file() else ""
        ok("diff --base · sketch() draws added, removed, renamed, tone-edited, member-to-box, and box-to-box container graphs (audit 88 [27])",
           any('["0"]:::added' in x for x in sk_add) and any('-->|"reads"|' in x for x in sk_add) and any('-->|"owns"|' in x for x in sk_add)
           and any('["Bookshop"]:::removed' in x for x in sk_rm)
           and any('["Shop #quot;Core#quot; #35;1 #lt;b#gt;"]:::changed' in x for x in sk_ren)
           and any('["Bookshop"]:::changed' in x for x in sk_tone)
           and any('["box_empty"]:::added' in x for x in sk_empty_lab)
           and any('["Bookshop"]:::removed' in x for x in sk_del)
           and r_ren.returncode == 0 and "```mermaid" in md_ren and ":::changed" in md_ren,
           (sk_add, sk_rm, sk_ren, sk_tone, sk_empty_lab, sk_del, md_ren))

        # Multi-view shared container, removed view sharing container vs removed view with own container, and fixtures
        b_mv = {
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "eb", "from": "a", "to": "box1", "label": "uses"}],
            "views": [
                {"id": "v1", "title": "V1", "nodeIds": ["a", "b"], "containers": [{"id": "box1", "label": "Box 1", "nodeIds": ["b"]}]},
                {"id": "v2", "title": "V2", "nodeIds": ["a", "b"], "containers": [{"id": "box1", "label": "Box 1", "nodeIds": ["b"]}]},
                {"id": "v3", "title": "V3", "nodeIds": ["a", "b"], "containers": [{"id": "box3", "label": "V3 Box", "nodeIds": ["b"]}],
                 "edges": [{"id": "eown", "from": "a", "to": "box3", "label": "own"}]},
            ],
        }
        a_mv_keep = {**b_mv, "views": b_mv["views"][:1]}  # removes v2 (shared box1) and v3 (own box3 & own edge eown)
        sk_mv_rm_shared = u.sketch(u.js("diff", b_mv, {**b_mv, "views": [b_mv["views"][0], b_mv["views"][2]]})["model"],
                                   after={**b_mv, "views": [b_mv["views"][0], b_mv["views"][2]]}, before=b_mv)
        sk_mv_rm_own = u.sketch(u.js("diff", {**b_mv, "views": [b_mv["views"][0], b_mv["views"][2]]}, a_mv_keep)["model"],
                                after=a_mv_keep, before={**b_mv, "views": [b_mv["views"][0], b_mv["views"][2]]})
        a_mv_two = {
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [],
            "views": [
                {"id": "v1", "title": "V1", "nodeIds": ["a", "b"], "containers": []},
                {"id": "v2", "title": "V2", "nodeIds": ["a", "b"], "containers": [{"id": "box1", "label": "Box 1", "nodeIds": ["b"]}]},
            ],
        }
        b_mv_two = {
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [],
            "views": [
                {"id": "v1", "title": "V1", "nodeIds": ["a", "b"], "containers": [{"id": "box1", "label": "Box 1", "nodeIds": ["b"]}]},
                {"id": "v2", "title": "V2", "nodeIds": ["a", "b"], "containers": []},
            ],
        }
        sk_mv_flip = u.sketch(u.js("diff", b_mv_two, a_mv_two)["model"], after=a_mv_two, before=b_mv_two)
        b_mv_one = {"nodes": b_mv["nodes"], "edges": b_mv["edges"], "views": b_mv["views"][:1]}
        a_mv_add_own = {"nodes": b_mv["nodes"], "edges": b_mv["edges"], "views": [
            *b_mv["views"][:1],
            {"id": "v4", "title": "V4", "nodeIds": ["a", "b"],
             "containers": [{"id": "box_new", "label": "Box New", "nodeIds": ["b"]}, {"id": "box_solo", "label": "Box Solo", "nodeIds": ["a"]}],
             "edges": [{"id": "enew", "from": "a", "to": "box_new", "label": "added-to"}]},
        ]}
        sk_mv_add_own = u.sketch(u.js("diff", b_mv_one, a_mv_add_own)["model"], after=a_mv_add_own, before=b_mv_one)
        a_mv_add_shared = {"nodes": b_mv["nodes"], "edges": b_mv["edges"], "views": [
            *b_mv["views"][:1],
            {"id": "v5", "title": "V5", "nodeIds": ["a", "b"], "containers": [{"id": "box1", "label": "Box 1", "nodeIds": ["b"]}]},
        ]}
        sk_mv_add_shared = u.sketch(u.js("diff", b_mv_one, a_mv_add_shared)["model"], after=a_mv_add_shared, before=b_mv_one)
        a_mv_move_new = {"nodes": b_mv["nodes"], "edges": [], "views": [
            {"id": "v1", "title": "V1", "nodeIds": ["a", "b"], "containers": []},
            {"id": "v_new", "title": "V New", "nodeIds": ["a", "b"], "containers": [{"id": "box1", "label": "Box 1", "nodeIds": ["b"]}]},
        ]}
        sk_mv_move_new = u.sketch(u.js("diff", b_mv_two, a_mv_move_new)["model"], after=a_mv_move_new, before=b_mv_two)
        sk_full_add = u.sketch(u.js("diff", {}, b_mv_one)["model"], after=b_mv_one, before={})

        at_b = json.loads((ROOT / "tests" / "fixtures" / "atlas-overview.json").read_text(encoding="utf-8"))
        at_a = json.loads(json.dumps(at_b))
        next(e for e in next(v for v in at_a["views"] if v["id"] == "machines")["edges"] if e["id"] == "c1")["label"] = "keys now"
        sk_at = u.sketch(u.js("diff", at_b, at_a)["model"], after=at_a, before=at_b)
        ig_b = json.loads((ROOT / "tests" / "fixtures" / "integration.json").read_text(encoding="utf-8"))
        ig_a = json.loads(json.dumps(ig_b))
        next(e for e in ig_a["edges"] if e["id"] == "s16")["label"] = "polls metrics"
        sk_ig = u.sketch(u.js("diff", ig_b, ig_a)["model"], after=ig_a, before=ig_b)
        ok("diff --base · sketch() handles shared vs own removed-view boxes, multi-view box swaps, and fixture container edges (audit 88 [27])",
           sk_mv_rm_shared == []
           and any('["V3 Box"]:::removed' in x for x in sk_mv_rm_own) and any('-.->|"own"|' in x for x in sk_mv_rm_own)
           and any('["Box 1"]:::changed' in x for x in sk_mv_flip)
           and any('["Box New"]:::added' in x for x in sk_mv_add_own) and any('["Box Solo"]:::added' in x for x in sk_mv_add_own)
           and any('-->|"added-to"|' in x for x in sk_mv_add_own)
           and sk_mv_add_shared == []
           and any('["Box 1"]:::changed' in x for x in sk_mv_move_new)
           and any('["Box 1"]:::added' in x for x in sk_full_add) and any('-->|"uses"|' in x for x in sk_full_add)
           and any('render()' in x for x in sk_at) and any('-->|"keys now"|' in x for x in sk_at)
           and any('["Rides"]' in x for x in sk_ig) and any('-->|"polls metrics"|' in x for x in sk_ig),
           (sk_mv_rm_shared, sk_mv_rm_own, sk_mv_flip, sk_mv_add_own, sk_mv_add_shared, sk_mv_move_new, sk_full_add, sk_at, sk_ig))

        # audit 88 [28]: export rejects non-v2 (schemaVersion 1, omitted, null, "2", 0, 1.5, True) and schemaVersion > 2 BPMN views
        mod_dir = t / "node_modules" / "bpmn-moddle"; mod_dir.mkdir(parents=True)
        (mod_dir / "package.json").write_text('{"name":"bpmn-moddle","type":"module","main":"index.js"}', encoding="utf-8")
        (mod_dir / "index.js").write_text(
            "export function BpmnModdle() {\n"
            "  return {\n"
            "    create(t, p = {}) { return { $type: t, $attrs: {}, $descriptor: { properties: [{ name: 'categoryValueRef' }] }, ...p }; },\n"
            "    async toXML(defs) { return { xml: JSON.stringify(defs.diagrams[0].plane.planeElement.map(e => ({ id: e.id, bounds: e.bounds || null }))) }; }\n"
            "  };\n"
            "}\n", encoding="utf-8")
        bp_base = json.loads((ROOT / "tests" / "fixtures" / "bookshop-order-to-shipment.json").read_text(encoding="utf-8"))
        v2_file = t / "bp-v2.json"; v2_out = t / "bp-v2.bpmn"
        v2_file.write_text(json.dumps(bp_base), encoding="utf-8")
        r_v2 = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "export", str(v2_file), "--out", str(v2_out), "--moddle", str(t)],
                              capture_output=True, text=True)
        elems_v2 = {x["id"]: x for x in json.loads(v2_out.read_text(encoding="utf-8"))} if r_v2.returncode == 0 and v2_out.is_file() else {}
        v2f_file = t / "bp-v2f.json"; v2f_out = t / "bp-v2f.bpmn"
        v2f_file.write_text(json.dumps({**bp_base, "schemaVersion": 2.0}), encoding="utf-8")
        r_v2f = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "export", str(v2f_file), "--out", str(v2f_out), "--moddle", str(t)],
                               capture_output=True, text=True)
        bad_vers = {}
        for idx, sv in enumerate(("omit", 1, None, "2", 0, 1.5, True)):
            m_bad = json.loads(json.dumps(bp_base))
            if sv == "omit":
                m_bad.pop("schemaVersion", None)
            else:
                m_bad["schemaVersion"] = sv
            mf = t / f"bp-bad-{idx}.json"
            mf.write_text(json.dumps(m_bad), encoding="utf-8")
            for e_idx, extra in enumerate(([], ["--view", "order-to-shipment"], ["--view", "nowhere"])):
                bf = t / f"bp-bad-{idx}-{e_idx}.bpmn"
                rb = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "export", str(mf), "--out", str(bf), "--moddle", str(t), *extra],
                                    capture_output=True, text=True)
                if rb.returncode != 1 or bf.exists() or "has no bpmn view" not in rb.stderr or "Traceback" in rb.stderr:
                    bad_vers[(sv, tuple(extra))] = (rb.returncode, bf.exists(), rb.stderr.strip())
        m_v3 = {**bp_base, "schemaVersion": 3}
        f_v3 = t / "bp-v3.json"; o_v3 = t / "bp-v3.bpmn"
        f_v3.write_text(json.dumps(m_v3), encoding="utf-8")
        r_v3 = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "export", str(f_v3), "--out", str(o_v3), "--moddle", str(t)],
                              capture_output=True, text=True)
        try:
            u.bpmn("writeBpmnXml", argparse.Namespace(cmd="export", moddle=str(t)), {**bp_base, "schemaVersion": 1}, "order-to-shipment", None)
            direct_err = ""
        except SystemExit as e:
            direct_err = str(e.code)
        ok("export · rejects schemaVersion != 2 BPMN views (writing nothing) and preserves schemaVersion 2 export (audit 88 [28])",
           r_v2.returncode == 0 and r_v2f.returncode == 0 and v2f_out.is_file() and "bp-bookshop_di" in elems_v2
           and elems_v2["bp-bookshop_di"]["bounds"]["width"] > elems_v2["bp-take-payment_di"]["bounds"]["width"]
           and not bad_vers
           and r_v3.returncode == 1 and not o_v3.exists() and "newer than this release reads (2)" in r_v3.stderr
           and "schemaVersion 2" in direct_err,
           (r_v2.returncode, r_v2.stderr, r_v2f.returncode, r_v2f.stderr, bad_vers, r_v3.returncode, r_v3.stderr, direct_err))

        # audit 89 [21]: explicit empty --view "" and --views "" / "v1," exit non-zero and write nothing
        e_empty_out = t / "bp-empty.bpmn"
        r_e_empty = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "export", str(v2_file), "--view", "", "--out", str(e_empty_out), "--moddle", str(t)],
                                   capture_output=True, text=True)
        bp_html = t / "bp.html"
        subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "render", str(v2_file), "--out", str(bp_html), "--no-check"], check=True, capture_output=True)
        p_empty = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "stills", str(bp_html), "--views", "", "--out", str(t / "stills-empty")],
                                 capture_output=True, text=True)
        p_trail = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "stills", str(bp_html), "--views", "order-to-shipment,", "--out", str(t / "stills-trail")],
                                 capture_output=True, text=True)
        ok("audit 89 [21] · export --view '' and pick --views '' / 'id,' fail cleanly without writing files",
           r_e_empty.returncode == 1 and not e_empty_out.exists() and "has no bpmn view ''" in r_e_empty.stderr
           and p_empty.returncode == 1 and not (t / "stills-empty").exists() and "--views: no view ''" in p_empty.stderr
           and p_trail.returncode == 1 and not (t / "stills-trail").exists() and "--views: no view ''" in p_trail.stderr,
           (r_e_empty.returncode, r_e_empty.stderr, p_empty.returncode, p_empty.stderr, p_trail.returncode, p_trail.stderr))
if part("audit 91 fix91a-cli-tl"):
    import html as _html, types as _types
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        run_cli = lambda *x, cwd=None: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *x], capture_output=True, text=True, cwd=cwd)

        # Finding [20]: upstream_view() includes views[*].nodes members (at any depth), plus sibling still_keys()
        m_vnodes = {
            "schemaVersion": 2,
            "nodes": [{"id": "a", "type": "uml.Class", "label": "A"}],
            "edges": [],
            "views": [{
                "id": "v1", "diagram": "uml.class", "nodeIds": ["a", "m1"],
                "nodes": [{"id": "m1", "type": "uml.Class", "label": "M1",
                           "members": [{"id": "m1.p", "type": "uml.Property", "label": "p",
                                        "members": [{"id": "m1.p.q", "type": "uml.Property", "label": "q"}]}]}],
                "edges": [{"id": "ve1", "type": "uml.Dependency", "from": "m1.p", "to": "a"},
                          {"id": "ve2", "type": "uml.Dependency", "from": "m1.p.q", "to": "a"}],
            }],
        }
        m_comp_vnodes = {
            "schemaVersion": 2,
            "nodes": [{"id": "c1", "type": "uml.Component", "label": "C1", "members": [{"id": "c1.p", "type": "uml.Port", "label": "p"}]}],
            "edges": [{"id": "asm", "type": "uml.Connector", "from": "c1.p", "to": "c2.p", "props": {"kind": "assembly"}}],
            "views": [{
                "id": "vc", "diagram": "uml.component", "nodeIds": ["c1", "c2"],
                "nodes": [{"id": "c2", "type": "uml.Component", "label": "C2", "members": [{"id": "c2.p", "type": "uml.Port", "label": "q"}]}],
            }],
        }
        uv_ids = [n["id"] for n in u.upstream_view(m_vnodes)["nodes"]]
        uv_dup = [n["id"] for n in u.upstream_view({
            "schemaVersion": 2,
            "nodes": [{"id": "a", "members": [{"id": "a.1"}]}],
            "views": [{"id": "v", "nodes": [{"id": "m", "members": [{"id": "a"}, {"id": "m.1", "members": [{"id": "m.1.x"}]}]}]}],
        })["nodes"]]
        uv_v1 = [n["id"] for n in u.upstream_view({
            "nodes": [], "views": [{"id": "v", "nodes": [{"id": "m", "members": [{"id": "m.1"}]}]}],
        })["nodes"]]
        (t / "vnodes.json").write_text(json.dumps(m_vnodes), encoding="utf-8")
        (t / "comp_vnodes.json").write_text(json.dumps(m_comp_vnodes), encoding="utf-8")
        (t / "obs_vnodes.json").write_text("[]", encoding="utf-8")
        rv1 = run_cli("render", str(t / "vnodes.json"), "--out", str(t / "vnodes.html"))
        rv2 = run_cli("render", str(t / "comp_vnodes.json"), "--out", str(t / "comp_vnodes.html"))
        dv1 = run_cli("diff", str(t / "vnodes.json"), str(t / "vnodes.json"), "--out", str(t / "vnodes-diff.html"))
        dr1 = run_cli("drift", str(t / "vnodes.json"), str(t / "obs_vnodes.json"), "--out", str(t / "vnodes-drift.html"))
        mcp_res = subprocess.run(
            [sys.executable, "-c",
             "import json, pathlib, sys; sys.path.insert(0, sys.argv[1]); import umlimator_mcp as m; "
             "m.MODEL, m.MAPID = pathlib.Path(sys.argv[2]), 'm'; m.drawn[:] = [None, None, None]; "
             "shown, why = m.page(); print(json.dumps([shown is not None, why]))",
             str(ROOT), str(t / "vnodes.json")],
            capture_output=True, text=True,
        )
        mcp_ok = json.loads(mcp_res.stdout) if mcp_res.returncode == 0 else [False, mcp_res.stderr]
        # Sibling still_keys(): member inside views[*].nodes referenced by model edge on map view changes still key when edge changes
        p_sk1, p_sk2 = t / "sk1.html", t / "sk2.html"
        m_sk = {
            "title": "SK", "nodes": [{"id": "a", "label": "A"}],
            "edges": [{"id": "e1", "from": "m1.p", "to": "a", "label": "before"}],
            "views": [{"id": "v1", "title": "V1", "nodeIds": ["a", "m1"],
                       "nodes": [{"id": "m1", "label": "M1", "members": [{"id": "m1.p", "label": "p"}]}]}],
        }
        u.write(p_sk1, f'<!doctype html><script id="visual-data" type="application/json">{u.script_json(m_sk)}</script>')
        m_sk["edges"][0]["label"] = "after"
        u.write(p_sk2, f'<!doctype html><script id="visual-data" type="application/json">{u.script_json(m_sk)}</script>')
        sk1, sk2 = u.still_keys(p_sk1, [2.0, "light", False]), u.still_keys(p_sk2, [2.0, "light", False])
        ok("upstream_view() and still_keys() include views[*].nodes members across render, diff, drift, and mcp (audit 91 [20])",
           uv_ids == ["a", "m1.p", "m1.p.q"] and uv_dup == ["a", "a.1", "a", "m.1", "m.1.x"] and uv_v1 == []
           and rv1.returncode == 0 and (t / "vnodes.html").is_file()
           and rv2.returncode == 0 and (t / "comp_vnodes.html").is_file()
           and dv1.returncode == 0 and (t / "vnodes-diff.html").is_file()
           and dr1.returncode == 0 and (t / "vnodes-drift.html").is_file()
           and mcp_ok == [True, None]
           and sk1["v1"] != sk2["v1"],
           (uv_ids, uv_dup, uv_v1, rv1.returncode, rv1.stderr[-300:], rv2.returncode, rv2.stderr[-300:],
            dv1.returncode, dv1.stderr[-300:], dr1.returncode, dr1.stderr[-300:], mcp_ok, sk1, sk2))

        # Finding [21]: visual_cmd() and write_page() do not re-scan substituted --docs placeholders
        m_docs = {
            "title": 'A"B __VISUAL_TITLE__ <script>',
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [{"id": "e", "from": "a", "to": "b", "label": "calls"}],
            "views": [{"id": "v1", "title": "V1", "nodeIds": ["a", "b"]}],
        }
        (t / "docs_m.json").write_text(json.dumps(m_docs), encoding="utf-8")
        ph_docs = [
            ("lib", "https://example.com/*__UMLIMATOR_LIB__*/", True),
            ("rel_lib", "docs/*__UMLIMATOR_LIB__*/index.html", False),
            ("data", "https://example.com/?q=/*__VISUAL_DATA__*/null", False),
            ("title", "https://example.com/?t=__VISUAL_TITLE__", False),
            ("theme_docs", "https://example.com/?a=/*__UMLIMATOR_THEME__*/&b=/*__UMLIMATOR_DOCS__*/null", False),
            ("all", "https://example.com/?a=/*__UMLIMATOR_THEME__*/&b=/*__UMLIMATOR_DOCS__*/null&c=/*__UMLIMATOR_LIB__*/&d=/*__VISUAL_DATA__*/null&e=__VISUAL_TITLE__", True),
            ("backref", "https://example.com/\\1?g=\\g", False),
        ]
        docs_bad = {}
        for name, href, with_check in ph_docs:
            out_d = t / f"docs-{name}.html"
            args_d = ["render", str(t / "docs_m.json"), "--docs", href, "--out", str(out_d)]
            if not with_check:
                args_d.append("--no-check")
            rd = run_cli(*args_d)
            txt = out_d.read_text(encoding="utf-8") if out_d.is_file() else ""
            doc_m = re.search(r'<script id="umlimator-docs" type="application/json">(.*?)</script>', txt, re.S)
            mod_m = re.search(r'<script type="module">(.*?)</script>', txt, re.S)
            ttl_m = re.search(r'<title>(.*?)</title>', txt, re.S)
            try:
                parsed_doc = json.loads(doc_m.group(1)) if doc_m else None
            except ValueError as err:
                parsed_doc = f"JSON_ERR: {err}"
            if (rd.returncode != 0 or parsed_doc != href
                    or not mod_m or "/*__UMLIMATOR_LIB__*/" in mod_m.group(1) or "export function render" not in mod_m.group(1)
                    or not ttl_m or ttl_m.group(1) != _html.escape(m_docs["title"], quote=False)):
                docs_bad[name] = (rd.returncode, rd.stderr[-300:], parsed_doc, ttl_m and ttl_m.group(1))
        # Direct write_page() when #umlimator-docs precedes #visual-data and <title>
        tpl_pre = t / "tpl-pre.html"
        out_pre = t / "out-pre.html"
        tpl_pre.write_text(
            '<!doctype html><script id="umlimator-docs" type="application/json">"/*__VISUAL_DATA__*/null&__VISUAL_TITLE__"</script>'
            '<title>__VISUAL_TITLE__</title><script id="visual-data" type="application/json">/*__VISUAL_DATA__*/null</script>',
            encoding="utf-8",
        )
        v_stub = _types.SimpleNamespace(
            TEMPLATE=tpl_pre, PLACEHOLDER="/*__VISUAL_DATA__*/null",
            escape=lambda s: s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"),
        )
        u.write_page(v_stub, out_pre, {"title": "RealTitle", "nodes": [], "views": []})
        pre_txt = out_pre.read_text(encoding="utf-8")
        pre_doc = re.search(r'<script id="umlimator-docs" type="application/json">(.*?)</script>', pre_txt, re.S)
        pre_ttl = re.search(r'<title>(.*?)</title>', pre_txt, re.S)
        ok("visual_cmd() and write_page() preserve placeholder substrings in --docs without re-scanning (audit 91 [21])",
           not docs_bad and pre_doc and json.loads(pre_doc.group(1)) == "/*__VISUAL_DATA__*/null&__VISUAL_TITLE__"
           and pre_ttl and pre_ttl.group(1) == "RealTitle",
           (docs_bad, pre_txt))

        # Finding [22]: engine/assets/timelapse.html has <h1> and <main>, and sibling umlimator_mcp.WAITING has <main>
        g_tl = t / "repo-tl"; g_tl.mkdir()
        git_tl = lambda *x: subprocess.run(["git", "-C", str(g_tl), "-c", "user.name=t", "-c", "user.email=t@t", *x], capture_output=True, text=True, check=True)
        git_tl("init", "-q")
        (g_tl / "m.json").write_text(json.dumps({"title": "TL", "nodes": [{"id": "a", "label": "A"}], "edges": [], "views": [{"id": "v", "title": "V", "nodeIds": ["a"]}]}), encoding="utf-8")
        git_tl("add", "m.json"); git_tl("commit", "-qm", "v1")
        rtl = run_cli("timelapse", "m.json", "--out", str(t / "tl91.html"), cwd=g_tl)
        tl_html = (t / "tl91.html").read_text(encoding="utf-8") if (t / "tl91.html").is_file() else ""
        tl_head = tl_html.split('<script id="versions"', 1)[0]
        tl_main = re.search(r"<main\b[^>]*>(.*?)</main>", tl_head, re.S)
        import umlimator_mcp as mcp91
        wait_main = re.search(r"<main\b[^>]*>(.*?)</main>", mcp91.WAITING, re.S)
        ok("timelapse.html includes <h1> and wraps viewer and live region in <main>; mcp WAITING wraps body in <main> (audit 91 [22])",
           rtl.returncode == 0 and re.search(r"<h1\b[^>]*>[^<]+</h1>", tl_head) is not None
           and tl_main is not None and 'id="map"' in tl_main.group(1) and 'id="said"' in tl_main.group(1)
           and wait_main is not None and "<h1" in wait_main.group(1),
           (rtl.returncode, rtl.stderr[-300:], tl_head[:800]))

if part("audit 92 fix92a-cli-ui"):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        dot_m = {
            "schemaVersion": 2, "title": "Dot JSON",
            "nodes": [{"id": "a", "label": "A"}], "edges": [],
            "views": [{"id": "v", "diagram": "map", "nodeIds": ["a"]}],
        }
        sh = lambda repo, *x: subprocess.run(
            ["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *x],
            capture_output=True, text=True, check=True,
        )

        # Case 1: modified and deleted root .json write %2Ejson.html and stills under %2Ejson/, never .html or --out root
        g1 = t / "g1"; g1.mkdir(); sh(g1, "init", "-q")
        (g1 / ".json").write_text(json.dumps(dot_m), encoding="utf-8")
        sh(g1, "add", ".json"); sh(g1, "commit", "-qm", "init")
        m_mod = json.loads(json.dumps(dot_m)); m_mod["nodes"][0]["label"] = "B"
        (g1 / ".json").write_text(json.dumps(m_mod), encoding="utf-8")
        out_mod = t / "out_mod"
        r_mod = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", str(out_mod)],
                               cwd=g1, capture_output=True, text=True)
        got_mod = json.loads(r_mod.stdout or "[]")
        names_mod = sorted(p.name for p in out_mod.iterdir()) if out_mod.is_dir() else []
        sub_mod = sorted(p.name for p in (out_mod / "%2Ejson").iterdir()) if (out_mod / "%2Ejson").is_dir() else []
        ok("diff --base · modified root '.json' writes '%2Ejson.html' and puts stills in '%2Ejson/', not '.html' or '--out' root (audit 92 [22])",
           r_mod.returncode == 0
           and len(got_mod) == 1 and got_mod[0].get("file") == ".json"
           and Path(got_mod[0].get("out", "")).name == "%2Ejson.html"
           and [Path(s).relative_to(out_mod).as_posix() for s in got_mod[0].get("stills", [])] == ["%2Ejson/v.png"]
           and names_mod == ["%2Ejson", "%2Ejson.html", "summary.md"]
           and sub_mod == [".stills", "v.png", "v.svg"],
           (r_mod.returncode, got_mod, names_mod, sub_mod, r_mod.stderr[-300:]))

        (g1 / ".json").unlink()
        out_del = t / "out_del"
        r_del = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", str(out_del)],
                               cwd=g1, capture_output=True, text=True)
        got_del = json.loads(r_del.stdout or "[]")
        names_del = sorted(p.name for p in out_del.iterdir()) if out_del.is_dir() else []
        ok("diff --base · deleted root '.json' writes '%2Ejson.html' and puts stills in '%2Ejson/' without spilling into '--out' root (audit 92 [22])",
           r_del.returncode == 0
           and len(got_del) == 1 and got_del[0].get("file") == ".json"
           and Path(got_del[0].get("out", "")).name == "%2Ejson.html"
           and [Path(s).relative_to(out_del).as_posix() for s in got_del[0].get("stills", [])] == ["%2Ejson/v.png"]
           and names_del == ["%2Ejson", "%2Ejson.html", "summary.md"],
           (r_del.returncode, got_del, names_del, r_del.stderr[-300:]))

        # Case 2: root .json alongside v.png.json, ..json, %2Ejson.json, and .arch/map.json do not collide or spill
        g2 = t / "g2"; g2.mkdir(); (g2 / ".arch").mkdir(); sh(g2, "init", "-q")
        m_vpng = json.loads(json.dumps(dot_m)); m_vpng["views"][0]["id"] = "w"
        inputs = {".json": dot_m, "v.png.json": m_vpng, "..json": dot_m, "%2Ejson.json": dot_m, ".arch/map.json": dot_m}
        for fn, m_in in inputs.items():
            (g2 / fn).write_text(json.dumps(m_in), encoding="utf-8")
        sh(g2, "add", "."); sh(g2, "commit", "-qm", "init")
        for fn, m_in in inputs.items():
            m_up = json.loads(json.dumps(m_in)); m_up["nodes"][0]["label"] = f"Edited {fn}"
            (g2 / fn).write_text(json.dumps(m_up), encoding="utf-8")
        out_multi = t / "out_multi"
        r_multi = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", "--base", "HEAD", "--out", str(out_multi)],
                                 cwd=g2, capture_output=True, text=True)
        got_multi = json.loads(r_multi.stdout or "[]")
        top_names = sorted(p.name for p in out_multi.iterdir()) if out_multi.is_dir() else []
        out_pages = [Path(x["out"]).name for x in got_multi if "out" in x]
        ok("diff --base · root '.json' alongside 'v.png.json', '..json', '%2Ejson.json', and '.arch/map.json' keeps unique non-hidden pages and stills dirs (audit 92 [22])",
           r_multi.returncode == 0 and len(got_multi) == len(inputs)
           and all("error" not in x and len(x.get("stills", [])) == 1 for x in got_multi)
           and len({p.casefold() for p in out_pages}) == len(inputs)
           and not any(n.startswith(".") for n in top_names)
           and (out_multi / "v.png").is_dir() and not (out_multi / "v.svg").exists(),
           (r_multi.returncode, got_multi, top_names, r_multi.stderr[-300:]))

if part("audit 93 fix93b-cli-mcp"):
    import umlimator_mcp as mcp93
    with tempfile.TemporaryDirectory() as tmp93:
        t93 = Path(tmp93)
        run93 = lambda *args: subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *args], capture_output=True, text=True)
        keep93 = (mcp93.MODEL, mcp93.MAPID, list(mcp93.drawn), mcp93.tried, mcp93.why)
        try:
            # Finding 19: upstream_view() strips validated non-empty container stops on map views' tour across render, diff, drift, and mcp.page()
            flat_m93 = {
                "schemaVersion": 1,
                "nodes": [{"id": "a", "name": "Service A", "kind": "service"}, {"id": "b", "name": "Service B", "kind": "service"}],
                "edges": [{"id": "e1", "from": "box1", "to": "b", "kind": "calls"}],
                "views": [{"id": "v1", "title": "Service Map", "nodeIds": ["a", "b"],
                           "containers": [{"id": "box1", "label": "Zone 1", "nodeIds": ["a"]}],
                           "tour": ["box1", "b"]}],
            }
            nested_m93 = {
                "schemaVersion": 1,
                "nodes": [{"id": "a", "name": "Service A", "kind": "service"}, {"id": "b", "name": "Service B", "kind": "service"}],
                "edges": [{"id": "e1", "from": "a", "to": "b", "kind": "calls"}],
                "views": [{"id": "v1", "title": "Service Map", "nodeIds": ["a", "b"],
                           "containers": [{"id": "outer", "label": "Outer", "nodeIds": []},
                                          {"id": "inner", "label": "Inner", "parent": "outer", "nodeIds": ["a"]}],
                           "tour": ["outer", "b"]}],
            }
            v2_map93 = {
                "schemaVersion": 2,
                "nodes": [{"id": "a", "label": "Service A"}, {"id": "b", "label": "Service B"}],
                "edges": [{"from": "outer", "to": "b", "label": "calls"}],
                "views": [{"id": "v1", "diagram": "map", "title": "V2 Map", "nodeIds": ["a", "b"],
                           "containers": [{"id": "outer", "label": "Outer"},
                                          {"id": "inner", "label": "Inner", "parent": "outer", "nodeIds": ["a"]}],
                           "tour": ["outer", "b"]}],
            }
            v1_diag93 = {
                "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
                "edges": [{"from": "box1", "to": "b"}],
                "views": [{"id": "v1", "diagram": "uml.class", "nodeIds": ["a", "b"],
                           "containers": [{"id": "box1", "label": "Box 1", "nodeIds": ["a"]}],
                           "tour": ["box1", "b"]}],
            }
            cyc_m93 = {
                "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
                "edges": [{"from": "a", "to": "b"}],
                "views": [{"id": "v1", "nodeIds": ["a", "b"],
                           "containers": [{"id": "c1", "label": "C1", "parent": "c2", "nodeIds": ["a"]},
                                          {"id": "c2", "label": "C2", "parent": "c1", "nodeIds": []}],
                           "tour": ["c2", "b"]}],
            }
            atlas93 = json.loads((ROOT / "tests" / "fixtures" / "atlas-overview.json").read_text(encoding="utf-8"))
            next(v for v in atlas93["views"] if v["id"] == "machines")["tour"] = ["page", "handle", "mapstate"]

            obs93 = t93 / "obs.json"
            obs93.write_text('{"edges":[{"from":"a","to":"b"}]}', encoding="utf-8")
            (t93 / "obs_atlas.json").write_text('{"edges":[]}', encoding="utf-8")
            results93 = {}
            for name93, m93, obs_file, want_up in [
                ("flat", flat_m93, obs93, ["b"]),
                ("nested", nested_m93, obs93, ["b"]),
                ("v2_map", v2_map93, obs93, ["b"]),
                ("atlas", atlas93, t93 / "obs_atlas.json", ["page", "mapstate"]),
            ]:
                p93 = t93 / f"{name93}.json"
                p93.write_text(json.dumps(m93), encoding="utf-8")
                up_v = u.upstream_view(m93)["views"]
                up_tour = next(v for v in up_v if v.get("tour") is not None)["tour"]
                r_ren = run93("render", str(p93), "--out", str(t93 / f"{name93}.html"))
                r_nc = run93("render", str(p93), "--no-check", "--out", str(t93 / f"{name93}-nc.html"))
                r_diff = run93("diff", str(p93), str(p93), "--out", str(t93 / f"{name93}-diff.html"))
                r_drift = run93("drift", str(p93), str(obs_file), "--out", str(t93 / f"{name93}-drift.html"))
                mcp93.MODEL, mcp93.MAPID = p93, "m93"
                mcp93.drawn[:] = [None, None, None]; mcp93.tried = None; mcp93.why = None
                shown93, why93 = mcp93.page()
                html_txt = (t93 / f"{name93}-nc.html").read_text(encoding="utf-8") if (t93 / f"{name93}-nc.html").is_file() else ""
                results93[name93] = {
                    "up_ok": up_tour == want_up,
                    "rcs": [r_ren.returncode, r_nc.returncode, r_diff.returncode, r_drift.returncode],
                    "mcp": [shown93 is not None, why93],
                    "has_orig_tour": any(tok in html_txt for tok in ('"box1"', '"outer"', '"handle"')),
                    "err": (r_ren.stderr or r_diff.stderr or r_drift.stderr)[-200:],
                }

            uv_v1_diag = u.upstream_view(v1_diag93)["views"][0]["tour"]
            uv_cyc = u.upstream_view(cyc_m93)["views"][0]["tour"]

            # Negative controls must still be rejected by visual.py (empty box, off-view box, unknown stop, stepIds box, schemaVersion 2 typed view)
            neg93 = {}
            neg_specs = [
                ("empty", lambda d: (d["views"][0]["containers"].append({"id": "emptybox", "label": "Empty"}), d["views"][0].__setitem__("tour", ["emptybox", "b"])),
                 "tour stop 'emptybox' is not in nodeIds"),
                ("offview", lambda d: (d["nodes"].append({"id": "off", "label": "Off"}), d["views"][0]["containers"].append({"id": "offbox", "label": "OffBox", "nodeIds": ["off"]}), d["views"][0].__setitem__("tour", ["offbox", "b"])),
                 "tour stop 'offbox' is not in nodeIds"),
                ("unknown", lambda d: d["views"][0].__setitem__("tour", ["ghost", "b"]),
                 "tour stop 'ghost' is not in nodeIds"),
                ("stepIds", lambda d: d["views"][0].__setitem__("stepIds", ["outer"]),
                 "main step 'outer' is not in nodeIds"),
            ]
            for label93, mut93, want_err93 in neg_specs:
                bad93 = json.loads(json.dumps(v2_map93))
                mut93(bad93)
                p_bad93 = t93 / f"bad_{label93}.json"
                p_bad93.write_text(json.dumps(bad93), encoding="utf-8")
                rb93 = run93("render", str(p_bad93), "--out", str(t93 / f"bad_{label93}.html"))
                neg93[label93] = (rb93.returncode != 0 and want_err93 in rb93.stderr, rb93.returncode, rb93.stderr[-200:])

            typed_bad93 = {
                "schemaVersion": 2,
                "nodes": [{"id": "a", "type": "uml.Class", "label": "A"}, {"id": "b", "type": "uml.Class", "label": "B"}],
                "edges": [],
                "views": [{"id": "v1", "diagram": "uml.class", "nodeIds": ["a", "b"],
                           "containers": [{"id": "box1", "label": "Box", "nodeIds": ["a"]}],
                           "tour": ["box1", "b"]}],
            }
            p_tbad93 = t93 / "typed_bad.json"
            p_tbad93.write_text(json.dumps(typed_bad93), encoding="utf-8")
            rtbad93 = run93("render", str(p_tbad93), "--out", str(t93 / "typed_bad.html"))
            neg93["typed"] = (
                u.upstream_view(typed_bad93)["views"][0]["tour"] == ["box1", "b"]
                and rtbad93.returncode != 0 and "tour stop 'box1' is not in nodeIds" in rtbad93.stderr,
                rtbad93.returncode, rtbad93.stderr[-200:],
            )

            ok("upstream_view() allows validated non-empty container stops in map views' tour across render, diff, drift, and mcp while keeping invalid/typed cases rejected (audit 93 [19])",
               all(v["up_ok"] and v["rcs"] == [0, 0, 0, 0] and v["mcp"] == [True, None] and v["has_orig_tour"] for v in results93.values())
               and uv_v1_diag == ["b"] and uv_cyc == ["b"]
               and all(val[0] for val in neg93.values()),
               (results93, uv_v1_diag, uv_cyc, neg93))
        finally:
            mcp93.MODEL, mcp93.MAPID = keep93[:2]
            mcp93.drawn[:] = keep93[2]
            mcp93.tried, mcp93.why = keep93[3], keep93[4]

if part("audit 95 fix95a-cli-mcp"):
    with tempfile.TemporaryDirectory() as tmp95:
        t95 = Path(tmp95)
        db95, da95 = t95 / "before_dir", t95 / "after_dir"
        (db95 / "sub").mkdir(parents=True)
        da95.mkdir()
        svg_before95 = "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><!-- BEFORE-95 --></svg>"
        svg_sub95 = "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><!-- SUB-95 --></svg>"
        svg_after95 = "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><!-- AFTER-95 --></svg>"
        svg_only_after95 = "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><!-- ONLY-AFTER-95 --></svg>"
        svg_secret95 = "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><!-- SECRET-95 --></svg>"
        (t95 / "secret.svg").write_text(svg_secret95, encoding="utf-8")
        (db95 / "logo.svg").write_text(svg_before95, encoding="utf-8")
        (db95 / "sub" / "sub.svg").write_text(svg_sub95, encoding="utf-8")
        (db95 / "link_ok.svg").symlink_to(db95 / "sub" / "sub.svg")
        (db95 / "link_bad.svg").symlink_to(t95 / "secret.svg")
        bfile_only95, afile_only95 = db95 / "before_only.json", da95 / "after_only.json"
        bfile_only95.write_text(json.dumps({
            "title": "Sys",
            "nodes": [{"id": "a", "label": "A"}],
            "edges": [],
            "views": [
                {"id": "v1", "title": "Main", "nodeIds": ["a"]},
                {"id": "v_old", "title": "Old", "nodeIds": ["a"], "intake": [{"label": "In", "to": "a", "logo": "logo.svg"}]},
            ],
        }), encoding="utf-8")
        afile_only95.write_text(json.dumps({
            "title": "Sys",
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [],
            "views": [{"id": "v1", "title": "Main", "nodeIds": ["a", "b"]}],
        }), encoding="utf-8")
        out_only95 = t95 / "diff_only.html"
        r_only95 = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", str(bfile_only95), str(afile_only95), "--out", str(out_only95)],
                                  capture_output=True, text=True)
        data_only95 = u.page_data(out_only95)[0] if out_only95.is_file() else {}
        old_only95 = next((v for v in data_only95.get("views", []) if v.get("id") == "v_old"), {})
        dec95 = lambda s: base64.b64decode(s.split(",", 1)[1]).decode() if isinstance(s, str) and "base64," in s else ""

        (da95 / "logo.svg").write_text(svg_after95, encoding="utf-8")
        (da95 / "only_after.svg").write_text(svg_only_after95, encoding="utf-8")
        bfile95, afile95 = db95 / "before.json", da95 / "after.json"
        bfile95.write_text(json.dumps({
            "title": "Sys",
            "nodes": [{"id": "a", "label": "A"}],
            "edges": [],
            "views": [
                {"id": "v1", "title": "Main", "nodeIds": ["a"], "intake": [{"label": "kept", "to": "a", "logo": "logo.svg"}]},
                {"id": "v_old", "title": "Old", "nodeIds": ["a"], "intake": [
                    {"label": "ok", "to": "a", "logo": "logo.svg"},
                    {"label": "sub", "to": "a", "logo": "sub/sub.svg"},
                    {"label": "link_ok", "to": "a", "logo": "link_ok.svg"},
                    {"label": "missing_in_before", "to": "a", "logo": "only_after.svg"},
                    {"label": "escape", "to": "a", "logo": "../secret.svg"},
                    {"label": "link_bad", "to": "a", "logo": "link_bad.svg"},
                    {"label": "bad_data", "to": "a", "logo": "data:text/html;base64,PHNjcmlwdD4="},
                    {"label": "good_data", "to": "a", "logo": "DATA:IMAGE/PNG;base64,iVBORw0KGgo="},
                ]},
            ],
        }), encoding="utf-8")
        afile95.write_text(json.dumps({
            "title": "Sys",
            "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "edges": [],
            "views": [
                {"id": "v1", "title": "Main", "nodeIds": ["a", "b"], "intake": [{"label": "kept", "to": "a", "logo": "logo.svg"}]},
                {"id": "v_new", "title": "New", "nodeIds": ["b"], "intake": [
                    {"label": "new_ok", "to": "b", "logo": "only_after.svg"},
                    {"label": "new_missing", "to": "b", "logo": "sub/sub.svg"},
                ]},
            ],
        }), encoding="utf-8")
        both95 = []
        for idx95, extra95 in enumerate(([], ["--no-stable"])):
            out95 = t95 / f"diff_{idx95}.html"
            r95 = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "diff", str(bfile95), str(afile95), "--out", str(out95), *extra95],
                                 capture_output=True, text=True)
            html95 = out95.read_text(encoding="utf-8") if out95.is_file() else ""
            d95 = u.page_data(out95)[0] if out95.is_file() else {}
            by95 = {v["id"]: v for v in d95.get("views", []) if isinstance(v, dict) and "id" in v}
            v1_i = by95.get("v1", {}).get("intake") or [{}]
            vn_i = by95.get("v_new", {}).get("intake") or [{}, {}]
            vo_i = by95.get("v_old", {}).get("intake") or [{}] * 8
            base_ok95 = True
            if not extra95:
                m_base95 = re.search(r'<script id="umlimator-base" type="application/json">(.*?)</script>', html95, re.S)
                b_views95 = {v["id"]: v for v in json.loads(m_base95.group(1).replace("<\\/", "</")).get("views", [])} if m_base95 else {}
                base_ok95 = dec95((b_views95.get("v1", {}).get("intake") or [{}])[0].get("logo")) == svg_before95
            both95.append((
                r95.returncode == 0
                and "SECRET-95" not in html95
                and base64.b64encode(svg_secret95.encode()).decode() not in html95
                and dec95(v1_i[0].get("logo")) == svg_after95
                and dec95(vn_i[0].get("logo")) == svg_only_after95
                and "logo" not in vn_i[1]
                and f"{afile95}: views[1].intake[1].logo is no SVG file in the model's folder" in r95.stderr
                and dec95(vo_i[0].get("logo")) == svg_before95
                and dec95(vo_i[1].get("logo")) == svg_sub95
                and dec95(vo_i[2].get("logo")) == svg_sub95
                and all("logo" not in vo_i[k] for k in (3, 4, 5, 6))
                and vo_i[7].get("logo") == "DATA:IMAGE/PNG;base64,iVBORw0KGgo="
                and f"{bfile95}: views[2].intake[3].logo is no SVG file in the model's folder" in r95.stderr
                and f"{bfile95}: views[2].intake[4].logo is a path outside the model's folder" in r95.stderr
                and f"{bfile95}: views[2].intake[5].logo is a path outside the model's folder" in r95.stderr
                and f"{bfile95}: views[2].intake[6].logo is a data URI that is not an image" in r95.stderr
                and base_ok95,
                r95.returncode, r95.stderr[-500:], [x.get("logo", "")[:32] for x in vo_i], base_ok95,
            ))
        ok("diff · removed views resolve relative intake[].logo paths and validation warnings against BEFORE's directory while kept/added views resolve against AFTER's (audit 95 [19])",
           r_only95.returncode == 0 and r_only95.stderr.strip() == ""
           and dec95((old_only95.get("intake") or [{}])[0].get("logo")) == svg_before95
           and all(row[0] for row in both95),
           (r_only95.returncode, r_only95.stderr, old_only95, both95))

part.done()
sys.exit(1 if failed else 0)

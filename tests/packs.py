#!/usr/bin/env python3
"""umlimator.py pack and a render's pack entries (milestone 4a, notes/milestone-4a.md §4), on a synthetic pack this test
builds: two zips standing in for Google's (a coloured square, a white circle), one for Azure's (with a terms PDF, an id
filed twice and a member named outside its folder), one laid out as AWS's (4a.8), served from 127.0.0.1 with every
request logged. Nothing here contacts a vendor or holds a vendor's icon.

  python3 tests/packs.py
"""
import atexit, base64, functools, hashlib, http.server, io, json, os, shutil, subprocess, sys, tempfile, threading, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MARK = "umlimator-synthetic-pack"  # in every synthetic file, so a test of what is published can find one (§2.5)
failed = False


def ok(name, cond, info=""):
    global failed
    print(("ok  " if cond else "FAIL"), "pack", name, "" if cond else info)
    failed |= not cond


def svg(paint):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><!-- {MARK} --><rect width="8" height="8" fill="{paint}"/></svg>'.encode()


def zipped(files):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for n, data in files.items():
            z.writestr(n, data)
    return b.getvalue()


sha = lambda b: hashlib.sha256(b).hexdigest()
REAL = json.loads((ROOT / "icons" / "packs.json").read_text())

t = Path(tempfile.mkdtemp(prefix="umlimator-packs-"))
atexit.register(shutil.rmtree, t, True)
served, log = t / "served", []
served.mkdir()
files = {
    "core.zip": zipped({"Unique Icons/Test Run/SVG/test-run.svg": svg("#4285f4"), "Unique Icons/Pub Sub/SVG/pub.svg": svg("#34a853")}),
    "category.zip": zipped({"Category Icons/White Thing/SVG/white.svg": svg("#ffffff"), "Category Icons/Networking/SVG/net.svg": svg("#ea4335")}),
    "azure.zip": zipped({"Azure_Public_Service_Icons/Icons/devops/10261-icon-service-Azure-DevOps.svg": svg("#0078d4"),
                         "Azure_Public_Service_Icons/Icons/other/10262-icon-service-Azure-DevOps.svg": svg("#005ba1"),
                         "Azure_Public_Service_Icons/Icons/web/10001-icon-service-Test-Service.svg": svg("#0078d4"),
                         "Azure_Public_Service_Icons/Icons/web2/10001-icon-service-Test-Service.svg": svg("#0078d4"),
                         "../Icons/x/1-icon-service-Escape.svg": svg("#0078d4"),
                         "Azure_Public_Service_Icons/Microsoft_Terms_of_Use.pdf": b"%PDF-1.4 " + MARK.encode()}),
}
for n, b in files.items():
    (served / n).write_bytes(b)


class Logged(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        log.append(self.path)


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Logged, directory=str(served)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{srv.server_address[1]}"
GT, AT = f"Synthetic Google terms ({MARK}).", f"Synthetic Microsoft terms ({MARK})."


def rows(**change):
    r = {"gcp": {"vendor": "Google Cloud", "label": "test-1",
                 "zips": [{"url": f"{base}/core.zip", "bytes": len(files["core.zip"]), "sha256": sha(files["core.zip"])},
                          {"url": f"{base}/category.zip", "bytes": len(files["category.zip"]), "sha256": sha(files["category.zip"])}],
                 "icons": REAL["gcp"]["icons"], "legal": REAL["gcp"]["legal"],
                 "terms": {"url": "https://example.invalid/gcp", "read": "2026-11-14", "text": GT, "sha256": sha(GT.encode())},
                 "names": {"Pub-Sub": "Pub/Sub", "Cloud-DNS": "Cloud DNS"}, "aliases": {"Old-Run": "Test-Run"},
                 "category": {"Cloud-DNS": "Networking"}},
         "azure": {"vendor": "Microsoft Azure", "label": "V-test",
                   "zips": [{"url": f"{base}/azure.zip", "bytes": len(files["azure.zip"]), "sha256": sha(files["azure.zip"])}],
                   "icons": REAL["azure"]["icons"],
                   "terms": {"url": "https://example.invalid/azure", "read": "2026-11-14", "text": AT, "sha256": sha(AT.encode()),
                             "member": "Microsoft_Terms_of_Use.pdf", "memberSha256": sha(b"%PDF-1.4 " + MARK.encode())},
                   "names": {}, "aliases": {}}}
    for path, v in change.items():  # "gcp__zips__1__sha256": "0" * 64
        *keys, last = [int(k) if k.isdigit() else k for k in path.split("__")]
        functools.reduce(lambda o, k: o[k], keys, r)[last] = v
    return r


def setup(name, **change):
    """A packs file and an empty cache of their own."""
    d = t / name
    d.mkdir()
    (d / "packs.json").write_text(json.dumps(rows(**change)))
    return d


def env(d, **more):
    e = {k: v for k, v in os.environ.items() if not k.startswith("UMLIMATOR_")}
    return {**e, "UMLIMATOR_TEST": "1", "UMLIMATOR_PACKS": str(d / "packs.json"), "UMLIMATOR_ICON_CACHE": str(d / "cache"), **more}


def cli(d, *args, tty=None, **more):
    """umlimator.py in a child, stdin closed (no terminal) or, with `tty`, a terminal that has `tty` typed into it."""
    log.clear()
    if tty is None:
        return subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *args], capture_output=True, text=True,
                              stdin=subprocess.DEVNULL, env=env(d, **more), timeout=120)
    master, slave = os.openpty()
    os.write(master, tty.encode())
    try:
        return subprocess.run([sys.executable, str(ROOT / "umlimator.py"), *args], capture_output=True, text=True,
                              stdin=slave, env=env(d, **more), timeout=120)
    finally:
        os.close(slave), os.close(master)


def kept(d):
    """Every file under the cache, by its path there."""
    c = d / "cache"
    return sorted(str(p.relative_to(c)) for p in c.rglob("*") if p.is_file()) if c.is_dir() else []


# ---------- the real rows ----------
import re
ok("rows#1 · icons/packs.json offers Google's, Azure's and AWS's packs (AWS's since its acceptance of 14 Nov 2026, 4a.8)", sorted(REAL) == ["aws", "azure", "gcp"], sorted(REAL))
A = REAL["aws"]
ok("rows#5 · AWS's row: pinned by address, size and SHA-256; its terms carry its trademark line, which is its legal line",
   A["zips"] == [{"url": "https://d1.awsstatic.com/onedam/marketing-channels/website/public/shared/architecture-icon-release/Icon-package_07312026.5846e92413caa21490223536cc97f1269e44fa92.zip",
                  "bytes": 13988918, "sha256": "d2d166c453526471749d520e0db022c459abef759d2946cf2dd1d1c992dc6526"}]
   and A["legal"] in A["terms"]["text"] and A["legal"].endswith("are trademarks of Amazon.com, Inc. or its affiliates.") and A["label"] == "2026-07-31", A["zips"])
AP = lambda n: (m := re.fullmatch(A["icons"], n)) and m.group(1)
ok("rows#6 · AWS's pattern: a service's 64 px icon and a resource's 48 px (light) icon give the id; other sizes, dark icons and macOS's copies none",
   [AP(n) for n in ("Architecture-Service-Icons_07312026/Arch_Storage/64/Arch_Amazon-Simple-Storage-Service_64.svg",
                    "Resource-Icons_07312026/Res_Networking-Content-Delivery/Res_Amazon-VPC_NAT-Gateway_48.svg",
                    "Resource-Icons_07312026/Res_General-Icons/Res_48_Light/Res_Users_48_Light.svg",
                    "Architecture-Service-Icons_07312026/Arch_Storage/32/Arch_Amazon-Simple-Storage-Service_32.svg",
                    "Resource-Icons_07312026/Res_General-Icons/Res_48_Dark/Res_Users_48_Dark.svg",
                    "__MACOSX/Architecture-Service-Icons_07312026/Arch_Storage/64/._Arch_Amazon-Simple-Storage-Service_64.svg")]
   == ["Amazon-Simple-Storage-Service", "Amazon-VPC_NAT-Gateway", "Users", None, None, None])
ok("rows#2 · each row's terms are pinned by the sha256 of their words, and its zips by https addresses",
   all(sha(r["terms"]["text"].encode()) == r["terms"]["sha256"] and all(z["url"].startswith("https://") for z in r["zips"]) for r in REAL.values()))
ok("rows#3 · a member's path gives the pack's id, spaces as hyphens (§4.1)",
   re.fullmatch(REAL["gcp"]["icons"], "Unique Icons/Cloud Run/SVG/Cloud-Run.svg").group(1) == "Cloud Run"
   and re.fullmatch(REAL["azure"]["icons"], "Azure_Public_Service_Icons/Icons/networking/10073-icon-service-Front-Door-and-CDN-Profiles.svg").group(1)
   == "Front-Door-and-CDN-Profiles" and not re.fullmatch(REAL["azure"]["icons"], "Icons/a/b/1-icon-service-X.svg"))
man = json.loads((ROOT / "icons" / "manifest.json").read_text())
ok("rows#4 · the logo manifest's three rows from Azure's zip read from the Azure pack, and entra is never fetched by a render (decision 7)",
   [(man[k].get("pack"), man[k].get("id"), "url" in man[k]) for k in ("azuredevops", "foundry", "containerapps")]
   == [("azure", "Azure-DevOps", False), ("azure", "AI-Foundry", False), ("azure", "Container-Apps-Environments", False)]
   and man["entra"].get("render") == "cache", [man[k] for k in ("azuredevops", "foundry", "containerapps", "entra")])

# ---------- refusals before any byte ----------
d = setup("refuse")
r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "pack", "list"], capture_output=True, text=True,
                   env={**env(d), "UMLIMATOR_TEST": ""})
ok("test-only#1 · UMLIMATOR_PACKS without UMLIMATOR_TEST is refused", r.returncode and "UMLIMATOR_TEST=1" in r.stderr, r.stderr)
r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "pack", "list"], capture_output=True, text=True,
                   env={**env(d), "UMLIMATOR_TEST": "0"})
ok("test-only#2 · UMLIMATOR_TEST other than 1 does not unlock UMLIMATOR_PACKS", r.returncode and "UMLIMATOR_TEST=1" in r.stderr, r.stderr)
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-1", UMLIMATOR_OFFLINE="1")
ok("offline#1 · UMLIMATOR_OFFLINE refuses, with no request", r.returncode and "UMLIMATOR_OFFLINE" in r.stderr and not log and not kept(d), (r.stderr, log))
r = cli(d, "pack", "fetch", "aws")
ok("aws#1 · a packs file with no AWS row does not offer it, in the generic words: no AWS-only message (audit 17)",
   r.returncode and "no pack 'aws'; packs: " in r.stderr and "not offered in this release" not in r.stderr, r.stderr)
r = cli(d, "pack", "fetch", "gcp")
ok("yes#1 · no terminal and no flag: the terms are shown and nothing is requested",
   r.returncode and GT in r.stdout and "Umlimator is not affiliated" in r.stdout and "--accept-terms gcp@test-1" in r.stderr
   and not log and not kept(d), (r.stdout, r.stderr, log))
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "azure@V-test")
ok("yes#2 · --accept-terms naming another pack refuses, with no request", r.returncode and "gcp@test-1" in r.stderr and not log and not kept(d), (r.stderr, log))
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-0")
ok("yes#3 · --accept-terms naming another pin refuses, with no request", r.returncode and not log and not kept(d), (r.stderr, log))
r = cli(d, "pack", "fetch", "gcp", tty="no\n")
ok("yes#4 · at a terminal, an answer other than yes refuses, with no request", r.returncode and "not accepted" in r.stderr and not log and not kept(d), (r.stderr, log))
d = setup("unpinned", gcp__zips__1__sha256=None)
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-1")
ok("pin#1 · a row with no sha256 is not fetched", r.returncode and "not pinned" in r.stderr and not log, (r.stderr, log))
d = setup("terms-changed", gcp__terms__text=GT + " Changed.")
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-1")
ok("pin#2 · terms whose words do not match their pinned sha256 are not shown as the vendor's", r.returncode and "terms" in r.stderr and not log, (r.stderr, log))

# ---------- the download checked before anything is kept ----------
d = setup("mismatch", gcp__zips__1__sha256="0" * 64)
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-1")
ok("hash#1 · a zip whose sha256 differs keeps nothing, the other zip included, and says why",
   r.returncode and "is not the one this release pinned" in r.stderr and "Google changes these files without a version" in r.stderr
   and log == ["/core.zip", "/category.zip"] and not kept(d), (r.stderr, log, kept(d)))
d = setup("too-big", gcp__zips__0__bytes=len(files["core.zip"]) - 1)
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-1")
ok("size#1 · a zip larger than its pinned size stops the download and keeps nothing",
   r.returncode and "larger than the" in r.stderr and log == ["/core.zip"] and not kept(d), (r.stderr, log, kept(d)))
d = setup("short", gcp__zips__0__bytes=len(files["core.zip"]) + 1)
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-1")
ok("size#2 · a download shorter than its pinned size is a failed download, not a changed file, and keeps nothing",
   r.returncode and "cannot download" in r.stderr and "cut short" in r.stderr and "not the one" not in r.stderr and not kept(d), (r.stderr, kept(d)))
d = setup("pdf", azure__terms__memberSha256="0" * 64)
r = cli(d, "pack", "fetch", "azure", "--accept-terms", "azure@V-test")
ok("pdf#1 · an Azure zip whose terms PDF differs from its pin keeps nothing", r.returncode and "Microsoft's terms changed" in r.stderr and not kept(d), (r.stderr, kept(d)))
d = setup("cache-under-a-file")
(d / "afile").write_text("x")
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-1", UMLIMATOR_ICON_CACHE=str(d / "afile" / "cache"))
ok("cache#1 · an icon cache that cannot be made is said in one line naming it, not a traceback, and nothing is downloaded (audit 22)",
   r.returncode == 1 and "cannot make" in r.stderr and "UMLIMATOR_ICON_CACHE" in r.stderr and "Traceback" not in r.stderr and not log, (r.stderr, log))

# ---------- fetched ----------
d = setup("fetched")
r = cli(d, "pack", "fetch", "gcp", "--accept-terms", "gcp@test-1")
acc = json.loads((d / "cache/packs/gcp/test-1/accepted.json").read_text()) if r.returncode == 0 else {}
ok("flag#1 · the flag path prints the terms, downloads the pinned zips and records the yes as given by flag",
   r.returncode == 0 and GT in r.stdout and "Umlimator is not affiliated" in r.stdout and log == ["/core.zip", "/category.zip"]
   and kept(d) == ["packs/gcp/test-1/0.zip", "packs/gcp/test-1/1.zip", "packs/gcp/test-1/accepted.json"]
   and acc.get("via") == "flag" and acc.get("terms_sha256") == sha(GT.encode()) and acc.get("label") == "test-1", (r.stdout, r.stderr, kept(d)))
r = cli(d, "pack", "fetch", "azure", tty="yes\n")
acc = json.loads((d / "cache/packs/azure/V-test/accepted.json").read_text()) if r.returncode == 0 else {}
ok("terminal#1 · yes typed at a terminal downloads the pack, keeps Microsoft's PDF beside it and records via terminal",
   r.returncode == 0 and AT in r.stdout and acc.get("via") == "terminal" and (d / "cache/packs/azure/V-test/Microsoft_Terms_of_Use.pdf").is_file()
   and "Microsoft_Terms_of_Use.pdf" in r.stdout, (r.stdout, r.stderr))
ok("dup#1 · each id filed twice is listed once, the first in the zip used, and one whose files differ is named",
   "2 ids are filed more than once, the first in the zip used: Azure-DevOps, Test-Service;" in r.stdout
   and "these differ, an alias row picks one at the next pin: Azure-DevOps\n" in r.stdout, r.stdout)
ok("zip-slip#1 · a member named outside its folder is read in memory, never written", not list(t.rglob("Escape*")) and not (t / "Icons").exists())
r = cli(d, "pack", "fetch", "gcp")
ok("again#1 · a pack fetched and accepted is not asked or downloaded again", r.returncode == 0 and "fetched already" in r.stdout and not log, (r.stdout, log))
r = cli(d, "pack", "list")
ok("list#1 · pack list says each pin, fetched and how accepted, and the not-affiliated line",
   "gcp  Google Cloud  pin test-1  fetched, terms accepted (flag)" in r.stdout and "azure  Microsoft Azure  pin V-test  fetched, terms accepted (terminal)" in r.stdout
   and "not affiliated with, endorsed by or sponsored by Amazon Web Services, Google or Microsoft" in r.stdout, r.stdout)
(d / "packs.json").write_text(json.dumps(rows(gcp__label="test-2")))
r = cli(d, "pack", "fetch", "gcp")
ok("repin#1 · a new label asks again: the terms shown, nothing requested without a yes", r.returncode and GT in r.stdout and not log, (r.stdout, log))
(d / "packs.json").write_text(json.dumps(rows(gcp__terms__text=GT + " New.", gcp__terms__sha256=sha((GT + " New.").encode()))))
r = cli(d, "pack", "fetch", "gcp")
ok("repin#2 · changed terms under the same label ask again", r.returncode and "New." in r.stdout and not log, (r.stdout, log))
(d / "packs.json").write_text(json.dumps(rows()))
a = d / "cache/packs/gcp/test-1/accepted.json"
a.write_text(json.dumps({**json.loads(a.read_text()), "via": None}))
r = cli(d, "pack", "list")
ok("list#2 · a recorded yes with no via is listed, not a crash", r.returncode == 0 and "gcp  Google Cloud  pin test-1  fetched, terms accepted (how not recorded)" in r.stdout, (r.stdout, r.stderr))

# audit 29: an accepted.json naming this pack, pin and terms but edited by hand (a via that is no string, no date, a date that
# is no string) ended pack list in a TypeError and pack fetch, after every download, in a KeyError: how and when are not recorded
yes29 = a.read_text()
for name, more in [("a via that is a number", {"via": 1}), ("a via that is a list", {"via": ["flag"]}), ("no date", {"date": None}), ("a date that is a number", {"date": 5})]:
    a.write_text(json.dumps({k: v for k, v in {**json.loads(yes29), "via": "flag", **more}.items() if v is not None}))
    r = cli(d, "pack", "list")
    for z in (d / "cache/packs/gcp/test-1").glob("*.zip"):
        z.unlink()
    log.clear()
    f = cli(d, "pack", "fetch", "gcp")
    acc = json.loads(a.read_text()) if f.returncode == 0 else {}
    how = "flag" if "via" not in more else "how not recorded"
    ok(f"list#4 · an accepted.json with {name} is listed as accepted ({how}), and pack fetch downloads and records the yes again, no traceback (audit 29)",
       r.returncode == 0 and f"gcp  Google Cloud  pin test-1  fetched, terms accepted ({how})" in r.stdout and f.returncode == 0 and log == ["/core.zip", "/category.zip"]
       and isinstance(acc.get("date"), str) and acc.get("date") == (json.loads(yes29)["date"] if "date" not in more else acc.get("date")) and len(acc["date"]) == 10
       and acc.get("via") == ("flag" if "via" not in more else None) and "Traceback" not in r.stderr + f.stderr, (r.stdout, r.stderr[-300:], f.stdout[-200:], f.stderr[-300:], acc))
a.write_text(yes29)

# ---------- what a render reads: the cache only, never a socket ----------
PROBE = r"""
import importlib.util, json, socket, sys
opened = []
def connect(self, addr): opened.append(str(addr)); raise OSError("no socket in this test")
socket.socket.connect = connect
s = importlib.util.spec_from_file_location("u", sys.argv[1]); u = importlib.util.module_from_spec(s); s.loader.exec_module(u)
m = json.loads(sys.argv[2])
u.write(sys.argv[3], json.dumps(m))
p = u.page_model(sys.argv[3], sys.argv[3] + ".html")
icons = json.loads(open(p).read()).get("icons", {}); u.untemp(p)
u.packs().check(m)
print(json.dumps({"icons": icons, "opened": opened}))
"""
model = {"schemaVersion": 2, "iconPacks": {"gcp": "test-0"}, "nodes": [
    {"id": "a", "type": "gcp.Product", "label": "Shop API", "props": {"icon": "Test-Run"}},
    {"id": "b", "type": "gcp.Product", "label": "Old", "props": {"icon": "Old-Run"}},
    {"id": "c", "type": "gcp.Product", "label": "Bus", "props": {"icon": "Pub-Sub"}},
    {"id": "w", "type": "gcp.Product", "label": "White", "props": {"icon": "White-Thing"}},
    {"id": "dns", "type": "gcp.Product", "label": "DNS", "props": {"icon": "Cloud-DNS"}},
    {"id": "x", "type": "gcp.Product", "label": "Typo", "props": {"icon": "Test-Rn"}},
    {"id": "z", "type": "azure.Service", "label": "Web", "props": {"icon": "Test-Service"}},
    {"id": "logo", "label": "Pipelines", "icon": "azuredevops"}, {"id": "id", "label": "Sign-in", "icon": "entra"}],
    "edges": [], "views": [{"id": "v", "diagram": "gcp", "nodeIds": ["a", "b", "c", "w", "x"],
                            "nodes": [{"id": "y", "type": "gcp.Product", "label": "Own", "props": {"icon": "Test-Rnu"}}]}]}


def probe(d, m=model, **more):
    r = subprocess.run([sys.executable, "-I", "-c", PROBE, str(ROOT / "umlimator.py"), json.dumps(m), str(d / "m.json")],
                       capture_output=True, text=True, env={**env(d, **more), "UMLIMATOR_OFFLINE": ""}, timeout=120)
    out = json.loads(r.stdout) if r.returncode == 0 else {"icons": {}, "opened": ["(failed)"]}
    return out["icons"], out["opened"], r.stderr


icons, opened, err = probe(d)
g = lambda k: icons.get(k, {})
ok("table#1 · a fetched pack's icons reach the page keyed <pack>/<id>, as data URLs with the full name",
   g("gcp/Test-Run").get("src", "").startswith("data:image/svg+xml;base64,") and g("gcp/Test-Run").get("name") == "Test Run"
   and g("gcp/Test-Run").get("dark") is False and g("azure/Test-Service").get("name") == "Test Service", sorted(icons))
ok("table#2 · an alias reads the pinned id; a names row gives the full name; a white icon is marked dark",
   g("gcp/Old-Run").get("src") == g("gcp/Test-Run").get("src") and g("gcp/Pub-Sub").get("name") == "Pub/Sub" and g("gcp/White-Thing").get("dark") is True, sorted(icons))
ok("table#4 · a product the pack has no icon of draws its category's icon under its own name, and check says nothing of it",
   g("gcp/Cloud-DNS").get("src", "").startswith("data:image/svg+xml;base64,") and g("gcp/Cloud-DNS").get("name") == "Cloud DNS"
   and "'Cloud-DNS'" not in err, (sorted(icons), err))
ok("table#3 · the Google pack gives its legal line; the Azure pack, with none, no `azure/` entry; an id the pack lacks none",
   icons.get("gcp/") == {"legal": REAL["gcp"]["legal"]} and "azure/" not in icons and "gcp/Test-Rn" not in icons, sorted(icons))
ok("logos#1 · the manifest's Azure rows are read from the fetched Azure pack", icons.get("azuredevops", {}).get("src", "").startswith("data:image/svg+xml"), sorted(icons))
ok("socket#1 · a render with packs fetched opens no socket, entra's missing logo included", not opened and "entra.svg: used from" in err, (opened, err))
ok("check#1 · check names an id the pack lacks with the nearest ids, an id an alias moved, and a label other than the pin",
   "no icon 'Test-Rn' (x); nearest: Test-Run" in err and "no icon 'Test-Rnu' (y)" in err and "'Old-Run' is 'Test-Run' in the pin test-1" in err
   and "pin test-0; this release pins test-1" in err, err)
# audit 85 finding 29: empty-string props.icon "" is unset (clIcon/icon-set), not a missing pack icon ID
def check_empty_icon(pack_dir, pack_name, model_obj, want_keys):
    ic, _, e = probe(pack_dir, model_obj)
    ok(f"check#2 ({pack_name}) · empty-string props.icon '' is ignored by check() and omitted from icons (audit 85)",
       "has no icon ''" not in e and "no icon 'Missing-Icon'" in e and sorted(k for k in ic if "/" in k and not k.endswith("/")) == sorted(want_keys)
       and "Traceback" not in e, (sorted(ic), e))


check_empty_icon(
    d, "gcp+azure",
    {"schemaVersion": 2,
     "nodes": [{"id": "g1", "type": "gcp.Product", "label": "Valid", "props": {"icon": "Test-Run"}},
               {"id": "g2", "type": "gcp.Product", "label": "Cleared", "props": {"icon": ""}},
               {"id": "a1", "type": "azure.Service", "label": "AzEmpty", "props": {"icon": ""}},
               {"id": "g3", "type": "gcp.Product", "label": "Bad", "props": {"icon": "Missing-Icon"}}],
     "edges": [],
     "views": [{"id": "v", "diagram": "gcp", "nodeIds": ["g1", "g2", "a1", "g3"],
                "nodes": [{"id": "g4", "type": "gcp.Product", "label": "ViewEmpty", "props": {"icon": ""}}]}]},
    ["gcp/Test-Run"],
)
# audit 28: an accepted.json that is JSON but no object (null, a list, a number, a string) ended pack list and every render of
# a cloud model in an AttributeError; it is no yes, as a file cut short is not
kept_yes = a.read_text()
for bad in ("null", "[1]", "7", '"yes"'):
    a.write_text(bad)
    r = cli(d, "pack", "list")
    got, opened, err = probe(d)
    ok(f"list#3 · an accepted.json holding {bad} is no yes: pack list says not fetched, not accepted, and a render draws no gcp icon, no traceback (audit 28)",
       r.returncode == 0 and "gcp  Google Cloud  pin test-1  not fetched, terms not accepted" in r.stdout and "(failed)" not in opened
       and not [k for k in got if k.startswith("gcp/")] and "Traceback" not in r.stderr + err, (r.stdout, r.stderr[-300:], err[-300:]))
a.write_text(kept_yes)
icons, opened, err = probe(d, UMLIMATOR_NO_PACKS="1")
ok("no-packs#1 · UMLIMATOR_NO_PACKS: no pack entry with a pack cached, and the Azure logos keep their sigil",
   not [k for k in icons if "/" in k] and "azuredevops" not in icons and not opened
   and "turned off by UMLIMATOR_NO_PACKS" in err and "not fetched" not in err, (sorted(icons), opened, err))
e = setup("empty")
icons, opened, err = probe(e)
ok("glyphs#1 · with no pack fetched, the page has no pack entry and one line per pack says how to fetch it",
   not [k for k in icons if "/" in k] and err.count("umlimator.py pack fetch gcp") == 1 and err.count("umlimator.py pack fetch azure") == 1, (sorted(icons), err))
ok("socket#2 · a render with no pack fetched opens no socket: the Azure logos and entra are never downloaded",
   not opened and "azuredevops" not in icons and "entra" not in icons and "entra.svg: used from" in err, (opened, err))
(e / "cache").mkdir(exist_ok=True)
(e / "cache" / "entra.svg").write_bytes(b"<svg/>")  # not entra's pinned file: kept as the sigil, not fetched again
icons, opened, err = probe(e)
ok("socket#3 · a cached entra that does not match its pin is not fetched again by a render", not opened and "entra" not in icons, (opened, err))

hostile = {"nodes": [{"id": "p", "type": "gcp.Product", "props": ["x"]}, {"id": "q", "type": 5, "props": {"icon": "Test-Run"}},
                     {"id": "s", "type": "gcp.Product", "props": "x"}], "iconPacks": ["gcp"], "edges": [], "views": []}
icons, opened, err = probe(d, hostile)
ok("hostile#1 · a node whose props or type is malformed renders and checks with no pack entry, as before 4a.3",
   opened == [] and "Traceback" not in err and not [k for k in icons if "/" in k], (opened, err))
(d / "packs.json").write_text(json.dumps(rows(gcp__terms__text=GT + " New.", gcp__terms__sha256=sha((GT + " New.").encode()))))
icons, opened, err = probe(d)
ok("render#1 · terms changed since the yes: a render draws none of that pack's icons and says how to fetch it",
   not [k for k in icons if k.startswith("gcp/")] and "azure/Test-Service" in icons and "pack fetch gcp" in err, (sorted(icons), err))
(d / "packs.json").write_text(json.dumps(rows()))
z = d / "cache/packs/gcp/test-1/0.zip"
b = bytearray(z.read_bytes()); b[len(b) // 2] ^= 1; z.write_bytes(bytes(b))
icons, opened, err = probe(d)
ok("render#2 · a cached zip changed by one byte is not read: no icon of that pack on the page",
   not [k for k in icons if k.startswith("gcp/")] and "azure/Test-Service" in icons and "pack fetch gcp" in err, (sorted(icons), err))

# audit 83 finding 25: multi-zip pack with duplicate icon ids across zips (different paths and same path, differing and identical bytes)
for mname, z0m, z1m, want_differ in [
    ("cross-zip-diff", {"Unique Icons/Compute/SVG/Compute.svg": svg("#4285f4")}, {"Category Icons/Compute/SVG/Compute.svg": svg("#ea4335")}, True),
    ("cross-zip-same", {"Unique Icons/Compute/SVG/Compute.svg": svg("#4285f4")}, {"Category Icons/Compute/SVG/Compute.svg": svg("#4285f4")}, False),
    ("cross-zip-same-path-diff", {"Unique Icons/Compute/SVG/Compute.svg": svg("#4285f4")}, {"Unique Icons/Compute/SVG/Compute.svg": svg("#ea4335")}, True),
]:
    z0b, z1b = zipped(z0m), zipped(z1m)
    (served / f"{mname}-0.zip").write_bytes(z0b)
    (served / f"{mname}-1.zip").write_bytes(z1b)
    md = setup(f"multi-{mname}",
               gcp__label=f"m-{mname}",
               gcp__zips=[{"url": f"{base}/{mname}-0.zip", "bytes": len(z0b), "sha256": sha(z0b)},
                          {"url": f"{base}/{mname}-1.zip", "bytes": len(z1b), "sha256": sha(z1b)}])
    mr = cli(md, "pack", "fetch", "gcp", "--accept-terms", f"gcp@m-{mname}")
    m_model = {"schemaVersion": 2, "nodes": [{"id": "c", "type": "gcp.Product", "label": "Compute", "props": {"icon": "Compute"}}],
               "edges": [], "views": [{"id": "v", "diagram": "gcp", "nodeIds": ["c"]}]}
    m_icons, _, m_err = probe(md, m_model)
    m_svg = base64.b64decode(m_icons.get("gcp/Compute", {}).get("src", ",").split(",", 1)[1]) if "gcp/Compute" in m_icons else b""
    ok(f"dup#2 ({mname}) · multi-zip duplicate icon id compares each zip's own member, finishes cleanly, and uses the first zip's icon (audit 83)",
       mr.returncode == 0 and "Traceback" not in mr.stderr and "1 ids are filed more than once, the first in the zip used: Compute" in mr.stdout
       and (("these differ, an alias row picks one at the next pin: Compute" in mr.stdout) == want_differ)
       and m_svg == svg("#4285f4") and "Traceback" not in m_err, (mr.returncode, mr.stdout, mr.stderr, m_svg))

# ---------- AWS (4a.8): a synthetic pack laid out as AWS's zip is ----------
AWT = f"Synthetic AWS terms ({MARK}). " + REAL["aws"]["legal"]
files["aws.zip"] = zipped({"Architecture-Service-Icons_0/Arch_Test/64/Arch_Amazon-Test-Service_64.svg": svg("#ff9900"),
                           "Architecture-Service-Icons_0/Arch_Test/32/Arch_Amazon-Test-Service_32.svg": svg("#000001"),
                           "__MACOSX/Architecture-Service-Icons_0/Arch_Test/64/._Arch_Amazon-Test-Service_64.svg": b"x",
                           "Resource-Icons_0/Res_Test/Res_Amazon-Test_Thing_48.svg": svg("#8c4fff")})
(served / "aws.zip").write_bytes(files["aws.zip"])
d = t / "aws"
d.mkdir()
(d / "packs.json").write_text(json.dumps({"aws": {**REAL["aws"], "label": "test-a",
    "zips": [{"url": f"{base}/aws.zip", "bytes": len(files["aws.zip"]), "sha256": sha(files["aws.zip"])}],
    "terms": {"url": "https://example.invalid/aws", "read": "2026-11-14", "text": AWT, "sha256": sha(AWT.encode())},
    "names": {}}}))  # Amazon-Test_Thing's name derived: hyphens and underscores as spaces
r = cli(d, "pack", "fetch", "aws")
ok("aws#2 · AWS's terms, its trademark line and the not-affiliated line are shown, and nothing is requested without a yes",
   r.returncode and AWT in r.stdout and "not affiliated with, endorsed by or sponsored by Amazon Web Services" in r.stdout and "--accept-terms aws@test-a" in r.stderr
   and not log and not kept(d), (r.stdout, r.stderr, log))
r = cli(d, "pack", "fetch", "aws", "--accept-terms", "aws@test-a")
ok("aws#3 · with the yes, the pinned zip is fetched and kept in the user's cache, the yes recorded",
   r.returncode == 0 and log == ["/aws.zip"] and kept(d) == ["packs/aws/test-a/0.zip", "packs/aws/test-a/accepted.json"] and "2 icons" in r.stdout, (r.stdout, r.stderr, kept(d)))
am = {"schemaVersion": 2, "nodes": [{"id": "s", "type": "aws.Service", "label": "Files", "props": {"icon": "Amazon-Test-Service"}},
                                    {"id": "n", "type": "aws.Resource", "label": "NAT", "props": {"icon": "Amazon-Test_Thing"}}],
      "edges": [], "views": [{"id": "v", "diagram": "aws", "nodeIds": ["s", "n"]}]}
icons, opened, err = probe(d, am)
ok("aws#4 · a render reads the AWS pack from the cache: its icons, unchanged, with their names, and AWS's trademark line; no socket",
   icons.get("aws/") == {"legal": REAL["aws"]["legal"]} and icons.get("aws/Amazon-Test-Service", {}).get("name") == "Amazon Test Service"
   and icons.get("aws/Amazon-Test_Thing", {}).get("name") == "Amazon Test Thing"
   and base64.b64decode(icons["aws/Amazon-Test-Service"]["src"].split(",", 1)[1]) == svg("#ff9900") and not opened, (sorted(icons), opened, err))
check_empty_icon(
    d, "aws",
    {"schemaVersion": 2,
     "nodes": [{"id": "s1", "type": "aws.Service", "label": "Valid", "props": {"icon": "Amazon-Test-Service"}},
               {"id": "s2", "type": "aws.Service", "label": "Cleared", "props": {"icon": ""}},
               {"id": "s3", "type": "aws.Resource", "label": "Bad", "props": {"icon": "Missing-Icon"}}],
     "edges": [],
     "views": [{"id": "v", "diagram": "aws", "nodeIds": ["s1", "s2", "s3"],
                "nodes": [{"id": "s4", "type": "aws.Service", "label": "ViewEmpty", "props": {"icon": ""}}]}]},
    ["aws/Amazon-Test-Service"],
)

# a fetched pack's icons reach a still's key and a timelapse (audit 4)
sys.path.insert(0, str(ROOT))
import umlimator as u
(d / "m.json").write_text(json.dumps(am))
cli(d, "render", str(d / "m.json"), "--out", str(d / "p.html"), "--no-check")
src = u.page_data(d / "p.html")[0]["icons"]["aws/Amazon-Test-Service"]["src"]
(d / "q.html").write_text((d / "p.html").read_text(encoding="utf-8").replace(src, src[:-8] + "AAAAAAAA"), encoding="utf-8")  # the pack's icon, and only it, changed
ok("stills#1 · a still's key covers its pack icons: a view whose pack icon changes (a pack fetched) is drawn again",
   u.still_keys(d / "p.html", [])["v"] != u.still_keys(d / "q.html", [])["v"])
git = lambda *a: subprocess.run(["git", "-C", str(d), "-c", "user.name=t", "-c", "user.email=t@example.invalid", *a], capture_output=True, check=True)
git("init", "-q"); git("add", "m.json"); git("commit", "-qm", "one")
r = subprocess.run([sys.executable, str(ROOT / "umlimator.py"), "timelapse", "m.json", "--out", "t.html"], capture_output=True, text=True, cwd=d, env=env(d), timeout=120)
ok("timelapse#1 · a timelapse page holds a fetched pack's icons, as a rendered one does", r.returncode == 0 and '"aws/Amazon-Test-Service"' in (d / "t.html").read_text(), r.stderr[-300:])

# check.yml (§16, 16 Nov 2026): only the Pages site job fetches packs, accepting exactly the pins in icons/packs.json (a re-pin
# must edit the accepted labels too), with no UMLIMATOR_NO_PACKS and no actions/cache there
wf = (ROOT / ".github/workflows/check.yml").read_text(encoding="utf-8")
jobs = dict(re.findall(r"(?ms)^  ([\w-]+):\n(.*?)(?=^  [\w-]+:\n|\Z)", wf.split("\njobs:\n", 1)[1]))
site = jobs.get("site", "")
m = re.search(r"for a in ((?:[\w-]+@\S+ ?)+); do", site)
ok("site#1 · the site job accepts exactly icons/packs.json's pins, fetches with them, and neither turns packs off nor caches them",
   m and sorted(m.group(1).split()) == sorted(f"{k}@{v['label']}" for k, v in REAL.items()) and re.search(r"\bpack fetch\b", site)
   and "UMLIMATOR_NO_PACKS" not in site and "actions/cache" not in site, (m and m.group(1)))
ok("site#2 · no other job fetches a pack", [j for j, b in jobs.items() if j != "site" and re.search(r"\bpack fetch\b", b)] == [], sorted(jobs))

srv.shutdown()
print("FAILED" if failed else "all pack checks passed")
sys.exit(1 if failed else 0)

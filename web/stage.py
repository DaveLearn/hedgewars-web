#!/usr/bin/env python3
"""Assemble the site in build/site: the page, the engine, the game's data and
the licences. build/site is also the gh-pages checkout that publish_site.sh
pushes, so its .git is kept.
"""
import glob
import hashlib
import os
import re
import shutil
import sys

sys.dont_write_bytecode = True
import data  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB, OUT = os.path.join(ROOT, "web"), os.path.join(ROOT, "build", "site")
SRC = os.path.join(ROOT, ".download", "x", "hedgewars-src-1.0.3")
SCRIPTS = ("page.js", "netplay.js", "p2p.js", "engine.js", "room.js", "setup.js")


def main():
    os.makedirs(OUT, exist_ok=True)
    for name in os.listdir(OUT):
        path = os.path.join(OUT, name)
        if name != ".git":
            shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)
    data.build(SRC, OUT)
    ui = os.path.join(OUT, "data", "ui")
    res = os.path.join(SRC, "QTfrontend", "res")
    shutil.copy(os.path.join(res, "HedgewarsTitle.png"), os.path.join(ui, "title.png"))
    shutil.copy(os.path.join(res, "Background.png"), os.path.join(ui, "back.png"))
    shutil.copy(os.path.join(SRC, "share/hedgewars/Data/Graphics/Hedgehog/Idle.png"), os.path.join(ui, "hog.png"))
    shutil.copy(os.path.join(SRC, "share/hedgewars/Data/Forts/Castle-preview.png"), os.path.join(ui, "forts.png"))

    texts = {f: open(os.path.join(WEB, f), encoding="utf-8").read() for f in SCRIPTS + ("index.html",)}
    engine = {f: open(os.path.join(ROOT, "build", "client", f), "rb").read() for f in ("hwengine.js", "hwengine.wasm")}

    # Everything is asked for with ?v=<build>, so a new build is never mixed
    # with cached files from an old one.
    h = hashlib.sha256()
    for f in sorted(texts):
        h.update(texts[f].encode())
    for f in sorted(engine):
        h.update(engine[f])
    for f in [os.path.join(OUT, "content.json"), *sorted(glob.glob(os.path.join(OUT, "data", "*.pack")))]:
        h.update(open(f, "rb").read())
    v = "?v=" + h.hexdigest()[:12]
    for f in SCRIPTS:
        texts[f] = re.sub(r"(from '\./\w+\.js)(')", lambda m: m.group(1) + v + m.group(2), texts[f]).replace("@BUILD@", v[3:])
    texts["index.html"], n = re.subn(r'(src="\w+\.js)(")', lambda m: m.group(1) + v + m.group(2), texts["index.html"])
    assert n == 2

    for f, t in texts.items():
        with open(os.path.join(OUT, f), "w", encoding="utf-8") as out:
            out.write(t)
    for f, b in [*engine.items(), (".nojekyll", b"")]:
        with open(os.path.join(OUT, f), "wb") as out:
            out.write(b)
    shutil.copytree(os.path.join(WEB, "vendor"), os.path.join(OUT, "vendor"))
    shutil.copy(os.path.join(WEB, "SOURCE.md"), OUT)
    os.makedirs(os.path.join(OUT, "licenses"))
    for a, b in (("COPYING", "hedgewars.txt"), ("CREDITS", "credits.txt"), ("Fonts_LICENSE.txt", "fonts.txt"), ("share/hedgewars/Data/Music/credits.txt", "music-credits.txt")):
        shutil.copy(os.path.join(SRC, a), os.path.join(OUT, "licenses", b))
    total = sum(os.path.getsize(os.path.join(d, n)) for d, _, ns in os.walk(OUT) if ".git" not in d.split(os.sep) for n in ns)
    print(f"build {v[3:]}: {total / 1e6:.1f} MB in {OUT}")


if __name__ == "__main__":
    main()

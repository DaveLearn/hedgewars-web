"""Turns the released game's data into what the page downloads:

  data/base.pack          what every match needs
  data/{theme,map,fort,voice}-NAME.pack   what one match may need
  data/music/*.ogg        one at a time
  data/ui/                pictures for the menu
  content.json            names of all of it, and the rules and weapon sets
                          of the desktop game's menu
A pack is a 4-byte length, that much JSON ([[path, size], ...]) and the files.
"""
import io
import json
import os
import re
import shutil
import struct
import zipfile


def listing(root, sub):
    for d, dirs, names in os.walk(os.path.join(root, sub)):
        dirs.sort()
        for n in sorted(names):
            if n == "CMakeLists.txt" or "@2x" in n or n.endswith((".hwp", ".ts", ".opus")) or n.lower() in ("credits", "credits.txt"):
                continue
            p = os.path.join(d, n)
            yield os.path.relpath(p, root), open(p, "rb").read()


def pack(path, files):
    index = json.dumps([[n, len(b)] for n, b in files]).encode()
    with open(path, "wb") as f:
        f.write(struct.pack("<I", len(index)) + index + b"".join(b for _, b in files))


def rules(src):
    """The menu's ready-made rules: {name: [43 values]}"""
    names = re.findall(r'<< "([^"]+)"', src[src.index("predefSchemesNames = "):src.index("numberOfDefaultSchemes")])
    out = {}
    blocks = re.split(r"<< predefSchemesNames\[(\d+)\]", src)
    first = src[:src.index("GameSchemeModel::GameSchemeModel")]
    for i, text in [("0", first), *zip(blocks[1::2], blocks[2::2])]:
        text = text.split(";\n", 1)[0] if i != "0" else text[text.index('"Default"') + 10:]
        text = re.sub(r"//.*", "", text)
        values = re.findall(r'QVariant\((.*?)\)\s*(?=<<|;|$)', text, re.S)[:43]
        assert len(values) == 43, (names[int(i)], len(values))
        out[names[int(i)]] = [1 if v == "true" else 0 if v == "false" else "" if v == "" else json.loads(v) for v in values]
    return out


def weapons(header, consts):
    line = dict(re.findall(r'#define AMMOLINE_(\w+)\s+"(\d+)"', header))
    sets = {"Default": "DEFAULT"}
    sets.update(re.findall(r'qMakePair\(QString\("([^"]+)"\),\s*QString\(\s*AMMOLINE_(\w+)_QT', consts))
    return {n: [line[f"{k}_{x}"] for x in ("QT", "PROB", "DELAY", "CRATE")] for n, k in sets.items()}


def build(src, out):
    data = os.path.join(src, "share", "hedgewars", "Data")
    at = lambda *p: os.path.join(data, *p)
    os.makedirs(os.path.join(out, "data", "music"))
    put = lambda name, files: pack(os.path.join(out, "data", name + ".pack"), files)
    folders = lambda sub: sorted(n for n in os.listdir(at(sub)) if os.path.isdir(at(sub, n)))
    lines = lambda *p: [x.strip() for x in open(at(*p), encoding="utf-8", errors="replace").read().splitlines()]
    pictures = lambda sub: sorted(n[:-4] for n in os.listdir(at(sub)) if n.endswith(".png") and "@2x" not in n)

    font = "Fonts/DejaVuSans-Bold.ttf"
    base = [(font, open(at(font), "rb").read())]
    for sub in ("Graphics", "Shaders", "Scripts", "Sounds", "misc"):
        base += [(n, b) for n, b in listing(data, sub) if not n.startswith("Sounds/voices/") or n.startswith("Sounds/voices/Default/")]
    base.append(("Locale/en.txt", open(at("Locale", "en.txt"), "rb").read()))
    # Some scripts come with a zip of extra pictures. Unpacked here, beside an
    # empty file of its name: see port/physfs.c
    for n in sorted(os.listdir(at("Scripts", "Multiplayer"))):
        if n.endswith(".hwp"):
            n = "Scripts/Multiplayer/" + n
            base.append((n, b""))
            z = zipfile.ZipFile(io.BytesIO(open(at(n), "rb").read()))
            base += [(f"{n}.d/{i.filename}", z.read(i)) for i in z.infolist() if not i.is_dir()]
    put("base", base)

    content = {"maps": {}, "themes": {}, "styles": {}, "forts": [], "voices": [], "names": {}, "looks": []}
    for n in folders("Themes"):
        put("theme-" + n, list(listing(data, "Themes/" + n)))
        cfg = dict(re.findall(r"^([\w-]+)\s*=\s*(.+?)\s*$", "\n".join(lines("Themes", n, "theme.cfg")), re.M))
        content["themes"][n] = {"music": [cfg[k] for k in ("music", "sd-music") if k in cfg], **({"hidden": 1} if cfg.get("hidden") == "true" else {})}
    for n in folders("Maps"):
        put("map-" + n, [(p, b) for p, b in listing(data, "Maps/" + n) if not p.endswith("preview.png")])
        cfg = lines("Maps", n, "map.cfg") + ["", ""]
        desc = [x[3:] for x in lines("Maps", n, "desc.txt") if x.startswith("en=")] if os.path.exists(at("Maps", n, "desc.txt")) else []
        content["maps"][n] = {"theme": cfg[0], "hogs": int(cfg[1] or 0) or 18, **({"script": 1} if os.path.exists(at("Maps", n, "map.lua")) else {}),
                              **({"about": desc[0].replace("_c", ",").replace("|", " ")} if desc else {})}
    for n in pictures("Forts"):
        if n.endswith("L") and os.path.exists(at("Forts", n[:-1] + "-preview.png")):
            n = n[:-1]
            content["forts"].append(n)
            put("fort-" + n, [(f"Forts/{n}{s}.png", open(at("Forts", f"{n}{s}.png"), "rb").read()) for s in "LR" if os.path.exists(at("Forts", f"{n}{s}.png"))])
    for n in folders("Sounds/voices"):
        content["voices"].append(n)
        put("voice-" + n, list(listing(data, "Sounds/voices/" + n)))
    for n in sorted(os.listdir(at("Music"))):
        if n.endswith(".ogg"):
            shutil.copy(at("Music", n), os.path.join(out, "data", "music"))
    for n in sorted(os.listdir(at("Scripts", "Multiplayer"))):
        if n.endswith(".cfg"):
            a, b = (lines("Scripts", "Multiplayer", n) + ["*", "*"])[:2]
            content["styles"][n[:-4]] = [a.replace("_", " "), b.replace("_", " ")]
    content["hats"], content["flags"], content["graves"] = (pictures("Graphics/" + x) for x in ("Hats", "Flags", "Graves"))

    # Names for hedgehogs, and which hats go with them. A .cfg has the name
    # lists to pick from; its file name is the hat.
    for n in sorted(os.listdir(at("Names"))):
        if n.endswith(".txt"):
            content["names"][n[:-4]] = [x for x in lines("Names", n) if x]
        elif n.endswith(".cfg") and n[:-4] in content["hats"]:
            content["looks"].append([n[:-4], sorted(set(x for x in lines("Names", n) if x))])
    # Kinds of team: a list of team names, then the hats that go with them
    parts = [[x for x in p.splitlines() if x.strip()] for p in "\n".join(lines("Names", "types.ini")).split("*END*")[0].split("#####")]
    types = [[a, [h for h in b if h in content["hats"]]] for a, b in zip(parts[::2], parts[1::2])]
    types = [t for t in types if t[0] and t[1]]
    content["types"] = types

    qt = lambda *p: open(os.path.join(src, "QTfrontend", *p), encoding="utf-8").read()
    content["rules"] = rules(qt("model", "gameSchemeModel.cpp"))
    content["weapons"] = weapons(qt("weapons.h"), qt("hwconsts.cpp.in"))

    ui = os.path.join(out, "data", "ui")
    for sub in ("Hats", "Flags", "Graves"):
        os.makedirs(os.path.join(ui, sub))
        for n in content[sub.lower()]:
            shutil.copy(at("Graphics", sub, n + ".png"), os.path.join(ui, sub))
    for sub, f in (("Maps", "preview.png"), ("Themes", "icon.png")):
        os.makedirs(os.path.join(ui, sub))
        for n in folders(sub):
            if os.path.exists(at(sub, n, f)):
                shutil.copy(at(sub, n, f), os.path.join(ui, sub, n + ".png"))
    with open(os.path.join(out, "content.json"), "w", encoding="utf-8") as f:
        json.dump(content, f, ensure_ascii=False, separators=(",", ":"))
    return content

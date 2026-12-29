"""GNHK (CC BY 4.0) word polygons -> YOLO line/paragraph boxes.
Lines from official line_idx (handwritten words only, type H).
Paragraph = union of >=2 consecutive lines with small vertical gap.
Images downscaled to max side 1280 for CPU training/inference parity.
"""
import json, random, shutil
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).parent
SRC = ROOT / "data/gnhk"
OUT = ROOT / "data/gnhk-yolo"
MAXS = 1280

def lines_of(words):
    by = {}
    for w in words:
        if w.get("type") != "H":
            continue
        p = w["polygon"]
        xs = [p[f"x{i}"] for i in range(4)]; ys = [p[f"y{i}"] for i in range(4)]
        by.setdefault(w["line_idx"], []).append(
            (min(xs), min(ys), max(xs), max(ys), w["text"]))
    lines = []
    for idx in sorted(by):
        ws = sorted(by[idx])
        box = [min(w[0] for w in ws), min(w[1] for w in ws),
               max(w[2] for w in ws), max(w[3] for w in ws)]
        text = " ".join(w[4] for w in ws if w[4] not in ("%math%", "%unreadable%"))
        lines.append({"box": box, "text": text})
    lines.sort(key=lambda l: (l["box"][1] + l["box"][3]) / 2)
    return [l for l in lines if l["box"][2] - l["box"][0] > 20 and l["box"][3] - l["box"][1] > 8]

def paragraphs(lines):
    if len(lines) < 2:
        return []
    hs = sorted(l["box"][3] - l["box"][1] for l in lines)
    med = hs[len(hs) // 2]
    groups, cur = [], [lines[0]]
    for prev, l in zip(lines, lines[1:]):
        gap = l["box"][1] - prev["box"][3]
        if gap < 1.6 * med:
            cur.append(l)
        else:
            groups.append(cur); cur = [l]
    groups.append(cur)
    return [[min(x["box"][0] for x in g), min(x["box"][1] for x in g),
             max(x["box"][2] for x in g), max(x["box"][3] for x in g)]
            for g in groups if len(g) >= 2]

def convert(jpg, split):
    words = json.load(open(jpg.with_suffix(".json")))
    lines = lines_of(words)
    if len(lines) < 2:
        return None
    img = Image.open(jpg).convert("RGB")
    # respect EXIF orientation
    try:
        from PIL import ImageOps
        img = ImageOps.exif_transpose(img)
    except Exception:
        pass
    W, H = img.size
    scale = min(1.0, MAXS / max(W, H))
    if scale < 1:
        img = img.resize((round(W * scale), round(H * scale)))
    w2, h2 = img.size
    labels = []
    for cls, boxes in [(0, [l["box"] for l in lines]), (1, paragraphs(lines))]:
        for b in boxes:
            x1, y1, x2, y2 = [v * scale for v in b]
            x1, x2 = max(0, x1), min(w2, x2); y1, y2 = max(0, y1), min(h2, y2)
            if x2 - x1 < 8 or y2 - y1 < 5:
                continue
            labels.append(f"{cls} {(x1+x2)/2/w2:.6f} {(y1+y2)/2/h2:.6f} "
                          f"{(x2-x1)/w2:.6f} {(y2-y1)/h2:.6f}")
    name = jpg.stem
    img.save(OUT / "images" / split / f"{name}.jpg", quality=88)
    (OUT / "labels" / split / f"{name}.txt").write_text("\n".join(labels))
    return {"page": name, "split": split, "size": [w2, h2], "scale": scale,
            "lines": [{"box": [round(v * scale, 1) for v in l["box"]], "text": l["text"]}
                      for l in lines]}

def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    for s in ("train", "val", "test"):
        (OUT / "images" / s).mkdir(parents=True)
        (OUT / "labels" / s).mkdir(parents=True)
    train = sorted((SRC / "train_data/train").glob("*.jpg"))
    train = [p for p in train if p.with_suffix(".json").exists()]
    random.Random(42).shuffle(train)
    nval = max(10, len(train) // 10)
    test = sorted((SRC / "test_data/test").glob("*.jpg"))
    test = [p for p in test if p.with_suffix(".json").exists()]
    gt = []
    for split, pages in [("val", train[:nval]), ("train", train[nval:]), ("test", test)]:
        ok = 0
        for p in pages:
            try:
                r = convert(p, split)
            except Exception as e:
                print("skip", p.name, e); continue
            if r:
                gt.append(r); ok += 1
        print(split, ok)
    (OUT / "ground_truth.json").write_text(json.dumps(gt))
    (OUT / "data.yaml").write_text(
        f"path: {OUT}\ntrain: images/train\nval: images/val\ntest: images/test\n"
        "names:\n  0: handwritten_line\n  1: paragraph\n")

if __name__ == "__main__":
    main()

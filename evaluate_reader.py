"""Evaluate the DEPLOYED ONNX files (no torch needed) on GNHK pages.

  python evaluate_reader.py --data data/gnhk            # all test pages
  python evaluate_reader.py --data data/gnhk --limit 20 # quick check

Reports CER / WER on ground-truth line crops, and line detection precision /
recall / F1 at IoU 0.5 and the app's confidence threshold (not the same as mAP).
Writes reports/reader_eval.json, which the web app shows on its evaluation page.
"""
import argparse, json, re, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "app"))
from PIL import Image, ImageOps
import reader
from prepare_gnhk import lines_of

def assemble_models():
    """The Docker build joins the split TrOCR files; do the same locally."""
    for name in ("encoder.onnx", "decoder.onnx"):
        target = reader.TROCR_DIR / name
        if not target.exists():
            parts = sorted(reader.TROCR_DIR.glob(name + ".part-*"))
            target.write_bytes(b"".join(p.read_bytes() for p in parts))

def edit_distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            cur = row[j]
            row[j] = min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
            prev = cur
    return row[-1]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/gnhk", help="folder holding test_data/")
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()
    base = Path(args.data) / "test_data"
    for z in base.rglob("*.zip"):
        zipfile.ZipFile(z).extractall(z.parent)
    pages = sorted(p for p in base.rglob("*.jpg") if p.with_suffix(".json").exists())
    if args.limit:
        pages = pages[:args.limit]
    if not pages:
        raise SystemExit(f"No .jpg + .json pairs found under {base}")
    assemble_models()

    char_err = chars = word_err = words = tp = fp = fn = 0
    examples = []
    for n, path in enumerate(pages, 1):
        gt = lines_of(json.loads(path.with_suffix(".json").read_text()))
        img = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
        # 1) recognition on ground-truth line boxes
        for line in gt:
            truth = re.sub(r"\s+", " ", line["text"]).strip()
            if not truth:
                continue
            pred = reader.read_line(img.crop([int(v) for v in line["box"]]))
            char_err += edit_distance(truth.lower(), pred.lower()); chars += len(truth)
            word_err += edit_distance(truth.lower().split(), pred.lower().split())
            words += len(truth.split())
            if len(examples) < 12:
                examples.append({"page": path.stem, "gt": truth, "pred": pred})
        # 2) line detection, on the same preprocessing the app uses
        page = reader.preprocess(img)
        scale = page.width / img.width
        free = [[v * scale for v in line["box"]] for line in gt]
        preds = [d for d in reader.detect(page) if d["label"] == "line"]
        for d in sorted(preds, key=lambda d: -d["confidence"]):
            best = max(free, key=lambda b: reader._iou(d["box"], b), default=None)
            if best is not None and reader._iou(d["box"], best) >= 0.5:
                free.remove(best); tp += 1
            else:
                fp += 1
        fn += len(free)
        print(f"{n}/{len(pages)} {path.name}", flush=True)

    precision, recall = tp / max(1, tp + fp), tp / max(1, tp + fn)
    result = {
        "pages": len(pages),
        "cer": round(char_err / max(1, chars), 4),
        "wer": round(word_err / max(1, words), 4),
        "line_detection": {
            "conf": reader.CONF_THRESHOLD, "iou": 0.5, "tp": tp, "fp": fp, "fn": fn,
            "precision": round(precision, 4), "recall": round(recall, 4),
            "f1": round(2 * precision * recall / max(1e-9, precision + recall), 4),
        },
        "examples": examples,
    }
    out = ROOT / "reports" / "reader_eval.json"
    out.write_text(json.dumps(result, indent=1))
    print(json.dumps({k: v for k, v in result.items() if k != "examples"}, indent=1))
    print("written to", out)

if __name__ == "__main__":
    main()

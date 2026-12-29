"""Evaluate detector on GNHK official test split + transcription CER/WER sample."""
import json, re, sys
from pathlib import Path
sys.path.insert(0, "deploy-space/app")
from PIL import Image
from ultralytics import YOLO
import reader

ROOT = Path(__file__).parent
weights = ROOT / "runs/detect/runs/gnhk-lines/weights/best.pt"
m = YOLO(str(weights))
res = m.val(data="data/gnhk-yolo/data.yaml", split="test", imgsz=640,
            device="cpu", workers=2, plots=False, verbose=False)
names = ["handwritten_line", "paragraph"]
metrics = {
    "split": "GNHK official test (172 pages, untouched in training)",
    "map50": round(float(res.box.map50), 4),
    "map50_95": round(float(res.box.map), 4),
    "per_class": {names[i]: {"precision": round(float(res.box.p[i]), 4),
                             "recall": round(float(res.box.r[i]), 4),
                             "ap50": round(float(res.box.ap50[i]), 4)}
                  for i in range(len(names))},
}
print(json.dumps(metrics, indent=1))

# export ONNX + parity/memory handled in report script
m.export(format="onnx", imgsz=640, simplify=True)
onnx_src = weights.with_suffix(".onnx")
dest = ROOT / "deploy-space/models/lines.onnx"
dest.write_bytes(onnx_src.read_bytes())
print("onnx ->", dest, dest.stat().st_size)

# transcription sample: first 8 test pages with >=4 lines, GT line boxes
def lev(a, b):
    dp = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, dp[0] = dp[0], i
        for j, cb in enumerate(b, 1):
            cur = dp[j]
            dp[j] = min(dp[j] + 1, dp[j-1] + 1, prev + (ca != cb))
            prev = cur
    return dp[-1]

gt = [r for r in json.load(open(ROOT / "data/gnhk-yolo/ground_truth.json"))
      if r["split"] == "test" and len(r["lines"]) >= 4][:8]
ce = cn = we = wn = 0; examples = []
for r in gt:
    im = Image.open(ROOT / f"data/gnhk-yolo/images/test/{r['page']}.jpg")
    for l in r["lines"][:6]:
        if not l["text"]:
            continue
        pred = reader.read_line(im.crop([int(v) for v in l["box"]]))
        g = re.sub(r"\s+", " ", l["text"]).strip()
        ce += lev(g.lower(), pred.lower()); cn += len(g)
        we += lev(g.lower().split(), pred.lower().split()); wn += len(g.split())
        examples.append({"page": r["page"], "gt": g, "pred": pred})
metrics["transcription_sample"] = {
    "lines": len(examples), "cer": round(ce / max(1, cn), 4),
    "wer": round(we / max(1, wn), 4), "examples": examples[:12],
    "note": "GT line boxes, TrOCR-small q8 ONNX, word segmentation; wild phone photos"}
print(json.dumps(metrics["transcription_sample"], indent=1))
(ROOT / "deploy-space/reports/metrics.json").write_text(json.dumps(metrics, indent=1))
(ROOT / "reports/metrics-gnhk.json").write_text(json.dumps(metrics, indent=1))

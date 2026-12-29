"""Core pipeline: layout detection -> OCR -> field pairing -> missing flags -> chart choice."""
import io, re, base64
from PIL import Image, ImageDraw

CLASSES = ["header", "question", "answer", "other"]
COLORS = {"header": "#FFB020", "question": "#7C5CFC", "answer": "#00B894",
          "other": "#9CA3AF", "missing": "#FF3B5C"}

_session = None
def load_model(weights):
    """ONNX Runtime inference (same evaluated weights exported to ONNX).
    Keeps Render free-tier memory low: no torch/ultralytics at runtime."""
    global _session
    if _session is None:
        import onnxruntime as ort
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        opts.inter_op_num_threads = 1
        _session = ort.InferenceSession(str(weights), opts, providers=["CPUExecutionProvider"])
    return _session

def _detect(img, weights, conf=0.25, imgsz=512):
    import numpy as np
    session = load_model(weights)
    w, h = img.size
    scale = min(imgsz / w, imgsz / h)
    nw, nh = round(w * scale), round(h * scale)
    canvas = Image.new("RGB", (imgsz, imgsz), (114, 114, 114))
    canvas.paste(img.resize((nw, nh)), ((imgsz - nw) // 2, (imgsz - nh) // 2))
    x = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
    out = session.run(None, {session.get_inputs()[0].name: x})[0][0]  # (8, N)
    boxes, scores, labels = [], [], []
    for cx, cy, bw, bh, *cls in out.T:
        label = int(np.argmax(cls)); score = float(cls[label])
        if score < conf:
            continue
        x0 = (cx - bw / 2 - (imgsz - nw) / 2) / scale
        y0 = (cy - bh / 2 - (imgsz - nh) / 2) / scale
        x1 = (cx + bw / 2 - (imgsz - nw) / 2) / scale
        y1 = (cy + bh / 2 - (imgsz - nh) / 2) / scale
        boxes.append([float(max(0.0, x0)), float(max(0.0, y0)), float(min(float(w), x1)), float(min(float(h), y1))])
        scores.append(score); labels.append(label)
    # class-wise NMS (IoU 0.45, matching ultralytics default)
    keep = []
    order = sorted(range(len(boxes)), key=lambda i: -scores[i])
    def iou(a, b):
        ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
        inter = ix * iy
        area = lambda r: max(0.0, r[2]-r[0]) * max(0.0, r[3]-r[1])
        return inter / max(area(a) + area(b) - inter, 1e-9)
    for i in order:
        if all(labels[i] != labels[j] or iou(boxes[i], boxes[j]) < 0.45 for j in keep):
            keep.append(i)
    return [{"label": CLASSES[labels[i]], "box": boxes[i], "conf": round(scores[i], 3)} for i in keep]

_ocr = None
def ocr_region(img, box):
    global _ocr
    x0, y0, x1, y1 = [int(v) for v in box]
    pad = 6
    crop = img.crop((max(0, x0-pad), max(0, y0-pad),
                     min(img.width, x1+pad), min(img.height, y1+pad)))
    if crop.width < 8 or crop.height < 8:
        return ""
    # upscale small crops for OCR
    if crop.height < 48:
        crop = crop.resize((crop.width * 2, crop.height * 2))
    try:
        import pytesseract
        text = pytesseract.image_to_string(crop, config="--psm 6").strip().replace("\n", " ")
        return text
    except Exception:
        try:
            if _ocr is None:
                from rapidocr_onnxruntime import RapidOCR
                _ocr = RapidOCR()
            import numpy as np
            result, _ = _ocr(np.array(crop.convert("RGB")))
            return " ".join(r[1] for r in result).strip() if result else ""
        except Exception:
            return ""

def pair_fields(questions, answers, page_w, page_h):
    """Pair each question with nearest answer to its right (same row) or below.
    Returns fields list; unpaired questions flagged missing."""
    used = set()
    fields = []
    for q in sorted(questions, key=lambda b: (b["box"][1], b["box"][0])):
        qx0, qy0, qx1, qy1 = q["box"]
        qh = max(qy1 - qy0, 1)
        best, best_score = None, None
        for i, a in enumerate(answers):
            if i in used:
                continue
            ax0, ay0, ax1, ay1 = a["box"]
            same_row = abs(((ay0+ay1)/2) - ((qy0+qy1)/2)) < qh * 1.2 and ax0 >= qx0 - 10
            below = 0 <= ay0 - qy1 < qh * 3.5 and abs(ax0 - qx0) < page_w * 0.35
            if not (same_row or below):
                continue
            score = (0 if same_row else 1, abs(ax0 - qx1) + abs(ay0 - qy0))
            if best_score is None or score < best_score:
                best, best_score = i, score
        if best is not None:
            used.add(best)
            fields.append({"question": q["text"], "answer": answers[best]["text"],
                           "qbox": q["box"], "abox": answers[best]["box"], "missing": False})
        else:
            fields.append({"question": q["text"], "answer": "",
                           "qbox": q["box"], "abox": None, "missing": True})
    return fields

def annotate(img, regions, fields):
    out = img.convert("RGB").copy()
    d = ImageDraw.Draw(out)
    missing_q = {tuple(f["qbox"]) for f in fields if f["missing"]}
    for r in regions:
        color = COLORS["missing"] if tuple(r["box"]) in missing_q else COLORS[r["label"]]
        width = 4 if tuple(r["box"]) in missing_q else 3
        d.rectangle(r["box"], outline=color, width=width)
    buf = io.BytesIO()
    out.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

def process_page(img, weights, conf=0.25):
    if max(img.size) > 1600:
        img = img.copy(); img.thumbnail((1600, 1600))
    regions = [{**r, "text": ocr_region(img, r["box"])} for r in _detect(img, weights, conf)]
    questions = [r for r in regions if r["label"] == "question"]
    answers = [r for r in regions if r["label"] == "answer"]
    fields = pair_fields(questions, answers, img.width, img.height)
    headers = [r["text"] for r in regions if r["label"] == "header" and r["text"]]
    return {"regions": regions, "fields": fields, "headers": headers,
            "annotated": annotate(img, regions, fields),
            "counts": {c: sum(1 for r in regions if r["label"] == c) for c in CLASSES}}

NUM_RE = re.compile(r"-?\d[\d,]*\.?\d*")
def numeric_fields(fields):
    out = []
    for f in fields:
        m = NUM_RE.search(f["answer"].replace(",", ""))
        if m and f["question"]:
            try:
                out.append({"label": f["question"][:40], "value": float(m.group())})
            except ValueError:
                pass
    return out

def choose_charts(fields):
    """Rule-based chart chooser. Always completeness; plus one data chart if numeric."""
    total = len(fields)
    filled = sum(1 for f in fields if not f["missing"])
    charts = [{"type": "completeness", "filled": filled, "missing": total - filled,
               "reason": "اخترنا رسم الاكتمال لأن السؤال الأساسي: كم خانة معبأة وكم خانة ناقصة؟"}]
    nums = numeric_fields(fields)
    if len(nums) >= 2:
        labels = " ".join(n["label"].lower() for n in nums)
        if any(k in labels for k in ["percent", "%", "share", "نسبة", "حصة"]):
            charts.append({"type": "doughnut", "data": nums,
                           "reason": "اخترنا رسمًا دائريًا لأن البيانات نسب وحصص من مجموع واحد."})
        elif re.search(r"\b(date|month|year)\b", labels) or any(k in labels for k in ["تاريخ", "شهر", "سنة"]):
            charts.append({"type": "line", "data": nums,
                           "reason": "اخترنا رسمًا خطيًا لأن القيم تتغير عبر الزمن."})
        else:
            charts.append({"type": "bar", "data": nums,
                           "reason": "اخترنا رسمًا شريطيًا لأن البيانات مبالغ أو قيم حسب الفئة، والمقارنة بينها هي الهدف."})
    return charts

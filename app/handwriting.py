"""Handwriting -> typed text.
Line segmentation by horizontal projection, then TrOCR
(microsoft/trocr-base-handwritten, English) per line on CPU.
Arabic handwriting is NOT supported by this model (see README; KHATT is future work).
"""
import io, base64, re
from PIL import Image, ImageDraw
from pipeline import choose_charts

_proc = _model = None
def load_trocr():
    global _proc, _model
    if _model is None:
        from transformers import TrOCRProcessor, VisionEncoderDecoderModel
        _proc = TrOCRProcessor.from_pretrained("microsoft/trocr-base-handwritten")
        _model = VisionEncoderDecoderModel.from_pretrained("microsoft/trocr-base-handwritten")
    return _proc, _model

def segment_lines(img):
    gray = img.convert("L")
    w, h = gray.size
    px = gray.load()
    rows = [sum(1 for x in range(0, w, 2) if px[x, y] < 160) for y in range(h)]
    lines, start = [], None
    gap = 0
    for y, c in enumerate(rows):
        if c > 2:
            if start is None:
                start = y
            gap = 0
        elif start is not None:
            gap += 1
            if gap > 12:
                lines.append((start, y - gap))
                start, gap = None, 0
    if start is not None:
        lines.append((start, h))
    # merge very close lines, drop tiny ones
    merged = []
    for s, e in lines:
        if e - s < 12:
            continue
        if merged and s - merged[-1][1] < 10:
            merged[-1] = (merged[-1][0], e)
        else:
            merged.append((s, e))
    return merged

def transcribe(img):
    proc, model = load_trocr()
    lines = segment_lines(img)
    texts, boxes = [], []
    for s, e in lines:
        pad = 8
        crop = img.crop((0, max(0, s - pad), img.width, min(img.height, e + pad))).convert("RGB")
        # trim horizontal whitespace
        g = crop.convert("L").point(lambda v: 255 if v < 160 else 0)
        bbox = g.getbbox()
        if bbox:
            crop = crop.crop((max(0, bbox[0]-10), 0, min(crop.width, bbox[2]+10), crop.height))
            boxes.append([max(0, bbox[0]-10), max(0, s-pad), min(img.width, bbox[2]+10), min(img.height, e+pad)])
        else:
            boxes.append([0, s, img.width, e])
        pixel = proc(images=crop, return_tensors="pt").pixel_values
        ids = model.generate(pixel, max_new_tokens=64)
        texts.append(proc.batch_decode(ids, skip_special_tokens=True)[0].strip())
    out = img.convert("RGB").copy()
    d = ImageDraw.Draw(out)
    for b in boxes:
        d.rectangle(b, outline="#7C5CFC", width=3)
    buf = io.BytesIO(); out.save(buf, format="PNG")
    annotated = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    text = "\n".join(texts)
    # chart-if-needed: "Label: 123" patterns in transcription
    fields = []
    for line in texts:
        m = re.match(r"(.{2,40}?)[\s:.-]+(-?\d[\d,]*\.?\d*)\s*$", line)
        if m:
            fields.append({"question": m.group(1), "answer": m.group(2), "missing": False})
    charts = [c for c in choose_charts(fields) if c["type"] != "completeness"] if len(fields) >= 2 else []
    return {"text": text, "lines": texts, "annotated": annotated, "charts": charts}

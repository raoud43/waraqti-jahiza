"""English handwriting page -> labelled lines -> document + summary + chart.

CV pipeline (course concepts, no LLM reader):
  preprocessing/segmentation (ink mask, deskew-lite contrast)
  -> classification gate (handwriting / print / other, heuristic + detector evidence)
  -> YOLO11n ONNX detection (handwritten_line, paragraph) with NMS + confidence
  -> TrOCR-small ONNX (quantized) reading per line crop, reading order
  -> formatted document, extractive summary, chart only if numbers warrant.
Arabic handwriting is future work; English only for now.
"""
import base64, io, os, re
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parent.parent
YOLO_ONNX = ROOT / "models" / "lines.onnx"
TROCR_DIR = ROOT / "models" / "trocr"
CLASSES = ["line", "paragraph"]
COLORS = {"heading": "#ec4899", "line": "#7c5cff", "paragraph": "#00a8a8", "equation": "#f59e0b"}
_sessions = {}

def _sess(path):
    if path not in _sessions:
        import onnxruntime as ort
        so = ort.SessionOptions()
        so.intra_op_num_threads = max(1, min(2, os.cpu_count() or 1))
        so.inter_op_num_threads = 1
        _sessions[path] = ort.InferenceSession(str(path), sess_options=so,
                                              providers=["CPUExecutionProvider"])
    return _sessions[path]

# ---------- preprocessing / segmentation ----------
def preprocess(img):
    img = ImageOps.exif_transpose(img).convert("RGB")
    if max(img.size) > 1600:
        img.thumbnail((1600, 1600))
    return ImageOps.autocontrast(img, cutoff=1)

def ink_mask(img):
    g = np.asarray(img.convert("L"), dtype=np.float32)
    return g < min(170.0, max(70.0, g.mean() - 1.3 * g.std()))

# ---------- classification gate (heuristic, labelled honestly) ----------
def classify_page(img):
    """Returns (kind, evidence). kind: handwriting|print|other.
    Heuristics on ink connected-component shapes; detector evidence decides ties."""
    mask = ink_mask(img)
    ink_ratio = float(mask.mean())
    if ink_ratio < 0.002:
        return "other", {"ink_ratio": ink_ratio, "reason": "blank"}
    if ink_ratio > 0.45:
        return "other", {"ink_ratio": ink_ratio, "reason": "photo-like"}
    # row projection: handwriting rows are irregular; print rows are uniform
    mask[mask.mean(axis=1) > 0.8] = False
    rows = mask.mean(axis=1)
    active = rows > 0.02
    bands, start = [], None
    for y, a in enumerate(active):
        if a and start is None:
            start = y
        elif not a and start is not None:
            if y - start >= 4:
                bands.append(y - start)
            start = None
    if len(bands) < 2:
        return "other", {"ink_ratio": ink_ratio, "bands": len(bands)}
    cv = float(np.std(bands) / max(1.0, np.mean(bands)))
    kind = "handwriting" if cv > 0.22 else "print"
    return kind, {"ink_ratio": round(ink_ratio, 4), "bands": len(bands),
                  "band_cv": round(cv, 3)}

# ---------- YOLO ONNX detection + NMS ----------
def _iou(a, b):
    x1, y1 = max(a[0], b[0]), max(a[1], b[1])
    x2, y2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    area = (a[2]-a[0])*(a[3]-a[1]) + (b[2]-b[0])*(b[3]-b[1]) - inter
    return inter / area if area > 0 else 0.0

def nms(dets, iou_thr=0.45):
    dets = sorted(dets, key=lambda d: -d["confidence"])
    keep = []
    for d in dets:
        if all(d["label"] != k["label"] or _iou(d["box"], k["box"]) < iou_thr
               for k in keep):
            keep.append(d)
    return keep

def detect(img, conf_thr=0.25, imgsz=640):
    W, H = img.size
    scale = min(imgsz / W, imgsz / H)
    nw, nh = round(W * scale), round(H * scale)
    canvas = Image.new("RGB", (imgsz, imgsz), (114, 114, 114))
    canvas.paste(img.resize((nw, nh)), ((imgsz - nw) // 2, (imgsz - nh) // 2))
    x = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
    out = _sess(YOLO_ONNX).run(None, {"images": x})[0][0]  # (4+nc, N)
    dets = []
    for row in out.T:
        cls = int(np.argmax(row[4:])); conf = float(row[4 + cls])
        if conf < conf_thr:
            continue
        cx, cy, w, h = row[:4]
        x1 = (cx - w/2 - (imgsz - nw)/2) / scale
        y1 = (cy - h/2 - (imgsz - nh)/2) / scale
        x2 = (cx + w/2 - (imgsz - nw)/2) / scale
        y2 = (cy + h/2 - (imgsz - nh)/2) / scale
        box = [float(max(0, x1)), float(max(0, y1)),
               float(min(W, x2)), float(min(H, y2))]
        if box[2] - box[0] < 12 or box[3] - box[1] < 6:
            continue
        dets.append({"label": CLASSES[cls], "confidence": round(conf, 3), "box": box})
    return nms(dets)

# ---------- TrOCR ONNX reading ----------
_tok = None
def _id_to_token():
    """Parse tokenizer.json directly — no tokenizers library needed.
    Vocab is a list of [piece, score]; added_tokens override by id."""
    global _tok
    if _tok is None:
        import json
        data = json.loads((TROCR_DIR / "tokenizer.json").read_text(encoding="utf-8"))
        vocab = data["model"]["vocab"]
        _tok = {i: p[0] for i, p in enumerate(vocab)}
        for added in data.get("added_tokens", []):
            _tok[added["id"]] = added["content"]
    return _tok

def _read_crop(crop, beam_width=2, max_steps=48):
    # grayscale + autocontrast: TrOCR was trained on grey IAM scans;
    # coloured phone photos read measurably better this way (tested on GNHK).
    crop = ImageOps.autocontrast(crop.convert("L")).convert("RGB")
    crop = crop.resize((384, 384), Image.BICUBIC)
    x = np.asarray(crop, dtype=np.float32).transpose(2, 0, 1)[None]
    x = x / 127.5 - 1.0
    enc = _sess(TROCR_DIR / "encoder.onnx").run(None, {"pixel_values": x})[0]
    dec = _sess(TROCR_DIR / "decoder.onnx")
    beams = [([2], 0.0, None)]
    for _ in range(max_steps):
        cand = []
        for ids, score, past in beams:
            if ids[-1] == 2 and len(ids) > 1:
                cand.append((ids, score, past)); continue
            feed = {"input_ids": np.array([ids[-1:] if past else ids], dtype=np.int64),
                    "encoder_hidden_states": enc,
                    "use_cache_branch": np.array([past is not None])}
            for i in range(6):
                for kind in ("decoder", "encoder"):
                    for kv in ("key", "value"):
                        name = f"past_key_values.{i}.{kind}.{kv}"
                        feed[name] = past[f"present.{i}.{kind}.{kv}"] if past \
                            else np.zeros((1, 8, 0, 32), dtype=np.float32)
            outs = dec.run(None, feed)
            names = [o.name for o in dec.get_outputs()]
            newpast = {n: v for n, v in zip(names, outs) if n.startswith("present")}
            logits = outs[0][0, -1].astype(np.float64)
            logp = logits - logits.max() - np.log(np.exp(logits - logits.max()).sum())
            seen_trigrams = {tuple(ids[i:i+3]) for i in range(len(ids) - 2)}
            for nxt in np.argsort(-logp)[:beam_width * 3]:
                nxt = int(nxt)
                if len(ids) >= 2 and tuple(ids[-2:] + [nxt]) in seen_trigrams:
                    continue  # no-repeat-trigram: stops decoder loops
                cand.append((ids + [nxt], score + float(logp[nxt]), newpast))
                if len([c for c in cand if c[0][:-1] == ids]) >= beam_width:
                    break
        beams = sorted(cand, key=lambda b: -b[1] / max(1, len(b[0]) - 1) ** 0.7)[:beam_width]
        if all(b[0][-1] == 2 for b in beams):
            break
    _ids = [int(i) for i in beams[0][0][1:]]
    _special = {"<pad>", "</s>", "<s>", "<unk>", "<mask>"}
    _map = _id_to_token()
    _pieces = [_map.get(i, "") for i in _ids]
    text = "".join(p for p in _pieces if p not in _special).replace("▁", " ").strip()
    return re.sub(r"\s+", " ", text).strip()


def _word_segments(crop):
    """Segmentation: ink mask + vertical projection -> word boxes in a line."""
    g = np.asarray(ImageOps.autocontrast(crop.convert("L")))
    mask = g < min(170.0, max(70.0, g.mean() - 1.3 * g.std()))
    mask[mask.mean(axis=1) > 0.8] = False  # remove ruled-paper lines
    cols = mask.sum(axis=0) >= 2
    segs, start = [], None
    gap_thr = max(8, crop.height // 6)
    gap = 0
    for x, c in enumerate(cols):
        if c:
            if start is None:
                start = x
            gap = 0; last = x
        elif start is not None:
            gap += 1
            if gap > gap_thr:
                segs.append((start, last)); start = None; gap = 0
    if start is not None:
        segs.append((start, last))
    return [(a, b) for a, b in segs if b - a >= 4]

def read_line(crop):
    words = []
    for a, b in _word_segments(crop):
        pad = 6
        w = crop.crop((max(0, a - pad), 0, min(crop.width, b + pad), crop.height))
        t = _read_crop(w, max_steps=20)
        # keep first word only; decoder sometimes continues past the word
        t = t.split()[0] if t.split() else ""
        if t:
            words.append(t)
    if not words:
        return _read_crop(crop)
    return " ".join(words)

# ---------- document / summary / chart ----------
MATH_WORDS = re.compile(r"\b(lim|integral|dx|dy|sin|cos|tan|log|sqrt|sum|solve|equation|derivative)\b", re.I)
MATH_SYMS = re.compile(r"[=+\-*/^<>∑∫√π∞Δ]|\d\s*[xyn]\b|\b[xyn]\s*[-+*/=]")
def is_equation(text):
    """Heuristic equation line: math symbols/keywords dominate the line."""
    if not text.strip():
        return False
    syms = len(MATH_SYMS.findall(text))
    words = len(re.findall(r"[A-Za-z]{2,}", text))
    math_words = len(MATH_WORDS.findall(text))
    return math_words >= 2 or (math_words >= 1 and (syms >= 1 or bool(re.search(r"\d", text)))) or syms >= 3 or (syms >= 2 and words <= 3)

def build_document(lines):
    """lines: [{text, heading}] in reading order -> markdown with paragraphs."""
    blocks, cur = [], []
    for l in lines:
        if l.get("equation"):
            if cur:
                blocks.append(" ".join(cur)); cur = []
            blocks.append(f"**معادلة:** {l['text']}")
        elif l.get("heading"):
            if cur:
                blocks.append(" ".join(cur)); cur = []
            blocks.append(f"## {l['text']}")
        elif l.get("para_break") and cur:
            blocks.append(" ".join(cur)); cur = [l["text"]]
        else:
            cur.append(l["text"])
    if cur:
        blocks.append(" ".join(cur))
    return "\n\n".join(b for b in blocks if b.strip())

def summarize(text, max_sent=3):
    sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text.replace("\n", " "))
             if len(s.strip()) > 25]
    if not sents:
        words = text.split()
        return " ".join(words[:40]) + ("…" if len(words) > 40 else "")
    freq = {}
    for w in re.findall(r"[a-z']+", text.lower()):
        if len(w) > 3:
            freq[w] = freq.get(w, 0) + 1
    scored = sorted(sents, key=lambda s: -sum(freq.get(w, 0)
                    for w in re.findall(r"[a-z']+", s.lower())))
    chosen = sorted(scored[:max_sent], key=sents.index)
    return " ".join(chosen)

NUM = re.compile(r"^(.{2,40}?)[\s:=\-]+(-?\$?\d[\d,]*\.?\d*)\s*(%|kg|km|hours?|days?)?\.?$", re.I)
def choose_chart(lines_text):
    pairs = []
    for t in lines_text:
        m = NUM.match(t.strip())
        if m and re.search(r"[A-Za-z]", m.group(1)):
            try:
                pairs.append((m.group(1).strip(" -:"), float(m.group(2).replace("$", "").replace(",", ""))))
            except ValueError:
                pass
    if len(pairs) >= 3:
        labels = [p[0] for p in pairs]; values = [p[1] for p in pairs]
        total = sum(values)
        if total > 0 and all(0 <= v <= total for v in values) and \
           any("%" in t for t in lines_text):
            return {"type": "pie", "title": "النسب من المحتوى", "labels": labels,
                    "values": values,
                    "reason": "اخترنا رسمًا دائريًا لأن الأرقام نسب من كلٍّ واحد."}
        return {"type": "bar", "title": "القيم من المحتوى", "labels": labels,
                "values": values,
                "reason": "اخترنا رسم أعمدة لأن المحتوى أرقام مصنّفة بفئات، والأعمدة تُظهر المقارنة بوضوح."}
    if len(pairs) == 2:
        return {"type": "kpi", "title": "أرقام مفتاحية",
                "labels": [p[0] for p in pairs], "values": [p[1] for p in pairs],
                "reason": "رقمان مفتاحيان فقط، فعرضناهما كبطاقتين كبيرتين بدل رسم."}
    return None

def _honest_summary(plain, eq_count, toks, common):
    ratio = (sum(t in common for t in toks) / len(toks)) if toks else 0
    if eq_count:
        return (f"صفحة معادلات رياضية: رُصد {eq_count} سطر معادلات ووسم بالمربعات البرتقالية. "
                "قراءة الرموز الرياضية بخط اليد ما تزال محدودة، فالمستند أدناه أفضل جهد للنسخ "
                "ويحتاج مراجعة بشرية قبل الاعتماد.")
    if len(toks) >= 12 and ratio < 0.08:
        return ("جودة قراءة خط اليد في هذه الصفحة منخفضة، فلا نعرض ملخصًا قد يكون مضللًا. "
                "المستند أدناه أفضل جهد للنسخ ويحتاج مراجعة.")
    return summarize(plain)

# ---------- page pipeline ----------
def read_page(img):
    img = preprocess(img)
    kind, evidence = classify_page(img)
    dets = detect(img) if YOLO_ONNX.exists() else []
    lines = sorted([d for d in dets if d["label"] == "line"],
                   key=lambda d: (d["box"][1] + d["box"][3]) / 2)
    paras = [d for d in dets if d["label"] == "paragraph"]
    # gate: no line structure -> honest refusal, no invented text
    if (kind == "other" and evidence.get("reason")) or len(lines) < 2:
        msg = ("هذه الصفحة لا تبدو صفحة خط يد إنجليزية فيها أسطر واضحة، "
               "فلم نرسم مربعات ولم نخترع نصًا. جرّبي صورة أوضح لصفحة مكتوبة "
               "بخط اليد بالإنجليزية (العربية خطوة قادمة).")
        return {"gate": {"rejected": True, "message": msg, "kind": kind,
                         "evidence": evidence},
                "regions": [], "document_md": "", "summary": "",
                "chart": None, "chart_reason": msg, "annotated": _annotate(img, [])}
    med_line_h = sorted(d["box"][3]-d["box"][1] for d in lines)[len(lines)//2]
    if len(lines) >= 18 and med_line_h / img.height < 0.028:
        msg = ("هذه الصفحة تبدو نصًا مطبوعًا كثيفًا لا خط يد، فلم نرسم مربعات ولم نخترع نصًا. "
               "النطاق الحالي: خط يد إنجليزي فقط.")
        return {"gate": {"rejected": True, "message": msg, "kind": "print",
                         "evidence": evidence},
                "regions": [], "document_md": "", "summary": "",
                "chart": None, "chart_reason": msg, "annotated": _annotate(img, [])}
    # heading: first line, short, taller than median
    hs = sorted(d["box"][3] - d["box"][1] for d in lines)
    med_h = hs[len(hs) // 2]
    regions, doc_lines = [], []
    prev_bottom = None
    for i, d in enumerate(lines):
        x1, y1, x2, y2 = [int(v) for v in d["box"]]
        pad_x, pad_y = 6, 4
        crop = img.crop((max(0, x1 - pad_x), max(0, y1 - pad_y),
                         min(img.width, x2 + pad_x), min(img.height, y2 + pad_y)))
        text = read_line(crop)
        heading = i == 0 and (y2 - y1) > 1.25 * med_h and len(text.split()) <= 8
        gap = (y1 - prev_bottom) if prev_bottom is not None else 0
        equation = is_equation(text)
        doc_lines.append({"text": text, "heading": heading, "equation": equation,
                          "para_break": gap > 1.7 * med_h})
        prev_bottom = y2
        regions.append({"label": "equation" if equation else "heading" if heading else "line",
                        "confidence": d["confidence"],
                        "box": [round(v, 1) for v in d["box"]], "text": text})
    for p in paras:
        inside = [r["text"] for r in regions
                  if p["box"][1] - 4 <= r["box"][1] and r["box"][3] <= p["box"][3] + 4]
        regions.append({"label": "paragraph", "confidence": p["confidence"],
                        "box": [round(v, 1) for v in p["box"]],
                        "text": " ".join(inside)})
    regions.sort(key=lambda r: (r["box"][1], 0 if r["label"] == "paragraph" else 1))
    doc = build_document([l for l in doc_lines if l["text"]])
    toks = re.findall(r"[A-Za-z']+", doc.lower())
    common = {"the","and","of","to","a","in","is","i","for","on","with","my","we","it","this","that","are","was","be","or","an","at","by","from","have","not","but","what","all","were","when","your","can","had","her","one","our","out","day","get","has","him","his","how","man","new","now","old","see","two","way","who","did","its","let","put","say","she","too","use"}
    if len(toks) >= 12 and sum(t in common for t in toks) / len(toks) < 0.04:
        msg = ("لم نتعرف على خط يد إنجليزي واضح في هذه الصفحة (قد تكون عربية أو مطبوعة)، "
               "فلم نعرض نصًا مخترعًا. النطاق الحالي: خط يد إنجليزي فقط، والعربية خطوة قادمة.")
        return {"gate": {"rejected": True, "message": msg, "kind": kind,
                         "evidence": evidence},
                "regions": [], "document_md": "", "summary": "",
                "chart": None, "chart_reason": msg, "annotated": _annotate(img, [])}
    plain = re.sub(r"^## ", "", doc, flags=re.M)
    eq_count = sum(1 for l in doc_lines if l.get("equation"))
    chart = None if eq_count else choose_chart([l["text"] for l in doc_lines if l["text"] and not l.get("equation")])
    reason = chart["reason"] if chart else (
        "هذه الصفحة معادلات رياضية، فلا رسم بياني هنا؛ المستند والملخص أنسب." if eq_count else
        "لا أرقام مصنّفة كافية في المحتوى، فالملخص أنسب من رسم بياني.")
    return {"gate": {"rejected": False, "message": "", "kind": kind,
                     "evidence": evidence},
            "regions": regions, "document_md": doc,
            "summary": _honest_summary(plain, eq_count, toks, common), "chart": chart, "chart_reason": reason,
            "annotated": _annotate(img, regions)}

def _annotate(img, regions):
    out = img.copy(); d = ImageDraw.Draw(out)
    for r in regions:
        c = COLORS.get(r["label"], "#7c5cff")
        d.rectangle(r["box"], outline=c, width=3)
        tag = f"{r['label']} {int(r['confidence']*100)}%"
        tx, ty = r["box"][0], max(0, r["box"][1] - 16)
        d.rectangle([tx, ty, tx + 8 * len(tag), ty + 15], fill=c)
        d.text((tx + 3, ty + 2), tag, fill="white")
    buf = io.BytesIO(); out.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

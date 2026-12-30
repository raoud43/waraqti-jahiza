"""English handwriting page -> labelled lines -> document + summary + chart.

CV pipeline (course concepts, no LLM reader):
  preprocessing/segmentation (ink mask, deskew-lite contrast)
  -> classification gate (handwriting / print / other, heuristic + detector evidence)
  -> YOLO11n ONNX detection (handwritten_line, paragraph) with NMS + confidence
  -> TrOCR-small ONNX (quantized) reading per line crop, reading order
  -> formatted document, extractive summary, chart only if numbers warrant.
Every stage also returns its evidence (the "trace") so the UI can show it.
English only; Arabic handwriting is future work.
"""
import base64, io, os, re, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
YOLO_ONNX = ROOT / "models" / "lines.onnx"
TROCR_DIR = ROOT / "models" / "trocr"
CLASSES = ["line", "paragraph"]
CONF_THRESHOLD = 0.25
IOU_THRESHOLD = 0.45
CANDIDATE_FLOOR = 0.05   # lowest score sent to the UI's threshold explorer
IMGSZ = 640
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

def letterbox(img, imgsz=IMGSZ):
    """Resize keeping aspect ratio, then pad with grey to a square."""
    W, H = img.size
    scale = min(imgsz / W, imgsz / H)
    nw, nh = round(W * scale), round(H * scale)
    canvas = Image.new("RGB", (imgsz, imgsz), (114, 114, 114))
    pad_x, pad_y = (imgsz - nw) // 2, (imgsz - nh) // 2
    canvas.paste(img.resize((nw, nh)), (pad_x, pad_y))
    return canvas, scale, pad_x, pad_y

def candidates(img, floor=CANDIDATE_FLOOR):
    """Run YOLO once. Returns every box scoring >= floor (before NMS),
    in the coordinates of `img`, plus what the UI needs to explain the step."""
    W, H = img.size
    canvas, scale, pad_x, pad_y = letterbox(img)
    x = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
    out = _sess(YOLO_ONNX).run(None, {"images": x})[0]  # (1, 4+nc, N)
    dets = []
    for row in out[0].T:
        cls = int(np.argmax(row[4:])); conf = float(row[4 + cls])
        if conf < floor:
            continue
        cx, cy, w, h = row[:4]
        box = [float(max(0, (cx - w/2 - pad_x) / scale)),
               float(max(0, (cy - h/2 - pad_y) / scale)),
               float(min(W, (cx + w/2 - pad_x) / scale)),
               float(min(H, (cy + h/2 - pad_y) / scale))]
        if box[2] - box[0] < 12 or box[3] - box[1] < 6:
            continue
        dets.append({"label": CLASSES[cls], "confidence": round(conf, 3),
                     "box": [round(v, 1) for v in box]})
    dets.sort(key=lambda d: -d["confidence"])
    info = {"canvas": canvas, "input_shape": list(x.shape), "output_shape": list(out.shape),
            "scale": round(scale, 4), "pad_x": pad_x, "pad_y": pad_y}
    return dets[:600], info

def detect(img, conf_thr=CONF_THRESHOLD):
    dets, _ = candidates(img)
    return nms([d for d in dets if d["confidence"] >= conf_thr], IOU_THRESHOLD)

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

def _read_crop(crop, beam_width=2, max_steps=64):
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
            if past:
                # The merged decoder returns the image (cross-attention) cache only on
                # the first step; later steps return it empty. Keep the first one,
                # otherwise the model stops seeing the image after two tokens.
                newpast.update({k: v for k, v in past.items() if ".encoder." in k})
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
    ids, total, _ = beams[0]
    _special = {"<pad>", "</s>", "<s>", "<unk>", "<mask>"}
    _map = _id_to_token()
    text = "".join(p for p in (_map.get(int(t), "") for t in ids[1:]) if p not in _special)
    text = re.sub(r"\s+", " ", text.replace("\u2581", " ")).strip()
    text = re.sub(r"\s+([.,!?;:])", r"\1", text)
    # geometric mean token probability: a rough, uncalibrated reading score
    score = float(np.exp(total / max(1, len(ids) - 1)))
    return text, round(score, 3)

def read_line(crop):
    """TrOCR is a line recogniser: give it the whole detected line."""
    return _read_crop(crop)[0]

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
            blocks.append(f"**Equation:** {l['text']}")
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
            return {"type": "pie", "title": "Shares found on the page", "labels": labels,
                    "values": values,
                    "reason": "Pie chart, because the numbers are percentages of one whole."}
        return {"type": "bar", "title": "Values found on the page", "labels": labels,
                "values": values,
                "reason": "Bar chart, because the page holds labelled amounts and bars compare them clearly."}
    if len(pairs) == 2:
        return {"type": "kpi", "title": "Key numbers",
                "labels": [p[0] for p in pairs], "values": [p[1] for p in pairs],
                "reason": "Only two labelled numbers, so they are shown as two figures instead of a chart."}
    return None

def _honest_summary(plain, eq_count, toks, common):
    ratio = (sum(t in common for t in toks) / len(toks)) if toks else 0
    if eq_count:
        return (f"Math page: {eq_count} equation line(s) detected. Reading handwritten math "
                "symbols is still limited, so treat the document as a draft and check it by hand.")
    if len(toks) >= 12 and ratio < 0.08:
        return ("Reading quality on this page is low, so no summary is shown that could mislead. "
                "The document is a best-effort draft that needs review.")
    return summarize(plain)

def extract_figures(img, regions):
    """Crop chart/diagram areas: sizeable ink clusters outside text lines.
    The original drawing is carried into the digital paper unchanged,
    so a hand-drawn chart is never re-invented from guessed numbers."""
    g = np.asarray(img.convert("L"))
    ink = g < 160
    covered = np.zeros_like(ink)
    for r in regions:
        if r["label"] in ("line", "heading", "equation"):
            x1, y1, x2, y2 = [int(v) for v in r["box"]]
            covered[max(0,y1-6):y2+6, max(0,x1-6):x2+6] = True
    free = ink & ~covered
    H, W = free.shape
    tile = max(24, W // 16)
    cells = {}
    for ty in range(0, H, tile):
        for tx in range(0, W, tile):
            block = free[ty:ty+tile, tx:tx+tile]
            if block.mean() > 0.015:
                cells[(ty//tile, tx//tile)] = True
    figs, seen = [], set()
    for cell in list(cells):
        if cell in seen: continue
        stack, comp = [cell], []
        while stack:
            c = stack.pop()
            if c in seen or c not in cells: continue
            seen.add(c); comp.append(c)
            for dy in (-1,0,1):
                for dx in (-1,0,1):
                    stack.append((c[0]+dy, c[1]+dx))
        ys = [c[0] for c in comp]; xs = [c[1] for c in comp]
        x1, x2 = min(xs)*tile, (max(xs)+1)*tile
        y1, y2 = min(ys)*tile, (max(ys)+1)*tile
        if W*0.10 < (x2-x1) < W*0.62 and H*0.05 < (y2-y1) < H*0.55 and len(comp) >= 4:
            crop = img.crop((max(0,x1-8), max(0,y1-8), min(W,x2+8), min(H,y2+8)))
            buf = io.BytesIO(); crop.save(buf, format="PNG")
            figs.append({"box": [x1, y1, x2, y2],
                         "image": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()})
    return sorted(figs, key=lambda f: f["box"][1])[:4]

# ---------- page pipeline ----------
COMMON = set("""the and of to a in is i for on with my we it this that are was be or an at by from have
not but what all were when your can had her one our out day get has him his how man new now old see two
way who did its let put say she too use""".split())

def data_url(img, fmt="JPEG"):
    buf = io.BytesIO()
    img.save(buf, format=fmt, **({"quality": 82} if fmt == "JPEG" else {}))
    return f"data:image/{fmt.lower()};base64," + base64.b64encode(buf.getvalue()).decode()

def _thumb(img, side=900):
    out = img.copy(); out.thumbnail((side, side)); return out

def read_page(img):
    clock = time.perf_counter
    original = list(img.size)
    t0 = clock()
    img = preprocess(img)
    t1 = clock()
    kind, evidence = classify_page(img)
    mask = _thumb(Image.fromarray((~ink_mask(img) * 255).astype(np.uint8)))
    t2 = clock()
    cands, info = candidates(img)
    dets = nms([d for d in cands if d["confidence"] >= CONF_THRESHOLD], IOU_THRESHOLD)
    t3 = clock()
    lines = sorted([d for d in dets if d["label"] == "line"],
                   key=lambda d: (d["box"][1] + d["box"][3]) / 2)
    paras = [d for d in dets if d["label"] == "paragraph"]
    canvas = info.pop("canvas")
    trace = {
        "original_size": original, "processed_size": list(img.size),
        "model_input": data_url(canvas), "ink_mask": data_url(mask, "PNG"),
        **info,
        "candidates": cands, "candidate_floor": CANDIDATE_FLOOR,
        "conf_threshold": CONF_THRESHOLD, "iou_threshold": IOU_THRESHOLD,
        "timings_ms": {"preprocess": round((t1 - t0) * 1000), "gate": round((t2 - t1) * 1000),
                       "detect": round((t3 - t2) * 1000), "read": 0},
    }
    base = {"image": data_url(img), "width": img.width, "height": img.height, "trace": trace}

    def rejected(message, why, kind_=kind):
        return {**base, "gate": {"rejected": True, "message": message, "rule": why,
                                 "kind": kind_, "evidence": evidence},
                "regions": [], "document_md": "", "summary": "",
                "chart": None, "chart_reason": ""}

    if (kind == "other" and evidence.get("reason")) or len(lines) < 2:
        why = evidence.get("reason") or f"only {len(lines)} text line(s) detected"
        return rejected("This image does not look like a page of English handwriting with clear "
                        "lines, so nothing was transcribed. Try a sharper, well-lit photo.", why)
    med_h = sorted(d["box"][3] - d["box"][1] for d in lines)[len(lines) // 2]
    if len(lines) >= 18 and med_h / img.height < 0.028:
        return rejected("This looks like dense printed text, not handwriting, so nothing was "
                        "transcribed. Nibra reads English handwriting only.",
                        "many small, tightly packed lines", "print")

    regions, doc_lines = [], []
    prev_bottom = None
    for i, d in enumerate(lines):
        x1, y1, x2, y2 = [int(v) for v in d["box"]]
        crop = img.crop((max(0, x1 - 6), max(0, y1 - 4),
                         min(img.width, x2 + 6), min(img.height, y2 + 4)))
        text, score = _read_crop(crop)
        heading = i == 0 and (y2 - y1) > 1.25 * med_h and len(text.split()) <= 8
        gap = (y1 - prev_bottom) if prev_bottom is not None else 0
        equation = is_equation(text)
        doc_lines.append({"text": text, "heading": heading, "equation": equation,
                          "para_break": gap > 1.7 * med_h})
        prev_bottom = y2
        small = crop.copy(); small.thumbnail((640, 120))
        regions.append({"label": "equation" if equation else "heading" if heading else "line",
                        "confidence": d["confidence"], "box": d["box"], "text": text,
                        "reading_score": score, "crop": data_url(small)})
    for p in paras:
        inside = [r["text"] for r in regions
                  if p["box"][1] - 4 <= r["box"][1] and r["box"][3] <= p["box"][3] + 4]
        regions.append({"label": "paragraph", "confidence": p["confidence"],
                        "box": p["box"], "text": " ".join(inside)})
    regions.sort(key=lambda r: (r["box"][1], 0 if r["label"] == "paragraph" else 1))
    trace["timings_ms"]["read"] = round((clock() - t3) * 1000)

    doc = build_document([l for l in doc_lines if l["text"]])
    toks = re.findall(r"[A-Za-z']+", doc.lower())
    if len(toks) >= 12 and sum(t in COMMON for t in toks) / len(toks) < 0.04:
        return rejected("No clear English handwriting was recognised (the page may be Arabic or "
                        "printed), so no text is shown.", "almost no common English words")
    plain = re.sub(r"^## ", "", doc, flags=re.M)
    eq_count = sum(1 for l in doc_lines if l["equation"])
    chart = None if eq_count else choose_chart(
        [l["text"] for l in doc_lines if l["text"] and not l["equation"]])
    reason = chart["reason"] if chart else (
        "This page holds equations, so no chart is drawn." if eq_count else
        "Not enough labelled numbers on the page to justify a chart.")
    return {**base,
            "gate": {"rejected": False, "message": "", "rule": "", "kind": kind, "evidence": evidence},
            "regions": regions, "document_md": doc,
            "figures": extract_figures(img, regions),
            "summary": _honest_summary(plain, eq_count, toks, COMMON),
            "chart": chart, "chart_reason": reason}

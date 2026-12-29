"""ATHR-OCR-v1 integration (saai-sa/ATHR-OCR-v1, 0.8B, CC BY-NC 4.0).
Loaded from Hugging Face Hub at runtime, never bundled.
Arabic print/tables/manuscripts/handwriting -> structured Markdown.
If the model cannot load/run here, return available=False with an honest
message. Output is never faked.
"""
import re
from pipeline import choose_charts

_model = _proc = None
_load_error = None

def _load():
    global _model, _proc, _load_error
    if _model is not None or _load_error:
        return _model, _proc
    try:
        import torch
        from transformers import AutoProcessor, AutoModelForImageTextToText
        _proc = AutoProcessor.from_pretrained("saai-sa/ATHR-OCR-v1", trust_remote_code=True)
        _model = AutoModelForImageTextToText.from_pretrained(
            "saai-sa/ATHR-OCR-v1", trust_remote_code=True,
            torch_dtype=torch.float32)
        _model.eval()
    except Exception as e:  # noqa: BLE001 - reported honestly to UI
        _load_error = f"{type(e).__name__}: {e}"
    return _model, _proc

def transcribe_athr(img):
    # CPU-only guard: ATHR (0.8B VLM) did not finish generation within 280s on
    # CPU in testing and would hang the Space. Degrade honestly instead.
    try:
        import torch
        if not torch.cuda.is_available():
            return {"available": False, "text": "", "charts": [],
                    "message": ("وضع ATHR للمستندات العربية يحتاج معالجًا رسوميًا (GPU) "
                                "ولا يعمل على خادم CPU المجاني الحالي. جرّبي وضع النموذج "
                                "الورقي أو خط اليد الإنجليزي، أو شغّلي المشروع على جهاز بـGPU.")}
    except Exception:
        pass
    model, proc = _load()
    if model is None:
        return {"available": False, "text": "", "charts": [],
                "message": ("نموذج ATHR-OCR-v1 غير متاح في هذه البيئة حاليًا "
                            f"({_load_error}). يحتاج تحميله من Hugging Face "
                            "وذاكرة كافية؛ جرّب وضع النموذج الورقي أو خط اليد الإنجليزي.")}
    import torch
    prompt = "document_markdown"
    inputs = proc(images=img.convert("RGB"), text=prompt, return_tensors="pt")
    with torch.no_grad():
        ids = model.generate(**inputs, max_new_tokens=1024)
    text = proc.batch_decode(ids, skip_special_tokens=True)[0].strip()
    fields = []
    for line in text.splitlines():
        m = re.match(r"(.{2,40}?)[\s:.-]+(-?\d[\d,]*\.?\d*)\s*$", line.strip(" |"))
        if m:
            fields.append({"question": m.group(1), "answer": m.group(2), "missing": False})
    charts = [c for c in choose_charts(fields) if c["type"] != "completeness"] if len(fields) >= 2 else []
    return {"available": True, "text": text, "charts": charts}

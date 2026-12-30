"""English handwriting page -> document + summary + chart, with the pipeline trace.
Local: python app/server.py -> http://127.0.0.1:8766
"""
import io, json, os, time
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
import uvicorn
import reader

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "frontend" / "dist"
METRICS = ROOT / "reports" / "metrics.json"
READER_EVAL = ROOT / "reports" / "reader_eval.json"
MAX_BYTES = 15 * 1024 * 1024
MAX_PAGES = 5
app = FastAPI(title="Nibra")

def pages_from_upload(name, data):
    """Decode one upload into RGB pages. Raises 400 with a readable reason."""
    if len(data) > MAX_BYTES:
        raise HTTPException(400, f"{name} is larger than 15 MB. Upload a smaller photo or PDF.")
    try:
        if name.lower().endswith(".pdf"):
            import fitz
            doc = fitz.open(stream=data, filetype="pdf")
            if len(doc) > MAX_PAGES:
                raise HTTPException(400, f"{name} has {len(doc)} pages. The limit is {MAX_PAGES}.")
            return [Image.open(io.BytesIO(p.get_pixmap(dpi=150).tobytes("png"))).convert("RGB")
                    for p in doc]
        img = Image.open(io.BytesIO(data))
        img.load()
        # keep EXIF so preprocessing can apply the camera orientation
        return [img if img.mode == "RGB" else img.convert("RGB")]
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, f"{name} could not be read. Upload a JPG, PNG or PDF file.")

# a plain `def`, so a slow page does not block the health check
@app.post("/api/read")
def read(files: list[UploadFile] = File(...)):
    started = time.perf_counter()
    pages = []
    for f in files:
        pages.extend(pages_from_upload(f.filename or "file", f.file.read()))
        if len(pages) > MAX_PAGES:
            raise HTTPException(400, f"Upload at most {MAX_PAGES} pages at a time.")
    results = []
    for i, img in enumerate(pages):
        r = reader.read_page(img)
        r["page"] = i + 1
        results.append(r)
    ok = [r for r in results if not r["gate"]["rejected"]]
    chart_page = next((r for r in ok if r["chart"]), None)
    return {
        "pages": results,
        "document_md": "\n\n".join(r["document_md"] for r in ok),
        # per-page summaries keep the low-quality and math warnings
        "summary": "\n\n".join(r["summary"] for r in ok if r["summary"]),
        "chart": chart_page["chart"] if chart_page else None,
        "chart_reason": chart_page["chart_reason"] if chart_page else
            (ok[0]["chart_reason"] if ok else ""),
        "total_pages": len(pages),
        "total_ms": round((time.perf_counter() - started) * 1000),
    }

@app.get("/api/model-card")
def model_card():
    """Facts the UI shows: stored test metrics and the sizes of the shipped model files."""
    mb = lambda pattern: round(sum(p.stat().st_size for p in (ROOT / "models").glob(pattern)) / 1e6, 1)
    return {
        "metrics": json.loads(METRICS.read_text()) if METRICS.exists() else None,
        # written by evaluate_reader.py; absent until someone runs it
        "reader_eval": json.loads(READER_EVAL.read_text()) if READER_EVAL.exists() else None,
        "model_mb": {"detector": mb("lines.onnx"),
                     "encoder": mb("trocr/encoder.onnx") or mb("trocr/encoder.onnx.part-*"),
                     "decoder": mb("trocr/decoder.onnx") or mb("trocr/decoder.onnx.part-*")},
    }

@app.get("/health")
def health():
    return {"ok": True}

if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/")
    def index():
        return FileResponse(DIST / "index.html")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8766")))

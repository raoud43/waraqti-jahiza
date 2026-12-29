"""«ورقتي جاهزة؟» API + built React app.
Local:  python app/server.py   -> http://127.0.0.1:8766
Dev UI: cd frontend && npm run dev  (proxies /api to this server)
"""
import io, os
from pathlib import Path
from fastapi import FastAPI, UploadFile, File
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
import uvicorn
from pipeline import process_page, choose_charts

ROOT = Path(__file__).resolve().parent.parent
WEIGHTS = ROOT / "models" / "best.onnx"
DIST = ROOT / "frontend" / "dist"
app = FastAPI(title="Waraqti Jahiza")

def pages_from_upload(name, data):
    if name.lower().endswith(".pdf"):
        import fitz
        doc = fitz.open(stream=data, filetype="pdf")
        return [Image.open(io.BytesIO(p.get_pixmap(dpi=150).tobytes("png"))).convert("RGB")
                for p in doc]
    return [Image.open(io.BytesIO(data)).convert("RGB")]

async def read_pages(files):
    pages = []
    for f in files:
        pages.extend(pages_from_upload(f.filename, await f.read()))
    return pages

@app.post("/api/analyze")
async def analyze(files: list[UploadFile] = File(...)):
    pages = await read_pages(files)
    results, all_fields = [], []
    for i, img in enumerate(pages):
        r = process_page(img, WEIGHTS)
        for fld in r["fields"]:
            fld["page"] = i + 1
        all_fields.extend(r["fields"])
        results.append({"page": i + 1, "headers": r["headers"], "counts": r["counts"],
                        "fields": r["fields"], "annotated": r["annotated"]})
    return JSONResponse({"pages": results, "fields": all_fields,
                         "charts": choose_charts(all_fields), "total_pages": len(pages)})

@app.post("/api/handwriting")
async def handwriting(files: list[UploadFile] = File(...)):
    from handwriting import transcribe
    texts, charts, annotated = [], [], None
    try:
        import transformers  # noqa: F401
    except Exception:
        return JSONResponse({"text": "", "charts": [], "annotated": None,
            "message": "وضع خط اليد الإنجليزي (TrOCR) غير مفعّل على خادم Render المجاني (ذاكرة 512MB) حتى لا يتعطل وضع النماذج؛ يعمل عند التشغيل المحلي الكامل. جرّبي وضع النموذج الورقي."})
    for img in await read_pages(files):
        r = transcribe(img)
        texts.append(r["text"]); charts.extend(r["charts"]); annotated = r["annotated"]
    return JSONResponse({"text": "\n".join(texts), "charts": charts, "annotated": annotated})

@app.post("/api/athr")
async def athr(files: list[UploadFile] = File(...)):
    from athr import transcribe_athr
    texts, charts, available, message = [], [], True, ""
    for img in await read_pages(files):
        r = transcribe_athr(img)
        available = r["available"]; message = r.get("message", "")
        if r["text"]:
            texts.append(r["text"])
        charts.extend(r["charts"])
    return JSONResponse({"available": available, "message": message,
                         "text": "\n\n".join(texts), "charts": charts})

if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")
    if (DIST / "fonts").exists():
        app.mount("/fonts", StaticFiles(directory=DIST / "fonts"), name="fonts")

    @app.get("/")
    def index():
        return FileResponse(DIST / "index.html")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8766")))

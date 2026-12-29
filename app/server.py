"""English handwriting page -> formatted document + summary + chart.
Local: python app/server.py -> http://127.0.0.1:8766
"""
import io, os
from pathlib import Path
from fastapi import FastAPI, UploadFile, File
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
import uvicorn
from reader import read_page, summarize

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "frontend" / "dist"
app = FastAPI(title="Handwriting Reader (working name)")

def pages_from_upload(name, data):
    if name.lower().endswith(".pdf"):
        import fitz
        doc = fitz.open(stream=data, filetype="pdf")
        return [Image.open(io.BytesIO(p.get_pixmap(dpi=150).tobytes("png"))).convert("RGB")
                for p in doc]
    return [Image.open(io.BytesIO(data)).convert("RGB")]

@app.post("/api/read")
async def read(files: list[UploadFile] = File(...)):
    pages = []
    for f in files:
        pages.extend(pages_from_upload(f.filename, await f.read()))
    results = []
    for i, img in enumerate(pages):
        r = read_page(img)
        r["page"] = i + 1
        results.append(r)
    ok = [r for r in results if not r["gate"]["rejected"]]
    doc = "\n\n".join(r["document_md"] for r in ok)
    chart = next((r["chart"] for r in ok if r["chart"]), None)
    return JSONResponse({
        "message": results[0]["gate"]["message"] if results and not ok else "",
        "pages": results, "document_md": doc,
        "summary": summarize(doc.replace("## ", "")) if doc else "",
        "chart": chart,
        "chart_reason": chart["reason"] if chart else
            (ok[0]["chart_reason"] if ok else results[0]["chart_reason"] if results else ""),
        "total_pages": len(pages)})

@app.get("/health")
def health():
    return {"ok": True}

if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")
    if (DIST / "fonts").exists():
        app.mount("/fonts", StaticFiles(directory=DIST / "fonts"), name="fonts")

    @app.get("/")
    def index():
        return FileResponse(DIST / "index.html")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8766")))

# «ورقتي جاهزة؟» (working name — rename pending)

Photograph or upload a page of **English handwriting** and computer-vision
models label every heading / line / paragraph region, read the content, and
return (1) a formatted digital document with the transcribed text,
(2) an extractive summary, and (3) a chart **only if** the content contains
categorised numbers — otherwise the summary alone, with an Arabic sentence
explaining the choice. No question/answer field forcing. Arabic handwriting
is future work; the current scope is English only, stated in the UI.

## Team
[Add team name and members' GitHub usernames before submission.]

## Pipeline (course concepts, applied)
1. **Preprocessing / segmentation** — EXIF orientation, resize, autocontrast;
   ink mask with ruled-line removal; word segmentation by vertical projection.
2. **Classification gate** — ink/band heuristics classify handwriting vs
   print vs other; non-handwriting pages are refused with a clear Arabic
   message instead of invented text (heuristic, not a trained classifier —
   stated honestly).
3. **YOLO11n detection** — fine-tuned (transfer learning from COCO weights)
   on GNHK to detect `handwritten_line` and `paragraph`; NMS, confidence
   threshold, clipped boxes. Heading = first short, taller line (heuristic).
4. **Reading** — each line crop is word-segmented and read by
   TrOCR-small-handwritten (Microsoft, MIT), quantized ONNX (q8), beam
   search with no-repeat-trigram; reading order top-to-bottom, paragraph
   grouping by vertical gaps. No LLM/Gemini reader.
5. **Summary / chart rules** — extractive summary; bar for categorised
   amounts, pie for percentages, KPI cards for two key numbers, otherwise
   summary only with the reason shown.
6. **ONNX edge deployment** — detector + TrOCR run as ONNX on CPU;
   measured peak ≈370 MB locally, inside Render free tier's 512 MB.

## Dataset
- **GNHK** — GoodNotes Handwriting Kollection (Lee, Chung & Lee, ICDAR 2021),
  camera-captured English handwriting pages, **CC BY 4.0**
  (https://github.com/GoodNotes/GNHK-dataset), via the HF re-upload
  `aryaman27/goodnotes-handwritten-dataset`.
- Used here: 103 train / 11 val pages carved from the official train split
  (download subset, seed 42) and the **official 172-page test split untouched
  until evaluation**. Word polygons grouped by official `line_idx` into line
  boxes (handwritten words only); paragraph boxes are unions of consecutive
  lines with small gaps (derived labels, stated honestly).
- **Limitation:** wild phone photos vary in lighting/rotation; some pages
  contain print, maths, or crossed-out text. English only.

## Model & training
- YOLO11n (Ultralytics, AGPL-3.0), transfer learning, 18 epochs @640 CPU
  (stopped early; best checkpoint by val mAP), augmentation: rotation ±5°,
  translate/scale, perspective, HSV brightness — simulating phone photos;
  no flips (text direction matters). Script: `train_gnhk.py` (project root).
- Trade-off vs a VLM reader: a VLM reads whole pages more accurately but
  hides the CV concepts, needs GPU/API, and cannot show per-line labels with
  confidence; our pipeline is inspectable and runs free on CPU.

## Evaluation (held-out, honest)
- Detector on GNHK official test (172 pages, 2,445 instances):
  **mAP@0.5 = 0.709, mAP@0.5:0.95 = 0.328**;
  handwritten_line P 0.710 / R 0.597 / AP50 0.642;
  paragraph P 0.623 / R 0.780 / AP50 0.776. (`reports/metrics.json`)
- Transcription sample (47 lines, GT boxes, wild pages):
  **CER 0.49, WER 0.64** — TrOCR-small is weak on wild phone photos;
  clean, well-lit, separated handwriting reads far better. This is the main
  known limitation and the first improvement target (larger TrOCR / fine-tune).
- Failure cases: merged lines on sparse large writing, ruled-paper
  interference, decoder word errors on names/numbers.

## Run
```bash
pip install -r requirements.txt
python app/server.py   # http://127.0.0.1:8766
```
Docker/Render: `Dockerfile` builds the React frontend and serves API + UI
from one process; `render.yaml` defines the free web service.
Live (previous version until redeploy): https://waraqti-jahiza.onrender.com

## Credits & licences
GNHK CC BY 4.0 (cite Lee et al. 2021) · YOLO11 Ultralytics AGPL-3.0 ·
TrOCR Microsoft MIT, quantized ONNX via Xenova · 29LT Riwaya font (team's
licensed copy) · React/Vite/FastAPI/ONNX Runtime.

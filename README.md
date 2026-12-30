# Nibra

Nibra turns a photo of an English handwritten page into editable text. A detector
finds each line and paragraph, a transformer reads each line, and the app shows
every step of the pipeline with the real values from that run. It is for anyone
who wants their paper notes as text they can search, copy and correct.

[Course repository](https://github.com/snow10100/sda-aie-212) ·
Live demo: https://waraqti-jahiza.onrender.com

## Team

- Noura Abdulrahman Al-Daaj — نورة عبدالرحمن الداعج
- Raoud Alyousif — رؤود اليوسف
- Abeer Al-Rashidi — عبير الرشيدي
- Layla Rashid Al-Hamali — ليلى راشد الحمالي

## Example

| Input | Model prediction | What the answer means |
| --- | --- | --- |
| [`samples/synthetic-notes.png`](samples/synthetic-notes.png), a **synthetic** page drawn with a handwriting font | All seven lines found. Text read with small punctuation differences. Bar chart of Travel, Hotel, Food | The pipeline works end to end on clean writing. It says nothing about accuracy on real handwriting |

![Result page](reports/ui-result.png)

- **Second example** — a real hand-drawn hierarchy diagram,
  [`samples/portfolio-diagram.jpg`](samples/portfolio-diagram.jpg): Portfolio at the top,
  branching to Subportfolios, Projects and Programs, then down to Projects. Nibra boxes each
  label, carries the diagram into the digital paper, and redraws it as an interactive diagram
  whose nodes can be hovered or tapped. The caption reads: "Relationships between Projects,
  Programs and Portfolios."

![Portfolio hierarchy diagram](samples/portfolio-diagram.jpg)

![Portfolio example result — digital paper with the interactive redrawn diagram](reports/example-portfolio-result.png)

## Screenshots

- Home — upload a handwritten page and see how it was done.

![Nibra home](reports/ui-home.png)

- Result — boxed page, ordered document, summary and chart decision.

![Nibra result](reports/ui-result.png)

## Dataset

- **Name and source** — GNHK, GoodNotes Handwriting Kollection (Lee, Chung and Lee, ICDAR 2021),
  https://github.com/GoodNotes/GNHK-dataset, via the Hugging Face re-upload
  `aryaman27/goodnotes-handwritten-dataset`.
- **Why it fits** — camera photos of English handwriting with word outlines, text and line numbers.
- **Split** — 103 training and 11 validation pages from part of the official training set (seed 42),
  and the official 172-page test set.
- **Labels** — `prepare_gnhk.py` groups handwritten words by line number into line boxes. Paragraph
  boxes are derived by a rule (consecutive lines with small gaps), not labelled by people.
- **Limitation** — few training pages; uneven lighting and rotation; some print, maths and crossed-out
  words; English only.
- **Usage terms** — CC BY 4.0 (cite the paper).

## Model

- **Detector** — YOLO11n (Ultralytics, AGPL-3.0), fine-tuned from COCO weights with `train_gnhk.py`.
  Two classes: line, paragraph. Exported to `models/lines.onnx`.
- **Reader** — TrOCR-small handwritten (Microsoft, MIT), quantised ONNX, split into parts under
  `models/trocr/` and joined at build time.
- **Why we chose it** — two small models run on a free CPU server and each step can be inspected.
  Trade-off: a large vision-language model would likely read messy pages better, but needs a GPU or
  a paid service and hides the steps.
- **How we used it** — the detector was fine-tuned; the reader is used as published.

## How to run the project

Needs Python 3.12 and Node 20 or newer.

```bash
pip install -r requirements.txt
cat models/trocr/encoder.onnx.part-* > models/trocr/encoder.onnx
cat models/trocr/decoder.onnx.part-* > models/trocr/decoder.onnx
cd frontend && npm install && npm run build && cd ..
python app/server.py
```

Open http://127.0.0.1:8766, choose `samples/synthetic-notes.png` or your own photo, and press
**Read page**. The result shows the boxed page, the text, a summary, a chart when the page has at
least two labelled numbers, and the pipeline steps. `Dockerfile` and `render.yaml` deploy the same app.

## Technical notes

1. **Preprocessing** — EXIF rotation, longest side 1600 px, autocontrast. Detector input: 640 × 640
   letterbox, RGB, 0–1, `1×3×640×640`.
2. **Page gate** — rules on ink coverage, row structure, line count and common words. It is not a
   trained classifier.
3. **Detection** — output `1×6×8400`; confidence 0.25, class-wise NMS at IoU 0.45. The app lets you
   move both thresholds and see the boxes change.
4. **Reading** — each line crop, grey, 384 × 384; beam search of width 2.
   The decoder returns the image (cross-attention) cache only on its first step, so the code keeps it
   for later steps. Without this the model loses the image after two tokens.
5. **Document, summary, chart** — rules and an extractive summary, no language model.
6. **Input limits** — JPG, PNG or PDF; 15 MB per file; 5 pages.

## Evaluation

**Detector**, GNHK official test (172 pages, not used in training), PyTorch weights before export
(`reports/metrics.json`):

| Class | Precision | Recall | F1 | AP50 |
| --- | --- | --- | --- | --- |
| Handwritten line | 0.710 | 0.597 | 0.649 | 0.642 |
| Paragraph | 0.623 | 0.780 | 0.693 | 0.776 |

mAP@0.5 = 0.709, mAP@0.5:0.95 = 0.328. About four lines in ten are missed.

**Reader** — **pending.** The earlier CER 0.49 / WER 0.64 was measured with a decoding bug that is now
fixed, so it no longer describes this code. To measure the shipped files (for example in Google Colab,
from the project folder; these steps are not yet tested on the real dataset):

```bash
pip install -r requirements.txt huggingface_hub
python -c "from huggingface_hub import snapshot_download as d; d('aryaman27/goodnotes-handwritten-dataset', repo_type='dataset', local_dir='data/gnhk', allow_patterns='test_data/*')"
python evaluate_reader.py --data data/gnhk --limit 20   # quick check
python evaluate_reader.py --data data/gnhk              # full test set
```

It writes `reports/reader_eval.json`; commit that file and the app shows the numbers.

**One case we examined** — on the synthetic page, long lines were cut to their first word ("We").
The cause was the decoder cache bug described above. After the fix the same lines are read in full.

**Not yet checked** — real photos with this version, ONNX against PyTorch outputs, and the number of
training epochs (`train_gnhk.py` asks for up to 35 with early stopping; an earlier note said 18).

## What we would improve

Measure the reader on the full test set, then decide between a larger TrOCR and fine-tuning it on
GNHK lines. Add more training pages to raise line recall.

---

Developed as part of **SDA-AIE-212 — Computer Vision Systems Development**
[SDAIA Academy](https://github.com/SDAIAAcademy)

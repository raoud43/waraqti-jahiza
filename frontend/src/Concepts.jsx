import React, { useState } from 'react'
import { iou } from './util.js'

const ROWS = [
  ['Image preprocessing', 'Camera rotation, resize, contrast stretch, padding to 640 × 640, scaling to 0–1.', 'Applied'],
  ['Data augmentation', 'Small rotations, shifts, scale, perspective and lighting changes in train_gnhk.py. No flips, because flipped writing is not writing.', 'Applied'],
  ['Transfer learning', 'YOLO11n starts from COCO weights and is fine-tuned on handwriting pages.', 'Applied'],
  ['CNN and transformer models', 'A convolutional detector (YOLO11n) and a transformer reader (TrOCR). No side-by-side comparison of the two families was run.', 'Applied'],
  ['Image classification', 'A rule-based gate decides whether to read the page. No classifier was trained.', 'Partly'],
  ['Object detection', 'Two classes, line and paragraph, with confidence scores and NMS.', 'Applied'],
  ['Segmentation', 'Only a classical ink mask for the page gate. No trained semantic or instance segmentation model.', 'Partly'],
  ['Dataset curation and annotation', 'GNHK word outlines are grouped into line boxes. Paragraph labels are derived by a rule. Agreement between annotators was not measured.', 'Applied'],
  ['Keeping test data separate', 'The official GNHK test pages are not used for training or tuning the detector.', 'Applied'],
  ['Detection metrics', 'IoU matching, precision, recall, F1 and average precision on the test pages.', 'Applied'],
  ['Text recognition metrics', 'CER and WER, on this page in the reader and on the test set with evaluate_reader.py. The full run is still to be done.', 'Partly'],
  ['Export to ONNX and quantisation', 'Both models run with ONNX Runtime on a CPU. The reader uses a quantised export.', 'Applied'],
  ['Checking the exported model', 'evaluate_reader.py measures the exported files. A direct comparison with the PyTorch weights has not been run.', 'Not yet'],
  ['Response time', 'Each stage is timed and shown under the result.', 'Applied'],
  ['Failure handling', 'Unreadable files, oversized uploads and pages that are not handwriting each get their own message.', 'Applied'],
  ['Monitoring after release', 'Nothing is logged or monitored.', 'Not yet'],
]

/* Two boxes you can slide apart: what "intersection over union" means. */
function IouDemo() {
  const [shift, setShift] = useState(40)
  const truth = [20, 30, 220, 90], pred = [20 + shift, 45, 220 + shift, 105]
  const score = iou(truth, pred)
  const overlap = [Math.max(truth[0], pred[0]), pred[1], Math.min(truth[2], pred[2]), truth[3]]
  const rect = (b, props) => <rect x={b[0]} y={b[1]} width={Math.max(0, b[2] - b[0])} height={b[3] - b[1]} {...props} />
  return (
    <section className="block">
      <h2>Try it: intersection over union</h2>
      <p className="muted">A predicted box counts as correct when it overlaps the labelled box enough.
        Slide the prediction and watch the score.</p>
      <svg className="iou" viewBox="0 0 440 130" role="img" aria-label={`Two boxes with IoU ${score.toFixed(2)}`}>
        {rect(overlap, { fill: '#FFE06B' })}
        {rect(truth, { fill: 'none', stroke: '#0E7C7B', strokeWidth: 3 })}
        {rect(pred, { fill: 'none', stroke: '#2443B8', strokeWidth: 3, strokeDasharray: '7 4' })}
        <text x="20" y="22" fill="#0E7C7B" fontSize="13">labelled box</text>
        <text x={20 + shift} y="122" fill="#2443B8" fontSize="13">predicted box</text>
      </svg>
      <label className="slider">Shift the prediction
        <input type="range" min="0" max="200" value={shift} onChange={e => setShift(+e.target.value)} /></label>
      <p>IoU = <b>{score.toFixed(2)}</b>. At a 0.50 rule this is {score >= 0.5 ? 'a match' : 'a miss'}; at a
        0.75 rule it is {score >= 0.75 ? 'a match' : 'a miss'}.</p>
    </section>
  )
}

export default function Concepts() {
  return <>
    <section className="intro">
      <h1>Where each course concept lives in Nibra</h1>
      <p>Including the parts that are only partly done or not done. Read a page to see the applied ones running.</p>
    </section>
    <div className="scroll"><table className="concepts">
      <thead><tr><th>Concept</th><th>In this project</th><th>Status</th></tr></thead>
      <tbody>{ROWS.map(([concept, where, status]) => <tr key={concept}>
        <th scope="row">{concept}</th><td>{where}</td>
        <td><span className={`status ${status.replace(' ', '-').toLowerCase()}`}>{status}</span></td>
      </tr>)}</tbody>
    </table></div>
    <IouDemo />
  </>
}

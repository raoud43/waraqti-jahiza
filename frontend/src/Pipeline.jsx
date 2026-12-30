import React, { useState } from 'react'
import Overlay from './Overlay.jsx'
import { nms, pct } from './util.js'

function Threshold({ label, value, min, max, onChange }) {
  return <label className="slider">{label}: <b>{value.toFixed(2)}</b>
    <input type="range" min={min} max={max} step="0.01" value={value} onChange={e => onChange(+e.target.value)} />
  </label>
}

function Stage({ title, concept, time, children }) {
  return <li>
    <div className="stage-head">
      <h3>{title}</h3>
      <span className="muted">{concept}{time != null && `, ${time < 1000 ? `${time} ms` : `${(time / 1000).toFixed(1)} s`}`}</span>
    </div>
    {children}
  </li>
}

export default function Pipeline({ page }) {
  const t = page.trace
  const [conf, setConf] = useState(t.conf_threshold)
  const [overlap, setOverlap] = useState(t.iou_threshold)
  const above = t.candidates.filter(c => c.confidence >= conf)
  const kept = nms(above, overlap)
  const lines = page.regions.filter(r => r.crop)
  const e = page.gate.evidence

  return (
    <section className="block">
      <h2>Inside the pipeline</h2>
      <p className="muted">What happened to this page, in order, with the real values from this run.</p>
      <ol className="stages">
        <Stage title="Prepare the image" concept="Preprocessing" time={t.timings_ms.preprocess}>
          <p>Camera rotation is applied, the image is limited to 1600 px and contrast is stretched:
            {' '}{t.original_size.join(' × ')} px in, {t.processed_size.join(' × ')} px out.
            The detector then gets a 640 × 640 copy, scaled by {t.scale} and padded with grey
            ({t.pad_x} px sides, {t.pad_y} px top and bottom), with pixel values from 0 to 1 in
            tensor shape {t.input_shape.join(' × ')}.</p>
          <img className="thumb" src={t.model_input} alt="The square image the detector receives" />
        </Stage>

        <Stage title="Check that it is a handwritten page" concept="Rule-based classification" time={t.timings_ms.gate}>
          <p>This is a set of rules, not a trained classifier. Dark pixels are separated from the paper,
            then measured row by row.</p>
          <p>Ink covers {((e.ink_ratio || 0) * 100).toFixed(1)}% of the page
            {e.bands != null && <>, in {e.bands} rows</>}
            {e.band_cv != null && <>, with row-height variation {e.band_cv}</>}.
            {' '}Result: <b>{page.gate.rejected ? `stopped (${page.gate.rule})` : `accepted, looks like ${page.gate.kind}`}</b>.</p>
          <img className="thumb" src={t.ink_mask} alt="Black and white ink mask of the page" />
        </Stage>

        <Stage title="Find lines and paragraphs" concept="Object detection with YOLO11n" time={t.timings_ms.detect}>
          <p>The network answers with a {t.output_shape.join(' × ')} tensor: {t.output_shape[2]} candidate
            positions, each holding 4 box numbers and 2 class scores. The higher score names the class.
            A confidence threshold drops weak candidates, then non-maximum suppression (NMS) removes
            boxes that overlap a stronger box of the same class.</p>
          <p className="funnel"><b>{t.output_shape[2]}</b> positions, <b>{t.candidates.length}</b> scoring at
            least {t.candidate_floor}, <b>{above.length}</b> above your threshold, <b>{kept.length}</b> after NMS.</p>
          <div className="explore">
            <div>
              <Threshold label="Confidence threshold" value={conf} min={t.candidate_floor} max={0.95} onChange={setConf} />
              <Threshold label="NMS overlap (IoU) threshold" value={overlap} min={0.05} max={0.95} onChange={setOverlap} />
              <button className="link" onClick={() => { setConf(t.conf_threshold); setOverlap(t.iou_threshold) }}>
                Reset to the app's values ({t.conf_threshold} and {t.iou_threshold})</button>
              <p className="muted">The sliders redraw the boxes only. The text above was read with the app's values.</p>
              {kept.length > 0 && <details>
                <summary>Detections as numbers (x1, y1, x2, y2, score, class)</summary>
                <div className="scroll"><table>
                  <thead><tr><th>x1</th><th>y1</th><th>x2</th><th>y2</th><th>score</th><th>class</th></tr></thead>
                  <tbody>{kept.map((d, i) => <tr key={i}>{d.box.map((v, j) => <td key={j}>{Math.round(v)}</td>)}
                    <td>{d.confidence.toFixed(2)}</td><td>{d.label}</td></tr>)}</tbody>
                </table></div>
              </details>}
            </div>
            <Overlay page={page} boxes={kept} />
          </div>
        </Stage>

        {lines.length > 0 && <>
          <Stage title="Cut out each line in reading order" concept="Post-processing">
            <p>Line boxes are sorted from top to bottom and each is cropped with a small margin.
              A first line much taller than the rest is treated as a heading, and a large vertical
              gap starts a new paragraph. Both are simple rules.</p>
          </Stage>
          <Stage title="Read each line" concept="Text recognition with TrOCR-small" time={t.timings_ms.read}>
            <p>Each crop is turned to grey, resized to 384 × 384 and encoded by a vision transformer.
              A text decoder then writes one token at a time, keeping the two best candidate sentences
              (beam search). The reading score is the model's own average certainty. It is not a
              measure of accuracy.</p>
            <div className="scroll"><table>
              <thead><tr><th>Line crop</th><th>Text read</th><th>Reading score</th></tr></thead>
              <tbody>{lines.map((r, i) => <tr key={i}>
                <td><img className="crop" src={r.crop} alt={`Line ${i + 1}`} /></td>
                <td>{r.text || <span className="muted">nothing</span>}</td>
                <td>{pct(r.reading_score)}</td>
              </tr>)}</tbody>
            </table></div>
          </Stage>
        </>}
      </ol>
      <button className="link" onClick={() => {
        const out = { gate: page.gate, size: [page.width, page.height], timings_ms: t.timings_ms,
          detections: page.regions.map(({ crop, ...r }) => r) }
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }))
        a.download = 'nibra-result.json'; a.click()
      }}>Download this run as JSON</button>
    </section>
  )
}

import React from 'react'
import { pct } from './util.js'

const SPLITS = [['Training', 103], ['Validation', 11], ['Test', 172]]
const NAMES = { handwritten_line: 'Handwritten line', paragraph: 'Paragraph' }

export default function Evaluation({ card }) {
  const m = card?.metrics, size = card?.model_mb, reader = card?.reader_eval
  return <>
    <section className="intro">
      <h1>The data, the models and how well they do</h1>
      <p>Measured values only. Anything not yet measured says so.</p>
    </section>

    <section className="block">
      <h2>Dataset</h2>
      <p><a href="https://github.com/GoodNotes/GNHK-dataset">GNHK, the GoodNotes Handwriting Kollection</a> (Lee,
        Chung and Lee, ICDAR 2021): phone photos of English handwriting, licence CC BY 4.0. This project used a
        subset of the official training pages and the whole official test set.</p>
      <div className="split" role="img" aria-label="103 training, 11 validation and 172 test pages">
        {SPLITS.map(([name, n]) => <div key={name} style={{ flexGrow: n }}><b>{n}</b><span>{name}</span></div>)}
      </div>
      <p>Labels: handwritten words are grouped into line boxes using the dataset's line numbers. A paragraph box
        covers two or more consecutive lines with a small gap, a rule of ours, not a human label.</p>
      <p>Limits: few training pages, uneven lighting and rotation, some pages with print, maths or crossed-out
        words, and English only.</p>
    </section>

    <section className="block">
      <h2>Models and the trade-off</h2>
      <div className="scroll"><table>
        <thead><tr><th>Job</th><th>Model</th><th>Goes in</th><th>Comes out</th><th>File size</th><th>Licence</th></tr></thead>
        <tbody>
          <tr><th scope="row">Find text</th><td>YOLO11n, fine-tuned</td><td>640 × 640 colour image</td>
            <td>Boxes, class, score</td><td>{size ? `${size.detector} MB` : '…'}</td><td>AGPL-3.0</td></tr>
          <tr><th scope="row">Read text</th><td>TrOCR-small handwritten, quantised</td><td>384 × 384 line crop</td>
            <td>Text</td><td>{size ? `${Math.round(size.encoder + size.decoder)} MB` : '…'}</td><td>MIT</td></tr>
        </tbody>
      </table></div>
      <p>A large vision-language model could read a whole page more accurately, but needs a GPU or a paid
        service and hides the steps. Two small models run on a free CPU server and can be inspected one at a time.</p>
    </section>

    <section className="block">
      <h2>Line and paragraph detection</h2>
      {!m ? <p className="muted">Metrics file not loaded.</p> : <>
        <p>{m.split}. Overall mAP at IoU 0.50 is <b>{m.map50.toFixed(3)}</b>, and averaged over IoU 0.50 to
          0.95 it is <b>{m.map50_95.toFixed(3)}</b>. These were measured on the PyTorch weights before export.</p>
        <div className="scroll"><table>
          <thead><tr><th>Class</th><th>Precision</th><th>Recall</th><th>F1</th><th>AP50</th></tr></thead>
          <tbody>{Object.entries(m.per_class).map(([k, v]) => <tr key={k}>
            <th scope="row">{NAMES[k] || k}</th><td>{pct(v.precision)}</td><td>{pct(v.recall)}</td>
            <td>{pct(2 * v.precision * v.recall / (v.precision + v.recall))}</td><td>{pct(v.ap50)}</td>
          </tr>)}</tbody>
        </table></div>
        <p>For lines, recall of {pct(m.per_class.handwritten_line.recall)} means about{' '}
          {Math.round((1 - m.per_class.handwritten_line.recall) * 10)} lines in 10 are missed, and a missed line
          never reaches the reader.</p>
      </>}
    </section>

    <section className="block">
      <h2>Text recognition</h2>
      {reader ? <>
        <p>Measured with the shipped files on {reader.pages} test pages, using the labelled line boxes:
          character error rate <b>{pct(reader.cer)}</b>, word error rate <b>{pct(reader.wer)}</b>.</p>
        <div className="scroll"><table>
          <thead><tr><th>Written</th><th>Read as</th></tr></thead>
          <tbody>{reader.examples.map((x, i) => <tr key={i}><td>{x.gt}</td><td>{x.pred}</td></tr>)}</tbody>
        </table></div>
      </> : <p>Not measured yet for the current reader. An earlier figure was produced while a decoding bug made
        the model lose sight of the image after two tokens, so it is not shown. Run <code>evaluate_reader.py</code>{' '}
        to fill in this section.</p>}
    </section>
  </>
}

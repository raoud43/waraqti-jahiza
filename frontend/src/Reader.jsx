import React, { useEffect, useState } from 'react'
import Overlay from './Overlay.jsx'
import Pipeline from './Pipeline.jsx'
import Chart from './Chart.jsx'
import { download, editDistance, normalise, pct, plainText } from './util.js'

function InteractiveFigure({ f, i }) {
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 50, y: 50 })
  return (
    <figure className="paper-figure">
      <div className="figure-stage" title="Hover to zoom, move to pan, click to reset"
        onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect()
          setPos({ x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 }); setZoom(2) }}
        onMouseLeave={() => setZoom(1)} onClick={() => setZoom(zoom === 1 ? 2 : 1)}>
        <img src={f.image} alt={'Chart or diagram from the page, figure ' + (i+1)}
          style={{ transform: `scale(${zoom})`, transformOrigin: `${pos.x}% ${pos.y}%` }} />
      </div>
      <figcaption>Figure {i+1} — from your page. Hover to zoom and pan.</figcaption>
    </figure>
  )
}

function InteractiveDiagram({ regions }) {
  const nodes = (regions || []).filter(r => r.text && r.box && r.label !== 'paragraph')
    .slice(0, 24)
  const [sel, setSel] = useState(null)
  const short = nodes.filter(n => n.text.trim().split(/\s+/).length <= 3).length
  if (nodes.length < 3 || short / nodes.length < 0.7) return null
  const maxX = Math.max(...nodes.map(n => n.box[2]), 1)
  const maxY = Math.max(...nodes.map(n => n.box[3]), 1)
  const cx = n => (n.box[0] + n.box[2]) / 2 / maxX * 100
  const cy = n => (n.box[1] + n.box[3]) / 2 / maxY * 100
  const parent = nodes.map((n, i) => {
    let best = -1, bd = 1e9
    nodes.forEach((m, j) => { if (cy(m) < cy(n) - 4) {
      const d = Math.abs(cx(m) - cx(n)) + (cy(n) - cy(m)) * 0.4
      if (d < bd) { bd = d; best = j } } })
    return best
  })
  return (
    <div className="diagram-wrap">
      <h3>Interactive diagram — redrawn from your page</h3>
      <p className="muted">Nodes are the labels read from the page, placed where they were drawn. Hover or tap a node.</p>
      <div className="diagram-stage">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="diagram-lines">
          {parent.map((par, i) => par >= 0 && (
            <line key={i} x1={cx(nodes[par])} y1={cy(nodes[par])} x2={cx(nodes[i])} y2={cy(nodes[i])}
              stroke={sel === i || sel === par ? '#1512D3' : '#b9c2e8'} strokeWidth={sel === i ? 0.7 : 0.35} />
          ))}
        </svg>
        {nodes.map((n, i) => (
          <button key={i} className={'diagram-node' + (sel === i ? ' sel' : '')}
            style={{ left: cx(n) + '%', top: cy(n) + '%' }}
            onMouseEnter={() => setSel(i)} onClick={() => setSel(i)} title={n.text}>
            {n.text.slice(0, 28)}
          </button>
        ))}
      </div>
      {sel !== null && <p><b>{nodes[sel].text}</b> · {nodes[sel].label} · confidence {Math.round((nodes[sel].confidence || 0) * 100)}%</p>}
    </div>
  )
}

function DocumentView({ md, figures, regions }) {
  const figs = figures || []
  const blocks = (md || '').split(/\n{2,}/).map(b => b.trim()).filter(Boolean)
  if (!blocks.length) return <p className="muted">No readable text on this page.</p>
  return (
    <div className="doc digital-paper">
      <div className="paper-brand">Nibra · digital paper</div>
      {blocks.map((b, i) => {
        if (b.startsWith('## ')) return <h3 key={i}>{b.slice(3)}</h3>
        if (b.startsWith('**Equation:**')) return <p key={i}><b>Equation:</b> {b.slice(13)}</p>
        return <p key={i}>{b}</p>
      })}
      {figs.map((f, i) => <InteractiveFigure key={'fig'+i} f={f} i={i} />)}
      <InteractiveDiagram regions={regions} />
    </div>
  )
}

/* Compare the model's text with what the page really says. */
function CheckReading({ predicted }) {
  const [truth, setTruth] = useState('')
  const ref = normalise(truth), hyp = normalise(plainText(predicted))
  const words = s => s.split(' ').filter(Boolean)
  const cer = ref ? editDistance(ref, hyp) / ref.length : null
  const wer = ref ? editDistance(words(ref), words(hyp)) / words(ref).length : null
  return (
    <section className="block">
      <h2>Check the reading</h2>
      <p className="muted">Type what the page really says. The model's text is compared with yours as you type,
        ignoring capitals and line breaks. Lower is better; 0% means identical.</p>
      <label htmlFor="truth">Reference text</label>
      <textarea id="truth" value={truth} onChange={e => setTruth(e.target.value)} rows="5" />
      {ref && <dl className="scores">
        <div><dt>Character error rate (CER)</dt><dd>{pct(cer)}</dd></div>
        <div><dt>Word error rate (WER)</dt><dd>{pct(wer)}</dd></div>
      </dl>}
    </section>
  )
}

export default function Reader() {
  const [files, setFiles] = useState([])
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [result, setResult] = useState(null)
  const [run, setRun] = useState(0)
  const [pageNo, setPageNo] = useState(0)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState('')
  const [active, setActive] = useState(null)

  useEffect(() => {
    if (!busy) return
    setSeconds(0)
    const t = setInterval(() => setSeconds(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [busy])

  const add = list => { const next = [...list]; setFiles(f => [...f, ...next]); setError('') }

  async function read() {
    if (!files.length) { setError('Choose a photo or PDF of a page first.'); return }
    setBusy(true); setError(''); setResult(null); setCopied('')
    const body = new FormData()
    files.forEach(f => body.append('files', f))
    try {
      const r = await fetch('/api/read', { method: 'POST', body })
      const data = await r.json().catch(() => null)
      if (!r.ok || !data) throw new Error(typeof data?.detail === 'string' ? data.detail
        : `The server could not read the page (error ${r.status}). Wait a minute and try again.`)
      setResult(data); setRun(n => n + 1); setPageNo(0); setText(data.document_md); setEditing(false)
    } catch (e) {
      setError(e instanceof TypeError ? 'No answer from the server. Check your connection and try again.' : e.message)
    }
    setBusy(false)
  }

  const page = result?.pages[pageNo]

  return <>
    <section className="intro">
      <h1>Turn a handwritten page into text, and see how it was done</h1>
      <p>Upload an English page. A detector finds each line, a transformer reads it, and every step
        is laid out below the result.</p>
    </section>

    <section className={drag ? 'sheet drag' : 'sheet'}
      onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files) }}>
      <p className="hand">Drop your page here</p>
      <p className="muted">JPG, PNG or PDF, up to 5 pages and 15 MB each. A flat, well-lit photo reads best.</p>
      <div className="row">
        <label className="button secondary">Choose a file
          <input type="file" multiple accept="image/*,.pdf" className="sr"
            onChange={e => { add(e.target.files); e.target.value = '' }} />
        </label>
        <label className="button secondary">Take a photo
          <input type="file" accept="image/*" capture="environment" className="sr"
            onChange={e => { add(e.target.files); e.target.value = '' }} />
        </label>
        <button className="button" disabled={busy} onClick={read}>{busy ? 'Reading…' : 'Read page'}</button>
      </div>
      {files.length > 0 && <ul className="files">
        {files.map((f, i) => <li key={i}>{f.name}
          <button aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</button>
        </li>)}
      </ul>}
      {busy && <p role="status">Reading the page, {seconds} s so far. The free server can take a minute or more,
        especially on the first run.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>

    {result && page && <>
      {result.total_pages > 1 && <div className="row pager">
        <button className="button secondary" disabled={pageNo === 0} onClick={() => { setPageNo(pageNo - 1); setActive(null) }}>Previous</button>
        <span>Page {pageNo + 1} of {result.total_pages}</span>
        <button className="button secondary" disabled={pageNo === result.total_pages - 1} onClick={() => { setPageNo(pageNo + 1); setActive(null) }}>Next</button>
      </div>}

      {page.gate.rejected && <p className="error" role="alert">{page.gate.message} <span className="muted">Rule that stopped it: {page.gate.rule}.</span></p>}

      <div className="result">
        <figure>
          <Overlay page={page} boxes={page.regions} active={active} onActive={setActive} />
          <figcaption className="muted">Box labels show the detector's confidence.</figcaption>
        </figure>
        <div>
          {result.document_md && <>
            <div className="head">
              <h2>Document</h2>
              <div className="row">
                <button className="link" onClick={() => setEditing(!editing)}>{editing ? 'Done editing' : 'Edit'}</button>
                <button className="link" onClick={() => navigator.clipboard.writeText(text)
                  .then(() => setCopied('Copied'), () => setCopied('Copy failed'))}>{copied || 'Copy'}</button>
                <button className="link" onClick={() => download('document.md', text, 'text/markdown')}>Download .md</button>
                <button className="link" onClick={() => download('document.txt', plainText(text), 'text/plain')}>Download .txt</button>
              </div>
            </div>
            {editing
              ? <textarea aria-label="Document text" rows="14" value={text} onChange={e => setText(e.target.value)} />
              : <DocumentView md={text} figures={page.figures} regions={page.regions} />}
            <h2>Summary</h2>
            {result.summary.split('\n\n').map((s, i) => <p key={i}>{s}</p>)}
            <h2>Chart</h2>
            <Chart chart={result.chart} reason={result.chart_reason} />
          </>}
        </div>
      </div>

      <Pipeline key={`${run}-${pageNo}`} page={page} />
      {!page.gate.rejected && <CheckReading key={run} predicted={result.document_md} />}
    </>}
  </>
}

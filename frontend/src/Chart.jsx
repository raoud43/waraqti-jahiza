import React, { useState } from 'react'

const INK = ['#2443B8', '#0E7C7B', '#C2333B', '#9A6200', '#5B3E96', '#3F6212']

export default function Chart({ chart, reason }) {
  if (!chart) return <p className="muted">{reason}</p>
  const { labels, values, type } = chart
  const [hover, setHover] = useState(null)
  const max = Math.max(...values, 1), total = values.reduce((a, v) => a + v, 0) || 1
  let from = 0
  return (
    <figure>
      <figcaption><b>{chart.title}</b></figcaption>
      {type === 'bar' && <ul className="bars">
        {values.map((v, i) => <li key={i} title={`${labels[i]}: ${v} (${Math.round(v/total*100)}%)`}
          onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
          style={{ opacity: hover === null || hover === i ? 1 : 0.45, cursor: 'pointer' }}>
          <span>{labels[i]}</span>
          <span className="track"><span style={{ width: `${Math.max(v, 0) / max * 100}%`, background: INK[i % 6] }} /></span>
          <b>{v}</b>
        </li>)}
      </ul>}
      {type === 'pie' && <div className="row">
        <svg width="160" height="160" viewBox="0 0 42 42" role="img" aria-label={chart.title}>
          {values.map((v, i) => {
            const share = v / total * 100, offset = 25 - from
            from += share
            return <circle key={i} cx="21" cy="21" r="15.915" fill="none" stroke={INK[i % 6]} strokeWidth={hover === i ? 11 : 9}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} style={{ cursor: 'pointer' }}
              strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={offset} />
          })}
        </svg>
        <ul className="legend">{values.map((v, i) => <li key={i}><i style={{ background: INK[i % 6] }} />{labels[i]}: {v}</li>)}</ul>
      </div>}
      {type === 'kpi' && <dl className="scores">{values.map((v, i) => <div key={i}><dt>{labels[i]}</dt><dd>{v}</dd></div>)}</dl>}
      {hover !== null && <p><b>{labels[hover]}: {values[hover]}</b> ({Math.round(values[hover]/total*100)}% of total)</p>}
      <p className="muted">{reason} Hover a bar or slice to inspect its value.</p>
    </figure>
  )
}

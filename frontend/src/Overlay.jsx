import React from 'react'
import { COLORS, pct } from './util.js'

/* The page image with boxes drawn over it, in image pixel coordinates. */
export default function Overlay({ page, boxes, active, onActive }) {
  const unit = Math.max(page.width, page.height) / 100
  return (
    <svg className="overlay" viewBox={`0 0 ${page.width} ${page.height}`} role="img"
      aria-label={`Page with ${boxes.length} detected regions`}>
      <image href={page.image} width={page.width} height={page.height} />
      {boxes.map((b, i) => {
        const [x1, y1, x2, y2] = b.box
        const color = COLORS[b.label] || COLORS.line
        const tag = `${b.label} ${pct(b.confidence)}`
        const h = unit * 2
        return (
          <g key={i} onMouseEnter={() => onActive?.(i)} onMouseLeave={() => onActive?.(null)}>
            <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} fill={color}
              fillOpacity={active === i ? 0.16 : 0} stroke={color} strokeWidth={unit * 0.28} />
            <rect x={b.label === 'paragraph' ? x2 - tag.length * h * 0.56 : x1} y={Math.max(0, y1 - h)}
              width={tag.length * h * 0.56} height={h} fill={color} />
            <text x={(b.label === 'paragraph' ? x2 - tag.length * h * 0.56 : x1) + h * 0.25}
              y={Math.max(0, y1 - h) + h * 0.76} fontSize={h * 0.8} fill="#fff">{tag}</text>
          </g>
        )
      })}
    </svg>
  )
}

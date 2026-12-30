export const COLORS = { heading: '#C2333B', line: '#2443B8', paragraph: '#0E7C7B', equation: '#9A6200' }
export const DETECTOR_COLORS = { line: COLORS.line, paragraph: COLORS.paragraph }

export const pct = v => `${Math.round(v * 100)}%`

export function iou(a, b) {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]))
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
  const inter = w * h
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
  return union > 0 ? inter / union : 0
}

/* Same rule as the server: per class, keep the best box, drop overlaps. */
export function nms(dets, threshold) {
  const keep = []
  for (const d of [...dets].sort((a, b) => b.confidence - a.confidence))
    if (keep.every(k => k.label !== d.label || iou(d.box, k.box) < threshold)) keep.push(d)
  return keep
}

export function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] !== b[j - 1] ? 1 : 0))
      prev = cur
    }
  }
  return row[b.length]
}

export const plainText = md => (md || '').replace(/^#{1,6}\s+/gm, '').replace(/\*\*Equation:\*\*\s*/g, '')
export const normalise = s => s.toLowerCase().replace(/\s+/g, ' ').trim()

export function download(name, text, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

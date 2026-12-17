// Turns raw buildings into shapes to draw: size, angle and colour for each, and where each one goes in the rows.
import { area } from './buildings.js'

export const BACK = '#0d0f14'
// Colour is the footprint area on a log scale: 10 m² is blue, 10,000 m² is red.
const STOPS = [[79, 124, 255], [53, 208, 196], [242, 240, 196], [255, 180, 60], [255, 74, 106]]
export function colour(m2) {
  const t = Math.max(0, Math.min(1, (Math.log10(Math.max(m2, 1)) - 1) / 3)) * 4, j = Math.min(3, t | 0), f = t - j
  return STOPS[j].map((v, i) => Math.round(v + (STOPS[j + 1][i] - v) * f))
}

// The smallest rectangle around a set of points: angle, middle and sides. One side always lies along the convex hull.
function around(pts) {
  const n = pts.length / 2, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => pts[2 * a] - pts[2 * b] || pts[2 * a + 1] - pts[2 * b + 1])
  const turn = (o, a, b) => (pts[2 * a] - pts[2 * o]) * (pts[2 * b + 1] - pts[2 * o + 1]) - (pts[2 * a + 1] - pts[2 * o + 1]) * (pts[2 * b] - pts[2 * o])
  const half = (list) => { const h = []; for (const i of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], i) <= 0) h.pop(); h.push(i) } return h.slice(0, -1) }
  const hull = half(order).concat(half(order.reverse())), m = hull.length
  let best = null
  for (let k = 0; k < Math.max(1, m); k++) {
    const a = hull[k] ?? 0, b = hull[(k + 1) % m] ?? 0, f = Math.atan2(pts[2 * b + 1] - pts[2 * a + 1], pts[2 * b] - pts[2 * a]), c = Math.cos(f), s = Math.sin(f)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const i of hull) { const u = pts[2 * i] * c + pts[2 * i + 1] * s, v = pts[2 * i + 1] * c - pts[2 * i] * s; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v }
    const size = (x1 - x0) * (y1 - y0); if (!best || size < best.size) best = { size, f, x: ((x0 + x1) / 2) * c - ((y0 + y1) / 2) * s, y: ((x0 + x1) / 2) * s + ((y0 + y1) / 2) * c, w: x1 - x0, h: y1 - y0 }
  }
  return best
}
const wrap = (a, half) => { while (a > half) a -= 2 * half; while (a <= -half) a += 2 * half; return a }

/** list: [{ kind, name, from, shape: [[outer, hole, ...], ...] }]. Returns the buildings largest first, each centred on 0,0. */
export function prepare(list, half = 500) {
  const items = []
  for (const b of list) {
    let m2 = 0; const pts = []; let out = false
    for (const [outer, ...holes] of b.shape) { m2 += Math.abs(area(outer)); for (const h of holes) m2 -= Math.abs(area(h)); for (const v of outer) { pts.push(v); if (Math.abs(v) > half) out = true } }
    if (!(m2 > 0)) continue
    const r = around(pts), long = Math.max(r.w, r.h), short = Math.min(r.w, r.h)
    items.push({ kind: b.kind, name: b.name, from: b.from, m2, x: r.x, y: r.y, long, short, turn: wrap((r.h > r.w ? Math.PI / 2 : 0) - r.f, Math.PI / 2), facing: wrap(r.f, Math.PI / 4), over: out, rgb: colour(m2), shape: b.shape.map((p) => p.map((ring) => ring.map((v, i) => v - (i % 2 ? r.y : r.x)))) })
  }
  items.sort((a, b) => b.m2 - a.m2)
  return { items, n: items.length, half, median: items.length ? items[items.length >> 1].m2 : 0, largest: items[0] ?? null, over: items.filter((t) => t.over).length, orders: {} }
}

export function order(town, sort) {
  const step = (t) => Math.round((t.facing * 36) / Math.PI), by = { size: () => 0, shape: (a, b) => a.long / a.short - b.long / b.short, direction: (a, b) => step(a) - step(b) }[sort]
  return (town.orders[sort] ??= town.items.map((_, i) => i).sort((a, b) => by(town.items[a], town.items[b]) || a - b))
}

// A wall or an aqueduct covers almost none of the square it spans. Those may be drawn smaller, so one of them does not shrink a whole town.
const thin = (t) => t.m2 < 0.05 * t.long * t.long
function rows(town, list, width) {
  const n = list.length, gap = Math.max(0.25, width * 0.0013), at = new Float64Array(n * 3)
  const fit = (t) => (t.long > width ? width / t.long : 1)
  let y = 0
  for (let i = 0, j; i < n; i = j) {
    let x = 0, h = 0
    for (j = i; j < n; j++) { const t = town.items[list[j]], k = fit(t), l = t.long * k; if (j > i && x + gap + l > width) break; x += (j > i ? gap : 0) + l; h = Math.max(h, t.short * k) }
    const spare = j - i > 1 && j < n && (width - x) / (j - i - 1) < width * 0.012 ? (width - x) / (j - i - 1) : 0 // full rows end at the same edge
    x = 0
    for (let q = i; q < j; q++) { const b = list[q], t = town.items[b], k = fit(t); at[b * 3] = x + (t.long * k) / 2; at[b * 3 + 1] = y + h / 2; at[b * 3 + 2] = k; x += t.long * k + gap + spare }
    y += h + gap
  }
  return { at, width, height: Math.max(1, y - gap) }
}
/** Rows whose outline has the given height to width ratio. at holds x, y and a scale for every building; the scale is 1 except for very long thin shapes. */
export function sheet(town, sort, ratio) {
  const list = order(town, sort); let least = 1
  for (const t of town.items) if (!thin(t)) least = Math.max(least, t.long)
  if (least === 1) least = town.items.reduce((m, t) => Math.max(m, Math.sqrt(t.m2) * 2), 1) // nothing but thin shapes
  let best = rows(town, list, least); if (best.height / best.width <= ratio) return best
  for (let lo = Math.log(least), hi = lo + 4.5, k = 0; k < 22; k++) { const m = (lo + hi) / 2, r = rows(town, list, Math.exp(m)); if (r.height / r.width > ratio) lo = m; else { hi = m; best = r } }
  return best
}

// A pose is x, y, scale and angle for every building, in pixels.
export function mapPose(town, cx, cy, scale) {
  const p = new Float32Array(town.n * 4)
  town.items.forEach((t, i) => { p[i * 4] = cx + t.x * scale; p[i * 4 + 1] = cy + t.y * scale; p[i * 4 + 2] = scale })
  return p
}
export function sheetPose(town, sort, box) {
  const s = sheet(town, sort, box.h / box.w), scale = Math.min(box.w / s.width, box.h / s.height), p = new Float32Array(town.n * 4), x0 = box.x + (box.w - s.width * scale) / 2, y0 = box.y + (box.h - s.height * scale) / 2
  let small = 0
  town.items.forEach((t, i) => { const k = s.at[i * 3 + 2]; if (k < 1) small++; p.set([x0 + s.at[i * 3] * scale, y0 + s.at[i * 3 + 1] * scale, scale * k, t.turn], i * 4) })
  return { pose: p, scale, small, least: small ? Math.min(...town.items.map((_, i) => s.at[i * 3 + 2])) : 1 }
}
/** When each building leaves, 0 to 1, in row order. */
export function queue(town, sort) { const q = new Float32Array(town.n); order(town, sort).forEach((b, i) => { q[b] = i / Math.max(1, town.n - 1) }); return q }

export const FLIGHT = { stagger: 3.2, time: 1.6, lift: 0.35, curve: 0.85 }
export const lengthOf = (f) => f.stagger + f.time
/** Where everything is t seconds into a flight. The same sums run on the graphics card in draw.js. */
export function between(from, to, wait, t, f, out = new Float32Array(from.length)) {
  for (let i = 0; i < wait.length; i++) {
    const p = Math.max(0, Math.min(1, (t - f.stagger * wait[i] ** f.curve) / f.time)), e = p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2, k = i * 4
    for (let c = 0; c < 4; c++) out[k + c] = from[k + c] + (to[k + c] - from[k + c]) * e
    out[k + 2] *= 1 + f.lift * Math.sin(Math.PI * p)
  }
  return out
}
export function landed(wait, t, f) { let n = 0; for (const w of wait) if (t - f.stagger * w ** f.curve >= f.time * 0.9) n++; return n }

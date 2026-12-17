// Collects every mapped building that touches a square, from Overture's building tiles, in metres from the square's centre.
import { openTiles, orStop, polygons } from './tiles.js'

const Z = 14, SPAN = 2 ** Z
const CATALOG = 'https://stac.overturemaps.org/catalog.json'
const BUCKET = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/'
const fileFor = (release) => `${BUCKET}tiles/${release}/buildings.pmtiles`

/** Metres in one degree, on the WGS 84 ellipsoid. */
export function degree(lat) {
  const r = Math.PI / 180, a = 6378137, e2 = 0.00669437999014, w = 1 - e2 * Math.sin(lat * r) ** 2
  return { lat: (r * a * (1 - e2)) / w ** 1.5, lon: (r * a * Math.cos(lat * r)) / Math.sqrt(w) }
}
const tileX = (lon) => ((lon + 180) / 360) * SPAN
const tileY = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * SPAN
const latOf = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / SPAN))) * 180) / Math.PI

// Overture publishes every month and deletes a release after 60 days, so the list is read on each visit. Newest first.
let source = null
async function releases() {
  const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.text() }
  const tidy = (list) => { const all = [...new Set(list)].sort().reverse(); if (!all.length) throw new Error('no release listed'); return all }
  try { return tidy([...(await get(CATALOG)).matchAll(/\/(\d{4}-\d\d-\d\d\.\d+)\/catalog\.json/g)].map((m) => m[1])) } catch {
    return tidy([...(await get(`${BUCKET}?list-type=2&delimiter=/&prefix=tiles/`)).matchAll(/tiles\/(\d{4}-\d\d-\d\d\.\d+)\//g)].map((m) => m[1])) // the bucket can list its own folders
  }
}
async function newest() {
  let error; for (const release of (await releases()).slice(0, 3)) try { const file = openTiles(fileFor(release)); await file.open(); return Object.assign(file, { release }) } catch (e) { error = e } // a release can be listed before its tiles are there
  throw error
}
export const tileSource = () => (source ??= newest().catch((e) => { source = null; throw e }))

export const area = (r) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return a / 2 }

// Keeps the part of a ring on one side of a line: axis 0 is x, 1 is y; side is 1 for "above", -1 for "below".
function cut(ring, axis, at, side) {
  const out = []
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = (ring[j + axis] - at) * side, b = (ring[i + axis] - at) * side
    if (a < 0 !== b < 0) { const t = a / (a - b), p = [ring[j] + (ring[i] - ring[j]) * t, ring[j + 1] + (ring[i + 1] - ring[j + 1]) * t]; p[axis] = at; out.push(...p) }
    if (b >= 0) out.push(ring[i], ring[i + 1])
  }
  return out
}
// Tiles overlap a little. Trimming each one to its exact square makes the pieces of a building meet without overlapping.
function trim(ring, extent) {
  let lo = Infinity, hi = -Infinity; for (const v of ring) { if (v < lo) lo = v; if (v > hi) hi = v }
  if (lo >= 0 && hi <= extent) return ring
  for (const axis of [0, 1]) { ring = cut(ring, axis, 0, 1); if (ring.length) ring = cut(ring, axis, extent, -1) }
  return ring
}
const reaches = (ring, extent) => { // which neighbours this ring runs into
  let l = 0, r = 0, t = 0, b = 0
  for (let i = 0; i < ring.length; i += 2) { if (ring[i] < 0) l = 1; if (ring[i] > extent) r = 1; if (ring[i + 1] < 0) t = 1; if (ring[i + 1] > extent) b = 1 }
  return l || r || t || b ? [l && [-1, 0], r && [1, 0], t && [0, -1], b && [0, 1]].filter(Boolean) : []
}

const inside = (ring, x, y) => { let c = false; for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) if (ring[i + 1] > y !== ring[j + 1] > y && x < ((ring[j] - ring[i]) * (y - ring[i + 1])) / (ring[j + 1] - ring[i + 1]) + ring[i]) c = !c; return c }
/** True when any part of the polygon lies in the square of the given half width around 0,0. */
export function touches(rings, half) {
  const [outer] = rings
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < outer.length; i += 2) { const x = outer[i], y = outer[i + 1]; if (Math.abs(x) <= half && Math.abs(y) <= half) return true; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x0 > half || x1 < -half || y0 > half || y1 < -half) return false
  let p = outer; for (const axis of [0, 1]) { if (p.length) p = cut(p, axis, -half, 1); if (p.length) p = cut(p, axis, half, -1) }
  return p.length >= 6 && Math.abs(area(p)) > 0.01
}

const read = (text) => { try { return JSON.parse(text) } catch { return null } }
const ORIGINS = [[/openstreetmap/i, 'OpenStreetMap'], [/esri/i, 'Esri'], [/microsoft/i, 'Microsoft'], [/google/i, 'Google']]
function origin(props) { const s = props['@geometry_source'] || read(props.sources)?.[0]?.dataset || ''; return ORIGINS.find(([r]) => r.test(s))?.[1] ?? (s || 'other sources') }

/**
 * Every building with any part inside the square. Resolves to
 * { release, list: [{ id, kind, name, from, shape: [[outer, hole, ...], ...] }], underground }
 */
export async function buildingsIn({ lat, lon, km = 1, signal, progress = () => {} }) {
  const file = await orStop(tileSource(), signal), m = degree(lat), half = km * 500
  const x0 = Math.floor(tileX(lon - half / m.lon)), x1 = Math.floor(tileX(lon + half / m.lon)), y0 = Math.floor(tileY(lat + half / m.lat)), y1 = Math.floor(tileY(lat - half / m.lat))
  const done = new Set(), pieces = new Map()
  let want = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) want.push([x, y])
  let got = 0, total = want.length
  const load = async ([x, y]) => {
    const bytes = await file.tile(Z, ((x % SPAN) + SPAN) % SPAN, y, signal)
    progress(++got, total)
    if (!bytes) return
    for (const { props, rings, extent } of polygons(bytes, 'building')) {
      let b = pieces.get(props.id)
      if (!b) pieces.set(props.id, (b = { props, shape: [], more: [] }))
      let poly = null
      for (const raw of rings) {
        const outer = area(raw) > 0
        if (outer) for (const [dx, dy] of reaches(raw, extent)) b.more.push([x + dx, y + dy])
        const r = trim(raw, extent)
        if (r.length < 6 || !area(r)) { if (outer) poly = null; continue }
        const flat = new Array(r.length)
        for (let i = 0; i < r.length; i += 2) { flat[i] = (((x + r[i] / extent) / SPAN) * 360 - 180 - lon) * m.lon; flat[i + 1] = (lat - latOf(y + r[i + 1] / extent)) * m.lat }
        if (outer) b.shape.push((poly = [flat])); else poly?.push(flat)
      }
    }
  }
  // A building can run past the tiles under the square. Follow it into the next ones until it is whole.
  for (let round = 0; want.length && round < 8; round++) {
    want.forEach((t) => done.add(t.join()))
    await Promise.all(want.map(load))
    want = []
    for (const b of pieces.values()) if (b.more.length && (b.in ??= b.shape.some((p) => touches(p, half)) || null)) for (const t of b.more) if (!done.has(t.join()) && t[1] >= 0 && t[1] < SPAN) { done.add(t.join()); want.push(t) }
    total += want.length
  }
  const list = []; let underground = 0
  for (const [id, b] of pieces) {
    if (!(b.in || b.shape.some((p) => touches(p, half)))) continue
    if (b.props.is_underground) { underground++; continue }
    list.push({ id, kind: b.props.class || b.props.subtype || '', name: b.props['@name'] || '', from: origin(b.props), shape: b.shape })
  }
  return { release: file.release, list, underground }
}

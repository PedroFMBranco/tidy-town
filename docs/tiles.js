// Reads single tiles out of a PMTiles file with range requests, and decodes the vector shapes inside them.
// PMTiles: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md   Vector tiles: https://github.com/mapbox/vector-tile-spec
const gunzip = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())

async function range(url, from, length, signal) {
  const r = await fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` }, signal })
  if (r.status !== 206) throw new Error('tiles: HTTP ' + r.status)
  return new Uint8Array(await r.arrayBuffer())
}

// What several visits to the tiles share, such as the file's index, must not stop when one of them is cancelled.
const shared = () => AbortSignal.timeout(30000)
export const orStop = (work, signal) => (signal ? Promise.race([work, new Promise((_, no) => { if (signal.aborted) no(signal.reason); signal.addEventListener('abort', () => no(signal.reason), { once: true }) })]) : work)

// Variable-length integers. Multiplication instead of shifts, because offsets in a 180 GB file do not fit in 32 bits.
function reader(b, p = 0, end = b.length) {
  return {
    get more() { return p < end },
    get at() { return p },
    int() { let v = 0, m = 1, c; do { c = b[p++]; v += (c & 127) * m; m *= 128 } while (c > 127); return v },
    skip(wire) { if (wire === 0) this.int(); else if (wire === 1) p += 8; else if (wire === 2) { const n = this.int(); p += n } else p += 4 },
    part() { const n = this.int(), q = p; p += n; return [q, p] },
  }
}

// Tiles are numbered along a Hilbert curve, all lower zooms first.
function tileNumber(z, x, y) {
  let n = (4 ** z - 1) / 3
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = x & s ? 1 : 0, ry = y & s ? 1 : 0
    n += s * s * ((3 * rx) ^ ry)
    if (!ry) { if (rx) { x = s - 1 - (x & (s - 1)); y = s - 1 - (y & (s - 1)) } [x, y] = [y, x] }
    x &= s - 1; y &= s - 1
  }
  return n
}

function directory(bytes) {
  const r = reader(bytes), n = r.int(), list = []
  for (let i = 0, id = 0; i < n; i++) list.push({ id: (id += r.int()), run: 0, length: 0, offset: 0 })
  for (const e of list) e.run = r.int()
  for (const e of list) e.length = r.int()
  list.forEach((e, i) => { const v = r.int(); e.offset = v ? v - 1 : list[i - 1].offset + list[i - 1].length })
  return list
}

export function openTiles(url) {
  const folders = new Map()
  let head = null
  const folder = (from, length) => {
    const key = from + ':' + length
    if (!folders.has(key)) folders.set(key, range(url, from, length, shared()).then(gunzip).then(directory).catch((e) => { folders.delete(key); throw e }))
    return folders.get(key)
  }
  const open = () => (head ??= range(url, 0, 16384, shared()).then(async (b) => {
    const v = new DataView(b.buffer), n = (i) => Number(v.getBigUint64(8 + i * 8, true))
    if (String.fromCharCode(...b.slice(0, 7)) !== 'PMTiles' || b[97] !== 2 || b[98] !== 2) throw new Error('tiles: unexpected file')
    folders.set('root', directory(await gunzip(b.slice(n(0), n(0) + n(1)))))
    return { leaves: n(4), data: n(6), zoom: b[101] }
  }).catch((e) => { head = null; throw e }))
  return {
    open,
    /** The bytes of one tile, unzipped, or null when the file has nothing there. */
    async tile(z, x, y, signal) {
      const h = await orStop(open(), signal), id = tileNumber(z, x, y)
      for (let list = folders.get('root'), depth = 0; depth < 4; depth++) {
        let lo = 0, hi = list.length - 1
        while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m].id <= id) lo = m + 1; else hi = m - 1 }
        const e = list[hi]
        if (!e) return null
        if (e.run) return id < e.id + e.run ? gunzip(await range(url, h.data + e.offset, e.length, signal)) : null
        list = await orStop(folder(h.leaves + e.offset, e.length), signal)
      }
      return null
    },
  }
}

/** The polygons of one layer: [{ props, rings: [[x0, y0, x1, y1, ...], ...] }], in tile units. A ring with a positive area is an outside edge, a negative one is a hole. */
export function polygons(bytes, layer) {
  const text = new TextDecoder(), out = [], file = reader(bytes)
  while (file.more) {
    const tag = file.int()
    if (tag >> 3 !== 3) { file.skip(tag & 7); continue }
    const [from, to] = file.part(), r = reader(bytes, from, to), keys = [], values = [], features = []
    let name = '', extent = 4096
    while (r.more) {
      const t = r.int(), f = t >> 3
      if (f === 1) name = text.decode(bytes.subarray(...r.part()))
      else if (f === 2) features.push(r.part())
      else if (f === 3) keys.push(text.decode(bytes.subarray(...r.part())))
      else if (f === 4) values.push(r.part())
      else if (f === 5) extent = r.int()
      else r.skip(t & 7)
    }
    if (name !== layer) continue
    const view = new DataView(bytes.buffer, bytes.byteOffset)
    const value = ([a, b]) => {
      const q = reader(bytes, a, b), t = q.int(), f = t >> 3
      if (f === 1) return text.decode(bytes.subarray(...q.part()))
      if (f === 2) return view.getFloat32(q.at, true)
      if (f === 3) return view.getFloat64(q.at, true)
      const n = q.int(); return f === 7 ? !!n : f === 6 ? (n % 2 ? -(n + 1) / 2 : n / 2) : n
    }
    for (const [a, b] of features) {
      const q = reader(bytes, a, b), props = {}, rings = []
      let type = 0
      while (q.more) {
        const t = q.int(), f = t >> 3
        if (f === 3) type = q.int()
        else if (f === 2) { const [c, d] = q.part(), w = reader(bytes, c, d); while (w.more) { const k = keys[w.int()], v = w.int(); props[k] = value(values[v]) } }
        else if (f === 4) {
          const [c, d] = q.part(), w = reader(bytes, c, d)
          let x = 0, y = 0, ring = null
          const step = () => { const n = w.int(); return n & 1 ? -(n + 1) / 2 : n / 2 }
          while (w.more) {
            const cmd = w.int(), op = cmd & 7
            if (op === 7) continue
            for (let i = cmd >> 3; i; i--) { x += step(); y += step(); if (op === 1) rings.push((ring = [x, y])); else ring.push(x, y) }
          }
        } else q.skip(t & 7)
      }
      if (type === 3) out.push({ props, rings, extent })
    }
  }
  return out
}

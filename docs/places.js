// Finds a town by name in files that ship with the page, so no search service sees what a visitor types.
// plain() and shard() must match scripts/places.py.
const FOLD = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th', ə: 'e', ħ: 'h' }
export const plain = (s) => s.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '').replace(/[øłđðıßæœþəħ]/g, (c) => FOLD[c]).replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()
const shard = (key) => (/^[a-z0-9]/.test(key) ? key.slice(0, 2).replace(' ', '_').padEnd(2, '_') : 'u' + (key.codePointAt(0) >> 8).toString(16))
const files = new Map()
function file(name) {
  if (!files.has(name)) files.set(name, fetch(`data/places/${name}.txt`).then((r) => { if (r.status === 404) return ''; if (!r.ok) throw new Error('places: HTTP ' + r.status); return r.text() }).then((t) => t.split('\n').filter(Boolean).map((l) => { const [name, alias, cc, region, lat, lon, pop] = l.split('\t'); return { name, alias, key: plain(alias || name), cc, region, lat: +lat, lon: +lon, pop: +pop } })).catch((e) => { files.delete(name); throw e }))
  return files.get(name)
}
const countries = new Intl.DisplayNames(['en'], { type: 'region' })
const country = (cc) => { try { return countries.of(cc) } catch { return cc } }

// A town's own name beats another town's old or foreign one, unless that town is far bigger: Porto before Bordeaux, but "Roma" finds Rome.
const weight = (p) => (p.alias ? p.pop / 10 : p.pop)
/** The best matches for what was typed. "Springfield, Illinois" narrows by region or country. Resolves to null when too little is typed. */
export async function findPlaces(text, most = 7) {
  const [first, ...rest] = text.split(','), key = plain(first), where = plain(rest.join(' '))
  if (!key || (/^[a-z0-9]$/.test(key))) return null
  const seen = new Set(), out = []
  for (const p of (await file(shard(key))).filter((p) => p.key.startsWith(key)).sort((a, b) => (b.key === key) - (a.key === key) || weight(b) - weight(a) || a.key.length - b.key.length)) {
    const id = p.lat + ',' + p.lon; if (seen.has(id)) continue
    const land = country(p.cc); if (where && !plain(p.region + ' ' + land + ' ' + p.cc).includes(where)) continue
    seen.add(id); out.push({ name: p.name, also: p.alias && !plain(p.name).includes(plain(p.alias)) ? p.alias : '', where: [p.region === p.name ? '' : p.region, land].filter(Boolean).join(', '), lat: p.lat, lon: p.lon })
    if (out.length === most) break
  }
  return out
}

/** Reads "41.1475, -8.614" as a position, or returns null. */
export function readPosition(text) {
  const m = text.match(/^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/); if (!m) return null
  return { lat: +m[1], lon: +m[2], good: Math.abs(+m[1]) <= 85 && Math.abs(+m[2]) <= 180 }
}

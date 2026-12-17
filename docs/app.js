import { buildingsIn, degree } from './buildings.js'
import { CITIES } from './cities.js'
import { findPlaces, readPosition } from './places.js'
import { prepare, mapPose, sheetPose, queue, between, lengthOf, FLIGHT } from './shapes.js'
import { glDrawing, flatDrawing } from './draw.js'
import { poster, about, m2 } from './poster.js'

const $ = (id) => document.getElementById(id), stage = $('stage'), canvas = $('town'), nf = (n) => Math.round(n).toLocaleString('en')
const SORTS = { size: 'Largest first.', shape: 'From square to long and thin.', direction: 'By the way they face on the map. Neighbours in a street end up side by side.' }
const still = matchMedia('(prefers-reduced-motion:reduce)')
let pen = glDrawing(canvas); if (!pen) { const c = canvas.cloneNode(); canvas.replaceWith(c); pen = flatDrawing(c) }
const screen = $('town')

// place: { lat, lon, name, id }. pose is where every building is when nothing moves.
let place = null, town = null, pose = null, flight = null, sort = 'size', view = 'map', job = null, soon = 0, hot = -1, W = 0, H = 0

/* ---------- drawing ---------- */
const side = () => Math.min(W - 32, H - 172) // the square on the map, in pixels
const box = () => { const m = W < 600 ? 12 : 22, top = 72; return { x: m, y: top, w: W - 2 * m, h: H - top - (innerWidth > 1000 ? 72 : 90) } }
const home = () => mapPose(town, W / 2, H / 2, side() / 1000)
const away = () => sheetPose(town, sort, box()).pose
function size() {
  const r = stage.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height
  const w = Math.round(W * d), h = Math.round(H * d); if (screen.width !== w || screen.height !== h) { screen.width = w; screen.height = h }
}
const rest = () => { if (town?.n) { pen.fly(pose, pose, new Float32Array(town.n)); paint() } else pen.clear() }
const paint = () => pen.draw(W, H, flight ? (performance.now() - flight.start) / 1000 : 0, FLIGHT, { hot })
function frame() {
  if (!flight) return
  const t = (performance.now() - flight.start) / 1000
  if (t >= lengthOf(FLIGHT)) { const { to, done } = flight; flight = null; pose = to; rest(); counted(town.n); done?.(); needMap(); return }
  paint(); if (view === 'rows') counted(Math.round((town.n - 1) * Math.max(0, Math.min(1, (t - FLIGHT.time * 0.9) / FLIGHT.stagger)) ** (1 / FLIGHT.curve)) + (t > FLIGHT.time * 0.9 ? 1 : 0))
  requestAnimationFrame(frame)
}
// Everything flies from wherever it is now.
function fly(to, done) {
  const from = flight ? between(flight.from, flight.to, flight.wait, (performance.now() - flight.start) / 1000, FLIGHT) : pose, moving = !!flight, wait = queue(town, sort)
  touch(-1)
  if (still.matches) { flight = null; pose = to; rest(); counted(town.n); needMap(); return done?.() }
  pen.fly(from, to, wait); flight = { from, to, wait, done, start: performance.now() }; if (!moving) requestAnimationFrame(frame)
}
function show(next) { view = next; stage.dataset.view = next; document.querySelector(`[name=view][value=${next}]`).checked = true; $('again').hidden = next !== 'rows'; if (next === 'rows') $('tidy').hidden = true; label() }
function toRows() { clearTimeout(soon); if (!town?.n) return; if (wandered) back(); show('rows'); screen.classList.remove('gone'); fly(away()) }
function toMap() { clearTimeout(soon); if (!town?.n) return show('map'); back(); clearTimeout(soon); $('tidy').hidden = true; fly(home(), () => {}); soon = setTimeout(() => { show('map'); if (mapless) note('The map did not load. Search for a town instead.', { low: true }) }, still.matches ? 0 : (lengthOf(FLIGHT) - 1.2) * 1000); document.querySelector('[name=view][value=map]').checked = true; needMap() }
pen.restored = () => { if (!flight) rest() }

/* ---------- opening a place ---------- */
const label = () => screen.setAttribute('aria-label', town?.n ? `${nf(town.n)} mapped buildings in ${place.name}, ${view === 'rows' ? 'in rows, sorted by ' + sort : 'on the map'}` : '')
let fade = 0
function note(text, { busy = false, retry = null, low = false } = {}) { clearTimeout(fade); if (low && town?.n) fade = setTimeout(note, 7000); const n = $('note'); n.hidden = !text; n.firstElementChild.textContent = text ?? ''; n.classList.toggle('busy', busy); n.classList.toggle('low', low); const b = n.querySelector('button'); b.hidden = !retry; b.onclick = retry }
function counted(n) { $('count').firstElementChild.textContent = nf(n) }
const traced = (from) => /^(Microsoft|Google|doi:)/.test(from)
const sourceName = (s) => (s.startsWith('doi:10.5281/zenodo.8174931') ? 'Shi et al.' : s)
function facts() {
  $('name').textContent = place.name; const c = $('count').children; for (const id of ['notes', 'more']) $(id).replaceChildren()
  for (const b of $('cities').children) b.ariaPressed = b.dataset.id === (place.id ?? '')
  for (const id of ['png', 'link']) $(id).disabled = !town?.n
  if (!town) { c[0].textContent = ''; c[1].textContent = 'Loading'; $('sizes').textContent = ''; return }
  c[0].textContent = nf(town.n); c[1].textContent = `mapped building${town.n === 1 ? '' : 's'}`
  $('sizes').textContent = town.n > 1 ? about(town) : town.n ? `Its footprint is about ${m2(town.largest.m2)}.` : ''
  const add = (text, warn) => { const p = document.createElement('p'); p.textContent = text; $(warn ? 'notes' : 'more').append(p) }
  if (!town.n) return
  const mix = {}; for (const t of town.items) mix[t.from] = (mix[t.from] ?? 0) + 1
  const machine = town.items.filter((t) => traced(t.from)).length / town.n, small = sheetPose(town, sort, box())
  if (town.n < 40) add('Few buildings are mapped here. The map may be missing some.', true)
  if (machine > 0.2) add(`${Math.round(machine * 100)}% of these shapes were traced by software from aerial pictures, so some will be wrong or missing.`, true)
  if (small.small) { const longest = town.items.reduce((a, b) => (b.long > a.long ? b : a)); add(small.small === 1 ? `${longest.name || 'One building'} is drawn as a shape ${nf(longest.long)} m long. In the rows it is shown at ${small.least < 0.1 ? (small.least * 100).toFixed(1) : Math.round(small.least * 100)}% of its true size, so it fits.` : `${small.small} very long shapes are drawn smaller in the rows, so they fit.`) }
  if (town.over) add(`${nf(town.over)} cross the edge of the square and are shown whole.`)
  if (town.underground) add(`${nf(town.underground)} underground ${town.underground === 1 ? 'structure is' : 'structures are'} left out.`)
  add('Drawn by: ' + Object.entries(mix).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${sourceName(k)} ${nf(v)}`).join(', ') + '.')
}
const named = (lat, lon) => `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(3)}° ${lon < 0 ? 'W' : 'E'}`
function cityPlace(id) { const [name, lat, lon] = CITIES[id]; return { id, name, lat, lon } }
async function read(p, signal) {
  if (p.id) { const r = await fetch(`data/cities/${p.id}.json`, { signal }); if (!r.ok) throw new Error('city: HTTP ' + r.status); const d = await r.json(); return { underground: d.underground, list: d.b.map(([kind, name, from, shape]) => ({ kind, name, from, shape })) } }
  return buildingsIn({ ...p, signal, progress: (n, of) => note(of > 1 ? `Loading the buildings: part ${Math.min(n + 1, of)} of ${of}` : 'Loading the buildings', { busy: true }) })
}
async function open(next) {
  job?.abort(); clearTimeout(soon); const me = (job = new AbortController()), late = setTimeout(() => me.abort('late'), 45000)
  place = { ...next, lat: +next.lat.toFixed(4), lon: +next.lon.toFixed(4) }; if (!place.name) { place.name = named(place.lat, place.lon); place.unnamed = true }
  flight = null; town = null; touch(-1); rest(); show('map'); $('tidy').hidden = true; screen.classList.remove('gone'); facts(); if (!place.id) needMap(); back()
  note('Loading the buildings', { busy: true }); hash()
  try {
    const got = await read(place, me.signal), t = prepare(got.list); if (me !== job) return
    t.underground = got.underground; town = t; pen.load(t); facts()
    if (!t.n) { pose = null; return note('No buildings are mapped in this square. Move the map, or search for another place.', { low: true }) }
    note(); pose = home(); rest(); label(); soon = setTimeout(toRows, still.matches ? 0 : 750)
  } catch (e) {
    if (me !== job) return
    console.warn('The buildings did not load.', e); $('count').children[1].textContent = 'Not loaded'
    note(navigator.onLine === false ? 'You seem to be offline.' : e === 'late' || me.signal.aborted ? 'The building files are taking too long to answer.' : 'The building files did not load. The examples below do not need them.', { retry: () => open(next) })
  } finally { clearTimeout(late); if (me === job) christen() }
}

/* ---------- links: #barcelona,size or #41.1475,-8.6140,size,Porto ---------- */
const hash = () => { history.replaceState(null, '', '#' + (place.id ? `${place.id},${sort}` : `${place.lat.toFixed(4)},${place.lon.toFixed(4)},${sort},${encodeURIComponent(place.name)}`)); document.title = place.name + ', tidied up' }
function fromLink() {
  const h = location.hash.slice(1).split(','), set = (s) => { if (SORTS[s]) sort = s; document.querySelector(`[name=sort][value=${sort}]`).checked = true; $('means').textContent = SORTS[sort] }
  if (Object.hasOwn(CITIES, h[0])) { set(h[1]); return cityPlace(h[0]) }
  const lat = parseFloat(h[0]), lon = parseFloat(h[1]); set(h[2])
  if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180)) return cityPlace('barcelona')
  let name = ''; try { name = decodeURIComponent(h.slice(3).join(',')).slice(0, 60) } catch {}
  return { lat, lon, name }
}

/* ---------- the map: the square stays still and the map moves under it ---------- */
let map = null, asked = null, mapless = false, wandered = false, ours = 0
const zoomFor = (lat) => Math.log2(((side() / 1000) * 40075016.686 * Math.cos((lat * Math.PI) / 180)) / 512)
function frameSquare() { const c = map.getCenter(), px = (1000 * 512 * 2 ** map.getZoom()) / (40075016.686 * Math.cos((c.lat * Math.PI) / 180)), s = $('square').style; s.width = s.height = Math.max(14, px) + 'px' }
function back() { wandered = false; if (map) { ours++; map.jumpTo({ center: [place.lon, place.lat], zoom: zoomFor(place.lat) }); ours-- } }
function needMap() { // loaded when it is first wanted, or after the first flight, so that stays smooth
  return (asked ??= (async () => {
    const lib = await import('./vendor/maplibre-gl.mjs'), gl = lib.default?.Map ? lib.default : lib
    map = new gl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/dark', center: [place.lon, place.lat], zoom: zoomFor(place.lat), pixelRatio: Math.min(devicePixelRatio, 2), pitchWithRotate: false, dragRotate: false, maxPitch: 0, trackResize: false, scrollZoom: { around: 'center' }, touchZoomRotate: { around: 'center' }, attributionControl: { compact: true } })
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation()
    map.setMissingStyleImageResolver(async (id) => map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) })) // the style names one picture it does not ship
    map.on('error', (e) => { mapless = !map.getStyle()?.layers?.length; console.warn('map:', e.error?.message) }); map.on('load', () => (mapless = false))
    map.on('move', () => { frameSquare(); if (!ours) wander() })
    $('square').classList.add('on'); frameSquare()
  })().catch((e) => { asked = null; map = null; mapless = true; console.warn('The map did not load.', e) }))
}
// The visitor moved the map, so the buildings no longer line up with it.
function wander() {
  if (view !== 'map' || flight) return
  clearTimeout(soon); if (job && !town) { job.abort(); job = null; $('count').children[1].textContent = 'Not loaded' }
  wandered = true; screen.classList.add('gone'); $('tidy').hidden = false; note()
}
function nameHere(lat, lon) { // the closest place name on the map
  const m = degree(lat), seen = []
  try { for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'place' })) { const [x, y] = f.geometry.coordinates, p = f.properties; seen.push({ name: (/city|town/.test(p.class) && p['name:en']) || p['name:latin'] || p.name, kind: p.class, d: Math.hypot((x - lon) * m.lon, (y - lat) * m.lat) }) } } catch {}
  const close = (kinds, far) => seen.filter((s) => s.name && kinds.includes(s.kind) && s.d < far).sort((a, b) => a.d - b.d)[0]?.name
  const part = close(['suburb', 'quarter', 'neighbourhood'], 1500), whole = close(['city', 'town'], part ? 9000 : 3000), small = close(['village', 'hamlet', 'isolated_dwelling'], 2000)
  return part && whole && part !== whole ? `${part}, ${whole}` : part ?? small ?? whole ?? ''
}
// A position without a name takes the one on the map, once that part of the map is there.
async function christen() { const p = place; if (!p.unnamed) return; await needMap(); map?.once('idle', () => { const name = p === place && !wandered && nameHere(p.lat, p.lon); if (!name) return; p.name = name; p.unnamed = false; $('name').textContent = name; hash(); label() }) ; map?.triggerRepaint() }
$('tidy').onclick = () => { const c = map.getCenter().wrap(); open({ lat: c.lat, lon: c.lng, name: nameHere(c.lat, c.lng) }) }
for (const r of document.getElementsByName('view')) r.onchange = () => (r.value === 'rows' ? toRows() : toMap())
$('again').onclick = () => { if (!town?.n) return; flight = null; pose = home(); rest(); soon = setTimeout(toRows, still.matches ? 0 : 500) }

/* ---------- search and location ---------- */
let hits = [], at = -1, turn = 0
function list(message) {
  const ul = $('hits'); ul.replaceChildren(...hits.map((p, i) => { const li = document.createElement('li'), s = document.createElement('span'); li.role = 'option'; li.id = 'hit' + i; li.ariaSelected = i === at; li.append(p.name + (p.also ? ` (${p.also})` : '')); s.textContent = p.where; li.append(s); li.onpointerdown = (e) => e.preventDefault(); li.onclick = () => pick(i); return li }))
  if (message) { const li = document.createElement('li'); li.textContent = message; ul.append(li) }
  ul.hidden = !hits.length && !message; $('q').ariaExpanded = !ul.hidden; at >= 0 ? $('q').setAttribute('aria-activedescendant', 'hit' + at) : $('q').removeAttribute('aria-activedescendant')
}
async function look() {
  const text = $('q').value, me = ++turn, here = readPosition(text); hits = []; at = -1
  if (!text.trim()) return list()
  if (here) { if (!here.good) return list('Latitude comes first, between -85 and 85. Then longitude.'); hits = [{ ...here, name: named(here.lat, here.lon), where: 'Go to this position', bare: true }]; at = 0; return list() }
  let found; try { found = await findPlaces(text) } catch { if (me === turn) list('The list of towns did not load. Use the map instead.'); return }
  if (me !== turn || document.activeElement !== $('q')) return
  hits = found ?? []; at = hits.length ? 0 : -1; list(found && !found.length ? 'No town with that name. Use the map instead.' : '')
}
function pick(i) { const p = hits[i]; if (!p) return; $('q').value = ''; hits = []; at = -1; turn++; list(); $('q').blur(); open({ lat: p.lat, lon: p.lon, name: p.bare ? '' : p.name }) }
$('q').oninput = look; $('q').onfocus = look; $('q').onblur = () => { $('hits').hidden = true; $('q').ariaExpanded = false }
$('q').onkeydown = async (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; list() } }
  else if (e.key === 'Enter') { e.preventDefault(); if (!hits.length) await look(); pick(Math.max(0, at)) } else if (e.key === 'Escape') { $('q').value = ''; hits = []; list() }
}
$('near').onclick = () => {
  if (!navigator.geolocation) return note('This browser cannot share a location. Search for a town instead.', { low: true })
  note('Waiting for your location', { busy: true })
  navigator.geolocation.getCurrentPosition((p) => open({ lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3), name: '' }), (e) => note(e.code === 1 ? 'The location was not shared. Search for a town instead.' : 'Your location could not be found. Search for a town instead.', { low: true }), { timeout: 15000, maximumAge: 600000 })
}

/* ---------- the panel ---------- */
for (const r of document.getElementsByName('sort')) r.onchange = () => { sort = r.value; $('means').textContent = SORTS[sort]; hash(); if (town?.n) { facts(); toRows() } }
for (const [id, [name]] of Object.entries(CITIES)) { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id; b.textContent = name; b.onclick = () => { open(cityPlace(id)); if (innerWidth < 1001) scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }) }; $('cities').append(b) }
$('png').onclick = async () => {
  const b = $('png'); b.disabled = true; b.textContent = 'Drawing'; await new Promise((ok) => setTimeout(ok, 30))
  try { const file = await poster(town, place.name, sort), a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = `tidy-${place.name.normalize('NFD').replace(/[^\w ,-]/g, '').trim().replace(/[ ,]+/g, '-').toLowerCase() || 'town'}-${sort}.png`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); b.textContent = 'Save PNG' } catch (e) { console.warn(e); b.textContent = 'Could not save'; setTimeout(() => (b.textContent = 'Save PNG'), 2500) }
  b.disabled = false
}
$('link').onclick = async () => { const b = $('link'); try { await navigator.clipboard.writeText(location.href); b.textContent = 'Copied' } catch { b.textContent = 'Copy it from the address bar' } setTimeout(() => (b.textContent = 'Copy link'), 2200) }

// Point at a building, or tap it, to read what the map says it is.
function touch(i, x = 0, y = 0) {
  if (i !== hot) { hot = i; if (!flight && town) paint() }
  const tip = $('tip'); tip.hidden = i < 0; if (i < 0) return
  const t = town.items[i], b = document.createElement('b'), s = document.createElement('span'), kind = t.kind.replaceAll('_', ' ')
  b.textContent = t.name || `about ${m2(t.m2)}`; s.textContent = [t.name && `about ${m2(t.m2)}`, kind ? 'mapped as ' + kind : 'no type given'].filter(Boolean).join(', '); tip.replaceChildren(b, s)
  tip.style.left = Math.max(8, Math.min(W - tip.offsetWidth - 8, x - tip.offsetWidth / 2)) + 'px'; tip.style.top = (y > 130 ? y - tip.offsetHeight - 16 : y + 22) + 'px'
}
function under(e) {
  if (view !== 'rows' || flight || !town?.n) return touch(-1)
  const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, spare = e.pointerType === 'mouse' ? 1 : 5; let best = -1, near = Infinity
  town.items.forEach((t, i) => { const dx = Math.max(0, Math.abs(x - pose[i * 4]) - (t.long / 2) * pose[i * 4 + 2]), dy = Math.max(0, Math.abs(y - pose[i * 4 + 1]) - (t.short / 2) * pose[i * 4 + 2]), d = Math.hypot(dx, dy); if (d < near) { near = d; best = i } })
  touch(near <= spare ? best : -1, x, y)
}
screen.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && under(e)); screen.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && touch(-1)); screen.addEventListener('click', under)

/* ---------- start ---------- */
size()
new ResizeObserver(() => {
  const w = W, h = H; size(); if (w === W && h === H) return
  if (map) { ours++; map.resize(); ours-- } if (!wandered) back(); if (!town?.n) return rest()
  touch(-1); const done = flight?.done; if (flight) { flight = null; counted(town.n) } pose = view === 'rows' ? away() : home(); rest(); done?.()
}).observe(stage)
addEventListener('hashchange', () => open(fromLink()))
open(fromLink())
window.app = { get town() { return town }, get flight() { return flight }, get map() { return map }, pen }

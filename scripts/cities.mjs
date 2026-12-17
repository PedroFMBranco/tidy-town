// Saves the example places in docs/data/cities, so they open without asking Overture.
// node scripts/cities.mjs [id ...]   rebuilds all of them, or only those. Prints the numbers to check against docs/cities.js.
// OUT=<folder> PLACES='{"x":["Name",lat,lon]}' tries a place without adding it.
import fs from 'node:fs'
import { buildingsIn } from '../docs/buildings.js'
import { prepare } from '../docs/shapes.js'
import { CITIES } from '../docs/cities.js'
const out = process.env.OUT ?? new URL('../docs/data/cities', import.meta.url).pathname, places = process.env.PLACES ? JSON.parse(process.env.PLACES) : CITIES
fs.mkdirSync(out, { recursive: true })
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(places)) {
  const [name, lat, lon] = places[id], { release, list, underground } = await buildingsIn({ lat, lon }), round = (v) => Math.round(v * 100) / 100
  const b = list.map((t) => [t.kind, t.name, t.from, t.shape.map((p) => p.map((r) => r.map(round)))])
  fs.writeFileSync(`${out}/${id}.json`, JSON.stringify({ release, underground, b }))
  const t = prepare(list), mix = {}; for (const x of t.items) mix[x.from] = (mix[x.from] ?? 0) + 1
  console.log(`${id}: ${t.n} buildings, median ${t.median.toFixed(1)} m², largest ${t.largest.m2.toFixed(0)} m² (${t.largest.kind || 'no type'}${t.largest.name ? ', ' + t.largest.name : ''}), ${t.over} cross the edge, ${underground} underground left out, ${JSON.stringify(mix)}, ${(fs.statSync(`${out}/${id}.json`).size / 1e3).toFixed(0)} KB`)
}

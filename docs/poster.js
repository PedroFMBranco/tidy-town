// The saved picture: the rows, with the map they came from in the corner.
import { mapPose, sheetPose, BACK } from './shapes.js'
import { drawStill } from './draw.js'

const nf = (n) => Math.round(n).toLocaleString('en'), FONT = '"Helvetica Neue",Helvetica,Arial,sans-serif'
// The tiles are drawn on a grid of about half a metre, so an area is only good to a percent or so.
export const m2 = (a) => { const step = a >= 1000 ? 100 : a >= 100 ? 10 : 1; return nf(Math.round(a / step) * step) + ' m²' }
export const about = (town) => `Half are smaller than about ${m2(town.median)}. The largest covers about ${m2(town.largest.m2)}.`
const W = 3200, H = 4000, M = 160, INSET = 620

function write(g, text, x, y, weight, px, ink, room) {
  for (; px > 20; px -= 2) { g.font = `${weight} ${px}px ${FONT}`; if (g.measureText(text).width <= room) break }
  g.fillStyle = ink; g.fillText(text, x, y); return px
}
export function drawPoster(g, town, name, sort) {
  g.fillStyle = BACK; g.fillRect(0, 0, W, H)
  const foot = H - M - INSET, { pose, small } = sheetPose(town, sort, { x: M, y: M, w: W - 2 * M, h: foot - M - 110 }); drawStill(g, town, pose)
  const x = W - M - INSET; g.save(); g.beginPath(); g.rect(x, foot, INSET, INSET); g.clip(); g.fillStyle = '#151821'; g.fillRect(x, foot, INSET, INSET)
  drawStill(g, town, mapPose(town, x + INSET / 2, foot + INSET / 2, INSET / 1000)); g.restore()
  const room = x - M - 90
  write(g, name, M, foot + 150, 700, 190, '#f1efe8', room)
  write(g, `${nf(town.n)} mapped building${town.n === 1 ? '' : 's'}, sorted by ${sort}`, M, foot + 272, 700, 82, '#ffd98a', room)
  write(g, about(town), M, foot + 362, 400, 54, '#c9c6bd', room)
  write(g, 'One square km. Colour is footprint area, small (blue) to large (red).' + (small ? ` ${small === 1 ? 'One very long shape is' : small + ' very long shapes are'} drawn smaller.` : ''), M, foot + 434, 400, 46, '#a9a7a0', room)
  write(g, 'Buildings © OpenStreetMap contributors, Overture Maps Foundation (ODbL)', M, H - M - 58, 400, 40, '#8f8c85', room)
  write(g, 'After Armelle Caron’s sorted cities', M, H - M - 4, 400, 40, '#8f8c85', room)
}
export function poster(town, name, sort) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; drawPoster(c.getContext('2d'), town, name, sort)
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'))
}

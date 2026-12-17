// Draws the buildings. On screen this is WebGL: each shape is cut into triangles once, and the graphics card moves them, so a frame costs the same few calls for 50 buildings or 5,000.
// Saved pictures, and browsers without WebGL, use the 2D drawing at the end.
import earcut from './vendor/earcut.js'
import { BACK, between } from './shapes.js'

// who.x is the building's number. Its poses sit in a texture with three rows: from, to, and wait + colour.
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec3 v; uniform sampler2D poses; uniform vec2 size; uniform float t; uniform vec4 flight; uniform vec2 count; uniform float hot;`
const MOVE = `
  int i = int(v.z), w = int(count.x), r = i / w * 3; ivec2 c = ivec2(i % w, r);
  vec4 a = texelFetch(poses, c, 0), b = texelFetch(poses, c + ivec2(0, 1), 0), q = texelFetch(poses, c + ivec2(0, 2), 0);
  float p = clamp((t - flight.x * pow(q.x, flight.w)) / flight.y, 0., 1.), e = p < .5 ? 2. * p * p : 1. - pow(2. - 2. * p, 2.) / 2., up = sin(3.14159265 * p);
  vec4 m = mix(a, b, e); m.z *= 1. + flight.z * up;
  float co = cos(m.w) * m.z, si = sin(m.w) * m.z; vec2 at = m.xy + vec2(co * v.x - si * v.y, si * v.x + co * v.y);
  bool fly = p > 0. && p < 1.;`
const FILL = [HEAD + `
flat out vec3 ink;
void main(){${MOVE}
  bool lit = abs(hot - v.z) < .5; ink = lit ? vec3(1) : mix(q.yzw, vec3(1), .22 * up);
  // landed shapes lie at the back; the ones in the air are above them, the first to leave on top
  gl_Position = vec4(at / size * vec2(2, -2) + vec2(-1, 1), lit ? -.9 : fly ? -.8 + .7 * v.z / count.y : .5, 1);
}`, `#version 300 es
precision mediump float; flat in vec3 ink; out vec4 c; void main(){ c = vec4(ink, 1); }`]
// A dark edge around shapes in the air keeps them apart where they overlap.
const EDGE = [HEAD + `
void main(){${MOVE}
  gl_Position = fly ? vec4(at / size * vec2(2, -2) + vec2(-1, 1), -.8 + .7 * v.z / count.y - .35 / count.y, 1) : vec4(2, 2, 2, 1);
}`, `#version 300 es
precision mediump float; uniform vec3 back; out vec4 c; void main(){ c = vec4(back, 1); }`]

const WIDE = 1024
export function glDrawing(canvas, { keep = false } = {}) {
  let gl, fill, edge, buffers, texture, sizes = { fill: 0, edge: 0, n: 0 }, town = null, poses = null
  function build() {
    const program = ([vs, fs]) => {
      const p = gl.createProgram()
      for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h) }
      gl.bindAttribLocation(p, 0, 'v'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader')
      return { p, at: Object.fromEntries(['size', 't', 'flight', 'count', 'hot', 'back'].map((n) => [n, gl.getUniformLocation(p, n)])) }
    }
    fill = program(FILL); edge = program(EDGE); texture = gl.createTexture()
    buffers = [0, 1].map(() => { const vao = gl.createVertexArray(), data = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, data); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); return { vao, data } })
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0)
  }
  gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, preserveDrawingBuffer: keep }); if (!gl) return null
  try { build() } catch (e) { console.warn(e); return null }
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
  canvas.addEventListener('webglcontextrestored', () => { build(); if (town) api.load(town); if (poses) api.fly(...poses); api.restored?.() })
  const api = {
    gl, restored: null,
    /** Cuts every shape into triangles. Done once for each town. */
    load(next) {
      town = next; const tri = [], line = []
      town.items.forEach((t, i) => {
        for (const rings of t.shape) {
          const flat = rings.flat(), holes = []; let n = 0
          for (const r of rings) { if (n) holes.push(n); n += r.length / 2; for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) line.push(r[j], r[j + 1], i, r[k], r[k + 1], i) }
          for (const k of earcut(flat, holes)) tri.push(flat[k * 2], flat[k * 2 + 1], i)
        }
      })
      ;[tri, line].forEach((d, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i].data); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW) })
      sizes = { fill: tri.length / 3, edge: line.length / 3, n: town.n }
    },
    /** Sets the two ends of a flight. */
    fly(from, to, wait) {
      poses = [from, to, wait]; const h = Math.ceil(Math.max(1, town.n) / WIDE), d = new Float32Array(WIDE * h * 12)
      for (let i = 0; i < town.n; i++) { const x = i % WIDE, y = ((i / WIDE) | 0) * 3, put = (row, v) => d.set(v, ((y + row) * WIDE + x) * 4), [r, g, b] = town.items[i].rgb; put(0, from.subarray(i * 4, i * 4 + 4)); put(1, to.subarray(i * 4, i * 4 + 4)); put(2, [wait[i], r / 255, g / 255, b / 255]) }
      gl.bindTexture(gl.TEXTURE_2D, texture); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, WIDE, h * 3, 0, gl.RGBA, gl.FLOAT, d)
    },
    clear() { gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT) },
    draw(w, h, t, f, { hot = -1 } = {}) {
      gl.viewport(0, 0, canvas.width, canvas.height); api.clear()
      if (!sizes.n) return
      const moving = t > 0 && t < f.stagger + f.time
      for (const [k, s, n] of [[fill, 0, sizes.fill], [edge, 1, moving ? sizes.edge : 0]]) {
        if (!n) continue
        gl.useProgram(k.p); gl.uniform2f(k.at.size, w, h); gl.uniform1f(k.at.t, t); gl.uniform4f(k.at.flight, f.stagger, f.time, f.lift, f.curve); gl.uniform2f(k.at.count, WIDE, sizes.n); gl.uniform1f(k.at.hot, hot)
        if (s) gl.uniform3f(k.at.back, ...[1, 3, 5].map((i) => parseInt(BACK.slice(i, i + 2), 16) / 255))
        gl.bindVertexArray(buffers[s].vao); gl.drawArrays(s ? gl.LINES : gl.TRIANGLES, 0, n)
      }
    },
  }
  return api
}

/** Draws one still pose on a 2D canvas. */
export function drawStill(g, town, pose, { hot = -1 } = {}) {
  town.items.forEach((t, i) => {
    const [x, y, s, a] = pose.subarray(i * 4, i * 4 + 4), c = Math.cos(a) * s, d = Math.sin(a) * s
    g.fillStyle = i === hot ? '#fff' : `rgb(${t.rgb})`; g.beginPath()
    for (const rings of t.shape) for (const r of rings) { for (let k = 0; k < r.length; k += 2) { const u = x + c * r[k] - d * r[k + 1], v = y + d * r[k] + c * r[k + 1]; k ? g.lineTo(u, v) : g.moveTo(u, v) } g.closePath() }
    g.fill('evenodd')
  })
}
/** The same interface as glDrawing, for browsers without WebGL. */
export function flatDrawing(canvas) {
  const g = canvas.getContext('2d'); let town, ends
  const clear = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height) }
  return { restored: null, clear, load(t) { town = t }, fly(...e) { ends = e }, draw(w, h, t, f, o) { clear(); if (!town?.n) return; g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0); drawStill(g, town, between(...ends, t, f), o) } }
}

// Records scripts/video.html as an mp4: 1080 x 1350, 30 frames a second, H.264. Needs ffmpeg and Playwright.
// node scripts/record.mjs <output name> [cities]   writes previews/<name>.mp4, -sheet.png and -last.png
// STILLS=0,1,3 writes only those moments as PNGs. PLAYWRIGHT=<path to index.mjs> if it is not installed here.
import { spawn, execFileSync as run } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright'), root = new URL('..', import.meta.url).pathname, PORT = +(process.env.PORT ?? 8811), FPS = 30
const [name = 'tidy-town', cities = 'barcelona,paris,venice,tokyo'] = process.argv.slice(2), out = `${root}previews/${name}`, kinds = { html: 'text/html', js: 'text/javascript', json: 'application/json' }
await mkdir(root + 'previews', { recursive: true })
const server = createServer(async (q, r) => { const path = new URL(q.url, 'http://x').pathname; try { const body = await readFile(root + path.slice(1)); r.writeHead(200, { 'Content-Type': kinds[path.split('.').pop()] ?? 'application/octet-stream' }).end(body) } catch { r.writeHead(404).end() } }).listen(PORT, '127.0.0.1')
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1080, height: 1350 } }), errors = []
page.on('pageerror', (e) => errors.push(String(e)))
try {
  await page.goto(`http://127.0.0.1:${PORT}/scripts/video.html?cities=${cities}`); await page.waitForFunction(() => window.READY)
  const length = await page.evaluate(() => DURATION), shot = async (t) => { await page.evaluate((t) => render(t), t); return page.screenshot() }
  if (process.env.STILLS) for (const t of process.env.STILLS.split(',')) await writeFile(`${out}-${t}.png`, await shot(+t))
  else {
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', FPS, '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out + '.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((r) => ff.on('close', r))
    let last, same = 0
    for (let i = 0; i < length * FPS; i++) { const s = await shot(i / FPS); same = last?.equals(s) ? same + 1 : 0; last = s; if (!ff.stdin.write(s)) await new Promise((r) => ff.stdin.once('drain', r)) }
    ff.stdin.end(); if (await done) throw new Error('ffmpeg failed')
    await writeFile(out + '-last.png', last)
    const dir = await mkdtemp(tmpdir() + '/sheet-'), times = [0, 0.7, 1.5, 3.5, 6.5, length - 0.1]
    times.forEach((t, i) => run('ffmpeg', ['-y', '-v', 'error', '-ss', t, '-i', out + '.mp4', '-frames:v', '1', '-vf', 'scale=540:-1', `${dir}/${i}.png`]))
    run('ffmpeg', ['-y', '-v', 'error', '-i', `${dir}/%d.png`, '-vf', 'tile=3x2:padding=12:margin=12:color=0x666666', '-frames:v', '1', '-update', '1', out + '-sheet.png']); await rm(dir, { recursive: true })
    console.log(run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate,duration:format=size', '-of', 'csv=p=0', out + '.mp4']).toString().trim(), '| still for the last', (same / FPS).toFixed(1), 's')
  }
  if (errors.length) throw new Error(errors.join('\n'))
} finally { await browser.close(); server.close() }

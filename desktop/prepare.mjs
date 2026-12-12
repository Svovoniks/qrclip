import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'

const raw = await readFile('../release/QRclip.html', 'utf8')
const html = raw.replaceAll('\r\n', '\n')
const hashes = tag => [...html.matchAll(new RegExp('<' + tag + '(?: [^>]*)?>([\\s\\S]*?)</' + tag + '>', 'g'))]
  .map(match => "'sha256-" + createHash('sha256').update(match[1]).digest('base64') + "'")
  .join(' ')

// Only the bundled scripts and stylesheet may run in the desktop renderer.
const policy = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "script-src " + hashes('script'),
  "style-src " + hashes('style'),
  'worker-src blob:',
  'img-src data: blob:',
  'font-src data:',
  'media-src blob:',
].join('; ')
const meta = '<meta http-equiv="Content-Security-Policy" content="' + policy + '">'
await mkdir('app', { recursive: true })
await writeFile('app/QRclip.html', html.replace('<head>', '<head>' + meta))
await copyFile('../public/icon-512.png', 'app/icon.png')

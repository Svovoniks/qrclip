import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { sep } from 'node:path'
import { zipSync } from 'fflate'

const fromDist = name => readFile('dist/' + name, 'utf8')
const html = await fromDist('index.html')
const scriptTag = /<script type="module"[^>]+src="\.\/([^"]+)"><\/script>/
const styleTag = /<link rel="stylesheet"[^>]+href="\.\/([^"]+)"[^>]*>/
const script = await fromDist(html.match(scriptTag)[1])
const css = await fromDist(html.match(styleTag)[1])
const logo = Buffer.from(await fromDist('qrclip.svg')).toString('base64')
const licenses = [
  'jsQR 1.4.0 (https://github.com/cozmo/jsQR)',
  await readFile('node_modules/jsqr/LICENSE', 'utf8'),
  'DM Sans',
  await readFile('node_modules/@fontsource-variable/dm-sans/LICENSE', 'utf8'),
].join('\n\n')
await writeFile('dist/LICENSES.txt', licenses)

// Leave the web manifest and offline cache to the hosted build.
const standalone = html
  .replace(scriptTag, () => '<script type="module">' + script.replaceAll('</script', '<\\/script') + '</script>')
  .replace(styleTag, () => '<style>' + css + '</style>')
  .replace(/<link rel="(?:apple-touch-icon|manifest)"[^>]*>/g, '')
  .replaceAll('./qrclip.svg', 'data:image/svg+xml;base64,' + logo)
  .replace('</body>', () => '<script type="text/plain" id="licenses">' + licenses + '</script></body>')
if (standalone.includes('./assets/')) throw new Error('Unbundled asset in standalone file')
await mkdir('release', { recursive: true })
await writeFile('release/QRclip.html', standalone)

const entries = await readdir('dist', { recursive: true, withFileTypes: true })
const assets = entries.filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => (entry.parentPath + '/' + entry.name).split(sep).join('/').replace(/^dist\//, ''))
  .sort()
const worker = await readFile('src/sw.js', 'utf8')
const hash = createHash('sha256').update(worker)
const bundle = {}
for (const path of assets) {
  bundle[path] = await readFile('dist/' + path)
  hash.update(path).update(bundle[path])
}
const version = hash.digest('hex').slice(0, 16)
const config = 'const version = "' + version + '"\nconst assets = ' + JSON.stringify(assets) + '\n'
bundle['sw.js'] = Buffer.from(config + worker)
await writeFile('dist/sw.js', bundle['sw.js'])
await writeFile('release/QRclip-web.zip', zipSync(bundle, { level: 9 }))
console.log('Packaged dist/, release/QRclip.html and release/QRclip-web.zip')

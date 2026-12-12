import { readFile, writeFile } from 'node:fs/promises'
import { Resvg } from '@resvg/resvg-js'
import QRCode from 'qrcode'

const mark = await readFile('public/qrclip.svg', 'utf8')
for (const size of [180, 192, 512]) {
  const icon = new Resvg(size === 180 ? mark.replace(' rx="17"', '') : mark, {
    fitTo: { mode: 'width', value: size },
  })
  await writeFile('public/icon-' + size + '.png', icon.render().asPng())
}
const safeMark = mark
  .replace('viewBox="0 0 64 64"', 'viewBox="-7 -7 78 78"')
  .replace('width="64" height="64" rx="17"', 'x="-7" y="-7" width="78" height="78"')
const maskable = new Resvg(safeMark, {
  fitTo: { mode: 'width', value: 512 },
})
await writeFile('public/maskable.png', maskable.render().asPng())

// The idle illustration doubles as a scan target for a second device.
const { modules } = QRCode.create('Hello, QRclip!', { errorCorrectionLevel: 'H', version: 2 })
const size = modules.size
const finders = [[0, 0], [size - 7, 0], [0, size - 7]]
const shapes = []
for (const [x, y] of finders) {
  shapes.push(`<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.25" fill="none" stroke="currentColor"/>`)
  shapes.push(`<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".53"/>`)
}
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    if (finders.some(([i, j]) => x >= i && x < i + 7 && y >= j && y < j + 7)) continue
    if (!modules.get(y, x)) continue
    const start = x
    while (x < size - 1 && modules.get(y, x + 1)) x++
    shapes.push(`<rect x="${start}" y="${y}" width="${x - start + 1}" height="1.03" rx=".2"/>`)
  }
}
const code = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" color="#252449" fill="currentColor">
  ${shapes.join('\n  ')}
</svg>\n`
await writeFile('src/example.svg', code)

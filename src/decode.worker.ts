import jsQR, { type QRCode } from 'jsqr'

function textOf(code: QRCode): string {
  // jsQR leaves the text of non-UTF-8 byte segments empty. Their default encoding is Latin-1.
  return code.chunks.map(chunk => {
    if ('text' in chunk && chunk.text) return chunk.text
    if ('bytes' in chunk) return String.fromCharCode(...chunk.bytes)
    return ''
  }).join('')
}

self.onmessage = ({ data: frame }: MessageEvent<ImageData>) => {
  const code = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'attemptBoth' })
  self.postMessage(code ? textOf(code) : null)
}

import QRCode from 'qrcode'

// Feed Chromium actual YUV frames through its camera API, without opening a physical camera.
export function footage(text) {
  const width = 640
  const height = 480
  const frame = Buffer.alloc(width * height * 1.5, 128)
  frame.fill(235, 0, width * height)
  const { modules } = QRCode.create(text)
  const scale = 8
  const x = (width - modules.size * scale) / 2
  const y = (height - modules.size * scale) / 2
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (!modules.get(row, col)) continue
      for (let dy = 0; dy < scale; dy++) {
        const offset = (y + row * scale + dy) * width + x + col * scale
        frame.fill(16, offset, offset + scale)
      }
    }
  }
  const header = Buffer.from('YUV4MPEG2 W640 H480 F15:1 Ip A1:1 C420jpeg\n')
  const marker = Buffer.from('FRAME\n')
  return Buffer.concat([header, marker, frame, marker, frame, marker, frame])
}

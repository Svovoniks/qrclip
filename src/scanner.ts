import Decoder from './decode.worker?worker&inline'

export class ScanError extends Error {
  constructor(public title: string, message: string, public cameraUnavailable = false) {
    super(message)
  }
}

function ensureActive(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('Scan cancelled', 'AbortError')
}

class Reader {
  private worker = new Decoder()
  private canvas = document.createElement('canvas')
  private context = this.canvas.getContext('2d', { willReadFrequently: true, alpha: false })!

  constructor(private signal: AbortSignal) {
    signal.addEventListener('abort', () => {
      this.worker.terminate()
      this.canvas.width = this.canvas.height = 0
    }, { once: true })
  }

  async read(source: HTMLVideoElement | HTMLImageElement, limit: number, maxScale = 1) {
    ensureActive(this.signal)
    const video = source instanceof HTMLVideoElement
    const width = video ? source.videoWidth : source.naturalWidth
    const height = video ? source.videoHeight : source.naturalHeight
    // Match object-fit: cover so codes outside the visible preview cannot be read.
    const ratio = video ? source.clientWidth / source.clientHeight : width / height
    const sw = Math.min(width, height * ratio)
    const sh = Math.min(height, width / ratio)
    const scale = Math.min(limit / Math.max(sw, sh), maxScale)
    const w = Math.max(1, Math.round(sw * scale))
    const h = Math.max(1, Math.round(sh * scale))
    const pad = 12

    if (this.canvas.width !== w + pad * 2 || this.canvas.height !== h + pad * 2) {
      this.canvas.width = w + pad * 2
      this.canvas.height = h + pad * 2
    }
    this.context.fillStyle = 'white'
    this.context.fillRect(0, 0, this.canvas.width, this.canvas.height)
    this.context.drawImage(source, (width - sw) / 2, (height - sh) / 2, sw, sh, pad, pad, w, h)
    const pixels = this.context.getImageData(0, 0, this.canvas.width, this.canvas.height)
    return new Promise<string | null>((resolve, reject) => {
      const cancel = () => reject(new DOMException('Scan cancelled', 'AbortError'))
      this.signal.addEventListener('abort', cancel, { once: true })
      this.worker.onmessage = ({ data }) => {
        this.signal.removeEventListener('abort', cancel)
        resolve(data)
      }
      this.worker.onerror = () => {
        this.signal.removeEventListener('abort', cancel)
        reject(new ScanError('Scanner unavailable', 'Reload the app and try scanning again.'))
      }
      this.worker.postMessage(pixels, [pixels.data.buffer])
    })
  }
}

export async function readImage(file: File, signal: AbortSignal): Promise<string> {
  const image = new Image()
  image.src = URL.createObjectURL(file)
  try {
    try {
      await image.decode()
    } catch {
      throw new ScanError('Couldn’t open this image', 'Choose a photo or screenshot in a format your browser supports, such as PNG or JPEG.')
    }
    ensureActive(signal)
    const reader = new Reader(signal)
    const size = Math.max(image.naturalWidth, image.naturalHeight)
    const first = await reader.read(image, 1024)
    if (first !== null) return first
    if (size > 1024 || size < 300) {
      const second = await reader.read(image, 2048, 4)
      if (second !== null) return second
    }
    throw new ScanError('No QR code found', 'Try a clearer image with the entire QR code visible, including the space around its edges.')
  } finally {
    URL.revokeObjectURL(image.src)
  }
}

interface CameraOptions {
  video: HTMLVideoElement
  signal: AbortSignal
  deviceId?: string
  ready: () => void
  canSwitch: (id: string) => void
}

async function findNextCamera(track: MediaStreamTrack, options: CameraOptions) {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    const cameras = devices.filter(device => device.kind === 'videoinput' && device.deviceId)
    if (cameras.length < 2 || options.signal.aborted) return
    const activeId = track.getSettings().deviceId || options.deviceId
    const index = cameras.findIndex(camera => activeId ? camera.deviceId === activeId : camera.label === track.label)
    const next = cameras[(index + 1) % cameras.length]
    if (next) options.canSwitch(next.deviceId)
  } catch {
    // Camera enumeration is optional and may be restricted even with a live stream.
  }
}

export async function readCamera(options: CameraOptions): Promise<string> {
  const { video, signal, deviceId } = options
  if (!window.isSecureContext) {
    throw new ScanError('Camera needs HTTPS', 'Open QRclip over HTTPS or on localhost to use your camera. You can still scan an image here.', true)
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new ScanError('Camera unavailable', 'Use a browser with camera support or choose a saved image.', true)
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
      width: { ideal: 1280 },
      height: { ideal: 960 },
    },
    audio: false,
  })

  const stop = () => {
    stream.getTracks().forEach(track => track.stop())
    if (video.srcObject === stream) video.srcObject = null
  }
  if (signal.aborted) stop()
  ensureActive(signal)
  signal.addEventListener('abort', stop, { once: true })

  const [track] = stream.getVideoTracks()
  if (!track) throw new DOMException('No camera', 'NotFoundError')
  video.srcObject = stream
  await video.play()
  ensureActive(signal)
  options.ready()
  void findNextCamera(track, options)

  const reader = new Reader(signal)
  let lastTime = -1
  while (true) {
    ensureActive(signal)
    if (track.readyState === 'ended') {
      throw new ScanError('Camera disconnected', 'Reconnect your camera and try again, or choose an image.')
    }
    if (video.readyState >= 2 && video.currentTime !== lastTime && video.videoWidth) {
      lastTime = video.currentTime
      const text = await reader.read(video, 960)
      if (text !== null) return text
    }
    await new Promise(resolve => setTimeout(resolve, 95))
  }
}

export function scanError(error: unknown, source: 'camera' | 'image'): ScanError {
  if (error instanceof ScanError) return error
  if (source === 'camera' && error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return new ScanError('Camera access blocked', 'Allow camera access in your browser’s site settings, then try again. You can also choose an image.')
      case 'NotFoundError':
      case 'OverconstrainedError':
        return new ScanError('No camera found', 'Connect a camera and try again, or choose a photo or screenshot.')
      case 'NotReadableError':
      case 'AbortError':
        return new ScanError('Camera unavailable', 'Close any other apps using your camera, then try again.')
    }
  }
  return new ScanError('Couldn’t scan', 'Try again, or choose a different image.')
}

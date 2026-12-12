import { readCamera, readImage, scanError, ScanError } from './scanner'

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const card = element('card')
const heading = element('heading')
const description = element('description')
const status = element('status')
const video = element<HTMLVideoElement>('video')
const camera = element<HTMLButtonElement>('camera')
const choose = element('choose')
const file = element<HTMLInputElement>('file')
const sources = element('sources')
const cancel = element('cancel')
const dismiss = element('dismiss')
const switchCamera = element('switch-camera')
const result = element('result')
const payload = element('payload')
const copy = element<HTMLButtonElement>('copy')
const manual = element('manual')
const drop = element('drop')
const guide = element<HTMLDialogElement>('guide')
const theme = element('theme')

type Mode = 'idle' | 'waiting' | 'scanning' | 'result' | 'error'
type CameraSource = { kind: 'camera', id?: string }
type Source = CameraSource | { kind: 'image', file: File }

let current: AbortController | undefined
let cameraSource: CameraSource | undefined
let nextDevice: string | undefined
let copiedTimer: number | undefined
let resultVersion = 0

const initialTitle = heading.textContent!
const initialDescription = description.textContent!

function show(mode: Mode, title: string, detail = '') {
  card.dataset.mode = mode
  heading.textContent = title
  description.textContent = detail
  description.hidden = !detail
  sources.hidden = mode !== 'idle' && mode !== 'error'
  result.hidden = element('result-actions').hidden = mode !== 'result'
  cancel.hidden = mode !== 'waiting' && mode !== 'scanning'
  dismiss.hidden = mode !== 'result' && mode !== 'error'
  cancel.querySelector('span')!.textContent = mode === 'scanning' ? 'Stop camera' : 'Cancel'
  element('live').hidden = mode !== 'scanning'
  video.setAttribute('aria-hidden', String(mode !== 'scanning'))
  switchCamera.hidden = !nextDevice
  drop.hidden = true
  status.textContent = [title, detail].join(' ')
  if (mode === 'result' || mode === 'error') heading.focus({ preventScroll: true })
  if (mode === 'waiting' || mode === 'scanning') cancel.focus({ preventScroll: true })
}

function resetCopy() {
  clearTimeout(copiedTimer)
  copy.removeAttribute('aria-busy')
  copy.classList.remove('copied')
  copy.querySelector('use')!.setAttribute('href', '#i-copy')
  copy.querySelector('span')!.textContent = 'Copy text'
  manual.hidden = true
}

function clear() {
  current?.abort()
  current = undefined
  nextDevice = undefined
  payload.textContent = ''
  resultVersion++
  resetCopy()
  camera.hidden = false
  camera.querySelector('span')!.textContent = 'Start camera'
  choose.className = 'secondary'
}

function home() {
  clear()
  show('idle', initialTitle, initialDescription)
  if (!document.hidden) (cameraSource ? camera : choose).focus({ preventScroll: true })
  cameraSource = undefined
}

async function scan(source: Source) {
  clear()
  const operation = new AbortController()
  current = operation
  const { signal } = operation
  cameraSource = source.kind === 'camera' ? source : undefined
  try {
    let text: string
    if (source.kind === 'camera') {
      show('waiting', 'Starting camera…', 'Allow camera access if prompted.')
      text = await readCamera({
        signal,
        video,
        deviceId: source.id,
        ready: () => show('scanning', 'Scanning…', 'Hold the QR code inside the frame.'),
        canSwitch: id => {
          nextDevice = id
          switchCamera.hidden = false
        },
      })
    } else {
      show('waiting', 'Scanning image…')
      text = await readImage(source.file, signal)
    }
    if (signal.aborted) return
    if (!text.length) throw new ScanError('Empty QR code', 'This QR code contains no text to copy.')
    payload.textContent = text
    show('result', 'QR code scanned')
  } catch (reason) {
    if (signal.aborted) return
    const error = scanError(reason, source.kind)
    camera.hidden = error.cameraUnavailable
    if (error.cameraUnavailable) choose.className = 'primary'
    if (cameraSource) camera.querySelector('span')!.textContent = 'Try camera again'
    show('error', error.title, error.message)
  } finally {
    operation.abort()
    if (current === operation) current = undefined
  }
}

function selectText() {
  const range = document.createRange()
  range.selectNodeContents(payload)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

async function copyResult() {
  const version = resultVersion
  const text = payload.textContent
  if (!text || copy.hasAttribute('aria-busy')) return
  resetCopy()
  copy.setAttribute('aria-busy', 'true')
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    if (resultVersion !== version) return
    selectText()
    let success = false
    try { success = document.execCommand('copy') } catch {}
    if (!success) {
      copy.removeAttribute('aria-busy')
      manual.hidden = false
      status.textContent = manual.textContent
      return
    }
    window.getSelection()?.removeAllRanges()
  }
  if (resultVersion !== version) return
  copy.removeAttribute('aria-busy')
  copy.classList.add('copied')
  copy.querySelector('use')!.setAttribute('href', '#i-check')
  copy.querySelector('span')!.textContent = 'Copied!'
  status.textContent = 'Copied to clipboard.'
  copiedTimer = window.setTimeout(resetCopy, 2200)
}

camera.addEventListener('click', () => scan({ kind: 'camera' }))
switchCamera.addEventListener('click', () => scan({ kind: 'camera', id: nextDevice }))
cancel.addEventListener('click', home)
dismiss.addEventListener('click', home)
copy.addEventListener('click', copyResult)
element('again').addEventListener('click', () => {
  if (cameraSource) void scan(cameraSource)
  else home()
})

choose.addEventListener('click', () => file.click())
file.addEventListener('change', () => {
  const image = file.files?.[0]
  file.value = ''
  if (image) void scan({ kind: 'image', file: image })
})

function canDrop(event: DragEvent) {
  return !guide.open && !sources.hidden && event.dataTransfer?.types.includes('Files')
}
window.addEventListener('dragover', event => {
  event.preventDefault()
  if (canDrop(event)) drop.hidden = false
})
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) drop.hidden = true
})
window.addEventListener('drop', event => {
  event.preventDefault()
  drop.hidden = true
  if (!canDrop(event)) return
  const image = event.dataTransfer?.files[0]
  if (image) void scan({ kind: 'image', file: image })
})
window.addEventListener('paste', event => {
  if (guide.open || sources.hidden) return
  const image = Array.from(event.clipboardData?.files ?? []).find(item => item.type.startsWith('image/'))
  if (image) {
    event.preventDefault()
    void scan({ kind: 'image', file: image })
  }
})
if (/Mac|iPhone|iPad/.test(navigator.platform)) element('modifier').textContent = '⌘'

document.addEventListener('visibilitychange', () => {
  if (document.hidden && current && cameraSource) home()
})
window.addEventListener('pagehide', home)
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !guide.open && (current || card.dataset.mode !== 'idle')) home()
})

element('help').addEventListener('click', () => {
  if (current) home()
  guide.showModal()
})
element('close').addEventListener('click', () => guide.close())
guide.addEventListener('click', event => {
  if (event.target !== guide) return
  const bounds = guide.getBoundingClientRect()
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) guide.close()
})

const colorScheme = matchMedia('(prefers-color-scheme: dark)')
let preference = document.documentElement.dataset.theme
function updateTheme() {
  const dark = preference ? preference === 'dark' : colorScheme.matches
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  theme.querySelector('use')!.setAttribute('href', dark ? '#i-sun' : '#i-moon')
  theme.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode')
  document.querySelector('meta[name="theme-color"]')!.setAttribute('content', dark ? '#10101b' : '#f7f8fc')
}
updateTheme()
colorScheme.addEventListener('change', updateTheme)
theme.addEventListener('click', () => {
  preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem('qrclip-theme', preference) } catch {}
  updateTheme()
})

const hosted = !!document.querySelector('link[rel="manifest"]') && location.protocol !== 'file:'
element('install').hidden = !hosted || matchMedia('(display-mode: standalone)').matches
if (import.meta.env.PROD && hosted && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // The scanner still works if browser policy disallows offline storage.
  })
}

import { expect, test } from '@playwright/test'
import QRCode from 'qrcode'
import { pathToFileURL } from 'node:url'
import { preview } from 'vite'

const standalone = pathToFileURL('release/QRclip.html').href
const sample = '  Hello, мир! 🌍\nhttps://example.org/a?b=1&x=2\n<img src=x onerror=alert(1)>  '

async function qr(text, options = {}) {
  const buffer = await QRCode.toBuffer(text, { margin: 3, scale: 8, ...options })
  return { name: 'code.png', mimeType: 'image/png', buffer }
}

async function upload(page, file) {
  const picker = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose image' }).click()
  await (await picker).setFiles(file)
}

async function expectText(page, text) {
  await expect(page.getByRole('heading', { name: 'QR code scanned' })).toBeVisible()
  expect(await page.locator('#payload').textContent()).toBe(text)
  await expect(page.locator('#payload > *')).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.writes = []
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async value => { window.writes.push(value) } },
      configurable: true,
    })
  })
})

test('reads text exactly, renders it inertly, copies only on request, and forgets the result', async ({ page }) => {
  await page.goto('/')
  const file = await qr(sample)
  await upload(page, file)
  await expectText(page, sample)
  expect(await page.evaluate(() => window.writes)).toEqual([])
  await page.getByRole('button', { name: 'Copy text' }).click()
  await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible()
  expect(await page.evaluate(() => window.writes)).toEqual([sample])
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
  await page.getByRole('button', { name: 'Scan again' }).click()
  expect(await page.locator('#payload').textContent()).toBe('')
  await upload(page, file)
  await expectText(page, sample)
  await expect(page.getByRole('button', { name: 'Copy text' })).toBeVisible()
})

test('standalone file needs no requests and can scan a screenshot of its own illustration', async ({ page }) => {
  const requests = []
  page.on('request', request => requests.push(request.url()))
  await page.goto(standalone)
  await page.evaluate(() => document.fonts.ready)
  const buffer = await page.locator('.viewer').screenshot()
  await upload(page, { name: 'sample.png', mimeType: 'image/png', buffer })
  await expectText(page, 'Hello, QRclip!')
  expect(requests.filter(url => !url.startsWith('blob:') && !url.startsWith('data:'))).toEqual([standalone])
})

test('copies via selected text when clipboard access is blocked and offers a manual fallback', async ({ page }) => {
  await page.goto('/')
  const text = 'WIFI:T:WPA;S:Cafe;P:xyz123;;'
  await upload(page, await qr(text))
  await expectText(page, text)
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new DOMException('Denied', 'NotAllowedError') }
    document.execCommand = () => false
  })
  await page.locator('#copy').click()
  await expect(page.locator('#manual')).toBeVisible()
  expect(await page.evaluate(() => window.getSelection().toString())).toBe(text)
  await page.evaluate(() => {
    document.execCommand = command => {
      if (command !== 'copy') return false
      window.writes.push(window.getSelection().toString())
      return true
    }
  })
  await page.locator('#copy').click()
  await expect(page.locator('#copy')).toHaveText('Copied!')
  expect(await page.evaluate(() => window.writes)).toEqual([text])
})

test('pasting and dropping image files decode real pixels, including a light-on-dark QR', async ({ page }) => {
  await page.goto('/')
  for (const action of ['paste', 'drop']) {
    const file = await qr('Source ' + action, { color: { dark: '#ffffff', light: '#000000' } })
    await page.evaluate(({ action, bytes }) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([new Uint8Array(bytes)], 'qr.png', { type: 'image/png' }))
      const event = new Event(action, { bubbles: true, cancelable: true })
      const key = action === 'paste' ? 'clipboardData' : 'dataTransfer'
      Object.defineProperty(event, key, { value: transfer })
      document.dispatchEvent(event)
    }, { action, bytes: [...file.buffer] })
    await expectText(page, 'Source ' + action)
    await page.locator('#again').click()
  }
})

test('unreadable images and images with no code have a retry path', async ({ page }) => {
  await page.goto('/')
  await upload(page, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a PNG') })
  await expect(page.locator('#heading')).toHaveText('Couldn’t open this image')
  await upload(page, 'public/icon-512.png')
  await expect(page.locator('#heading')).toHaveText('No QR code found')
  await upload(page, await qr('OK'))
  await expectText(page, 'OK')
})

test('permission denial shows guidance and leaves the image picker usable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: async () => {
          throw new DOMException('Denied', 'NotAllowedError')
        },
      },
    })
  })
  await page.goto('/')
  await page.locator('#camera').click()
  await expect(page.locator('#heading')).toHaveText('Camera access blocked')
  await expect(page.locator('#camera')).toHaveText('Try camera again')
  await upload(page, await qr('Scanned offline'))
  await expectText(page, 'Scanned offline')
})

test('a late permission response releases its stream and cannot replace a newer result', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: () => new Promise(resolve => {
          window.allow = () => resolve({
            getTracks: () => [{ stop: () => { window.stopped = true } }],
          })
        }),
      },
    })
  })
  await page.goto('/')
  await page.locator('#camera').click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await upload(page, await qr('Chosen instead'))
  await expectText(page, 'Chosen instead')
  await page.evaluate(() => window.allow())
  await expect.poll(() => page.evaluate(() => window.stopped)).toBe(true)
  await expectText(page, 'Chosen instead')
})

test('works offline after installation and caches only application files', async ({ page }) => {
  const site = await preview({
    base: '/apps/qrclip/',
    preview: { host: '127.0.0.1', port: 0 },
    logLevel: 'silent',
  })
  try {
    await page.goto(site.resolvedUrls.local[0])
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }))
      }
    })
  } finally {
    await site.close()
  }
  // Shut down the origin because WebKit's offline emulation also intercepts service workers.
  await page.reload()
  const text = 'Offline check ✓'
  await upload(page, await qr(text))
  await expectText(page, text)
  const entries = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0])
    return (await cache.keys()).map(req => new URL(req.url).pathname.replace('/apps/qrclip/', '/'))
  })
  expect(entries).toContain('/index.html')
  expect(entries).toContain('/manifest.webmanifest')
  expect(entries.every(path => /^\/(?:assets\/index-[\w-]+\.(?:css|js)|index\.html|icon-\d+\.png|maskable\.png|qrclip\.svg|manifest\.webmanifest|LICENSES\.txt)$/.test(path))).toBe(true)
})

test('phone sizes, landscape and long results fit without horizontal scrolling', async ({ page }) => {
  const text = 'https://example.org/' + 'a'.repeat(320)
  await page.goto('/')
  for (const [width, height] of [[320, 568], [390, 844], [430, 932], [568, 320], [844, 390], [1280, 720]]) {
    await page.setViewportSize({ width, height })
    const bounds = await page.locator('#choose').boundingBox()
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.setViewportSize({ width: 320, height: 568 })
  await upload(page, await qr(text))
  await expectText(page, text)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await expect(page.locator('#copy')).toBeInViewport()
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'How to use' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
})

test('missing camera support and insecure contexts explicitly offer local image scanning', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined })
  })
  await page.goto('/')
  await page.locator('#camera').click()
  await expect(page.locator('#heading')).toHaveText('Camera unavailable')
  await expect(page.locator('#camera')).toBeHidden()
  await expect(page.locator('#choose')).toBeVisible()
  await page.locator('#dismiss').click()
  await page.evaluate(() => Object.defineProperty(window, 'isSecureContext', { value: false }))
  await page.locator('#camera').click()
  await expect(page.locator('#heading')).toHaveText('Camera needs HTTPS')
  await expect(page.locator('#camera')).toBeHidden()
  await upload(page, await qr('Image works'))
  await expectText(page, 'Image works')
})

test('tiny and high-resolution QR images preserve all characters', async ({ page }) => {
  await page.goto('/')
  const samples = [
    ['001234567890', { scale: 1 }],
    ['Line one\r\nLine two\t 🎉 漢字', { width: 2800 }],
    ['  spaces  ', { margin: 0 }],
  ]
  for (const [text, options] of samples) {
    await upload(page, await qr(text, options))
    await expectText(page, text)
    await page.locator('#dismiss').click()
  }
})

test('a rotated code arriving in a portrait video feed is recognized on mobile', async ({ page }) => {
  const text = 'Portrait video ✓'
  const code = await QRCode.toDataURL(text, { scale: 12, margin: 4 })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(source => {
    window.cameraIds = []
    const devices = {
      enumerateDevices: async () => ['rear', 'front'].map(deviceId => ({ deviceId, kind: 'videoinput' })),
      getUserMedia: async ({ video }) => {
        const deviceId = video.deviceId?.exact ?? 'rear'
        window.cameraIds.push(deviceId)
        const canvas = document.createElement('canvas')
        canvas.width = 720
        canvas.height = 1280
        const ctx = canvas.getContext('2d')
        const image = new Image()
        image.src = source
        await image.decode()
        const stream = canvas.captureStream(12)
        window.videoTrack = stream.getVideoTracks()[0]
        const track = window.videoTrack
        track.getSettings = () => ({ deviceId })
        const draw = () => {
          ctx.fillStyle = '#9b9ba0'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          if (window.presentCode) {
            ctx.save()
            ctx.translate(360, 640)
            ctx.rotate(0.27)
            ctx.drawImage(image, -210, -210, 420, 420)
            ctx.restore()
          }
          if (track.readyState === 'live') requestAnimationFrame(draw)
        }
        draw()
        return stream
      },
    }
    Object.defineProperty(navigator, 'mediaDevices', { value: devices })
  }, code)
  await page.goto('/')
  await page.locator('#camera').click()
  await expect(page.locator('#live')).toBeVisible()
  await expect(page.locator('#cancel')).toBeInViewport()
  await page.getByRole('button', { name: 'Switch camera' }).click()
  await expect(page.locator('#live')).toBeVisible()
  await page.evaluate(() => { window.presentCode = true })
  await expectText(page, text)
  expect(await page.evaluate(() => window.videoTrack.readyState)).toBe('ended')
  await page.locator('#again').click()
  await expectText(page, text)
  expect(await page.evaluate(() => window.cameraIds)).toEqual(['rear', 'front', 'front'])
})

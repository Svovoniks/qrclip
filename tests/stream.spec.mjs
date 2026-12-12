import { chromium, expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { footage } from './footage.mjs'

test('standalone app scans a virtual webcam, stops the camera, copies and rescans', async ({}, info) => {
  const text = 'Camera scan ✓ 012345'
  const path = info.outputPath('camera.y4m')
  await writeFile(path, footage(text))
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + path],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.copied = value } } })
      window.tracks = []
      const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async constraints => {
        window.constraints = constraints
        const stream = await open(constraints)
        window.tracks.push(...stream.getTracks())
        return stream
      }
    })
    await page.goto(pathToFileURL('release/QRclip.html').href)
    expect(await page.evaluate(() => window.tracks.length)).toBe(0)
    await page.getByRole('button', { name: 'Start camera' }).click()
    await expect(page.locator('#payload')).toHaveText(text)
    expect(await page.evaluate(() => window.constraints.audio)).toBe(false)
    expect(await page.evaluate(() => window.constraints.video.facingMode)).toEqual({ ideal: 'environment' })
    expect(await page.evaluate(() => window.tracks.map(track => track.readyState))).toEqual(['ended'])
    expect(await page.locator('#video').evaluate(video => video.srcObject)).toBe(null)
    await page.getByRole('button', { name: 'Copy text' }).click()
    expect(await page.evaluate(() => window.copied)).toBe(text)
    await page.getByRole('button', { name: 'Scan again' }).click()
    await expect.poll(() => page.evaluate(() => window.tracks.map(track => track.readyState))).toEqual(['ended', 'ended'])
    await expect(page.locator('#payload')).toHaveText(text)
  } finally {
    await browser.close()
  }
})

test('camera switch, stop, disconnection and hiding the app release live tracks', async ({ page }) => {
  await page.addInitScript(() => {
    window.tracks = []
    window.requests = []
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        enumerateDevices: async () => ['rear', 'front'].map(deviceId => ({ deviceId, kind: 'videoinput' })),
        getUserMedia: async ({ video }) => {
          const deviceId = video.deviceId?.exact ?? 'rear'
          window.requests.push(deviceId)
          const canvas = document.createElement('canvas')
          canvas.width = 640
          canvas.height = 480
          const ctx = canvas.getContext('2d')
          const stream = canvas.captureStream(10)
          const [track] = stream.getTracks()
          track.getSettings = () => ({ deviceId })
          window.tracks.push(track)
          const paint = () => {
            ctx.fillStyle = '#777'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            if (track.readyState === 'live') requestAnimationFrame(paint)
          }
          paint()
          return stream
        },
      },
    })
  })
  await page.goto('/')
  const states = () => page.evaluate(() => window.tracks.map(track => track.readyState))
  await page.locator('#camera').click()
  await page.getByRole('button', { name: 'Switch camera' }).click()
  await expect(page.locator('#live')).toBeVisible()
  expect(await states()).toEqual(['ended', 'live'])
  expect(await page.evaluate(() => window.requests)).toEqual(['rear', 'front'])
  await page.getByRole('button', { name: 'Stop camera' }).click()
  expect(await states()).toEqual(['ended', 'ended'])
  await page.locator('#camera').click()
  await expect(page.locator('#live')).toBeVisible()
  await page.evaluate(() => window.tracks[2].stop())
  await expect(page.locator('#heading')).toHaveText('Camera disconnected')
  await page.locator('#camera').click()
  await expect(page.locator('#live')).toBeVisible()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.locator('#camera')).toBeVisible()
  expect(await states()).toEqual(['ended', 'ended', 'ended', 'ended'])
})

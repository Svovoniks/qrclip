import { _electron as electron } from 'playwright'
import { expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { footage } from './footage.mjs'

// The clipboard belongs to the disposable GitHub runner.
if (process.env.GITHUB_ACTIONS !== 'true') throw new Error('Run this check only in GitHub Actions.')
const text = 'QRclip desktop check ✓'
const recording = resolve('desktop/out/fixture.y4m')
await writeFile(recording, footage(text))
const application = await electron.launch({
  executablePath: resolve('desktop/out/linux-unpacked/qrclip'),
  args: ['--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + recording],
})
try {
  const page = await application.firstWindow()
  page.on('console', message => console.log(message.text().slice(0, 250)))
  await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page.locator('#heading')).toHaveText('QR code scanned', { timeout: 15000 })
  await expect(page.locator('#payload')).toHaveText(text)
  await page.getByRole('button', { name: 'Copy text' }).click()
  await expect(page.locator('#copy')).toHaveText('Copied!')
  expect(await application.evaluate(({ clipboard }) => clipboard.readText())).toBe(text)
} finally {
  await application.close()
}

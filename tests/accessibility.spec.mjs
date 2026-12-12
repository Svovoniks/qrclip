import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import QRCode from 'qrcode'

async function verify(page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.map(item => ({
    rule: item.id,
    elements: item.nodes.map(node => [node.target, node.failureSummary]),
  }))).toEqual([])
}

test('light and dark scanner, help and result have no automated WCAG A or AA violations', async ({ page, browserName }) => {
  await page.goto('/')
  await verify(page)
  await page.locator('#theme').click()
  await page.mouse.move(0, 0)
  await verify(page)
  await page.locator('#help').click()
  await verify(page)
  await page.keyboard.press('Escape')
  await page.locator('#file').setInputFiles({
    name: 'qr.png',
    mimeType: 'image/png',
    buffer: await QRCode.toBuffer('Information for everyone'),
  })
  await expect(page.locator('#payload')).toBeVisible()
  await verify(page)
  // macOS WebKit uses Option-Tab to include buttons in keyboard navigation.
  const next = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
  await page.keyboard.press(next)
  await expect(page.locator('#payload')).toBeFocused()
  await page.keyboard.press(next)
  await expect(page.locator('#copy')).toBeFocused()
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } })
  })
  await page.keyboard.press('Enter')
  await expect(page.locator('#copy')).toHaveText('Copied!')
  await expect(page.locator('#copy')).toBeFocused()
  await page.getByRole('button', { name: 'Back to scanner' }).click()
  await expect(page.locator('#choose')).toBeFocused()
  expect(await page.locator('#payload').textContent()).toBe('')
})

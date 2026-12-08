import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { chromium, expect } from '@playwright/test'

const browser = await chromium.launch({ channel: process.env.ANUVADA_BROWSER_CHANNEL || 'chrome' })
const output = new URL('../docs/screenshots/', import.meta.url)
const screenshot = name => fileURLToPath(new URL(name, output))
await mkdir(output, { recursive: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, colorScheme: 'light', reducedMotion: 'reduce' })
page.setDefaultTimeout(105000)
const base = process.env.ANUVADA_BASE_URL || 'http://localhost:5173'
const health = await (await fetch(base + '/api/health')).json()
const verifyLiveAI = process.env.ANUVADA_VERIFY_BROWSER_AI === 'true'
if (verifyLiveAI) expect(health.generationReady ?? health.generationConfigured).toBe(true)
page.on('pageerror', error => { throw error })
await page.goto(base)
await page.getByRole('link', { name: 'Bhagavad Gita' }).waitFor()
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: screenshot('home.png'), fullPage: true })
await page.getByRole('textbox', { name: 'Your question' }).fill('Explain Bhagavad Gita 2:47')
await page.getByRole('button', { name: 'Explore this question' }).click()
await page.getByRole('button', { name: 'Submit question' }).click()
await page.getByText('Thy business is with the action only', { exact: false }).first().waitFor()
if (verifyLiveAI) await expect(page.getByRole('heading', { name: 'Interpretation', exact: true })).toBeVisible()
await page.getByRole('button', { name: 'Source notes', exact: true }).click()
await page.getByRole('complementary', { name: 'Source notes' }).locator('details[open]').waitFor()
await page.screenshot({ path: screenshot('reading-room.png') })

await page.goto(base + '/library')
await page.getByRole('heading', { name: 'Bhagavad Gita' }).waitFor()
await page.screenshot({ path: screenshot('library.png') })

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'light', reducedMotion: 'reduce' })
await mobile.goto(base)
await mobile.getByRole('link', { name: 'Start exploring' }).waitFor()
await mobile.screenshot({ path: screenshot('mobile.png'), fullPage: true })
await mobile.getByRole('link', { name: 'Start exploring' }).click()
await mobile.getByRole('button', { name: 'Open conversations' }).click()
await mobile.getByRole('dialog', { name: 'Conversations' }).waitFor()
await mobile.getByRole('button', { name: 'Close conversations' }).click()
await mobile.getByRole('button', { name: 'Sources', exact: true }).click()
await mobile.getByRole('dialog', { name: 'References' }).waitFor()
await mobile.getByRole('button', { name: 'Close references' }).click()
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
if (overflow) throw new Error('Mobile reading room has horizontal overflow.')

const reader = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
reader.setDefaultTimeout(105000)
const email = 'browser-' + randomUUID() + '@example.test'
const password = 'Browser test passphrase'
try {
  await reader.goto(base + '/signup')
  await reader.getByLabel('Name', { exact: true }).fill('Browser Reader')
  await reader.getByLabel('Email', { exact: true }).fill(email)
  await reader.getByLabel('Password', { exact: true }).fill(password)
  await reader.getByRole('button', { name: 'Create account' }).click()
  await expect(reader.getByRole('heading', { name: 'What’s on your mind?' })).toBeVisible()
  await reader.getByRole('textbox', { name: 'Ask a philosophical question' }).fill('Explain Bhagavad Gita 2:47')
  await reader.getByRole('button', { name: 'Submit question' }).click()
  await expect(reader).toHaveURL(/\/explore\/[0-9a-f]{24}$/, { timeout: 105000 })
  const bookmark = reader.getByRole('main').getByRole('button', { name: 'Bookmark passage' }).first()
  await bookmark.waitFor()
  await bookmark.click()
  await expect(reader.getByRole('status').filter({ hasText: 'Saved to your collection' })).toBeVisible()
  if (verifyLiveAI) {
    await reader.getByRole('button', { name: 'Save explanation' }).click()
    await expect(reader.getByRole('button', { name: 'Remove bookmark' }).last()).toBeVisible()
  }
  await reader.getByRole('button', { name: 'Manage conversation Explain Bhagavad Gita 2:47' }).click()
  await reader.getByLabel('Conversation title').fill('Practice without attachment')
  await reader.getByRole('button', { name: 'Save title' }).click()
  await expect(reader.getByRole('link', { name: 'Practice without attachment' })).toBeVisible()
  await reader.getByRole('link', { name: 'Saved wisdom' }).click()
  await expect(reader.getByRole('heading', { name: 'Verse 47' })).toBeVisible()
  if (verifyLiveAI) await expect(reader.getByRole('heading', { name: 'Explain Bhagavad Gita 2:47' })).toBeVisible()
  await reader.getByRole('link', { name: 'Browser', exact: true }).click()
  await reader.getByLabel('Appearance').selectOption('dark')
  await reader.getByRole('button', { name: 'Save preferences' }).click()
  await expect(reader.locator('html')).toHaveAttribute('data-theme', 'dark')
  await reader.getByRole('button', { name: 'Delete account…' }).click()
  await reader.getByLabel('Confirm your password').fill(password)
  await reader.getByRole('button', { name: 'Confirm deletion' }).click()
  await expect(reader.getByRole('heading', { name: 'Wisdom, beyond words.' })).toBeVisible()
} finally {
  const request = reader.context().request
  const headers = { 'X-Anuvada-Request': '1', Origin: new URL(base).origin }
  const me = await request.get(base + '/api/auth/me', { headers })
  if ((await me.json()).user?.email === email) await request.delete(base + '/api/auth/account', { headers, data: { password } })
  await browser.close()
}
console.log('Desktop and mobile browser checks passed; screenshots saved.')

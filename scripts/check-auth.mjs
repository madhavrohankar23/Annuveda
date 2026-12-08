import { randomUUID } from 'node:crypto'
import { chromium, expect } from '@playwright/test'

const origin = new URL(process.env.ANUVADA_BASE_URL || 'http://localhost:5173').origin
const email = 'auth-browser-' + randomUUID() + '@example.test'
const password = 'Anuvada test passphrase '
const browser = await chromium.launch({ channel: process.env.ANUVADA_BROWSER_CHANNEL || 'chrome' })
const page = await browser.newPage({ reducedMotion: 'reduce' })
const form = page.getByRole('main')
const emailInput = form.getByLabel('Email', { exact: true })
const passwordInput = form.getByLabel('Password', { exact: true })
const register = form.getByRole('button', { name: 'Create account' })
const login = form.getByRole('button', { name: 'Sign in', exact: true })
const headers = { 'X-Anuvada-Request': '1', Origin: origin }
let created = false

async function openSignIn() {
  await page.goto(origin + '/settings')
  await expect(form.getByRole('heading', { name: 'Sign in.' })).toBeVisible()
}

try {
  await openSignIn()
  await form.getByRole('link', { name: 'Create an account' }).click()
  await form.getByLabel('Name', { exact: true }).fill('Auth Browser Reader')
  await emailInput.fill(email)
  await passwordInput.fill('short')
  await register.click()
  await expect(form.getByRole('alert')).toHaveText('Use at least 10 characters for your password.')
  await expect(passwordInput).toBeFocused()
  await form.getByRole('button', { name: 'Show password' }).click()
  await expect(passwordInput).toHaveAttribute('type', 'text')
  await form.getByRole('button', { name: 'Hide password' }).click()
  await expect(passwordInput).toHaveAttribute('type', 'password')
  // A password manager can fill the DOM before React receives any input event.
  await passwordInput.evaluate((input, value) => { input.value = value }, password)
  const signUp = page.waitForResponse(response => response.url().endsWith('/api/auth/register') && response.request().method() === 'POST')
  await register.click()
  created = (await signUp).status() === 201
  expect(created).toBe(true)
  await expect(form.getByRole('heading', { name: 'Profile & settings' })).toBeVisible({ timeout: 15000 })
  await page.reload()
  await expect(form.getByLabel('Email address')).toHaveValue(email)
  await form.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(origin + '/')
  await openSignIn()
  await form.getByRole('link', { name: 'Create an account' }).click()
  await form.getByLabel('Name', { exact: true }).fill('Auth Browser Reader')
  await emailInput.fill(email.toUpperCase())
  await passwordInput.fill(password)
  await register.click()
  await expect(form.getByRole('alert')).toHaveText('An account already uses this email address. Sign in to continue.')

  await form.getByRole('link', { name: 'Sign in', exact: true }).click()
  await emailInput.evaluate((input, value) => { input.value = value }, email.toUpperCase())
  await passwordInput.evaluate(input => { input.value = 'incorrect test password' })
  await login.click()
  await expect(form.getByRole('alert')).toHaveText('Check your email and password and try again.')
  await passwordInput.evaluate((input, value) => { input.value = value }, password)
  await login.click()
  await expect(form.getByRole('heading', { name: 'Profile & settings' })).toBeVisible({ timeout: 15000 })
  await expect(form.getByLabel('Email address')).toHaveValue(email)
  console.log('Account creation, saved session, sign-out, duplicate email, autofilled credentials, and sign-in passed at ' + origin)
} finally {
  try {
    if (created) {
      const request = page.context().request
      const status = await request.get(origin + '/api/auth/me')
      if ((await status.json()).user?.email !== email) {
        const signIn = await request.post(origin + '/api/auth/login', { headers, data: { email, password } })
        expect((await signIn.json()).user?.email).toBe(email)
      }
      const cleanup = await request.delete(origin + '/api/auth/account', { headers, data: { password } })
      expect(cleanup.status()).toBe(204)
    }
  } finally { await browser.close() }
}

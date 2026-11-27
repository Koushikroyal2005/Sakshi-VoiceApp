import { test, expect } from '@playwright/test'
import type { Session } from '../../src/employment/transport'
import type { EmploymentState } from '../../shared/employment/model'
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sakshi-v4-lang', 'en-IN')
    localStorage.setItem('sakshi-started', 'yes')
  })
  await page.goto('/')
})

test('selected private note shares only after review, remains private and cannot share twice', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const suffix = crypto.randomUUID().slice(0, 8)
  const register = async (name: string) => {
    const response = await page.request.post('/api/employment/register', {
      data: {
        name,
        username: name.replaceAll(' ', '') + suffix,
        password: 'browser-test-password-123',
      },
    })
    expect(response.ok()).toBe(true)
    return (await response.json()) as Session
  }
  const worker = await register('Lakshmi'),
    employer = await register('Sharma ji')
  const command = async (s: Session, type: string, data: Record<string, unknown>) => {
    const response = await page.request.post('/api/employment/command', {
      headers: { Authorization: 'Bearer ' + s.token },
      data: { id: crypto.randomUUID(), type, data },
    })
    expect(response.ok()).toBe(true)
    return (await response.json()) as EmploymentState
  }
  const code = crypto.randomUUID().replaceAll('-', '')
  await command(worker, 'invite.create', { role: 'worker', label: 'Cleaning', code })
  const connected = await command(employer, 'invite.accept', { code })
  await page.evaluate(() => {
    localStorage.setItem('sakshi-home', 'personal')
    localStorage.setItem('sakshi-scope', 'personal')
  })
  await page.reload()
  await page
    .getByRole('textbox', { name: 'Type a record or question', exact: true })
    .fill('Sharma ji cleaning work 500 today')
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.getByRole('navigation').getByRole('button', { name: 'Ledger', exact: true }).click()
  await page.getByRole('button', { name: /Sharma ji.*500/ }).click()
  await page.evaluate((s) => sessionStorage.setItem('sakshi-v4-session', JSON.stringify(s)), worker)
  await page.getByRole('button', { name: 'Share with a connected person', exact: true }).click()
  const panel = page.getByRole('region', { name: 'Share selected private record' })
  await expect(panel.getByRole('button', { name: 'Review sharing', exact: true })).toBeDisabled()
  await panel.getByRole('combobox').selectOption(connected.relationships[0].id)
  await panel.getByRole('button', { name: 'Review sharing', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.screenshot({ path: 'test-results/private-share-review.png', fullPage: true })
  const before = await page.request.get('/api/employment/state', {
    headers: { Authorization: 'Bearer ' + worker.token },
  })
  expect((await before.json()).claims).toHaveLength(0)
  await panel.getByRole('button', { name: 'Confirm sharing', exact: true }).dblclick()
  await expect(panel.getByText('Delivered to shared records', { exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Confirm sharing', exact: true })).toHaveCount(0)
  const after = await page.request.get('/api/employment/state', {
    headers: { Authorization: 'Bearer ' + worker.token },
  })
  const state = (await after.json()) as EmploymentState
  expect(state.claims).toHaveLength(1)
  expect(state.claims[0].amount).toBe(50000)
  expect(state.claims[0].status).toBe('pending')
  expect(state.claims[0].reference).toMatch(/^Private note: /)
  await panel.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Account menu', exact: true }).click()
  await page
    .getByRole('button', { name: 'Personal notebook · on this device', exact: true })
    .click()
  await page.getByRole('navigation').getByRole('button', { name: 'Ledger', exact: true }).click()
  await expect(page.getByText('1 records', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Sharma ji.*500/ }).click()
  await page.getByRole('button', { name: 'Share with a connected person', exact: true }).click()
  await expect(
    page
      .getByRole('region', { name: 'Share selected private record' })
      .getByText('Delivered to shared records', { exact: true }),
  ).toBeVisible()
})

test('two real accounts: unknown response replays once, acknowledgement and partial payment agree', async ({
  page,
  context,
  browser,
}) => {
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 12)
  const register = async (name: string, username: string): Promise<Session> => {
    const response = await page.request.post('/api/employment/register', {
      data: { name, username, password: 'browser-test-password-123' },
    })
    expect(response.ok()).toBe(true)
    return response.json()
  }
  const worker = await register('Lakshmi', 'worker_' + suffix),
    employer = await register('Sharma ji', 'employer_' + suffix)
  const command = async (
    session: Session,
    type: string,
    data: Record<string, unknown>,
  ): Promise<EmploymentState> => {
    const response = await page.request.post('/api/employment/command', {
      headers: { Authorization: 'Bearer ' + session.token },
      data: { id: crypto.randomUUID(), type, data },
    })
    expect(response.ok()).toBe(true)
    return response.json()
  }
  const code = crypto.randomUUID().replaceAll('-', '')
  await command(worker, 'invite.create', { role: 'worker', label: 'Cleaning', code })
  await command(employer, 'invite.accept', { code })
  await page.evaluate(
    (session) => sessionStorage.setItem('sakshi-v4-session', JSON.stringify(session)),
    worker,
  )
  await page.reload()
  await expect(page.getByText('Shared account', { exact: true }).first()).toBeVisible()
  // The server commits, but the response is lost. Keep delivery offline until we inspect the outbox.
  await page.route(
    '**/api/employment/command',
    async (route) => {
      const response = await route.fetch()
      expect(response.ok()).toBe(true)
      await context.setOffline(true)
      await route.abort('failed')
    },
    { times: 1 },
  )
  await typeRequest(page, 'Sharma ji work 500')
  await page.getByRole('button', { name: 'Save this record' }).click()
  await expect(page.getByText('1 records waiting for delivery', { exact: true })).toBeVisible()
  await expect(
    page.locator('.v4-voice').getByText('Saved on this device.', { exact: false }),
  ).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('1 records waiting for delivery', { exact: true })).toHaveCount(0)
  await expect(
    page.locator('.v4-voice').getByText('Local delivery queue cleared.', { exact: false }),
  ).toBeVisible()
  let state: EmploymentState = await (
    await page.request.get('/api/employment/state', {
      headers: { Authorization: 'Bearer ' + worker.token },
    })
  ).json()
  expect(state.claims).toHaveLength(1)
  const employerContext = await browser.newContext()
  const employerPage = await employerContext.newPage()
  try {
    await employerPage.addInitScript((session) => {
      sessionStorage.setItem('sakshi-v4-session', JSON.stringify(session))
      localStorage.setItem('sakshi-v4-lang', 'en-IN')
    }, employer)
    await employerPage.goto('http://127.0.0.1:5183/')
    await employerPage.getByRole('button', { name: 'Account menu' }).click()
    await employerPage.getByRole('button', { name: /Requests to review/ }).click()
    await employerPage
      .getByRole('button', { name: 'Agree to work record · ₹500', exact: true })
      .click()
    await expect(
      employerPage.getByRole('button', { name: 'Agree to work record · ₹500', exact: true }),
    ).toHaveCount(0)
    await typeRequest(page, 'Sharma ji paid me 200')
    await page.getByRole('button', { name: 'Save this record' }).click()
    await employerPage.getByRole('button', { name: 'Refresh', exact: true }).click()
    await employerPage.getByRole('button', { name: 'Confirm I paid ₹200', exact: true }).click()
    await expect(
      employerPage.getByRole('button', { name: 'Confirm I paid ₹200', exact: true }),
    ).toHaveCount(0)
    state = await (
      await page.request.get('/api/employment/state', {
        headers: { Authorization: 'Bearer ' + worker.token },
      })
    ).json()
    expect(state.claims).toHaveLength(2)
    expect(state.claims.every((c) => c.status === 'acknowledged')).toBe(true)
    const balance = state.claims.reduce(
      (sum, c) => sum + (c.kind === 'work' ? c.amount : -c.amount),
      0,
    )
    expect(balance).toBe(30000)
  } finally {
    await employerContext.close()
  }
})
async function typeRequest(page: import('@playwright/test').Page, text: string) {
  const input = page.getByRole('textbox', { name: 'Type a record or question' })
  if (!(await input.isVisible())) await page.getByRole('button', { name: 'Type instead' }).click()
  await input.fill(text)
  await page.getByRole('button', { name: 'Submit text command' }).click()
}
test('mobile review, correction, save and counterparty acknowledgement', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('heading', { name: 'Speak to Sakshi' })).toBeVisible()
  const micBox = await page
    .getByRole('button', { name: 'Start recording', exact: true })
    .boundingBox()
  expect(micBox && micBox.y + micBox.height < 760).toBeTruthy()
  await page.screenshot({ path: 'test-results/mobile-home.png' })
  await typeRequest(page, 'Sharma ji cleaning work 500')
  await expect(page.getByRole('heading', { name: 'Completed work', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Change details', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save this record' })).toBeDisabled()
  await page.getByRole('spinbutton', { name: 'Amount in rupees' }).fill('600')
  await page.getByRole('button', { name: 'Review changes', exact: true }).click()
  await expect(page.locator('.v6-amount')).toHaveText('₹600')
  await page.locator('.v4-voice-result').screenshot({ path: 'test-results/mobile-review.png' })
  await page.getByRole('button', { name: 'Save this record' }).dblclick()
  await expect(page.getByText('Practice record saved.', { exact: false })).toBeVisible()
  await page.getByRole('combobox', { name: 'Practice persona' }).selectOption('sharma')
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('button', { name: /Requests to review/ }).click()
  await expect(
    page.getByRole('button', { name: 'Agree to work record · ₹600', exact: true }),
  ).toHaveCount(1)
  await page.getByRole('button', { name: 'Agree to work record · ₹600', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Agree to work record · ₹600', exact: true }),
  ).toHaveCount(0)
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Records', exact: true })
    .click()
  await expect(page.getByText('Agreed by both', { exact: true }).first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
test('ambiguous date asks, offline voice is explicit, and personal entry preserves language', async ({
  page,
  context,
}) => {
  await typeRequest(page, 'Sharma ji kal work 500')
  await expect(page.getByText('Which date?', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Yesterday', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Completed work', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel', exact: true }).last().click()
  await context.setOffline(true)
  await expect(
    page.getByText('You are offline. Type a record below.', { exact: false }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start recording', exact: true })).toBeDisabled()
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Start personal notebook', exact: true }).click()
  await expect(
    page.getByRole('textbox', { name: 'Type a record or question', exact: true }),
  ).toBeVisible()
})

test('fresh user chooses a language and private records; preference survives reload', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  try {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Speak your work and payments.' })).toBeVisible()
    await page.getByRole('combobox').selectOption('hi-IN')
    await page.getByRole('button', { name: 'मेरे रिकॉर्ड शुरू करें', exact: true }).click()
    await expect(page.locator('[lang="hi-IN"]')).toBeVisible()
    await page.reload()
    await expect(page.locator('[lang="hi-IN"]')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Speak your work and payments.' })).toHaveCount(
      0,
    )
    await expect(page.locator('.v4-shell')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('contextual speech text corrections require new review and balance is explainable', async ({
  page,
}) => {
  await typeRequest(page, 'Sharma ji work 500')
  await typeRequest(page, 'no, six hundred')
  await expect(page.locator('.v6-amount')).toHaveText('₹600')
  await typeRequest(page, 'it was yesterday')
  await expect(page.locator('.v6-amount')).toHaveText('₹600')
  await typeRequest(page, 'that was money received')
  await expect(page.getByRole('heading', { name: 'Payment received', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel', exact: true }).last().click()
  await page.getByText('Explain this balance', { exact: true }).click()
  await expect(page.getByText('Earnings minus payments', { exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/balance-explanation.png', fullPage: true })
})

test('production shell and chosen personal home reopen without a network connection', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  try {
    await page.goto('http://127.0.0.1:5184')
    await page.getByRole('button', { name: 'Start my records', exact: true }).click()
    await expect(
      page.getByRole('textbox', { name: 'Type a record or question', exact: true }),
    ).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('sakshi-home'))).toBe('personal')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload()
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    expect(await page.evaluate(() => localStorage.getItem('sakshi-home'))).toBe('personal')
    await context.setOffline(true)
    await page.reload()
    await expect(
      page.getByRole('textbox', { name: 'Type a record or question', exact: true }),
    ).toBeVisible()
    await expect(page.locator('.v4-shell')).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('sakshi-home'))).toBe('personal')
    await page.screenshot({ path: 'test-results/offline-personal.png', fullPage: true })
  } finally {
    await context.close()
  }
})

test('Hindi people and invitation entry preserve meaning on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'हिन्दी', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'लोग', exact: true })
    .click()
  await page.getByRole('button', { name: 'जुड़ें', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'मेरी भूमिका', exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'काम का विवरण', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/hindi-invitation.png', fullPage: true })
})

test('offline invitation acceptance stays queued until the server confirms it', async ({
  page,
  context,
}) => {
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 12)
  const register = async (name: string, username: string): Promise<Session> => {
    const response = await page.request.post('/api/employment/register', {
      data: { name, username, password: 'browser-test-password-123' },
    })
    expect(response.ok()).toBe(true)
    return response.json()
  }
  const worker = await register('New Worker', 'newworker_' + suffix)
  const employer = await register('New Employer', 'newemployer_' + suffix)
  const code = crypto.randomUUID().replaceAll('-', '')
  const created = await page.request.post('/api/employment/command', {
    headers: { Authorization: 'Bearer ' + employer.token },
    data: {
      id: crypto.randomUUID(),
      type: 'invite.create',
      data: { role: 'employer', label: 'Painting', code },
    },
  })
  expect(created.ok()).toBe(true)
  await page.evaluate(
    (session) => sessionStorage.setItem('sakshi-v4-session', JSON.stringify(session)),
    worker,
  )
  await page.reload()
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'People', exact: true })
    .click()
  await page.getByRole('textbox', { name: 'Invitation code', exact: true }).fill(code)
  await page.getByRole('button', { name: 'Review invitation', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Accept connection', exact: true })).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Accept connection', exact: true }).click()
  await expect(page.locator('.v6-receipt')).toContainText('Waiting to confirm delivery')
  await expect(page.getByText('Relationship connected.', { exact: true })).toHaveCount(0)
  await expect(page.getByText('1 records waiting for delivery', { exact: true })).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('1 records waiting for delivery', { exact: true })).toHaveCount(0)
  await expect(page.locator('.v4-relation').filter({ hasText: 'New Employer' })).toBeVisible()
  await expect(page.getByText('Waiting to confirm delivery.', { exact: false })).toHaveCount(0)
})

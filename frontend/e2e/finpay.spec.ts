import { test, expect, Browser } from '@playwright/test';
import path from 'node:path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), '../docs/screenshots');

async function registerUser(
  browser: Browser,
  opts: { fullName: string; email: string; finpayHandle: string; password: string }
) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/auth?mode=register');
  await page.fill('#reg-name', opts.fullName);
  await page.fill('#reg-finpay-id', opts.finpayHandle);
  await expect(page.getByText(`${opts.finpayHandle}@finpay is available`)).toBeVisible({
    timeout: 10_000,
  });
  await page.fill('#reg-email', opts.email);
  await page.fill('#reg-password', opts.password);
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  await expect(page.getByText(`${opts.finpayHandle}@finpay`).first()).toBeVisible();
  return { context, page };
}

test.describe('FinPay v1.2.0 Real-Time & Consumer Experience E2E', () => {
  test('landing and auth pages at desktop, tablet, and mobile viewports', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Money made simple\./i })).toBeVisible();
    await expect(page.getByText(/Kafka|PostgreSQL|Redis|Engineering Console/i)).toHaveCount(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-landing-1440.png') });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-landing-390.png') });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/auth');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-auth-1280.png') });
  });

  test('real-time two-user payment delivery, multi-tab sync, offline reconnect, latency, and multi-viewport audit', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const ts = Date.now().toString().slice(-6);
    const aliceHandle = `alice${ts}`;
    const bobHandle = `bob${ts}`;

    const alice = await registerUser(browser, {
      fullName: 'Alice Sharma',
      email: `alice.${ts}@example.com`,
      finpayHandle: aliceHandle,
      password: 'Password123!',
    });

    const bob = await registerUser(browser, {
      fullName: 'Bob Verma',
      email: `bob.${ts}@example.com`,
      finpayHandle: bobHandle,
      password: 'Password123!',
    });

    // Fund Alice with ₹2,000.00
    await alice.page.goto('/funding');
    await alice.page.fill('#deposit-amount', '2000');
    await alice.page.getByRole('button', { name: /Confirm Simulated Deposit/i }).click();
    await expect(alice.page.getByText(/3\.\s*SUCCESS/i)).toBeVisible({ timeout: 15_000 });

    // Alice opens Bob's conversation
    await alice.page.goto('/people');
    await alice.page.getByLabel('Search by FinPay ID').fill(`${bobHandle}@finpay`);
    await alice.page.getByRole('button', { name: /Find Person/i }).click();
    await expect(alice.page.getByText('Bob Verma')).toBeVisible({ timeout: 10_000 });
    await alice.page.getByRole('button', { name: /^Open$/i }).click();
    await expect(alice.page).toHaveURL(/\/people\/.+/, { timeout: 10_000 });

    // Bob opens Tab 1 (Dashboard) AND Tab 2 (Alice's conversation)
    const bobDashTab = bob.page;
    await bobDashTab.goto('/dashboard');
    await expect(bobDashTab.getByTestId('wallet-balance')).toContainText('0.00');

    const bobConvTab = await bob.context.newPage();
    await bobConvTab.goto('/people');
    await bobConvTab.getByLabel('Search by FinPay ID').fill(`${aliceHandle}@finpay`);
    await bobConvTab.getByRole('button', { name: /Find Person/i }).click();
    await bobConvTab.getByRole('button', { name: /^Open$/i }).click();
    await expect(bobConvTab).toHaveURL(/\/people\/.+/, { timeout: 10_000 });
    // Give STOMP WebSocket a moment to connect
    await bobConvTab.waitForTimeout(800);

    // 1. Alice sends ₹500.00 to Bob and we measure real-time delivery latency (NO refresh!)
    const latencies: number[] = [];
    const sendAndMeasure = async (amount: string, note: string, expectedBobTotal: string) => {
      await alice.page.getByRole('button', { name: /Pay Bob Verma/i }).click();
      await alice.page.fill('#pay-amount', amount);
      await alice.page.fill('#pay-note', note);
      await alice.page.getByRole('button', { name: /Review Payment/i }).click();
      if (note === 'Rent share') {
        await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-confirm-1440.png') });
      }
      const start = Date.now();
      await alice.page.getByRole('button', { name: /Confirm & Pay/i }).click();
      await expect(alice.page.getByText(/Payment Sent/i)).toBeVisible({ timeout: 15_000 });
      if (note === 'Rent share') {
        await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-receipt-1440.png') });
      }
      await alice.page.getByRole('button', { name: /^Done$/i }).click();

      // Bob's conversation & dashboard MUST update automatically without reload
      await expect(bobConvTab.getByText(note)).toBeVisible({ timeout: 15_000 });
      latencies.push(Date.now() - start);
      await expect(bobDashTab.getByTestId('wallet-balance')).toContainText(expectedBobTotal, {
        timeout: 15_000,
      });
    };

    await sendAndMeasure('500', 'Rent share', '500.00');
    // Verify single toast on Bob's conversation tab
    await expect(bobConvTab.getByRole('status').filter({ hasText: /Received/i })).toHaveCount(1);

    // Repeat 4 more transfers for p50/p95 latency measurement
    await sendAndMeasure('10', 'Ping 1', '510.00');
    await sendAndMeasure('10', 'Ping 2', '520.00');
    await sendAndMeasure('10', 'Ping 3', '530.00');
    await sendAndMeasure('10', 'Ping 4', '540.00');

    const sorted = [...latencies].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)];
    const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
    console.log(`REALTIME_LATENCY_MS samples=${JSON.stringify(sorted)} p50=${p50} p95=${p95}`);

    // 2. Bob sends ₹40.00 back -> Alice's conversation updates automatically without reload
    await bobConvTab.getByRole('button', { name: /Pay Alice Sharma/i }).click();
    await bobConvTab.fill('#pay-amount', '40');
    await bobConvTab.fill('#pay-note', 'Snacks');
    await bobConvTab.getByRole('button', { name: /Review Payment/i }).click();
    await bobConvTab.getByRole('button', { name: /Confirm & Pay/i }).click();
    await expect(bobConvTab.getByText(/Payment Sent/i)).toBeVisible({ timeout: 15_000 });
    await bobConvTab.getByRole('button', { name: /^Done$/i }).click();
    await expect(alice.page.getByText('Snacks')).toBeVisible({ timeout: 15_000 });

    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-conversation-1440.png') });

    // 3. Offline disconnect & reconnect sync for Bob
    await bob.context.setOffline(true);
    await bobConvTab.waitForTimeout(400);
    await alice.page.getByRole('button', { name: /Pay Bob Verma/i }).click();
    await alice.page.fill('#pay-amount', '25');
    await alice.page.fill('#pay-note', 'Offline sync check');
    await alice.page.getByRole('button', { name: /Review Payment/i }).click();
    await alice.page.getByRole('button', { name: /Confirm & Pay/i }).click();
    await expect(alice.page.getByText(/Payment Sent/i)).toBeVisible({ timeout: 15_000 });
    await alice.page.getByRole('button', { name: /^Done$/i }).click();

    await bob.context.setOffline(false);
    await expect(bobConvTab.getByText('Offline sync check')).toBeVisible({ timeout: 20_000 });

    // 4. Multi-viewport & theme visual screenshots (Part J)
    await alice.page.goto('/dashboard');
    await expect(alice.page.getByTestId('wallet-balance')).toBeVisible({ timeout: 10_000 });
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-dashboard-1440.png') });

    await alice.page.setViewportSize({ width: 768, height: 1024 });
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-dashboard-768.png') });

    await alice.page.setViewportSize({ width: 390, height: 844 });
    await expect(alice.page.getByLabel('Mobile navigation')).toBeVisible();
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-dashboard-390.png') });

    await alice.page.setViewportSize({ width: 360, height: 780 });
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-dashboard-360.png') });

    // Dark theme check at 1440px
    await alice.page.setViewportSize({ width: 1440, height: 900 });
    await alice.page.getByLabel('Toggle theme').click();
    await alice.page.waitForTimeout(250);
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-dashboard-dark-1440.png') });
    await alice.page.getByLabel('Toggle theme').click(); // back to light
    await alice.page.waitForTimeout(250);

    await alice.page.goto('/people');
    await expect(alice.page.getByRole('heading', { name: /People & Payments/i })).toBeVisible({ timeout: 10_000 });
    await expect(alice.page.getByText('Bob Verma')).toBeVisible({ timeout: 10_000 });
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-people-1440.png') });

    await alice.page.goto('/transactions');
    await expect(alice.page.locator('table')).toBeVisible({ timeout: 10_000 });
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-transactions-1440.png') });

    await alice.page.goto('/receive');
    await expect(alice.page.locator('canvas')).toBeVisible();
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-receive-1440.png') });

    await alice.page.goto('/settings');
    await alice.page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.2-settings-1440.png') });

    // 5. Logout terminates session & redirects to /auth
    await alice.page.getByLabel('Log out').click();
    await expect(alice.page).toHaveURL(/\/auth/);

    await alice.context.close();
    await bob.context.close();
  });
});

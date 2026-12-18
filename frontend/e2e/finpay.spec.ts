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

test.describe('FinPay v1.1.0 Consumer Payment E2E', () => {
  test('landing page is consumer-first and hides engineering console', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Your money\.\s*Your way\./i })).toBeVisible();
    await expect(page.getByText(/Engineering Console/i)).toHaveCount(0);
    await expect(page.getByText(/Kafka|PostgreSQL|Redis/i)).toHaveCount(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v1.1-landing-desktop.png') });
  });

  test('two-user conversation payment flow, QR, logo navigation, refresh, and mobile', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const ts = Date.now().toString().slice(-6);
    const aliceHandle = `alice${ts}`;
    const bobHandle = `bob${ts}`;

    // 1. Register Alice & Bob in isolated browser contexts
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

    // 2. Fund Alice's simulated wallet with ₹1,000.00
    await alice.page.goto('/funding');
    await alice.page.fill('#deposit-amount', '1000');
    await alice.page.getByRole('button', { name: /Confirm Simulated Deposit/i }).click();
    await expect(alice.page.getByText(/3\.\s*SUCCESS/i)).toBeVisible({ timeout: 15_000 });

    // 3. Alice searches for Bob by FinPay ID on People & Payments
    await alice.page.goto('/people');
    await alice.page.getByLabel('Search by FinPay ID').fill(`${bobHandle}@finpay`);
    await alice.page.getByRole('button', { name: /Find Person/i }).click();
    await expect(alice.page.getByText('Bob Verma')).toBeVisible({ timeout: 10_000 });
    await alice.page.getByRole('button', { name: /^Pay$/i }).click();

    // 4. Alice opens Bob's conversation & sends ₹250.00 with note "Lunch split"
    await expect(alice.page).toHaveURL(/\/people\/.+/, { timeout: 10_000 });
    await alice.page.fill('#pay-amount', '250');
    await alice.page.fill('#pay-note', 'Lunch split');
    await alice.page.getByRole('button', { name: /Review Payment/i }).click();
    await alice.page.getByRole('button', { name: /Confirm & Pay/i }).click();
    await expect(alice.page.getByText(/Payment Sent/i)).toBeVisible({ timeout: 15_000 });
    await alice.page.getByRole('button', { name: /^Done$/i }).click();
    await expect(alice.page.getByText(/Lunch split/)).toBeVisible();

    await alice.page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v1.1-conversation-desktop.png'),
    });

    // 5. Bob opens People & Payments, sees Alice's name, FinPay ID, ₹250.00 & "Lunch split"
    await bob.page.goto('/people');
    await expect(bob.page.getByText('Alice Sharma')).toBeVisible({ timeout: 10_000 });
    await expect(bob.page.getByText(`${aliceHandle}@finpay`)).toBeVisible();
    await bob.page.getByText('Alice Sharma').click();

    await expect(bob.page.getByText('Lunch split')).toBeVisible({ timeout: 10_000 });
    await expect(bob.page.getByText(/250\.00/)).toBeVisible();

    // 6. Bob sends ₹50.00 back from the same conversation
    await bob.page.getByRole('button', { name: /Pay Alice Sharma/i }).click();
    await bob.page.fill('#pay-amount', '50');
    await bob.page.fill('#pay-note', 'Coffee');
    await bob.page.getByRole('button', { name: /Review Payment/i }).click();
    await bob.page.getByRole('button', { name: /Confirm & Pay/i }).click();
    await expect(bob.page.getByText(/Payment Sent/i)).toBeVisible({ timeout: 15_000 });
    await bob.page.getByRole('button', { name: /^Done$/i }).click();
    await expect(bob.page.getByText(/Coffee/)).toBeVisible();

    // 7. Verify logo navigation & browser refresh preserve authentication
    await alice.page.getByLabel('FinPay Home').click();
    await expect(alice.page).toHaveURL(/\/dashboard/);
    await expect(alice.page.getByText(/800\.00/)).toBeVisible({ timeout: 10_000 });

    await alice.page.reload();
    await expect(alice.page).toHaveURL(/\/dashboard/);
    await expect(alice.page.getByText(`${aliceHandle}@finpay`).first()).toBeVisible();

    // Visiting /auth while logged in redirects back to /dashboard
    await alice.page.goto('/auth');
    await expect(alice.page).toHaveURL(/\/dashboard/);

    await alice.page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v1.1-dashboard-desktop.png'),
    });

    // 8. Verify Receive Money QR page
    await alice.page.goto('/receive');
    await expect(alice.page.locator('canvas')).toBeVisible();
    await alice.page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v1.1-receive-qr-desktop.png'),
    });

    // 9. Verify Mobile viewport & bottom navigation
    await alice.page.setViewportSize({ width: 390, height: 844 });
    await alice.page.goto('/dashboard');
    await expect(alice.page.getByLabel('Mobile navigation')).toBeVisible();
    await alice.page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v1.1-dashboard-mobile.png'),
    });

    // Light theme check
    await alice.page.getByLabel('Toggle theme').click();
    await alice.page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v1.1-dashboard-light-mobile.png'),
    });

    await alice.context.close();
    await bob.context.close();
  });
});

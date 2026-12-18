import { expect, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), '../docs/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

test.describe('FinPay End-to-End Verification', () => {
  test('full user journey, theme toggle, engineering console, mobile nav & screenshots', async ({
    page,
  }) => {
    const suffix = Date.now().toString().slice(-6);
    const emailA = `e2e.alice.${suffix}@finpay.test`;
    const emailB = `e2e.bob.${suffix}@finpay.test`;

    // 1. Create recipient Bob via API so we have a valid recipient UUID
    const regB = await page.request.post('http://localhost:8083/api/auth/register', {
      data: { fullName: 'Bob Receiver', email: emailB, password: 'Password123!' },
    });
    expect(regB.status()).toBe(201);
    const bob = await regB.json();
    const createBobWallet = await page.request.post('http://localhost:8083/api/wallet/create', {
      headers: { Authorization: `Bearer ${bob.token}` },
      data: { userId: bob.userId },
    });
    expect(createBobWallet.status()).toBe(201);

    // 2. Landing Page + Theme Toggle + Screenshot
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByText('Modern money.')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'landing-desktop-dark.png'), fullPage: true });

    // Toggle to light theme and back to dark
    await page.getByRole('button', { name: /Switch to light theme/i }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.getByRole('button', { name: /Switch to dark theme/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    // 3. Protected route redirects unauthenticated user to /auth
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/auth/);

    // 4. Register Alice via UI
    await page.getByRole('button', { name: 'Register' }).click();
    await page.getByLabel('Full Name').fill('Alice FinPay');
    await page.getByLabel('Email').fill(emailA);
    await page.getByLabel('Password', { exact: true }).fill('Password123!');
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByTestId('wallet-balance')).toContainText('0.00');

    // 5. Add Money (Mock Deposit 500.00)
    await page.getByRole('link', { name: /Add \/ Withdraw/i }).click();
    await expect(page).toHaveURL(/\/funding/);
    await page.getByLabel('Amount (INR)').fill('500');
    await page.getByRole('button', { name: 'Confirm Simulated Deposit' }).click();
    await expect(page.getByText('Payment Succeeded')).toBeVisible({ timeout: 15_000 });

    // 6. Withdraw 100.00 + Insufficient Balance check
    await page.getByRole('button', { name: 'Withdraw Funds' }).click();
    await page.getByLabel('Amount (INR)').fill('10000');
    await page.getByRole('button', { name: 'Confirm Withdrawal' }).click();
    await expect(page.getByRole('alert')).toContainText('Insufficient balance');

    await page.getByLabel('Amount (INR)').fill('100');
    await page.getByRole('button', { name: 'Confirm Withdrawal' }).click();
    await expect(page.getByText('Withdrawal Completed')).toBeVisible({ timeout: 10_000 });

    // 7. P2P Transfer 50.00 to Bob
    await page.getByRole('link', { name: 'Send Money' }).click();
    await expect(page).toHaveURL(/\/transfer/);
    await page.getByLabel('Recipient User ID (UUID)').fill(bob.userId);
    await page.getByLabel('Amount (INR)').fill('50');
    await page.getByRole('button', { name: 'Review Transfer' }).click();
    await page.getByRole('button', { name: 'Confirm & Send' }).click();
    await expect(page.getByText('Transfer Completed')).toBeVisible({ timeout: 10_000 });

    // 8. Dashboard reflects updated balance (500 - 100 - 50 = 350.00) + Screenshot
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page.getByTestId('wallet-balance')).toContainText('350.00');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-desktop.png'), fullPage: true });

    // 9. Transaction Explorer (paginated + receipt drawer)
    await page.getByRole('link', { name: 'Transactions' }).click();
    await expect(page).toHaveURL(/\/transactions/);
    await expect(page.getByRole('table').getByText('TRANSFER_SENT').first()).toBeVisible();
    await page.getByRole('table').getByText('TRANSFER_SENT').first().click();
    await expect(page.getByText('Transaction Receipt')).toBeVisible();
    await page.getByRole('button', { name: 'Close receipt drawer' }).click();

    // 10. Engineering Console (live telemetry + React Flow + historical benchmark) + Screenshot
    await page.getByRole('link', { name: 'Engineering Console' }).click();
    await expect(page).toHaveURL(/\/console/);
    await expect(page.getByText('Interactive Microservices Topology')).toBeVisible();
    await expect(page.getByText('6 / 6')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('HISTORICAL BENCHMARK', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'console-desktop.png'), fullPage: true });

    // 11. Mobile Navigation + Mobile Screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');
    await expect(page.getByTestId('wallet-balance')).toContainText('350.00');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-mobile.png'), fullPage: true });
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('button', { name: 'Close navigation menu' })).toBeVisible();
    await page.getByRole('button', { name: 'Close navigation menu' }).click();

    // 12. Settings & Logout
    await page.goto('/settings');
    await expect(page.getByRole('main').getByText(emailA)).toBeVisible();
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/auth/);
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';

function readDemoPassword(): string {
  if (process.env.FERMAONE_DEMO_PASSWORD) return process.env.FERMAONE_DEMO_PASSWORD;
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, 'utf8');
    const line = raw.split(/\r?\n/).find((l) => l.startsWith('FERMAONE_DEMO_PASSWORD='));
    if (line) return line.split('=').slice(1).join('=').trim();
  }
  return 'FermaDemo2026!';
}

const DEMO_PASSWORD = readDemoPassword();

async function loginAs(page: Page, emailOrUsername: string) {
  await page.goto('/login');
  await page.getByTestId('login-identifier').fill(emailOrUsername);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15000 });
}

test.describe('FermaOne End-to-End Acceptance & Responsive Matrix', () => {
  test('full multi-role acceptance workflow: Owner, Bilingual FR/EN, Livestock, Finance, Exports, Employee Mobile RBAC & Tenant Isolation', async ({
    page,
  }) => {
    test.setTimeout(120000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('status of 403') && !text.includes('status of 404')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    // 1. Owner Login & Dashboard + FR <-> EN toggle
    await loginAs(page, 'owner@soleildor.demo');
    await expect(page).toHaveURL(/\/dashboard/);

    const initialToggle = await page.getByTestId('locale-toggle').textContent();
    if (initialToggle?.includes('EN → FR')) {
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/auth/preferences') && r.request().method() === 'PATCH'),
        page.getByTestId('locale-toggle').click(),
      ]);
    }

    await expect(page.getByRole('heading', { name: /Vue d’ensemble de la ferme/i })).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/preferences') && r.request().method() === 'PATCH'),
      page.getByTestId('locale-toggle').click(),
    ]);
    await expect(page.getByRole('heading', { name: /Farm Overview/i })).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/preferences') && r.request().method() === 'PATCH'),
      page.getByTestId('locale-toggle').click(),
    ]);
    await expect(page.getByRole('heading', { name: /Vue d’ensemble de la ferme/i })).toBeVisible();

    // 2. Livestock Universe & Pig registration with unknown age
    const uniqueLotName = `Porcs E2E ${Date.now().toString().slice(-4)}`;
    await page.goto('/animals');
    await expect(page.getByText('Porcs')).toBeVisible();
    await page.getByTestId('add-animals-btn').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Porcs', exact: true }).click();
    await page.getByPlaceholder('Ex : Porcs C').fill(uniqueLotName);
    await page.locator('input[type="number"]').first().fill('8');
    await page.locator('#ageUnknownChk').check();
    await page.getByRole('button', { name: 'Confirmer' }).click();
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10000 });

    await page.goto('/animals/pig');
    await expect(page.getByText('POR-001')).toBeVisible();
    await expect(page.getByText(uniqueLotName)).toBeVisible();

    // 3. Verify all Owner workspaces render cleanly
    for (const route of ['/farm-map', '/programs', '/health', '/tasks', '/inventory', '/sales', '/finance', '/reports', '/settings']) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
    }

    // Verify real PDF & CSV export downloads return 200
    const pdfRes = await page.request.get('/api/reports/export?type=population&format=pdf');
    expect(pdfRes.status()).toBe(200);
    const pdfBytes = await pdfRes.body();
    expect(pdfBytes.subarray(0, 4).toString('ascii')).toBe('%PDF');

    const csvRes = await page.request.get('/api/reports/export?type=financial&format=csv');
    expect(csvRes.status()).toBe(200);

    // 4. Logout & switch to Employee mobile viewport (375x812)
    await page.getByRole('button', { name: /Se déconnecter/i }).first().click();
    await page.waitForURL(/\/login/);

    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'koffi.porcs');
    await expect(page).toHaveURL(/\/worker\/tasks/);
    await expect(page.getByRole('heading', { name: /Bonjour Koffi/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mes tâches' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mes animaux' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Scanner' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Signaler' })).toBeVisible();

    // Employee without stock.read is blocked from scanning stock products
    await page.goto('/worker/scanner');
    await page.getByTestId('qr-manual-input').fill('FO-PRD-PORC-CROISS');
    await page.getByTestId('qr-lookup-btn').click();
    await expect(page.getByText(/non autorisée/i)).toBeVisible();

    // Employee blocked from Finance UI & API & Financial Export
    await page.goto('/finance');
    await expect(page.getByText(/403/)).toBeVisible();
    const finApiRes = await page.request.get('/api/finance/summary');
    expect(finApiRes.status()).toBe(403);
    const finExportRes = await page.request.get('/api/reports/export?type=financial&format=pdf');
    expect(finExportRes.status()).toBe(403);

    // Stock Manager (authorized stock.read + stock.issue) scans FO-PRD-PORC-CROISS successfully
    await page.request.post('/api/auth/logout');
    await loginAs(page, 'stock@soleildor.demo');
    await page.goto('/worker/scanner');
    await page.getByTestId('qr-manual-input').fill('FO-PRD-PORC-CROISS');
    await page.getByTestId('qr-lookup-btn').click();
    await expect(page.getByTestId('qr-scan-result')).toContainText('Aliment Porc Croissance');

    // 5. Tenant B Isolation Check
    await page.request.post('/api/auth/logout');
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAs(page, 'owner@horizonvert.demo');
    await page.goto('/animals/pig');
    await expect(page.getByText('HV-POR-01')).toBeVisible();
    await expect(page.getByText('POR-001')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('passes responsive zero-overflow matrix across 320px to 1440px viewports', async ({ page }) => {
    test.setTimeout(120000);
    const viewports = [
      { width: 320, height: 568 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
    ];

    await loginAs(page, 'owner@soleildor.demo');

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of ['/dashboard', '/animals', '/farm-map', '/tasks']) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(() => {
          return document.documentElement.scrollWidth > window.innerWidth + 1;
        });
        expect(overflow, `Horizontal overflow detected at ${vp.width}x${vp.height} on ${route}`).toBe(false);
      }
    }
  });
});

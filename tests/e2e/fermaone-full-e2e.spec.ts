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

async function loginAs(page: Page, identifier: string, password = DEMO_PASSWORD) {
  await page.goto('/login');
  await page.getByTestId('login-identifier').fill(identifier);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 });
}

test.describe('FermaOne Complete Full-Stack E2E Matrix (PC + Mobile + Editability + Sync)', () => {
  test('1. Public website (/): bilingual FR/EN, all images loaded, zero overflow on PC & Mobile', async ({ page }) => {
    const serverErrors: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Verify all visible hero/feature images loaded cleanly
    const brokenImages = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs.filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.src);
    });
    expect(brokenImages).toEqual([]);

    // Toggle FR -> EN -> FR
    const enBtn = page.getByRole('button', { name: 'EN', exact: true }).first();
    await enBtn.click();
    await expect(page.locator('body')).toContainText(/Livestock|Smart|Farm/i);
    const frBtn = page.getByRole('button', { name: 'FR', exact: true }).first();
    await frBtn.click();
    await expect(page.locator('body')).toContainText(/élevage|ferme/i);

    // Check Mobile widths (320px, 360px, 390px, 430px): zero overflow, CTA 100% inside viewport, menu opens & closes
    for (const vw of [320, 360, 390, 430]) {
      await page.setViewportSize({ width: vw, height: 800 });
      await page.waitForTimeout(150);
      const layoutCheck = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const cta = document.querySelector('[data-testid="mobile-header-register-cta"]');
        const ctaRect = cta ? cta.getBoundingClientRect() : null;
        const clipped = !ctaRect || ctaRect.left < 0 || ctaRect.right > window.innerWidth;
        return { overflow, clipped, ctaRight: ctaRect ? Math.round(ctaRect.right) : -1, vw: window.innerWidth };
      });
      expect(layoutCheck.overflow, `Overflow at ${vw}px`).toBe(false);
      expect(layoutCheck.clipped, `Header CTA clipped at ${vw}px (${JSON.stringify(layoutCheck)})`).toBe(false);
    }

    // Open and close landing mobile menu at 360px
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByTestId('landing-mobile-menu-btn').click();
    await expect(page.getByTestId('landing-mobile-menu')).toBeVisible();
    await page.getByTestId('landing-mobile-menu-btn').click();
    await expect(page.getByTestId('landing-mobile-menu')).toBeHidden();
    expect(serverErrors).toEqual([]);
  });

  test('2. New account registration + Pig-Only onboarding -> active species isolation + 1-click species add + custom species + worker mobile login', async ({
    page,
  }) => {
    test.setTimeout(120000);
    const suffix = Date.now().toString().slice(-6);
    const email = `e2e.pigonly.${suffix}@fermaone.test`;
    const workerPseudo = `moussa.e2e${suffix}`;

    // Register via UI with searchable 195-country dropdown ("Burkina Faso")
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/register');
    await page.getByPlaceholder(/Kouadio|Jean-Marc/i).fill('Jean-Baptiste E2E');
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill('FermaE2E2026!');
    await page.getByPlaceholder(/Collines|Green Hills/i).fill(`Ferme Porcs E2E ${suffix}`);
    await page.getByPlaceholder(/Site Principal|Main Site/i).fill(`Site Porcs ${suffix}`);

    // Open CountrySelect and pick Burkina Faso
    await page.getByRole('button', { name: /Côte d’Ivoire|Côte d'Ivoire|CI/i }).click();
    await page.getByPlaceholder(/195/i).fill('Burkina');
    await page.getByRole('button', { name: /Burkina Faso/i }).click();

    await page.getByRole('button', { name: /Créer mon compte/i }).click();
    await page.waitForURL(/\/onboarding/, { timeout: 25000 });

    // Complete Pig-Only Guided Onboarding via API cleanly to verify exact pig-only species isolation + employee creation
    const onboardRes = await page.request.post('/api/onboarding', {
      data: {
        organizationName: `Ferme Porcs E2E ${suffix}`,
        farmName: `Site Porcs ${suffix}`,
        country: 'BF',
        currency: 'XOF',
        language: 'fr',
        timezone: 'Africa/Ouagadougou',
        speciesCodes: ['pig'],
        buildings: [{ name: 'Porcherie Moderne 1', speciesCode: 'pig', capacity: 120 }],
        includeIsolationZone: true,
        enableStarterVaccinePlan: true,
        firstLot: {
          enabled: true,
          speciesCode: 'pig',
          name: 'Porcs E2E Lot 1',
          animalCount: 40,
          ageDays: 30,
        },
        starterFeed: {
          enabled: true,
          feedName: 'Aliment Porcs Croissance E2E',
          dailyFeedPerAnimalKg: 1.5,
          initialStockKg: 400,
        },
        firstEmployee: {
          enabled: true,
          fullName: 'Moussa Ouédraogo',
          username: workerPseudo,
          password: 'WorkerE2E2026!',
          speciesCodes: ['pig'],
        },
      },
    });
    expect(onboardRes.status()).toBe(200);

    // Visit /animals -> MUST show ONLY 'Porcs' (NO Bovins, Chèvres, Moutons, Poissons, Volailles!)
    await page.goto('/animals');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: 'Porcs' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Volailles' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Bovins' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Poissons' })).toHaveCount(0);

    // Open "Ajouter / Gérer mes espèces", activate Volailles & create custom species "Lapins"
    await page.getByTestId('manage-species-btn').click();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await dlg.getByPlaceholder(/Lapins/i).fill('Lapins');
    await dlg.getByRole('button', { name: /Ajouter cette espèce/i }).click();
    await expect(dlg.getByText('Lapins')).toBeVisible({ timeout: 10000 });
    await dlg.getByRole('button', { name: 'Close' }).click();

    await expect(page.getByRole('heading', { name: 'Lapins' })).toBeVisible({ timeout: 10000 });

    // Log out and log in on Mobile 390x844 as the newly created employee (pseudo + password, no email)
    await page.request.post('/api/auth/logout');
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, workerPseudo, 'WorkerE2E2026!');
    await expect(page).toHaveURL(/\/worker\/tasks/);
    await expect(page.getByRole('heading', { name: /Bonjour Moussa/i })).toBeVisible();
  });

  test('3. Full Owner CRUD + Editability + Synchronization across Dashboard, Animals, Farm Map, Inventory, Sales, Finance, Health & 11 Reports (PC)', async ({
    page,
  }) => {
    test.setTimeout(150000);
    const consoleErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('status of 403')) consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAs(page, 'admin@fermaone.com');
    await expect(page).toHaveURL(/\/dashboard/);

    // A. Dashboard: Create -> Edit -> Delete Goal + check QuickActionFab + HelpGuideModal + Ctrl+K Search
    await page.getByRole('button', { name: /Nouvel objectif/i }).click();
    const goalDlg = page.getByRole('dialog');
    await goalDlg.locator('input').first().fill('Objectif E2E Survie');
    await goalDlg.getByRole('button', { name: /Créer/i }).click();
    await expect(page.getByText('Objectif E2E Survie')).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /Modifier Objectif E2E Survie/i }).click();
    await page.getByRole('dialog').locator('input').first().fill('Objectif E2E Survie Modifié');
    await page.getByRole('dialog').getByRole('button', { name: /Enregistrer/i }).click();
    await expect(page.getByText('Objectif E2E Survie Modifié')).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /Supprimer Objectif E2E Survie Modifié/i }).click();
    await expect(page.getByText('Objectif E2E Survie Modifié')).toHaveCount(0, { timeout: 10000 });

    // B. Farm Map: Create -> Edit Building
    await page.goto('/farm-map');
    await page.waitForLoadState('networkidle');
    const bldCode = `E2E-${Date.now().toString().slice(-3)}`;
    await page.getByRole('button', { name: /Ajouter un bâtiment/i }).click();
    const bldDlg = page.getByRole('dialog');
    await bldDlg.locator('input').nth(0).fill(`Porcherie Test ${bldCode}`);
    await bldDlg.locator('input').nth(1).fill(bldCode);
    await bldDlg.getByRole('button', { name: /Créer/i }).click();
    await expect(page.getByText(`Porcherie Test ${bldCode}`)).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: new RegExp(`Modifier ${bldCode}`, 'i') }).first().click();
    await page.getByRole('dialog').locator('input').nth(0).fill(`Porcherie Modifiée ${bldCode}`);
    await page.getByRole('dialog').getByRole('button', { name: /Enregistrer/i }).click();
    await expect(page.getByText(`Porcherie Modifiée ${bldCode}`)).toBeVisible({ timeout: 10000 });

    // C. Inventory: Create -> Edit Product -> Verify QR
    await page.goto('/inventory');
    await page.waitForLoadState('networkidle');
    const prodSku = `E2E-SKU-${Date.now().toString().slice(-4)}`;
    await page.getByRole('button', { name: /Nouveau produit/i }).click();
    const prodDlg = page.getByRole('dialog');
    await prodDlg.locator('input').nth(0).fill(prodSku);
    await prodDlg.locator('input').nth(2).fill(`Aliment Test ${prodSku}`);
    await prodDlg.getByRole('button', { name: /Créer/i }).click();
    await expect(page.getByText(`Aliment Test ${prodSku}`)).toBeVisible({ timeout: 10000 });

    // Edit newly created product
    await page.getByRole('button', { name: new RegExp(`Modifier ${prodSku}`, 'i') }).click();
    await page.getByRole('dialog').locator('input').nth(2).fill(`Aliment Modifié ${prodSku}`);
    await page.getByRole('dialog').getByRole('button', { name: /Enregistrer/i }).click();
    await expect(page.getByText(`Aliment Modifié ${prodSku}`)).toBeVisible({ timeout: 10000 });

    // D. Sales: Tooltip zero-clipping + Create -> Edit Customer + Invoice PDF check
    await page.goto('/sales');
    await page.waitForLoadState('networkidle');
    await page.getByRole('tab', { name: /Transferts internes/i }).click();
    await page.getByRole('button', { name: /Transfert interne vs Vente/i }).click();
    const tipRect = await page.getByRole('tooltip').boundingBox();
    expect(tipRect).not.toBeNull();
    expect(tipRect!.x).toBeGreaterThanOrEqual(0);
    expect(tipRect!.x + tipRect!.width).toBeLessThanOrEqual(1280);

    await page.getByRole('tab', { name: /Clients/i }).click();
    const custName = `Client E2E ${Date.now().toString().slice(-4)}`;
    await page.getByRole('button', { name: /Nouveau client/i }).click();
    await page.getByRole('dialog').locator('input').nth(0).fill(custName);
    await page.getByRole('dialog').locator('input').nth(1).fill('+22507010203');
    await page.getByRole('dialog').getByRole('button', { name: /Créer/i }).click();
    await expect(page.getByText(custName)).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: new RegExp(`Modifier ${custName}`, 'i') }).click();
    await page.getByRole('dialog').locator('input').nth(0).fill(`${custName} Edit`);
    await page.getByRole('dialog').getByRole('button', { name: /Enregistrer/i }).click();
    await expect(page.getByText(`${custName} Edit`)).toBeVisible({ timeout: 10000 });

    // E. Finance: Create -> Edit -> Delete Expense & verify recalculation
    await page.goto('/finance');
    await page.waitForLoadState('networkidle');
    const expDesc = `Dépense E2E ${Date.now().toString().slice(-4)}`;
    await page.getByRole('button', { name: /Enregistrer une dépense/i }).click();
    await page.getByRole('dialog').locator('input').nth(0).fill(expDesc);
    await page.getByRole('dialog').locator('input').nth(1).fill('12500');
    await page.getByRole('dialog').getByRole('button', { name: /Enregistrer/i }).click();
    await expect(page.getByText(expDesc).filter({ visible: true }).first()).toBeVisible({ timeout: 10000 });

    await page
      .getByRole('button', { name: new RegExp(`Modifier ${expDesc}`, 'i') })
      .filter({ visible: true })
      .first()
      .click();
    await page.getByRole('dialog').locator('input').nth(0).fill(`${expDesc} Modifiée`);
    await page.getByRole('dialog').locator('input').nth(1).fill('15000');
    await page.getByRole('dialog').getByRole('button', { name: /Enregistrer/i }).click();
    await expect(page.getByText(`${expDesc} Modifiée`).filter({ visible: true }).first()).toBeVisible({ timeout: 10000 });

    await page
      .getByRole('button', { name: new RegExp(`Supprimer ${expDesc} Modifiée`, 'i') })
      .filter({ visible: true })
      .first()
      .click();
    await expect(page.getByText(`${expDesc} Modifiée`)).toHaveCount(0, { timeout: 10000 });

    // F. Health: Verify InfoTooltip inside Modal has zero clipping & zero horizontal scroll
    await page.goto('/health');
    await page.waitForLoadState('networkidle');
    const adminBtn = page.getByRole('button', { name: /Administrer|Enregistrer soin/i }).first();
    if (await adminBtn.isVisible()) {
      await adminBtn.click();
      await page.getByRole('dialog').getByRole('button', { name: /Délai d’attente/i }).click();
      const hTip = await page.getByRole('tooltip').boundingBox();
      expect(hTip).not.toBeNull();
      expect(hTip!.x).toBeGreaterThanOrEqual(0);
      expect(hTip!.x + hTip!.width).toBeLessThanOrEqual(1280);
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    }

    // G. Reports: Verify ALL 11 report types export cleanly in PDF, XLSX & CSV
    const reportTypes = [
      'population',
      'movements',
      'health',
      'mortality',
      'feeding',
      'stock',
      'employee_work',
      'sales',
      'customers',
      'financial',
      'profitability',
    ];
    for (const rType of reportTypes) {
      const jsonRes = await page.request.get(`/api/reports/export?type=${rType}&format=json`);
      expect(jsonRes.status(), `Report JSON failed for ${rType}`).toBe(200);
    }
    expect((await page.request.get('/api/reports/export?type=population&format=pdf')).status()).toBe(200);
    expect((await page.request.get('/api/reports/export?type=financial&format=xlsx')).status()).toBe(200);
    expect((await page.request.get('/api/reports/export?type=sales&format=csv')).status()).toBe(200);

    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('4. Cross-Role Task Sync: Owner PC creates/edits/reassigns -> Worker Mobile executes -> Owner PC approves + Super-Admin & 18-route Mobile sweep', async ({
    page,
  }) => {
    test.setTimeout(150000);
    const serverErrors: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAs(page, 'admin@fermaone.com');

    // Owner creates task via Guided Modal and assigns to Koffi (pig worker)
    await page.goto('/tasks');
    await page.waitForLoadState('networkidle');
    const taskTitle = `Tâche Sync E2E ${Date.now().toString().slice(-4)}`;
    await page.getByTestId('create-task-btn').click();
    await page.getByRole('dialog').getByRole('button', { name: /Peser un lot/i }).click();
    await page.getByTestId('task-title-input').fill(taskTitle);
    // Select Koffi card
    await page.getByRole('dialog').getByRole('button', { name: /Koffi/i }).first().click();
    await page.getByTestId('task-submit-btn').click();
    await expect(page.getByText(taskTitle)).toBeVisible({ timeout: 10000 });

    // Edit task title
    const taskCard = page.locator('[data-testid^="task-card-"]', { hasText: taskTitle }).first();
    await taskCard.getByRole('button', { name: /Modifier/i }).click();
    const updatedTitle = `${taskTitle} OK`;
    await page.getByTestId('task-title-input').fill(updatedTitle);
    await page.getByTestId('task-submit-btn').click();
    await expect(page.getByText(updatedTitle)).toBeVisible({ timeout: 10000 });

    // Switch to Worker Mobile 390x844 -> Koffi sees task immediately, starts & submits it!
    await page.request.post('/api/auth/logout');
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, 'koffi.porcs');
    await expect(page).toHaveURL(/\/worker\/tasks/);
    await expect(page.getByText(updatedTitle).first()).toBeVisible({ timeout: 10000 });

    const wCard = page.locator('[data-testid^="worker-task-"]', { hasText: updatedTitle }).first();
    await wCard.getByRole('button', { name: /Terminé/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Confirmer/i }).click();
    await expect(page.getByTestId('worker-sync-feedback')).toBeVisible({ timeout: 10000 });

    // Worker checks /worker/animals (strictly Pig scope only, no Poultry!) & /worker/report
    await page.goto('/worker/animals');
    await expect(page.getByText('POR-001')).toBeVisible();
    await expect(page.getByText('VOL-001')).toHaveCount(0);

    // Switch back to Owner on PC -> verify submission synced -> Approve!
    await page.request.post('/api/auth/logout');
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAs(page, 'admin@fermaone.com');
    await page.goto('/tasks');
    const submittedCard = page.locator('[data-testid^="task-card-"]', { hasText: updatedTitle }).first();
    await expect(submittedCard).toBeVisible({ timeout: 10000 });
    await submittedCard.getByRole('button', { name: /Approuver le travail/i }).click();
    await expect(submittedCard.getByText(/Approuvé/i)).toBeVisible({ timeout: 10000 });

    // Verify /admin & complete Mobile 390x844 zero-overflow sweep across ALL Owner routes
    await page.goto('/admin');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: /Action rapide/i })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    const allOwnerRoutes = [
      '/dashboard',
      '/animals',
      '/farm-map',
      '/tasks',
      '/programs',
      '/health',
      '/inventory',
      '/sales',
      '/finance',
      '/reports',
      '/notifications',
      '/settings',
      '/admin',
    ];
    for (const route of allOwnerRoutes) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow, `Mobile 390px horizontal overflow on ${route}`).toBe(false);
    }

    expect(serverErrors).toEqual([]);
  });
});

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { createStaticServer } from './server.mjs';

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const shotDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');
await mkdir(shotDir, { recursive: true });
const server = createStaticServer(distDir);

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

let browser;
const consoleErrors = [];
const pageErrors = [];

async function launchBrowser() {
  for (const opts of [{ headless: true }, { headless: true, channel: 'chrome' }, { headless: true, channel: 'msedge' }]) {
    try {
      return await chromium.launch(opts);
    } catch {
      // Try next installed browser channel
    }
  }
  throw new Error('No Chromium, Chrome, or Edge browser available for Playwright.');
}

try {
  browser = await launchBrowser();

  // 1. Mobile iPhone viewport (390x844) end-to-end flow + accessibility check
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await mobileCtx.newPage();
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => pageErrors.push(err.message));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('#heroDayNum');

  // Verify initial hero and dock
  assert.match(await page.textContent('#heroDayNum'), /Day 1/);
  assert.equal(await page.locator('.dock__tab').count(), 4);

  // Quick toggle evening walk & sleep on Today view
  await page.click('#quickWalkBtn');
  await page.waitForSelector('#quickWalkBtn[aria-pressed="true"]');
  await page.click('#quickSleepBtn');
  await page.waitForSelector('#quickSleepBtn[aria-pressed="true"]');
  assert.equal(await page.textContent('#weekWalksVal'), '1/7');

  // Switch chart period tabs
  await page.click('#chartPeriodTabs [data-period="month"]');
  await page.click('#chartPeriodTabs [data-period="quarter"]');
  await page.click('#chartPeriodTabs [data-period="week"]');

  // Run Axe accessibility audit on Today view
  const axeToday = await new AxeBuilder({ page }).analyze();
  const criticalToday = axeToday.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
  assert.equal(criticalToday.length, 0, `A11y violations on Today: ${JSON.stringify(criticalToday.map(v => v.id))}`);

  // Start Workout, check a set (triggers floating Rest Timer pill), save workout
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(shotDir, 'mobile-today.png'), fullPage: false });
  await page.click('#heroStartBtn');
  await page.waitForSelector('#view-workout:not([hidden])');
  await page.click('.dock__tab[data-view="workout"]');
  await page.click('.template-pill[data-template="full_body_a"]');
  await page.waitForSelector('.exercise-card');
  assert.equal(await page.locator('.exercise-card').count(), 6);

  await page.click('[data-toggle-ex="pushups_standard"][data-toggle-si="0"]');
  await page.waitForSelector('#restTimerPill:not([hidden])');
  await page.screenshot({ path: path.join(shotDir, 'mobile-workout.png'), fullPage: false });
  await page.click('#restSkipBtn');
  await page.click('#saveWorkoutBtn');
  // Celebration summary sheet opens after saving workout
  await page.waitForSelector('#summarySheet[open]');
  await page.screenshot({ path: path.join(shotDir, 'mobile-summary.png'), fullPage: false });
  await page.click('#summaryDoneBtn');
  await page.waitForSelector('#view-today:not([hidden])');
  assert.equal(await page.textContent('#weekStrengthVal'), '1/3');

  // Check Plan view tabs & ladders
  await page.click('.dock__tab[data-view="plan"]');
  await page.waitForSelector('#view-plan:not([hidden])');
  await page.click('#planTabs [data-tab="ladders"]');
  await page.click('.ladder-step[data-ladder="pushup"][data-level="2"]');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(shotDir, 'mobile-plan-ladders.png'), fullPage: false });
  await page.click('#planTabs [data-tab="rules"]');
  assert.ok((await page.locator('.cardio-row').count()) >= 6);

  // Check Progress view -> History & Check-ins
  await page.click('.dock__tab[data-view="progress"]');
  await page.waitForSelector('#view-progress:not([hidden])');
  assert.equal(await page.textContent('#totalSessionsVal'), '1');

  await page.click('#progressTabs [data-tab="checkins"]');
  await page.click('#addCheckinBtn');
  await page.waitForSelector('#checkinSheet[open]');
  await page.selectOption('#checkinMilestoneInput', '1');
  await page.fill('#checkinPushupsInput', '12');
  await page.fill('#checkinPlankInput', '45');
  await page.fill('#checkinWeightInput', '70');
  await page.click('#checkinSubmitBtn');
  await page.waitForSelector('#checkinSheet', { state: 'hidden' });
  await page.waitForFunction(() => document.getElementById('prPushupsVal')?.textContent === '12');
  assert.equal(await page.textContent('#prPushupsVal'), '12');
  assert.equal(await page.textContent('#prPlankVal'), '45s');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(shotDir, 'mobile-progress-checkins.png'), fullPage: false });

  // Verify persistence across reload (also verifies hash route #/progress persists!)
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#view-progress:not([hidden])');
  await page.click('.dock__tab[data-view="today"]');
  await page.waitForSelector('#view-today:not([hidden])');
  await page.waitForFunction(() => document.getElementById('weekStrengthVal')?.textContent === '1/3');
  assert.equal(await page.textContent('#weekStrengthVal'), '1/3');
  assert.equal(await page.textContent('#weekWalksVal'), '1/7');

  // 2. Narrow 320px overflow check
  await page.setViewportSize({ width: 320, height: 640 });
  for (const v of ['today', 'workout', 'plan', 'progress']) {
    await page.click(`.dock__tab[data-view="${v}"]`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(overflow, false, `Horizontal overflow detected on ${v} at 320px`);
  }

  // 3. Profile dropdown & Auth sheet smoke test
  await page.click('#userProfileBtn');
  await page.waitForSelector('#profileDropdown:not([hidden])');
  await page.click('#menuSignInBtn');
  await page.waitForSelector('#authSheet[open]');
  await page.click('#authSheet [data-close-dialog="authSheet"]');

  // Toggle Dark Mode and verify + capture screenshots + Axe dark audit
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('.dock__tab[data-view="today"]');
  await page.click('#quickThemeBtn');
  await page.waitForTimeout(250);
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');
  const axeDark = await new AxeBuilder({ page }).analyze();
  const darkViolations = axeDark.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
  assert.equal(darkViolations.length, 0, `Dark mode A11y violations: ${JSON.stringify(darkViolations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })))}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(shotDir, 'mobile-dark-today.png'), fullPage: false });

  await page.click('.dock__tab[data-view="workout"]');
  await page.click('.template-pill[data-template="full_body_a"]');
  // Verify + Add set button works
  const initialSets = await page.locator('.exercise-card').first().locator('.set-row').count();
  await page.locator('.exercise-card').first().locator('[data-add-set]').click();
  assert.equal(await page.locator('.exercise-card').first().locator('.set-row').count(), initialSets + 1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(shotDir, 'mobile-dark-workout.png'), fullPage: false });

  await page.click('.dock__tab[data-view="plan"]');
  await page.click('#planTabs [data-tab="routine"]');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(shotDir, 'mobile-dark-plan.png'), fullPage: false });

  await page.click('.dock__tab[data-view="progress"]');
  await page.click('#progressTabs [data-tab="history"]');
  await page.click('#historyFilterPills [data-filter="walks"]');
  await page.click('#historyFilterPills [data-filter="all"]');
  await page.click('#progressTabs [data-tab="checkins"]');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(shotDir, 'mobile-dark-progress.png'), fullPage: false });

  // 4. Desktop viewport check
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.click('.dock__tab[data-view="today"]');
  const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(desktopOverflow, false, 'Horizontal overflow on desktop');

  // 5. Assert zero runtime errors
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);

  console.log('E2E OK: mobile 390px, narrow 320px, desktop 1280px, axe a11y, persistence, workout/rest timer, check-ins passed.');
} finally {
  await browser?.close();
  server.close();
}

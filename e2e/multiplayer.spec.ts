import { expect, test, type Browser, type Page } from '@playwright/test';

async function newPlayer(browser: Browser, name: string, avatarIndex: number): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('/');
  await page.getByLabel('Nickname').fill(name);
  await page.locator('button[aria-label^="Avatar"]').nth(avatarIndex).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Create room' })).toBeVisible();
  return page;
}

/** Take one Color Clash action if it's this player's turn. Returns true when it acted. */
async function act(page: Page): Promise<boolean> {
  if (!(await page.getByText('Your turn').isVisible().catch(() => false)) && !(await page.getByRole('button', { name: 'Keep it & pass' }).isVisible().catch(() => false))) {
    // also handle the "stack or take" state, which shows a different banner
    if (!(await page.getByText(/^Stack a draw card or take/).isVisible().catch(() => false))) return false;
  }
  const declare = page.getByRole('button', { name: 'Last card!' });
  if (await declare.isVisible().catch(() => false)) await declare.click();
  const playable = page.locator('button[aria-label^="Play card"]');
  if ((await playable.count()) > 0) {
    await playable.first().click({ position: { x: 10, y: 50 } });
    const colorSheet = page.getByRole('dialog', { name: 'Pick a color' });
    if (await colorSheet.isVisible({ timeout: 600 }).catch(() => false)) {
      await colorSheet.getByRole('button').filter({ hasText: 'in hand' }).first().click();
    }
    return true;
  }
  const pass = page.getByRole('button', { name: 'Keep it & pass' });
  if (await pass.isVisible().catch(() => false)) {
    await pass.click();
    return true;
  }
  const draw = page.locator('button[aria-label^="Draw a card"], button[aria-label^="Take "]');
  if (await draw.isEnabled().catch(() => false)) {
    await draw.click();
    return true;
  }
  return false;
}

test('host and two friends create, join and play Color Clash', async ({ browser }) => {
  const host = await newPlayer(browser, 'Asha', 0);
  await host.getByRole('button', { name: 'Create room' }).click();
  await host.waitForURL(/\/room\/\d{4}$/);
  const code = host.url().match(/room\/(\d{4})/)![1];
  await expect(host.getByRole('button', { name: new RegExp(`ADDA-${code}`) })).toBeVisible();

  // friend 1 types the code
  const bilal = await newPlayer(browser, 'Bilal', 3);
  await bilal.getByRole('button', { name: 'Join room' }).click();
  await bilal.locator('#code').fill(code);
  await expect(bilal.getByText('Waiting for Asha to deal')).toBeVisible();

  // friend 2 opens the share link
  const chitra = await newPlayer(browser, 'Chitra', 5);
  await chitra.goto(`/join/${code}`);
  await expect(chitra.getByText('Waiting for Asha to deal')).toBeVisible();

  // everyone sees three seats
  for (const p of [host, bilal, chitra]) await expect(p.getByText('3/10')).toBeVisible();

  // host deals
  await host.getByRole('button', { name: 'Deal Color Clash' }).click();
  for (const p of [host, bilal, chitra]) {
    await expect(p.getByRole('img', { name: /Play goes/ })).toBeVisible();
    // seven cards in each private hand
    await expect(p.locator('button[aria-label*="card"][aria-label*="of 7"]')).toHaveCount(7);
  }

  // play several turns across the three phones
  let actions = 0;
  for (let i = 0; i < 80 && actions < 9; i++) {
    for (const p of [host, bilal, chitra]) {
      if (await act(p)) {
        actions++;
        await p.waitForTimeout(450);
      }
    }
  }
  expect(actions).toBeGreaterThanOrEqual(9);

  // reconnect: Chitra refreshes and gets her seat and hand back
  const before = await chitra.locator('button[aria-label*=" of "]').count();
  await chitra.reload();
  await expect(chitra.getByRole('img', { name: /Play goes/ })).toBeVisible({ timeout: 30_000 });
  const after = await chitra.locator('button[aria-label*=" of "]').count();
  expect(after).toBeGreaterThan(0);
  expect(Math.abs(after - before)).toBeLessThanOrEqual(4);

  // reactions travel to other phones
  await bilal.getByRole('button', { name: 'React' }).click();
  await bilal.getByRole('button', { name: 'GG' }).click();
  await expect(host.getByText('GG', { exact: true })).toBeVisible();
});

test('a game against bots runs on its own (Callbreak fills seats)', async ({ browser }) => {
  const host = await newPlayer(browser, 'Dev', 1);
  await host.getByRole('button', { name: 'Create room' }).click();
  await host.waitForURL(/\/room\/\d{4}$/);
  await host.getByRole('radio', { name: /Callbreak/ }).click();
  await host.getByRole('button', { name: 'Deal Callbreak' }).click();
  await expect(host.getByRole('dialog', { name: 'Call your tricks' })).toBeVisible({ timeout: 20_000 });
  await host.getByRole('dialog', { name: 'Call your tricks' }).getByRole('button', { name: '3' }).click();
  // play a few tricks: whenever cards are playable, play the first legal one
  let played = 0;
  for (let i = 0; i < 60 && played < 4; i++) {
    const legal = host.locator('button[aria-label^="Play "]');
    if ((await legal.count()) > 0) {
      await legal.first().click({ position: { x: 10, y: 40 } });
      played++;
    }
    await host.waitForTimeout(700);
  }
  expect(played).toBeGreaterThanOrEqual(4);
  await expect(host.getByText(/takes the trick/)).toBeVisible();
});

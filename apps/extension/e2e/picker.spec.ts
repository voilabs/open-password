import { card, expect, LOGIN, STYLE, test } from './fixtures';
import type { Frame, Page } from '@playwright/test';

/** The element is inside the visible part of the card, and nothing covers it. */
async function visibleInCard(page: Page, frame: Frame, name: string): Promise<boolean> {
  const box = await (await frame.frameElement()).boundingBox();
  const at = await frame.getByRole('button', { name, exact: true }).boundingBox();
  const height = page.viewportSize()!.height;
  return !!box && !!at && at.y >= box.y && at.y + at.height <= Math.min(box.y + box.height, height);
}

for (const height of [720, 420]) {
  test(`choosing an account from a long list scrolls, ${height}px high window`, async ({ ext, page }) => {
    const host = `many-${height}.example`;
    await page.setViewportSize({ width: 1000, height });
    await ext.site(`https://${host}`, {
      '/': LOGIN.replace('padding:140px 40px', 'padding:10px 40px'),
      '/done': `${STYLE}<h1>Dashboard</h1><div style="height:3000px"></div>`,
    });
    for (let i = 1; i <= 12; i++) await ext.add(`https://${host}`, `user${String(i).padStart(2, '0')}`, `Fake-${i}!`);
    await page.goto(`https://${host}/`);
    await page.fill('#user', 'someone@test.example');
    await page.fill('#pass', 'Fake-Changed-1!');
    await page.click('#go');
    const save = await card(page, 'save');
    if (process.env.SHOTS) await page.waitForTimeout(600).then(() => page.screenshot({ path: `${process.env.SHOTS}/picker-${height}.png` }));
    if (height > 600) await expect.poll(() => visibleInCard(page, save, 'Save')).toBe(true);

    const list = save.getByRole('radiogroup');
    const box = (await list.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 80);
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(300);
    // The page behind stays where it is, also at the end of the list
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const last = save.locator('.overflow-y-auto > [role=radio]').last();
    await expect.poll(() => list.evaluate((el) => { const s = el.querySelector('.overflow-y-auto')!; return s.scrollHeight - s.clientHeight - s.scrollTop; })).toBeLessThan(2);
    const at = (await last.boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await expect(last).toHaveAttribute('aria-checked', 'true');

    // In a low window the rest of the card is reached by scrolling the card
    const title = (await save.locator('input').first().boundingBox())!;
    await page.mouse.move(title.x + 20, Math.max(title.y + 5, 30));
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 200);
    await expect.poll(() => visibleInCard(page, save, 'Update')).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await save.getByRole('button', { name: 'Update', exact: true }).click();
    await expect.poll(async () => (await ext.of(host)).filter((e) => e.password === 'Fake-Changed-1!').length).toBe(1);
    expect(await ext.of(host)).toHaveLength(12);
  });
}

test('other accounts on the fill card: a long list scrolls inside the card', async ({ ext, page }) => {
  await ext.site('https://crowd.example', { '/': LOGIN });
  for (let i = 1; i <= 14; i++) await ext.add('https://crowd.example', `crowd${String(i).padStart(2, '0')}`, `Fake-${i}!`);
  await page.goto('https://crowd.example/');
  const fill = await card(page, 'fill');
  await fill.getByRole('button', { name: /Other accounts/ }).click();
  const last = fill.locator('.overflow-y-auto > button').last();
  const name = (await last.locator('.font-medium').first().textContent())!;
  await page.waitForTimeout(500);
  const box = (await fill.locator('.overflow-y-auto').boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 50);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 200);
  await expect.poll(async () => { const b = (await last.boundingBox())!; return b.y + b.height <= box.y + box.height + 1; }).toBe(true);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/others.png` });
  const at = (await last.boundingBox())!;
  await page.mouse.click(at.x + 80, at.y + at.height / 2);
  await expect(page.locator('#user')).toHaveValue(name);
});

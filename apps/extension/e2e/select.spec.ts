import { expect, openPopup, shot, test } from './fixtures';

test('the list starts at its top, keeps its place, and several entries are deleted at once', async ({ ext, page }) => {
  const old = await ext.send<{ id: string }[]>('listEntries');
  if (old.length > 0) await ext.send('deleteEntries', { ids: old.map((e) => e.id) });
  // The one added first is the last in the list
  for (let i = 0; i < 25; i++) await ext.add(`https://bulk${i}.example`, `bulk-${i}`, `Fake-Bulk-${i}!`, { title: `Bulk ${i}` });

  await openPopup(ext, page);
  const row = (i: number) => page.locator('[data-op-item]').filter({ hasText: new RegExp(`Bulk ${i}$`) });
  const list = page.locator('div:has(> div > [data-op-item])').first();
  const top = () => list.evaluate((el) => el.scrollTop);
  await expect(page.getByRole('main').getByText('bulk-24')).toBeVisible();
  expect(await top()).toBe(0);

  // Opening an entry leaves the list where it is; another order starts at the top
  await list.evaluate((el) => el.scrollTo(0, 400));
  await list.evaluate((el) => {
    const box = el.getBoundingClientRect();
    // The row cut off by the upper edge
    const cut = [...el.querySelectorAll<HTMLElement>('[data-op-item]')].find((r) => r.getBoundingClientRect().bottom > box.top + 4);
    cut?.click();
  });
  expect(await top()).toBe(400);
  await page.getByPlaceholder('Search entries').fill('bulk');
  await expect.poll(top).toBe(0);
  await page.getByPlaceholder('Search entries').fill('');
  await expect(page.getByText('bulk24.example').first()).toBeVisible();

  // The arrow keys still bring the row into view
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(top).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Select entries' }).click();
  await list.evaluate((el) => el.scrollTo(0, 0));
  await row(24).click();
  await row(20).click({ modifiers: ['Shift'] });
  await row(22).click();
  await expect(page.getByRole('status')).toHaveText('Selected: 4');
  await shot(page, 'select');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await shot(page, 'select-confirm');
  await page.getByRole('button', { name: 'Move to trash' }).click();
  await expect(row(24)).toHaveCount(0);
  await expect(row(22)).toHaveCount(1);
  expect((await ext.send<unknown[]>('listEntries')).length).toBe(21);

  // The trash: restore one, delete the rest for good
  await page.getByRole('button', { name: 'All entries', expanded: false }).first().click();
  await page.getByRole('navigation', { name: 'Vaults' }).getByRole('button', { name: /^Trash/ }).click();
  await row(24).click({ modifiers: ['Control'] });
  await shot(page, 'select-trash');
  await page.getByRole('button', { name: 'Restore', exact: true }).first().click();
  await expect(row(24)).toHaveCount(0);
  await page.getByRole('button', { name: 'Select entries' }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await page.getByRole('button', { name: 'Delete permanently' }).last().click();
  await expect(page.locator('[data-op-item]')).toHaveCount(0);
  const boot = await ext.send<{ entries: unknown[]; trash: unknown[] }>('bootstrap');
  expect([boot.entries.length, boot.trash.length]).toEqual([22, 0]);
});

test('entries outside the trash are never deleted for good in bulk', async ({ ext }) => {
  const kept = await ext.add('https://keep.example', 'keep', 'Fake-Keep-1!', { title: 'Keep' });
  await ext.send('deleteEntries', { ids: [kept.id], permanent: true });
  expect((await ext.send<{ id: string }[]>('listEntries')).some((e) => e.id === kept.id)).toBe(true);
});

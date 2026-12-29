import { expect, MASTER, openPopup, shot, test } from './fixtures';

test('the larger window shows the vaults beside the list and empties itself when the vault locks', async ({ ext, page }) => {
  const kept = await ext.add('https://window.example', 'window-user', 'Fake-Window-1!', { title: 'Window entry' });
  const gone = await ext.add('https://gone.example', 'gone-user', 'Fake-Gone-1!', { title: 'Gone entry' });
  await ext.send('deleteEntry', { id: gone.id });

  await page.setViewportSize({ width: 1440, height: 860 });
  await page.goto(new URL(`/src/options/vault.html#${kept.id}`, ext.console.url()).href);
  const places = page.getByRole('navigation', { name: 'Vaults' });
  const detail = page.getByRole('main');
  await expect(detail.getByText('window-user')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open larger window' })).toHaveCount(0);
  await shot(page, 'window');

  await places.getByRole('button', { name: /^Trash/ }).click();
  await expect(detail.getByText('gone-user')).toBeVisible();
  await expect(page.getByText('Window entry')).toHaveCount(0);
  await places.getByRole('button', { name: /^Personal/ }).click();
  await expect(page.getByText('Window entry').first()).toBeVisible();
  await expect(page.getByText('Gone entry')).toHaveCount(0);
  await page.getByRole('button', { name: 'Security' }).click();
  await shot(page, 'window-security');
  await places.getByRole('button', { name: /^All entries/ }).click();

  // Locked somewhere else (auto-lock, the popup): nothing stays on screen
  await ext.send('lock');
  await expect(page.locator('input[type=password]')).toBeVisible();
  await expect(page.getByText('Window entry')).toHaveCount(0);
  await shot(page, 'window-locked');
  await page.locator('input[type=password]').fill(MASTER);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Window entry').first()).toBeVisible();
});

test('the popup: places in a menu, and the button for the larger window', async ({ ext, page }) => {
  const entry = await ext.add('https://menu.example', 'menu-user', 'Fake-Menu-1!', { title: 'Menu entry' });
  await openPopup(ext, page);
  await page.getByRole('button', { name: 'All entries', expanded: false }).first().click();
  const places = page.getByRole('navigation', { name: 'Vaults' });
  await shot(page, 'popup-menu');
  await places.getByRole('button', { name: /^Trash/ }).click();
  await expect(places).toHaveCount(0);
  await expect(page.getByText('Menu entry')).toHaveCount(0);
  await page.getByRole('button', { name: 'Trash', expanded: false }).first().click();
  await places.getByRole('button', { name: /^All entries/ }).click();
  await page.getByText('Menu entry').first().click();
  await expect(page.getByRole('main').getByText('menu-user')).toBeVisible();

  const opened = ext.context.waitForEvent('page');
  await page.getByRole('button', { name: 'Open larger window' }).click();
  const tab = await opened;
  await expect(tab.getByRole('main').getByText('menu-user')).toBeVisible();
  expect(tab.url()).toContain(`vault.html#${entry.id}`);
  await tab.close();
});

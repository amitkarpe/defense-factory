import { expect, findings, loaded, open, row, test, tickFilter, total } from './kit.ts';
test('Estate: Goal 39 seed, 1,000-row account view, filters, sort, detail and CSV compare', async ({
  page,
}) => {
  await open(page, '/estate');
  await expect(total(page)).toHaveText('10,600 resources');
  await tickFilter(page, 'account', 'Account 01');
  await tickFilter(page, 'type', 'S3');
  await expect(total(page)).toHaveText('1,000 resources');
  await loaded(page, 5000);
  await expect(row(page, 0)).toContainText('Account 01');
  await page.getByRole('columnheader', { name: 'Name' }).getByRole('button').click();
  await loaded(page, 5000);
  await expect(row(page, 0)).toContainText('mock-1-s3-1000');
  await row(page, 0).getByRole('button').click();
  await expect(page.getByRole('dialog')).toContainText('MOCK resource');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Compare CSV', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Compare CSV' });
  const csv =
    'Bucket name,Account name,Resource type\nmock-1-s3-0002,Account 01,S3\n"new,bucket",Account 01,S3\nmock-1-s3-0002,Account 01,S3';
  await drawer
    .getByLabel('CSV file')
    .setInputFiles({ name: 'resources.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(drawer.getByLabel('CSV account column')).toHaveValue('1');
  await expect(drawer.getByLabel('CSV type column')).toHaveValue('2');
  await drawer.getByRole('button', { name: 'Confirm mapping' }).click();
  await expect(drawer.getByText('999', { exact: true })).toBeVisible();
  await expect(drawer).toContainText('Nothing is deleted.');
  await expect(drawer.getByRole('button', { name: 'Confirm mapping' })).toBeEnabled();
  expect(await findings(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  expect(await findings(page)).toEqual([]);
  await expect(total(page)).toHaveText('1,000 resources');
});
test('Estate CSV refuses invalid input and recovers with another file', async ({ page }) => {
  await open(page, '/estate');
  await page.getByRole('button', { name: 'Compare CSV', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Compare CSV' });
  await drawer
    .getByLabel('CSV file')
    .setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b,c\n"unclosed,b,c') });
  await expect(drawer.getByRole('alert')).toContainText('CSV could not be read');
  await drawer.getByLabel('CSV file').setInputFiles({
    name: 'good.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('account,type,name\nAccount 01,S3,new'),
  });
  await drawer.getByRole('button', { name: 'Confirm mapping' }).click();
  await expect(drawer.getByRole('alert')).toHaveCount(0);
  await expect(drawer).toContainText('Nothing is deleted.');
});

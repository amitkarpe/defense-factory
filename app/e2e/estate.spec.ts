import { test, expect } from '@playwright/test';
test('Estate CSV retries the same file and freezes mappings during comparison',async({page})=>{
  test.skip(!!process.env.DF_E2E_SIGNIN,'The sign-in lane has no estate server');
  let attempts=0,release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/estate/import',async route=>{
    if(++attempts===1)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Try this file again'})});
    if(route.request().postDataJSON().mapping)await pending;
    await route.continue();
  });
  await page.goto('/');await page.getByRole('tab',{name:'🌐 Estate'}).click();
  const estate=page.getByTestId('estate');
  await expect(estate.getByText('10,600 items',{exact:false})).toBeVisible();
  await estate.getByText('📄 Import a CSV').click();
  const upload=estate.getByLabel('CSV file');
  const file={name:'retry.csv',mimeType:'text/csv',buffer:Buffer.from('Bucket name,Account name,Resource type\nmock-1-s3-0002,Account 01,S3')};
  await upload.setInputFiles(file);
  await expect(estate.getByRole('alert')).toContainText('Try this file again');
  await expect(upload).toHaveValue('');
  await upload.setInputFiles(file);
  await expect(estate.getByLabel('CSV name column')).toHaveValue('0');
  await estate.getByRole('button',{name:'Confirm mapping'}).click();
  try{
    for(const field of ['account','type','name'])await expect(estate.getByLabel(`CSV ${field} column`)).toBeDisabled();
    await expect(upload).toBeDisabled();
  }finally{release();}
  await page.unrouteAll({behavior:'wait'});
  await expect(estate.getByRole('status')).toContainText('0 new · 1 known · 999 gone');
  await expect(estate.getByLabel('CSV name column')).toBeEnabled();
});
test('Estate: 10,000 S3 rows through the real API, pages, filters and selection',async ({page}) => {
  test.skip(!!process.env.DF_E2E_SIGNIN,'The sign-in lane has no estate server');
  await page.goto('/');
  await page.getByRole('tab',{name:'🌐 Estate'}).click();
  const estate = page.getByTestId('estate');
  await expect(estate.getByText('10,600 items',{exact:false})).toBeVisible();
  await estate.getByLabel('Estate type').selectOption('S3');
  await expect(estate.getByText('10,000 items',{exact:false})).toBeVisible();
  await expect(estate.locator('tbody tr')).toHaveCount(25);
  const first = await estate.locator('tbody tr').first().innerText();
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/estate/resources**',async route=>{if(new URL(route.request().url()).searchParams.get('page')==='2')await pending;await route.continue();});
  try{
    await estate.getByRole('button',{name:'Next',exact:true}).click();
    await expect(estate.getByLabel('Select estate page')).toBeDisabled();
  }finally{release();}
  await page.unrouteAll({behavior:'wait'});
  await expect(estate.getByText('Page 2 of 400')).toBeVisible();
  await expect(estate.locator('tbody tr').first()).not.toHaveText(first);
  await estate.getByLabel('Select estate page').check();
  await expect(estate.getByText('25 selected',{exact:false})).toBeVisible();
  await estate.getByRole('button',{name:'Next',exact:true}).click();
  await expect(estate.getByText('51–75 of 10,000 items')).toBeVisible(); // wait for page 3's rows, not the old ones
  await estate.getByLabel('Select estate page').check();
  await expect(estate.getByText('50 selected',{exact:false})).toBeVisible();
  await estate.getByLabel('Estate account').selectOption('Account 01');
  await expect(estate.getByText('1,000 items',{exact:false})).toBeVisible();
  await expect(estate.getByText('0 selected',{exact:false})).toBeVisible();
  await estate.getByLabel('Estate finding').selectOption('Needs fix');
  await expect(estate.locator('tbody tr').first()).toContainText('Needs fix');
  await estate.getByText('📄 Import a CSV').click();
  await estate.getByLabel('CSV file').setInputFiles({name:'estate.csv',mimeType:'text/csv',buffer:Buffer.from('Bucket name,Account name,Resource type\nmock-1-s3-0002,Account 01,S3\nnew-bucket,Account 01,S3')});
  await expect(estate.getByLabel('CSV name column')).toHaveValue('0');
  await estate.getByRole('button',{name:'Confirm mapping'}).click();
  await expect(estate.getByRole('status')).toContainText('1 new · 1 known · 999 gone');
  await expect(estate.getByRole('status')).toContainText('1 fixes proposed');
});
test('Estate Retry recovers both rows and filter facets after an initial outage',async({page})=>{
  test.skip(!!process.env.DF_E2E_SIGNIN,'The sign-in lane has no estate server');
  let unavailable=true;
  await page.route('**/estate/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(unavailable&&['/estate/resources','/estate/facets'].includes(path))return route.abort();
    return route.continue();
  });
  await page.goto('/');await page.getByRole('tab',{name:'🌐 Estate'}).click();
  const estate=page.getByTestId('estate');
  await expect(estate.getByRole('button',{name:'Retry',exact:true})).toBeVisible({timeout:10000});
  unavailable=false;await estate.getByRole('button',{name:'Retry',exact:true}).click();
  await expect(estate.getByText('10,600 items',{exact:false})).toBeVisible();
  await expect(estate.getByLabel('Estate type').locator('option').filter({hasText:/^S3$/})).toHaveCount(1);
  await estate.getByLabel('Estate type').selectOption('S3');
  await expect(estate.getByText('10,000 items',{exact:false})).toBeVisible();
});

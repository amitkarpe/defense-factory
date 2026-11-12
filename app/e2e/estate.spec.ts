import { test, expect } from '@playwright/test';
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
test('Estate hides stale rows and blocks selection when a refetch fails after a good load',async({page})=>{
  test.skip(!!process.env.DF_E2E_SIGNIN,'The sign-in lane has no estate server');
  let unavailable=false;
  await page.route('**/estate/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(unavailable&&['/estate/resources','/estate/facets'].includes(path))return route.abort();
    return route.continue();
  });
  await page.goto('/');await page.getByRole('tab',{name:'🌐 Estate'}).click();
  const estate=page.getByTestId('estate');
  await expect(estate.getByText('1–25 of 10,600 items')).toBeVisible();
  unavailable=true;
  await estate.getByRole('button',{name:'Next',exact:true}).click();
  await expect(estate.getByRole('button',{name:'Retry',exact:true})).toBeVisible({timeout:15000});
  await expect(estate.locator('tbody tr')).toHaveCount(0);
  await expect(estate.getByText('Estate unavailable')).toBeVisible();
  await expect(estate.getByLabel('Select estate page')).toBeDisabled();
  unavailable=false;await estate.getByRole('button',{name:'Retry',exact:true}).click();
  await expect(estate.locator('tbody tr')).toHaveCount(25);
});

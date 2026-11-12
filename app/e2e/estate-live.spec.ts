import {test,expect,type Browser} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
test.skip(!process.env.DF_E2E_LIVE_ESTATE,'Explicit live lab proof only');
test('LIVE: token gate, signed requester, separate approver, two real S3 fixes and mode isolation',async({browser})=>{
  test.setTimeout(180000);
  const base=process.env.DF_E2E_URL!,token=readFileSync(process.env.DF_ESTATE_TOKEN_FILE!,'utf8').trim();
  async function person(browser:Browser,email:string){
    const ctx=await browser.newContext({baseURL:base,storageState:{cookies:[],origins:[{origin:base,localStorage:[{name:'defense-factory.mode',value:'sample'}]}]}});
    await ctx.route('**/api/**',route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/health')return route.fulfill({json:{ok:true,mode:'LAB',approval:'TEST',region:'test',commandsSent:0,role:null}});
      if(path==='/api/people'||path.startsWith('/api/signin/'))return route.continue();
      return route.abort();
    });
    const page=await ctx.newPage();await page.goto('/');
    await page.getByRole('tab',{name:'🌐 Estate'}).click();
    await page.getByText('🔑 Use the live lab').click();await page.getByLabel('Local live token').fill(token);await page.getByRole('button',{name:'Unlock live lab'}).click();
    await expect(page.getByTestId('estate').getByText('LIVE · lab snapshot',{exact:true})).toBeVisible({timeout:90000});
    await page.getByTestId('password-email').fill(email);await page.getByTestId('password-secret').fill('Estate-test-1234');await page.getByTestId('password-go').click();
    await expect(page.getByTestId('signed-in-as')).toBeVisible();
    return {ctx,page,estate:page.getByTestId('estate')};
  }
  const requester=await person(browser,'requester@example.test');
  await expect(requester.estate.getByText('2 items',{exact:false})).toBeVisible();
  await requester.estate.getByLabel('Select estate page').check();await requester.estate.getByRole('button',{name:'Propose selected fixes'}).click();
  await expect(requester.estate.getByTestId('estate-plan').first()).toContainText('2 live test fixes · pending');
  await requester.estate.getByRole('button',{name:'Approve & apply live'}).click();await expect(requester.estate.getByRole('alert')).toContainText('Live approval refused');
  const approver=await person(browser,'approver@example.test');
  await approver.estate.getByRole('button',{name:'Approve & apply live'}).click();
  await expect(approver.estate.getByTestId('estate-plan').first()).toContainText('2 fixed and re-read',{timeout:90000});
  await expect(approver.estate.getByText('0 items',{exact:false})).toBeVisible();
  await approver.page.screenshot({path:join(process.env.DF_ESTATE_PROOF_OUT!,'live-proof.png'),fullPage:true});
  await approver.page.getByRole('button',{name:'Back to mock'}).click();
  await expect(approver.estate.getByText('10,600 items',{exact:false})).toBeVisible();
  await requester.ctx.close();await approver.ctx.close();
});

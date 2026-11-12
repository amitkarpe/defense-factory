// Option-C checks for SPEC-C features outside the architect's unchanged 14-check score.
import {chromium} from 'playwright-core';
import {mkdirSync,writeFileSync} from 'node:fs';
const [base,out]=process.argv.slice(2);mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome'}),page=await browser.newPage({viewport:{width:1440,height:900}});
page.setDefaultTimeout(10000);const checks={},external=[];
page.on('request',r=>{const u=new URL(r.url());if(/^https?:$/.test(u.protocol)&&!['localhost','127.0.0.1','proto-c.localhost'].includes(u.hostname))external.push(u.origin);});
const assert=(v,m)=>{if(!v)throw Error(m);};
const check=async(name,fn)=>{try{await fn();checks[name]='passed';}catch(e){checks[name]='FAIL: '+e.message.split('\n')[0];await page.screenshot({path:out+'/fail-'+Object.keys(checks).length+'.png'});}};
const grid=async query=>{await page.goto(base+'/findings?'+query);await page.getByTestId('grid-row').first().waitFor();await page.waitForTimeout(300);};
await check('saved view persists filters and columns; owner can delete it',async()=>{
  await grid('status=open&module=compliance&columns=severity,title,resource,status');
  await page.getByTestId('view-save').click();await page.getByLabel('View name').fill('C acceptance view');await page.getByRole('button',{name:'Save view',exact:true}).last().click();
  await page.getByRole('button',{name:'C acceptance view',exact:true}).waitFor();
  await page.goto(base+'/');await page.getByTestId('tile-open').waitFor();await page.keyboard.press('Meta+k');await page.getByRole('button',{name:'View: C acceptance view',exact:true}).click();
  await page.getByTestId('grid-row').first().waitFor();assert(locationValue(page,'module')==='compliance','view filter missing from URL');assert(locationValue(page,'columns')?.includes('resource'),'view columns missing');
  await page.reload();await page.getByTestId('grid-row').first().waitFor();assert(await page.locator('.ant-table-thead th').count()===5,'visible columns did not survive reload');
  await page.getByRole('button',{name:'Delete view C acceptance view',exact:true}).click();await page.getByRole('button',{name:'C acceptance view',exact:true}).waitFor({state:'hidden'});
});
await check('header sort is a server sort and remains in the URL',async()=>{
  await grid('status=open');await page.getByRole('columnheader',{name:'Finding',exact:true}).click();await page.waitForTimeout(450);assert(locationValue(page,'sort')==='title','sort was not written to URL');
});
await check('comfortable density changes native table row height',async()=>{
  const before=await page.getByTestId('grid-row').first().evaluate(e=>e.getBoundingClientRect().height);
  await page.getByText('Comfortable',{exact:true}).click();await page.waitForTimeout(400);const after=await page.getByTestId('grid-row').first().evaluate(e=>e.getBoundingClientRect().height);assert(after>before,'density did not change row height');
});
await check('all 12,000 findings scroll to the actual final row with <=80 DOM rows',async()=>{
  await grid('sort=id&order=asc');assert((await page.getByTestId('grid-total').innerText()).startsWith('12,000'),'not all 12,000 findings');
  await page.getByTestId('grid').evaluate(e=>{e.scrollTop=e.scrollHeight;});await page.waitForTimeout(1200);
  const last=await page.getByTestId('grid-row').last().getAttribute('data-row-key');assert(last==='F-12000','last row was '+last);assert(await page.getByTestId('grid-row').count()<=80,'too many DOM rows');
});
await check('a deadline earlier today is marked late, not due today',async()=>{
  await grid('due=overdue&sort=due&order=desc');
  assert(/late/i.test(await page.getByTestId('grid-row').first().innerText()),'overdue row is not labelled late');
});
await check('select-all-matching above 500 is refused clearly by the server',async()=>{
  await grid('sort=id&order=asc');
  await page.getByTestId('select-all-matching').click();await page.getByTestId('bulk-request').click();await page.getByTestId('request-reason').fill('Boundary check: all matching findings');await page.getByTestId('request-submit').click();await page.getByText(/One request holds up to 500/).waitFor();await page.getByRole('button',{name:'Cancel',exact:true}).click();
});
await check('no-match, error and Retry are distinct, and Retry recovers',async()=>{
  await page.goto(base+'/findings?q=no-match-for-c-acceptance');await page.getByText('No match for these filters',{exact:true}).waitFor();
  await page.route('**/api/findings?**',r=>r.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'Acceptance test outage'})}));
  await page.goto(base+'/findings?q=temporary-outage');await page.getByRole('button',{name:'Retry',exact:true}).waitFor();await page.unrouteAll({behavior:'wait'});await page.getByRole('button',{name:'Retry',exact:true}).click();await page.getByText('No match for these filters',{exact:true}).waitFor();
});
await check('command palette switches person and theme; a viewer cannot save a view',async()=>{
  await page.keyboard.press('Meta+k');await page.getByRole('button',{name:'Switch person: Vera Ong',exact:true}).click();await page.getByTestId('view-save').waitFor();assert(await page.getByTestId('view-save').isDisabled(),'viewer can save a view');
  await page.keyboard.press('Meta+k');await page.getByRole('button',{name:'Switch theme',exact:true}).click();assert(await page.locator('html').getAttribute('data-theme')==='dark','theme did not switch');
});
await check('390px overview has no horizontal overflow or external requests',async()=>{
  await page.setViewportSize({width:390,height:844});await page.goto(base+'/');await page.getByTestId('tile-open').waitFor();await page.waitForTimeout(500);const width=await page.evaluate(()=>document.documentElement.scrollWidth);assert(width<=390,'horizontal overflow: '+width);assert(external.length===0,'external requests: '+external.join(', '));await page.screenshot({path:out+'/mobile.png'});
});
function locationValue(page,key){return new URL(page.url()).searchParams.get(key);}
writeFileSync(out+'/result.json',JSON.stringify({checks,external},null,2));console.log(JSON.stringify(checks,null,2));await browser.close();
if(Object.values(checks).some(s=>s.startsWith('FAIL')))process.exitCode=1;

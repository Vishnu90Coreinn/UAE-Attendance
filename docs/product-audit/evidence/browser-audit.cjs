// Credential-free audit harness. Supply AUDIT_USER/AUDIT_PASSWORD only through process environment.
// Uses installed Chrome and an external Playwright package; never saves cookies, tokens, or response bodies.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.AUDIT_PLAYWRIGHT);
const base = 'http://localhost:5273';
const routes = ['dashboard','workers','attendance','payroll','deductions','leave','my-attendance','my-leave','my-letters','my-profile','staff','staff-payroll','staff-leave','invoices','finance','finance/setup','finance/bills','finance/vat','finance/books','finance/petty-cash','my-expenses','finance/cheques','finance/payees','finance/partners','finance/reports','finance/accounts','finance/expenses','finance/income','letters','progress','users','settings'];
(async()=>{
 const browser = await chromium.launch({channel:'chrome',headless:true});
 const context = await browser.newContext({viewport:{width:1440,height:1000}});
 const page = await context.newPage();
 const output = {date:'2026-11-26',accountLabel:process.env.AUDIT_LABEL,engine:'Playwright 1.65.1 / installed Chrome (MCP unavailable)',visits:[],errors:[],failedRequests:[]};
 page.on('pageerror',e=>output.errors.push({type:e.name,message:e.message.replace(/https?:\/\/\S+/g,'[url]').slice(0,220)}));
 page.on('requestfailed',r=>output.failedRequests.push({path:new URL(r.url()).pathname,error:r.failure()?.errorText}));
 page.on('response',r=>{if(r.status()>=400)output.failedRequests.push({path:new URL(r.url()).pathname,status:r.status()});});
 await page.goto(base+'/login');
 await page.waitForTimeout(1200);
 if(process.env.AUDIT_LABEL==='HR') await page.screenshot({path:path.join(__dirname,'login-desktop.png')});
 await page.getByLabel(/username/i).fill(process.env.AUDIT_USER);
 await page.getByLabel(/^password$/i).fill(process.env.AUDIT_PASSWORD);
 await page.getByRole('button',{name:/sign in/i}).click();
 await page.waitForURL(u=>!u.pathname.includes('/login'),{timeout:20000}).catch(()=>{});
 output.loginAlert = await page.getByRole('alert').allTextContents();
 output.login = {passed:!page.url().includes('/login'),path:new URL(page.url()).pathname};
 if(output.login.passed){
  for(const route of routes){
   for(const viewport of [{width:1440,height:1000},{width:768,height:1024},{width:390,height:844}]){
    await page.setViewportSize(viewport);
    const start=Date.now();
    await page.goto(base+'/'+route,{waitUntil:'networkidle',timeout:25000}).catch(()=>{});
    const metrics=await page.evaluate(()=>({path:location.pathname,headingCount:document.querySelectorAll('main h1, main h2').length,horizontalOverflow:document.documentElement.scrollWidth>innerWidth+2,inputs:document.querySelectorAll('main input,main select,main textarea').length,buttons:document.querySelectorAll('main button').length,dialogs:document.querySelectorAll('[role=dialog]').length,denied:/access denied|not authorized|do not have permission|not permitted/i.test(document.body.innerText)}));
    output.visits.push({requested:'/'+route,viewport,...metrics,elapsedMs:Date.now()-start});
    fs.writeFileSync(path.join(__dirname,'browser-'+process.env.AUDIT_LABEL+'.json'),JSON.stringify(output,null,2));
   }
  }
 }
 fs.writeFileSync(path.join(__dirname,'browser-'+process.env.AUDIT_LABEL+'.json'),JSON.stringify(output,null,2));
 await browser.close();
 console.log(JSON.stringify({account:output.accountLabel,login:output.login,visits:output.visits.length,pageErrors:output.errors.length,failedRequests:output.failedRequests.length}));
})().catch(e=>{console.error(e.name+': '+e.message);process.exitCode=1;});

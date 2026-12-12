const fs=require('node:fs');const path=require('node:path');const{chromium}=require(process.env.AUDIT_PLAYWRIGHT);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});const page=await context.newPage();
 const result={date:'2026-11-26',role:'Manager',console:[],failedRequests:[],pages:[],keyboard:[]};let currentRoute='/login';
 page.on('console',m=>{if(['error','warning'].includes(m.type())){const l=m.location();result.console.push({route:currentRoute,type:m.type(),source:l.url?new URL(l.url).pathname:null,line:l.lineNumber,messageWithheld:'Content omitted to avoid recording business data'});}});
 page.on('response',r=>{if(r.status()>=400)result.failedRequests.push({route:currentRoute,path:new URL(r.url()).pathname,status:r.status()});});
 page.on('requestfailed',r=>result.failedRequests.push({route:currentRoute,path:new URL(r.url()).pathname,error:r.failure()?.errorText}));
 await page.goto('http://localhost:5273/login');await page.getByLabel(/username/i).fill(process.env.AUDIT_USER);await page.getByLabel(/^password$/i).fill(process.env.AUDIT_PASSWORD);const logged=page.waitForResponse(r=>r.url().endsWith('/api/auth/login'));await page.getByRole('button',{name:/sign in/i}).click();await logged;await page.waitForTimeout(1000);
 for(const route of ['dashboard','workers','attendance','payroll','deductions','leave','staff','staff-payroll','staff-leave','invoices','finance','finance/setup','finance/bills','finance/vat','finance/books','finance/petty-cash','finance/cheques','finance/payees','finance/partners','finance/reports','finance/accounts','finance/expenses','finance/income','letters','progress','users','settings']){
  currentRoute='/'+route;await page.goto('http://localhost:5273/'+route,{waitUntil:'networkidle'});await page.waitForTimeout(400);
  result.pages.push({route:currentRoute,...await page.evaluate(()=>({visibleUnlabeledInputs:[...document.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(e=>e.getBoundingClientRect().width>0&&!(e.labels?.length||e.getAttribute('aria-label')||e.getAttribute('aria-labelledby'))).length,headingCount:document.querySelectorAll('h1,h2').length}))});
 }
 currentRoute='/workers?new=1';await page.goto('http://localhost:5273/workers?new=1',{waitUntil:'networkidle'});const dialog=page.getByRole('dialog');await dialog.waitFor();
 result.keyboard.push({test:'Initial focus inside worker dialog',passed:await dialog.evaluate(e=>e.contains(document.activeElement))});
 for(let i=0;i<35;i++)await page.keyboard.press('Tab');
 result.keyboard.push({test:'Repeated Tab stays inside worker dialog',passed:await dialog.evaluate(e=>e.contains(document.activeElement))});
 await page.keyboard.press('Escape');result.keyboard.push({test:'Escape closes worker dialog',passed:await page.getByRole('dialog').count()===0});
 fs.writeFileSync(path.join(__dirname,'console-accessibility-results.json'),JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify({pages:result.pages.length,consoleMessages:result.console.length,requests:result.failedRequests.length,keyboard:result.keyboard}));
})().catch(e=>{console.error(e.name+': '+e.message);process.exitCode=1;});

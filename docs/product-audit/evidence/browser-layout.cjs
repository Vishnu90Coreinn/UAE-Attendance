const fs=require('node:fs');const path=require('node:path');const{chromium}=require(process.env.AUDIT_PLAYWRIGHT);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});const context=await browser.newContext({reducedMotion:'reduce'});const page=await context.newPage();
 await page.setViewportSize({width:390,height:844});await page.goto('http://localhost:5273/login',{waitUntil:'networkidle'});await page.waitForTimeout(1000);await page.screenshot({path:path.join(__dirname,'login-phone.png')});
 await page.setViewportSize({width:1440,height:1000});await page.waitForTimeout(500);await page.screenshot({path:path.join(__dirname,'login-desktop.png')});
 await page.getByLabel(/username/i).fill(process.env.AUDIT_USER);await page.getByLabel(/^password$/i).fill(process.env.AUDIT_PASSWORD);const logged=page.waitForResponse(r=>r.url().endsWith('/api/auth/login'));await page.getByRole('button',{name:/sign in/i}).click();await logged;await page.waitForTimeout(1200);
 const out={date:'2026-11-26',role:'Manager',checks:[]};
 for(const [route,width]of[['workers',390],['workers',768],['progress',768]]){
  await page.setViewportSize({width,height:1000});await page.goto('http://localhost:5273/'+route,{waitUntil:'networkidle'});await page.waitForTimeout(1500);
  const geometry=await page.evaluate(()=>({innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+2,elements:[...document.querySelectorAll('main *')].map(e=>({tag:e.tagName,role:e.getAttribute('role'),class:e.className?.baseVal??e.className,left:Math.round(e.getBoundingClientRect().left),right:Math.round(e.getBoundingClientRect().right)})).filter(e=>e.right>innerWidth+2||e.left< -2).slice(0,20)}));out.checks.push({route,width,...geometry});
 }
 await page.setViewportSize({width:1440,height:1000});await page.goto('http://localhost:5273/workers?new=1',{waitUntil:'networkidle'});const dialog=page.getByRole('dialog');await dialog.waitFor();await dialog.getByLabel('Worker ID',{exact:true}).fill('AUDIT-DEMO');await dialog.getByLabel('Full name',{exact:true}).fill('Audit Synthetic Worker');await dialog.getByLabel('Designation',{exact:true}).fill('Synthetic QA');await dialog.getByLabel('Base hourly rate (AED)',{exact:true}).fill('10');
 await dialog.screenshot({path:path.join(__dirname,'synthetic-worker-form.png'),mask:[dialog.getByText(/Leave blank to use the company rate/)]});
 fs.writeFileSync(path.join(__dirname,'layout-results.json'),JSON.stringify(out,null,2));await browser.close();console.log(JSON.stringify(out.checks.map(({route,width,scrollWidth,overflow})=>({route,width,scrollWidth,overflow}))));
})().catch(e=>{console.error(e.name+': '+e.message);process.exitCode=1;});

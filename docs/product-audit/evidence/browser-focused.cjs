const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.AUDIT_PLAYWRIGHT);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 const page=await context.newPage();
 const result={date:'2026-11-26',label:process.env.AUDIT_LABEL,login:null,pages:[],dialogs:[],errors:[]};
 page.on('pageerror',e=>result.errors.push({name:e.name,message:e.message.slice(0,160)}));
 await page.goto('http://localhost:5273/login');
 await page.getByLabel(/username/i).fill(process.env.AUDIT_USER);
 await page.getByLabel(/^password$/i).fill(process.env.AUDIT_PASSWORD);
 const loginWait=page.waitForResponse(r=>r.url().endsWith('/api/auth/login'));
 await page.getByRole('button',{name:/sign in/i}).click();
 const response=await loginWait;
 if(response.ok()){
  const data=await response.json();
  result.login={status:response.status(),role:data.user.role,linkedEmployee:!!data.user.employeeId,canSubmitExpenses:!!data.user.canSubmitExpenses};
 }else{result.login={status:response.status()};}
 await page.waitForTimeout(1500);
 const modules=['Manager','Administrator','Viewer'].includes(process.env.AUDIT_LABEL) ? ['workers','attendance','payroll','deductions','leave','staff','staff-payroll','staff-leave','invoices','finance/expenses','finance/income','finance/bills','finance/cheques','finance/payees','finance/partners','finance/accounts','finance/books','finance/vat','letters','progress','users','settings'] : process.env.AUDIT_LABEL==='Supervisor' ? ['workers','attendance','leave','progress','dashboard','finance'] : ['my-attendance','my-leave','my-letters','my-profile','my-expenses','workers','finance'];
 for(const module of modules){
  await page.goto('http://localhost:5273/'+module,{waitUntil:'networkidle',timeout:20000}).catch(()=>{});
  await page.waitForTimeout(800);
  const state=await page.evaluate(()=>({path:location.pathname,headingCount:document.querySelectorAll('h1,h2').length,denied:/do not have access|access denied|not authorized|do not have permission/i.test(document.body.innerText),loading:/Checking your session|Loading\.\.\./.test(document.body.innerText),error:!!document.querySelector('[role=alert]'),overflow:document.documentElement.scrollWidth>innerWidth+2}));
  result.pages.push({requested:'/'+module,...state});
  if(process.env.AUDIT_LABEL==='Manager'&&!state.denied&&state.path!='/login'){
   const candidate=page.getByRole('button',{name:/^(add worker|new worker|add employee|new invoice|add invoice|new expense|add expense|new income|add income|new bill|add bill|new cheque|add cheque|add payee|new payee|add partner|new partner|new account|add account|new project|add project|add user|new user|add deduction|new deduction|new leave|add leave)$/i}).first();
   if(await candidate.count()){
    const action=await candidate.innerText();
    await candidate.click();
    await page.waitForTimeout(500);
    const dialog=page.getByRole('dialog').last();
    const open=await dialog.count();
    result.dialogs.push({module,action,opened:!!open,inputCount:open?await dialog.locator('input,select,textarea').count():null});
    if(open&&module==='workers')await dialog.screenshot({path:path.join(__dirname,'worker-form-redacted.png'),mask:[dialog.locator('input,select,textarea')]});
    const cancel=page.getByRole('button',{name:/^(cancel|close)$/i}).last();
    if(await cancel.count())await cancel.click();else await page.keyboard.press('Escape');
   }
  }
  fs.writeFileSync(path.join(__dirname,'focused-'+process.env.AUDIT_LABEL+'.json'),JSON.stringify(result,null,2));
 }
 await browser.close();
 console.log(JSON.stringify({label:result.label,login:result.login,pages:result.pages.length,dialogs:result.dialogs.length,errors:result.errors.length}));
})().catch(e=>{console.error(e.name+': '+e.message);process.exitCode=1;});

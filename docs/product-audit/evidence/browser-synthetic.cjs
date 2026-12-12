// Only creates and removes its own marked fictional worker; never changes existing personnel/financial records.
const fs=require('node:fs');const path=require('node:path');
const {chromium}=require(process.env.AUDIT_PLAYWRIGHT);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 const page=await context.newPage();const results={date:'2026-11-26',cases:[]};
 await page.goto('http://localhost:5273/login');
 await page.getByLabel(/username/i).fill(process.env.AUDIT_USER);await page.getByLabel(/^password$/i).fill(process.env.AUDIT_PASSWORD);
 const login=page.waitForResponse(r=>r.url().endsWith('/api/auth/login'));await page.getByRole('button',{name:/sign in/i}).click();
 const auth=await(await login).json();const token=auth.token;
 await page.waitForTimeout(1500);
 let createdId=null;
 try{
  await page.goto('http://localhost:5273/workers?new=1',{waitUntil:'networkidle'});
  const dialog=page.getByRole('dialog');await dialog.waitFor();
  await dialog.getByRole('button',{name:'Save worker',exact:true}).click();
  const invalid=await dialog.getByRole('alert').count();results.cases.push({id:'LIVE-W01',test:'Blank worker form rejects submit',passed:invalid>0});
  const code='AUDIT-'+Date.now().toString(36).toUpperCase();
  await dialog.getByLabel('Worker ID',{exact:true}).fill(code);
  await dialog.getByLabel('Full name',{exact:true}).fill('Audit Synthetic Worker');
  await dialog.getByLabel('Designation',{exact:true}).fill('Synthetic QA');
  await dialog.getByLabel('Base hourly rate (AED)',{exact:true}).fill('10');
  await dialog.screenshot({path:path.join(__dirname,'synthetic-worker-form.png')});
  const saving=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/workers'&&r.request().method()==='POST',{timeout:15000});
  await dialog.getByRole('button',{name:'Save worker',exact:true}).click();
  const saved=await saving;const body=await saved.json();
  createdId=body.id;results.cases.push({id:'LIVE-W02',test:'Create fictional worker through UI',status:saved.status(),passed:saved.status()===201,syntheticCode:code,syntheticId:createdId});
  const headers={Authorization:'Bearer '+token};
  if(createdId){
   const duplicate=await context.request.post('http://localhost:5273/api/workers',{headers,data:saved.request().postDataJSON()});
   results.cases.push({id:'LIVE-W03',test:'Duplicate synthetic worker code rejected',status:duplicate.status(),passed:duplicate.status()===409||duplicate.status()===400});
   const negative=await context.request.post('http://localhost:5273/api/workers',{headers,data:{...saved.request().postDataJSON(),workerCode:code+'N',hourlyRate:-1}});
   results.cases.push({id:'LIVE-W04',test:'Negative hourly rate rejected by API',status:negative.status(),passed:negative.status()===400});
   if(negative.ok()){const n=await negative.json();if(n.workerCode===code+'N')await context.request.delete('http://localhost:5273/api/workers/'+n.id,{headers});}
   const read=await context.request.get('http://localhost:5273/api/workers/'+createdId,{headers});const worker=await read.json();
   results.cases.push({id:'LIVE-W05',test:'Read persisted fictional worker',status:read.status(),passed:read.ok()&&worker.workerCode===code});
   if(worker.workerCode===code){
    const deleted=await context.request.delete('http://localhost:5273/api/workers/'+createdId,{headers});
    const gone=await context.request.get('http://localhost:5273/api/workers/'+createdId,{headers});
    results.cases.push({id:'LIVE-W06',test:'Delete own synthetic worker and verify absence',status:deleted.status(),readAfter:gone.status(),passed:deleted.ok()&&gone.status()===404});
   }
  }
 }catch(e){results.cases.push({id:'LIVE-W',status:'Blocked',error:e.name+': '+e.message.slice(0,200),syntheticId:createdId});}
 try{
  await page.goto('http://localhost:5273/finance/bills',{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'Enter bill',exact:true}).click();
  const bill=page.getByRole('dialog');await bill.waitFor();
  const selected=await bill.getByLabel('VAT',{exact:true}).locator('option:checked').textContent();
  results.cases.push({id:'LIVE-V01',test:'Fresh bill defaults VAT without explicit choice',selected,observed:true});
  await bill.screenshot({path:path.join(__dirname,'bill-vat-default-redacted.png'),mask:[bill.locator('input,textarea'),bill.getByLabel('Supplier from your list (optional)')]});
  await bill.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.route('**/api/finance/tax-types',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({title:'Synthetic audit tax lookup failure'})}));
  await page.goto('http://localhost:5273/finance/expenses',{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'Add expense',exact:true}).click();
  const expense=page.getByRole('dialog');await expense.waitFor();await page.waitForTimeout(700);
  results.cases.push({id:'LIVE-V02',test:'Tax lookup 503 hides VAT input without visible blocking error',vatInputs:await expense.getByLabel('VAT',{exact:true}).count(),alerts:await expense.getByRole('alert').count(),faultInjected:true});
  await expense.screenshot({path:path.join(__dirname,'expense-tax-failure-redacted.png'),mask:[expense.locator('input,select,textarea')]});
 }catch(e){results.cases.push({id:'LIVE-V',status:'Blocked',error:e.name+': '+e.message.slice(0,200)});}
 fs.writeFileSync(path.join(__dirname,'synthetic-results.json'),JSON.stringify(results,null,2));await browser.close();console.log(JSON.stringify(results));
})().catch(e=>{console.error(e.name+': '+e.message);process.exitCode=1;});

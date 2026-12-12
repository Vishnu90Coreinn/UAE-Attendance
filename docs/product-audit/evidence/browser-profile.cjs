const fs=require('node:fs');const path=require('node:path');const{chromium}=require(process.env.AUDIT_PLAYWRIGHT);
(async()=>{
 const base='http://localhost:5210';const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:process.env.AUDIT_USER,password:process.env.AUDIT_PASSWORD})});const auth=await login.json();if(!login.ok)throw Error('Login failed');
 const headers={Authorization:'Bearer '+auth.token,'Content-Type':'application/json'};const code='AUDIT-'+Date.now().toString(36).toUpperCase();
 const created=await fetch(base+'/api/workers',{method:'POST',headers,body:JSON.stringify({workerCode:code,fullName:'Audit Synthetic Profile',designation:'Synthetic QA',monthlySalary:2400,hourlyRate:10})});const worker=await created.json();if(!created.ok||worker.workerCode!==code)throw Error('Synthetic profile fixture not created');
 const result={date:'2026-11-26',role:'Manager',syntheticCode:code,visits:[]};let browser;
 try{
  browser=await chromium.launch({channel:'chrome',headless:true});const context=await browser.newContext({reducedMotion:'reduce'});await context.addInitScript(token=>localStorage.setItem('hrpayroll.authToken',token),auth.token);const page=await context.newPage();
  for(const width of[1440,768,390]){
   await page.setViewportSize({width,height:1000});await page.goto('http://localhost:5273/workers/'+worker.id,{waitUntil:'networkidle'});await page.waitForTimeout(400);
   const count=await page.getByRole('tab').count();const states=[];
   for(let i=0;i<count;i++){await page.getByRole('tab').nth(i).click();await page.waitForTimeout(150);states.push({tab:i,error:await page.getByRole('alert').count()>0});}
   result.visits.push({width,path:new URL(page.url()).pathname,tabCount:count,states,...await page.evaluate(()=>({headingCount:document.querySelectorAll('h1,h2,h3').length,overflow:document.documentElement.scrollWidth>innerWidth+2}))});
  }
 }finally{
  if(browser)await browser.close();const deleted=await fetch(base+'/api/workers/'+worker.id,{method:'DELETE',headers});const gone=await fetch(base+'/api/workers/'+worker.id,{headers});result.cleanup={deleteStatus:deleted.status,readAfter:gone.status,passed:deleted.ok&&gone.status===404};fs.writeFileSync(path.join(__dirname,'profile-results.json'),JSON.stringify(result,null,2));
 }
 console.log(JSON.stringify(result));
})().catch(e=>{console.error(e.name+': '+e.message);process.exitCode=1;});

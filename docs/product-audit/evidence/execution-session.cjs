// Audit tooling only. Credentials supplied in memory; never serialize private options, tokens or browser storage.
const fs=require('node:fs/promises');
const pw=require('C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
exports.create=async function(options){
 const s={apiBase:'http://localhost:5211',web:'http://127.0.0.1:5274',evidence:'D:/GitHubRepository/UAE-Attendance/docs/product-audit/evidence',users:{},pages:{},contexts:[]};
 s.results=JSON.parse(await fs.readFile(s.evidence+'/execution-live-results.json','utf8'));
 s.browser=await pw.chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 s.flush=async()=>fs.writeFile(s.evidence+'/execution-live-results.json',JSON.stringify(s.results,null,2));
 s.record=async(id,module,scenario,passed,expected,actual,channel='browser')=>{s.results.cases.push({id,module,scenario,status:passed?'Passed':'Failed',expected,actual,channel});await s.flush();};
 s.act=async(page,path,method,action)=>{const results=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()===method,{timeout:6000}),action()]);return results[0];};
 s.api=async(method,path,data,role='Administrator')=>{const r=await fetch(s.apiBase+path,{method,headers:{Authorization:'Bearer '+s.users[role].token,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,body:(r.headers.get('content-type')||'').includes('json')?await r.json():await r.text(),headers:Object.fromEntries(r.headers)};};
 for(const role of['Administrator','Viewer','Manager','HR','Supervisor','Employee']){
  const username=role==='Administrator'?options.username:'audit-'+role.toLowerCase();
  const password=role==='Administrator'?options.password:role==='Supervisor'?options.supervisorPassword:options.rolePassword;
  const r=await fetch(s.apiBase+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  const body=await r.json();if(r.status!==200)throw Error('Resume login '+role+' returned '+r.status);
  s.users[role]={username,password,token:body.token,id:body.user.id};
 }
 s.open=async(role,path)=>{
  const ctx=await s.browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});ctx.setDefaultTimeout(7000);ctx.setDefaultNavigationTimeout(12000);s.contexts.push(ctx);const page=await ctx.newPage();s.pages[role]=page;
  page.on('pageerror',e=>s.results.console.push({role,type:'pageerror',text:e.message}));
  page.on('console',m=>{if(['error','warning'].includes(m.type()))s.results.console.push({role,type:m.type(),url:page.url(),text:m.text().slice(0,300)});});
  page.on('response',r=>{s.results.traffic=s.results.traffic||[];s.results.traffic.push({role,path:new URL(r.url()).pathname,status:r.status(),method:r.request().method(),at:new Date().toISOString()});if(r.status()>=400)s.results.network.push({role,path:new URL(r.url()).pathname,status:r.status(),method:r.request().method()});});
  await page.goto(s.web+'/login');await page.getByLabel('Username',{exact:true}).fill(s.users[role].username);await page.getByLabel('Password',{exact:true}).fill(s.users[role].password);
  const wait=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login');await page.getByRole('button',{name:'Sign in',exact:true}).click();const login=await wait;const body=await login.json();
  await page.waitForURL(u=>u.pathname!=='/login',{timeout:8000});
  if(!s.results.cases.some(c=>c.id==='EX-AUTH-'+role))await s.record('EX-AUTH-'+role,'Authentication','Browser login as '+role,login.status()===200&&body.user.role===role,'HTTP200; correct role',{status:login.status(),role:body.user.role});
  if(path)await page.goto(s.web+path,{waitUntil:'networkidle'});return page;
 };
 s.shot=async(name,page)=>{await page.screenshot({path:s.evidence+'/'+name,fullPage:true,mask:[page.locator('input[type=password]')]});s.results.screenshots.push({file:name,url:page.url(),viewport:page.viewportSize(),synthetic:true});await s.flush();};
 s.checkpoint=async(module,note)=>{await s.flush();const cases=s.results.cases.filter(c=>c.module===module),summary=cases.reduce((a,c)=>(a[c.status]=(a[c.status]||0)+1,a),{});await fs.appendFile(s.evidence+'/../AUDIT_PROGRESS.md','\n- Execution checkpoint '+module+': '+JSON.stringify(summary)+'. '+note+' Evidence: evidence/execution-live-results.json.\n');await fs.appendFile(s.evidence+'/../QA_TEST_RESULTS.md','\n### Execution continuation: '+module+'\n\n'+note+' Results: '+JSON.stringify(summary)+'. Cases: '+cases.map(c=>c.id).join(', ')+'. [Live evidence](evidence/execution-live-results.json).\n');};
 return s;
};

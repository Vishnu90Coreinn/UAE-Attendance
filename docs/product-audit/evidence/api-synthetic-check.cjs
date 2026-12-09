const fs=require('node:fs');const path=require('node:path');
(async()=>{
 const base='http://localhost:5210';const result={date:'2026-11-26',cases:[]};
 async function login(user,password){const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:user,password})});const x=await r.json();if(!r.ok)throw Error('Login failed '+r.status);return x.token;}
 const manager=await login(process.env.AUDIT_USER,process.env.AUDIT_PASSWORD);
 const supervisor=await login(process.env.AUDIT_SUP_USER,process.env.AUDIT_SUP_PASSWORD);
 const employee=await login(process.env.AUDIT_EMP_USER,process.env.AUDIT_EMP_PASSWORD);
 const hr=await login(process.env.AUDIT_HR_USER,process.env.AUDIT_HR_PASSWORD);
 async function send(method,url,token,data){return fetch(base+url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});}
 const code='AUDIT-'+Date.now().toString(36).toUpperCase();
 const input={workerCode:code,fullName:'Audit Synthetic Contract',designation:'Synthetic QA',hourlyRate:-1,monthlySalary:null,isActive:true,passportNumber:'SYNTHETICONLY',notes:'Fictional audit marker'};
 let r=await send('POST','/api/workers',manager,input);
 result.cases.push({id:'LIVE-C01',test:'Hourly-only negative rate rejected',status:r.status,passed:r.status===400});
 r=await send('POST','/api/workers',manager,{...input,monthlySalary:2400});const created=await r.json();
 result.cases.push({id:'LIVE-C02',test:'Monthly salary is authoritative; conflicting hourly rate normalized',status:r.status,normalizedHourlyRate:created.hourlyRate,passed:r.status===201&&created.hourlyRate===10});
 if(created.id&&created.workerCode===code){
  try{
   for(const [role,token]of[['Supervisor',supervisor],['HR',hr],['Employee',employee]]){
    const read=await send('GET','/api/workers/'+created.id,token);let body={};try{body=await read.json();}catch{}
    result.cases.push({id:'LIVE-A-'+role,test:'Synthetic worker role read',role,status:read.status,passportFieldPresent:typeof body.passportNumber==='string'&&body.passportNumber.length>0,payRedacted:body.hourlyRate===null||!('hourlyRate'in body)});
   }
   const denied=await send('DELETE','/api/workers/'+created.id,supervisor);
   result.cases.push({id:'LIVE-A-DELETE',test:'Supervisor cannot delete synthetic worker',status:denied.status,passed:denied.status===403});
  }finally{
   const cleanup=await send('DELETE','/api/workers/'+created.id,manager);const absence=await send('GET','/api/workers/'+created.id,manager);
   result.cases.push({id:'LIVE-CLEANUP',test:'Own fictional contract record removed',status:cleanup.status,readAfter:absence.status,passed:absence.status===404});
  }
 }
 const old=JSON.parse(fs.readFileSync(path.join(__dirname,'synthetic-results.json')));
 for(const c of old.cases.filter(x=>x.syntheticCode)){
  for(const suffix of['','N']){
   const read=await send('GET','/api/workers?q='+encodeURIComponent(c.syntheticCode+suffix),manager);const x=await read.json();const rows=Array.isArray(x)?x:Array.isArray(x.items)?x.items:[];
   result.cases.push({id:'LIVE-OLD-CLEANUP'+suffix,test:'Earlier exact synthetic code absent',passed:!rows.some(w=>w.workerCode===c.syntheticCode+suffix)});
  }
 }
 fs.writeFileSync(path.join(__dirname,'api-synthetic-results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
})().catch(e=>{console.error(e.name+': '+e.message);process.exitCode=1;});

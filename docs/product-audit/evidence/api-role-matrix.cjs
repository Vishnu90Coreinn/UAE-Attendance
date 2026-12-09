const fs=require('node:fs');const path=require('node:path');
(async()=>{
 const base='http://localhost:5210';const out={date:'2026-11-26',checks:[]};
 const roles=['Administrator','Manager','Supervisor','HR','Viewer','Employee'];
 for(const role of roles){
  const key=role.toUpperCase();const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:process.env['AUDIT_'+key+'_USER'],password:process.env['AUDIT_'+key+'_PASSWORD']})});
  const auth=await login.json();out.checks.push({role,test:'Login role matches account',status:login.status,returnedRole:auth.user?.role,passed:login.ok&&auth.user?.role===role});
  if(!login.ok)continue;
  const headers={Authorization:'Bearer '+auth.token,'Content-Type':'application/json'};
  const manager=['Administrator','Manager'].includes(role);
  const read=await fetch(base+'/api/users',{headers});out.checks.push({role,test:'User administration read boundary',status:read.status,expected:manager?200:403,passed:read.status===(manager?200:403)});
  const create=await fetch(base+'/api/workers',{method:'POST',headers,body:JSON.stringify({workerCode:'AUDIT-INVALID',fullName:'',designation:'',hourlyRate:-1})});out.checks.push({role,test:'Worker create gate with deliberately invalid fictional input',status:create.status,expected:manager?400:403,passed:create.status===(manager?400:403)});
  const remove=await fetch(base+'/api/workers/-2147483647',{method:'DELETE',headers});out.checks.push({role,test:'Worker delete gate on nonexistent negative ID',status:remove.status,expected:manager?404:403,passed:remove.status===(manager?404:403)});
 }
 for(const [label,headers]of[['anonymous',{}],['invalidBearer',{Authorization:'Bearer invalid-audit-token'}]]){const r=await fetch(base+'/api/workers',{headers});out.checks.push({role:label,test:'Authentication boundary',status:r.status,expected:401,passed:r.status===401});}
 fs.writeFileSync(path.join(__dirname,'api-role-matrix.json'),JSON.stringify(out,null,2));console.log(JSON.stringify({checks:out.checks.length,passed:out.checks.filter(c=>c.passed).length,failed:out.checks.filter(c=>!c.passed)}));
})().catch(e=>{console.error(e.name+': '+e.message);process.exitCode=1;});

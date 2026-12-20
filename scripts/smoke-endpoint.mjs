#!/usr/bin/env node
/** Read-only canonical Worker smoke checks. Sends GET and OPTIONS only. */
import { randomUUID } from 'node:crypto';
const DEFAULT_BASE_URL = 'https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev';
const DEFAULT_ALLOWED_ORIGINS = ['https://nasgor69.com','https://app.nasgor69.com','https://www.nasgor69.com'];
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 10000);
const baseUrl = new URL(process.env.BASE_URL || DEFAULT_BASE_URL);
if (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost') throw new Error('BASE_URL must use HTTPS (localhost is allowed).');
const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS ? process.env.CORS_ALLOWED_ORIGINS.split(',').map((x)=>x.trim()).filter(Boolean) : DEFAULT_ALLOWED_ORIGINS;
const results = [];
function endpoint(path){ return new URL(path,baseUrl).toString(); }
async function request(path,options={}){
 const startedAt=performance.now();
 const response=await fetch(endpoint(path),{...options,signal:AbortSignal.timeout(TIMEOUT_MS),redirect:'follow'});
 const bodyText=await response.text(); let json=null;
 try{json=bodyText?JSON.parse(bodyText):null;}catch{/* non-JSON */}
 return {response,bodyText,json,elapsedMs:Math.round((performance.now()-startedAt)*100)/100};
}
async function check(name,fn){
 const startedAt=performance.now();
 try{results.push({name,status:'PASS',...(await fn())});}
 catch(error){results.push({name,status:'FAIL',error:String(error?.message||error),elapsedMs:Math.round((performance.now()-startedAt)*100)/100});}
}
function assert(condition,message){if(!condition)throw new Error(message);}
await check('1 GET /api/health',async()=>{
 const {response,elapsedMs,json}=await request('/api/health');
 assert(response.status===200,`expected HTTP 200, received ${response.status}`);
 assert(json&&json.authConfigured===true,'authConfigured must be true');
 assert(json.dataToolsConfigured===true,'dataToolsConfigured must be true');
 return {httpStatus:response.status,elapsedMs,authConfigured:json.authConfigured,dataToolsConfigured:json.dataToolsConfigured,anthropicModel:json.anthropicModel||null};
});
await check('2 GET /api/front requires authentication',async()=>{
 const {response,elapsedMs}=await request('/api/front');
 assert(response.status===401,`expected HTTP 401 without token, received ${response.status}`);
 return {httpStatus:response.status,elapsedMs};
});
await check('3 missing asset returns real 404, not HTML',async()=>{
 const path=`/assets/__smoke_missing_${randomUUID()}.js`;
 const {response,elapsedMs}=await request(path); const contentType=response.headers.get('content-type')||'';
 assert(response.status===404,`expected HTTP 404, received ${response.status}`);
 assert(!/text\/html/i.test(contentType),`missing asset returned HTML: ${contentType}`);
 return {httpStatus:response.status,elapsedMs,contentType:contentType||null};
});
await check('4 GET / returns application HTML',async()=>{
 const {response,elapsedMs}=await request('/'); const contentType=response.headers.get('content-type')||'';
 assert(response.status===200,`expected HTTP 200, received ${response.status}`);
 assert(/text\/html/i.test(contentType),`expected text/html, received ${contentType||'(missing)'}`);
 return {httpStatus:response.status,elapsedMs,contentType};
});
await check('5 GET /api/mutation-history returns auth-gated JSON',async()=>{
 const {response,elapsedMs,json}=await request('/api/mutation-history');
 assert(response.status===401,`expected HTTP 401 without token, received ${response.status}`);
 assert(json&&typeof json==='object'&&!Array.isArray(json),'response must be a JSON object');
 return {httpStatus:response.status,elapsedMs,measurement:'unauthenticated route/auth-gate latency only; not D1/Supabase latency'};
});
for(const origin of allowedOrigins){
 await check(`CORS OPTIONS allows ${origin}`,async()=>{
  const {response,elapsedMs}=await request('/api/health',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization,content-type'}});
  const allowOrigin=response.headers.get('access-control-allow-origin');
  assert(response.status===200,`expected HTTP 200, received ${response.status}`);
  assert(allowOrigin===origin||allowOrigin==='*',`Access-Control-Allow-Origin mismatch: expected ${origin}, received ${allowOrigin||'(missing)'}`);
  return {httpStatus:response.status,elapsedMs,origin,allowOrigin};
 });
}
await check('9 GET /sw.js has no-cache policy',async()=>{
 const {response,elapsedMs}=await request('/sw.js'); const cacheControl=response.headers.get('cache-control')||'';
 assert(response.status===200,`expected HTTP 200, received ${response.status}`);
 assert(/no-cache|no-store|max-age=0/i.test(cacheControl),`unexpected cache-control: ${cacheControl||'(missing)'}`);
 return {httpStatus:response.status,elapsedMs,cacheControl};
});
await check('10 GET /index.html is HTML with no-cache policy',async()=>{
 const {response,elapsedMs,bodyText}=await request('/index.html');
 const contentType=response.headers.get('content-type')||'',cacheControl=response.headers.get('cache-control')||'';
 assert(response.status===200,`expected HTTP 200, received ${response.status}`);
 assert(/text\/html/i.test(contentType),`expected text/html, received ${contentType||'(missing)'}`);
 assert(/<html[\s>]/i.test(bodyText),'response body does not look like HTML');
 assert(/no-cache|no-store|max-age=0/i.test(cacheControl),`unexpected cache-control: ${cacheControl||'(missing)'}`);
 return {httpStatus:response.status,elapsedMs,contentType,cacheControl};
});
const failures=results.filter((x)=>x.status==='FAIL');
const summary={baseUrl:baseUrl.origin,checkedAt:new Date().toISOString(),total:results.length,passed:results.length-failures.length,failed:failures.length,timingsMs:results.filter((x)=>Number.isFinite(x.elapsedMs)).map(({name,elapsedMs,httpStatus})=>({name,elapsedMs,httpStatus})),results};
console.log(JSON.stringify(summary,null,2));
if(failures.length)process.exitCode=1;

import {getPool,transaction} from '../../backend/db.mjs';
import {ApiError,require,field,digest,now,route} from '../../backend/service.mjs';
import {help} from '../../backend/help.mjs';
export const config={path:'/api/*'};
const reads=new Set(['health','state','support/status']);
const writes=new Set('register login logout profile skills/save skills/remove settings messages/send messages/read account/password account/delete projects/create projects/update requests/send requests/respond members/role members/remove support/chat'.split(' '));
function respond(status,data,cookie){const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};if(cookie!==undefined)headers['Set-Cookie']=`skillsync=${cookie}; Path=/; HttpOnly; ${process.env.CREWMATCH_LOCAL_HTTP==='1'?'':'Secure; '}SameSite=Strict; Max-Age=${cookie?604800:0}`;return Response.json(data,{status,headers});}
async function limit(pool,key,maximum,period){const t=now(),bucket=t-t%period;const result=await pool.query('INSERT INTO rate_limits(key,bucket,hits) VALUES($1,$2,1) ON CONFLICT(key,bucket) DO UPDATE SET hits=rate_limits.hits+1 WHERE rate_limits.hits<$3 RETURNING hits',[digest(key),bucket,maximum]);require(result.rowCount,'Too many requests. Please try again later.',429);}
export function createHandler(poolProvider=getPool){return async function handler(request,context){
 try{
  const url=new URL(request.url), path=url.pathname.slice(5),method=request.method;
  require(url.pathname.startsWith('/api/')&&(reads.has(path)||writes.has(path)),'Not found.',404);
  require((reads.has(path)&&method==='GET')||(writes.has(path)&&method==='POST'),'Method not allowed.',405);
  let d={};
  if(method==='POST'){
   require(request.headers.get('origin')===url.origin&&request.headers.get('x-skillsync')==='1','Invalid request origin.',403);
   require(request.headers.get('content-type')?.split(';')[0]==='application/json','JSON required.',415);
   require(Number(request.headers.get('content-length')||0)<=65536,'Request too large.',413);
   const raw=await request.arrayBuffer();require(raw.byteLength>0&&raw.byteLength<=65536,'Invalid request size.',413);try{d=JSON.parse(new TextDecoder().decode(raw));}catch{throw new ApiError(400,'Invalid JSON.');}require(d&&typeof d==='object'&&!Array.isArray(d),'Invalid payload.');
  }
  if(path==='support/status')return respond(200,{mode:'help',state:'disabled',detail:'Built-in CrewMatch help'});
  const pool=await poolProvider();
  if(path==='health'){const r=await pool.query("SELECT value FROM crewmatch_meta WHERE key='schema'");require(r.rows[0]?.value==='5.1','Database setup incomplete.',503);return respond(200,{ok:true,service:'CrewMatch',database:'PostgreSQL',schema:'5.1'});}
  const ip=String(context?.ip||'unknown').slice(0,100);await limit(pool,'general:'+ip,240,60);
  if(path==='login'||path==='register'){
   const email=field(d,'email',254).toLowerCase();await limit(pool,path+':ip:'+ip,path==='login'?30:8,300);await limit(pool,path+':email:'+email,path==='login'?10:4,300);
  }
  // Opportunistic retention cleanup. No cron or paid background service required.
  if(Math.random()<0.02)await pool.query('DELETE FROM rate_limits WHERE bucket<$1',[now()-86400]);
  if(path==='support/chat'){
   await limit(pool,'support:'+ip,15,60);const msg=field(d,'message',1200),h=d.history??[];require(Array.isArray(h)&&h.length<=8&&h.every(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string'&&x.content.length<=2000),'Invalid conversation history.');return respond(200,help(msg,h));
  }
  const token=(request.headers.get('cookie')||'').match(/(?:^|;\s*)skillsync=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]||'';
  const result=await transaction(pool,method==='POST',c=>route(c,path,method,d,token));return respond(200,result.data,result.cookie);
 }catch(e){if(e instanceof ApiError)return respond(e.status,{error:e.message});if(['23505','23503','23514'].includes(e.code))return respond(409,{error:'This action conflicts with an existing record.'});if(e.code==='42P01')return respond(503,{error:'Database setup incomplete. Run database/schema.sql in Neon.'});console.error('CrewMatch API error:',e.code||e.name);return respond(503,{error:'CrewMatch database or server is unavailable. Please try again.'});}
};}
export default createHandler();

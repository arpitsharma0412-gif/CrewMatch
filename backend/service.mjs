import {randomBytes,createHash,pbkdf2,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(pbkdf2), TTL=7*86400;
export class ApiError extends Error {constructor(status,message){super(message);this.status=status;}}
export function require(ok,msg,status=400){if(!ok)throw new ApiError(status,msg);}
export const now=()=>Math.floor(Date.now()/1000);
export const digest=t=>createHash('sha256').update(t).digest('hex');
export async function hashPassword(pw,salt=randomBytes(16).toString('hex')){return salt+':'+(await derive(pw,Buffer.from(salt,'hex'),600000,32,'sha256')).toString('hex');}
export async function checkPassword(pw,stored){if(!/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(stored||''))return false;return timingSafeEqual(Buffer.from(await hashPassword(pw,stored.split(':')[0])),Buffer.from(stored));}
export function field(d,k,limit=200,required=true){let v=d[k]??'';require(typeof v==='string',`Invalid ${k}.`);v=v.trim();require(v.length<=limit&&(!required||v.length),`${k} must be ${required?'1–':'at most '}${limit} characters.`);return v;}
function tags(d,k){const a=d[k]??[];require(Array.isArray(a)&&a.length<=20&&a.every(x=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=40),`Invalid ${k}: maximum 20 tags, 40 characters each.`);return JSON.stringify([...new Set(a.map(x=>x.trim()))]);}
function ident(d,k){const v=d[k];require(Number.isSafeInteger(v)&&v>0&&v<=2147483647,`Invalid ${k}.`);return v;}
const defaults={visibility:'public',bio:true,skills:true,certifications:true,ideas:true,projects:true,links:true,project_alerts:true,collaboration_alerts:true,message_alerts:true};
const prefs=u=>({...defaults,...JSON.parse(u.settings)}), same=(a,b)=>Boolean(a.college.trim()&&a.college.trim().toLowerCase()===b.college.trim().toLowerCase()), visible=(a,b)=>a.id===b.id||prefs(a).visibility==='public'||same(a,b), demo=u=>u.email.endsWith('@demo.test');
function user(u){const {id,name,course,bio,skills,interests,account_type,college,links}=u;return {id,name,course,bio,skills:JSON.parse(skills),interests:JSON.parse(interests),account_type,college,links};}
function publicUser(u,viewer){const out=user(u), p=prefs(u), meta=JSON.parse(u.skill_meta);out.is_demo=demo(u);if(!p.bio)out.bio='';if(!p.links)out.links='';out.skills=out.skills.filter(s=>p.skills&&((meta[s]?.visibility??'public')==='public'||same(u,viewer)));out.skill_meta=Object.fromEntries(out.skills.map(s=>[s,Object.fromEntries(Object.entries(meta[s]||{}).filter(([k])=>k!=='certificate'||p.certifications))]));return out;}
const q=(c,s,p=[])=>c.query(s,p), one=async(c,s,p=[])=> (await q(c,s,p)).rows[0], all=async(c,s,p=[])=> (await q(c,s,p)).rows;
async function getProject(c,id){const p=await one(c,'SELECT * FROM projects WHERE id=$1',[id]);require(p,'Project not found.',404);return p;}
const ok=()=>({data:{ok:true}});
export async function route(c,path,method,d,token=''){
 const sh=digest(token);
 if(path==='register'||path==='login'){
  const email=field(d,'email',254).toLowerCase(), pw=field(d,'password',128), type=d.account_type??(path==='register'?'student':null);
  require(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email.');require(!email.endsWith('@demo.test'),'Demo profiles cannot sign in or register on the public website.',403);require(type===null||['student','faculty'].includes(type),'Choose Student or Faculty.');
  if(path==='register'){
   const name=field(d,'name',80);require(type&&pw.length>=8,'Choose an account type and a password of at least 8 characters.');require(!await one(c,'SELECT 1 FROM users WHERE email=$1',[email]),'Email already registered.',409);
   await q(c,'INSERT INTO users(name,email,password,account_type) VALUES($1,$2,$3,$4)',[name,email,await hashPassword(pw),type]);if(token)await q(c,'DELETE FROM sessions WHERE token=$1',[sh]);return {data:{ok:true,login_required:true},cookie:''};
  }
  const u=await one(c,'SELECT * FROM users WHERE email=$1',[email]);
  const valid=await checkPassword(pw,u?.password||'00000000000000000000000000000000:'+'0'.repeat(64));require(u&&valid,'Incorrect email or password.',401);require(!type||u.account_type===type,'Select the account type you registered with.',401);
  if(token)await q(c,'DELETE FROM sessions WHERE token=$1',[sh]);await q(c,'DELETE FROM sessions WHERE expires<=$1',[now()]);const t=randomBytes(32).toString('base64url');await q(c,'INSERT INTO sessions(token,user_id,expires) VALUES($1,$2,$3)',[digest(t),u.id,now()+TTL]);return {data:{ok:true},cookie:t};
 }
 const u=await one(c,'SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=$1 AND s.expires>$2',[sh,now()]);require(u&&!demo(u),'Please sign in.',401);const uid=u.id;
 if(path==='state'){
  const requests=await all(c,'SELECT r.*,p.title,s.name sender_name,t.name recipient_name FROM requests r JOIN projects p ON p.id=r.project_id JOIN users s ON s.id=r.sender JOIN users t ON t.id=r.recipient WHERE r.sender=$1 OR r.recipient=$1 ORDER BY r.id DESC',[uid]);
  const people=await all(c,'SELECT * FROM users ORDER BY lower(name),id'), byId=new Map(people.map(x=>[x.id,x]));
  const memberships=await all(c,'SELECT m.project_id,u.id,u.name,m.role FROM members m JOIN users u ON u.id=m.user_id ORDER BY u.id');const grouped=new Map();for(const {project_id,...m} of memberships){if(!grouped.has(project_id))grouped.set(project_id,[]);grouped.get(project_id).push(m);}
  const projects=(await all(c,'SELECT * FROM projects ORDER BY id DESC')).filter(p=>{const o=byId.get(p.owner);return (grouped.get(p.id)||[]).some(m=>m.id===uid)||(visible(o,u)&&prefs(o).ideas&&prefs(o).projects&&(p.visibility==='public'||same(o,u)));}).map(p=>({...p,skills:JSON.parse(p.skills),members:grouped.get(p.id)||[]}));
  const messages=await all(c,'SELECT m.*,s.name sender_name,r.name recipient_name FROM messages m JOIN users s ON s.id=m.sender JOIN users r ON r.id=m.recipient WHERE m.sender=$1 OR m.recipient=$1 ORDER BY m.id',[uid]);
  return {data:{me:{...user(u),email:u.email,settings:prefs(u),skill_meta:JSON.parse(u.skill_meta),has_password:true,social_providers:[]},students:people.filter(x=>x.id!==uid&&visible(x,u)).map(x=>publicUser(x,u)),projects,requests,messages}};
 }
 switch(path){
 case 'logout':await q(c,'DELETE FROM sessions WHERE token=$1',[sh]);return {data:{ok:true},cookie:''};
 case 'profile':{
  const skills=tags(d,'skills'),meta=Object.fromEntries(Object.entries(JSON.parse(u.skill_meta)).filter(([k])=>JSON.parse(skills).includes(k)));
  await q(c,'UPDATE users SET name=$1,course=$2,bio=$3,skills=$4,interests=$5,skill_meta=$6,links=$7,college=$8 WHERE id=$9',[field(d,'name',80),field(d,'course',100,false),field(d,'bio',600,false),skills,tags(d,'interests'),JSON.stringify(meta),'links' in d?field(d,'links',300,false):u.links,'college' in d?field(d,'college',120,false):u.college,uid]);break;
 }
 case 'skills/save':case 'skills/remove':{
  const name=field(d,'name',40), skills=JSON.parse(u.skills), meta=new Map(Object.entries(JSON.parse(u.skill_meta)));
  if(path==='skills/remove'){require(skills.includes(name),'Skill not found.',404);skills.splice(skills.indexOf(name),1);meta.delete(name);}
  else{const old=field(d,'old',40,false),level=field(d,'level',20),vis=field(d,'visibility',20);require(['Beginner','Intermediate','Advanced','Expert'].includes(level)&&['public','college'].includes(vis),'Invalid skill options.');require(!old||skills.includes(old),'Skill not found.',404);require(!skills.some(x=>x.toLowerCase()===name.toLowerCase()&&x!==old),'Skill already exists.',409);if(old){skills.splice(skills.indexOf(old),1);meta.delete(old);}require(skills.length<20,'Maximum 20 skills.');skills.push(name);meta.set(name,{level,visibility:vis,certificate:field(d,'certificate',200,false)});}
  await q(c,'UPDATE users SET skills=$1,skill_meta=$2 WHERE id=$3',[JSON.stringify(skills),JSON.stringify(Object.fromEntries(meta)),uid]);break;
 }
 case 'settings':{
  const p=prefs(u);for(const [k,v] of Object.entries(d)){require(Object.hasOwn(defaults,k),'Unknown preference.');require(k==='visibility'?['public','college'].includes(v):typeof v==='boolean','Invalid preference.');p[k]=v;}require(p.visibility!=='college'||u.college.trim(),'Add your college to your profile first.');await q(c,'UPDATE users SET settings=$1 WHERE id=$2',[JSON.stringify(p),uid]);break;
 }
 case 'messages/send':{
  const to=ident(d,'recipient'),t=await one(c,'SELECT * FROM users WHERE id=$1',[to]);require(t&&to!==uid,'Invalid recipient.');require(!demo(t),'This is a fictional demo profile and cannot receive messages.',400);const existing=await one(c,'SELECT 1 FROM messages WHERE (sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)',[uid,to]);require(visible(t,u)||existing,'This profile is not discoverable.',403);await q(c,'INSERT INTO messages(sender,recipient,body,created) VALUES($1,$2,$3,$4)',[uid,to,field(d,'body',2000),now()]);break;
 }
 case 'messages/read':await q(c,'UPDATE messages SET seen=1 WHERE recipient=$1 AND sender=$2',[uid,ident(d,'sender')]);break;
 case 'account/password':{
  require(await checkPassword(field(d,'current',128),u.password),'Incorrect current password.',403);const pw=field(d,'password',128);require(pw.length>=8,'Use at least 8 characters.');await q(c,'UPDATE users SET password=$1 WHERE id=$2',[await hashPassword(pw),uid]);await q(c,'DELETE FROM sessions WHERE user_id=$1',[uid]);return {data:{ok:true},cookie:''};
 }
 case 'account/delete':{
  require(await checkPassword(field(d,'password',128),u.password),'Incorrect password.',403);require(d.confirm==='DELETE','Type DELETE to confirm.');await q(c,'DELETE FROM projects WHERE owner=$1',[uid]);await q(c,'DELETE FROM requests WHERE sender=$1 OR recipient=$1',[uid]);await q(c,'DELETE FROM members WHERE user_id=$1',[uid]);await q(c,'DELETE FROM users WHERE id=$1',[uid]);return {data:{ok:true},cookie:''};
 }
 case 'projects/create':{
  const skills=tags(d,'skills'),vis=d.visibility??'public';require(JSON.parse(skills).length,'Add at least one required skill.');require(['public','college'].includes(vis),'Invalid visibility.');require(vis!=='college'||u.college.trim(),'Add your college to your profile first.');const p=await one(c,'INSERT INTO projects(owner,title,description,domain,skills,created,visibility) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[uid,field(d,'title',100),field(d,'description',1500),field(d,'domain',60),skills,now(),vis]);await q(c,'INSERT INTO members(project_id,user_id,role) VALUES($1,$2,$3)',[p.id,uid,'Lead']);break;
 }
 case 'projects/update':{
  const p=await getProject(c,ident(d,'project_id'));require(p.owner===uid,'Only the project lead can update it.',403);const status=field(d,'status',30),progress=d.progress;require(['Recruiting','In progress','Completed'].includes(status)&&Number.isInteger(progress)&&progress>=0&&progress<=100,'Invalid project status or progress.');await q(c,'UPDATE projects SET status=$1,progress=$2 WHERE id=$3',[status,status==='Completed'?100:progress,p.id]);if(status==='Completed')await q(c,"UPDATE requests SET status='Cancelled' WHERE project_id=$1 AND status='Pending'",[p.id]);break;
 }
 case 'requests/send':{
  const p=await getProject(c,ident(d,'project_id')),to=ident(d,'recipient'), t=await one(c,'SELECT * FROM users WHERE id=$1',[to]);require(p.status==='Recruiting','This project is not recruiting.');require(t&&to!==uid,'Invalid recipient.');require(!demo(t),'This is a fictional demo profile and cannot accept invitations.');require(uid===p.owner||to===p.owner,'Requests must involve the project lead.',403);const owner=await one(c,'SELECT * FROM users WHERE id=$1',[p.owner]);require(visible(t,u),'Profile is not discoverable.',403);require(uid===p.owner||(prefs(owner).ideas&&prefs(owner).projects&&(p.visibility==='public'||same(owner,u))),'Project is not discoverable.',403);require(!await one(c,'SELECT 1 FROM members WHERE project_id=$1 AND user_id=$2',[p.id,uid===p.owner?to:uid]),'Already on this team.',409);await q(c,'INSERT INTO requests(project_id,sender,recipient,message,created) VALUES($1,$2,$3,$4,$5)',[p.id,uid,to,field(d,'message',400,false),now()]);break;
 }
 case 'requests/respond':{
  const r=await one(c,'SELECT * FROM requests WHERE id=$1',[ident(d,'request_id')]), action=field(d,'action',20);require(r,'Request not found.',404);require(r.status==='Pending','Request is no longer pending.',409);require((['Accepted','Rejected'].includes(action)&&r.recipient===uid)||(action==='Cancelled'&&r.sender===uid),'Not allowed.',403);if(action==='Accepted'){const p=await getProject(c,r.project_id);require(p.status!=='Completed','Project is completed.');await q(c,'INSERT INTO members(project_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[p.id,r.sender===p.owner?r.recipient:r.sender,'Member']);}await q(c,'UPDATE requests SET status=$1 WHERE id=$2',[action,r.id]);break;
 }
 case 'members/role':{
  const p=await getProject(c,ident(d,'project_id')), target=ident(d,'user_id');require(p.owner===uid,'Only the lead can assign roles.',403);require(target!==uid,'Lead role is fixed.');require((await q(c,'UPDATE members SET role=$1 WHERE project_id=$2 AND user_id=$3',[field(d,'role',60),p.id,target])).rowCount,'Member not found.',404);break;
 }
 case 'members/remove':{
  const p=await getProject(c,ident(d,'project_id')),target=ident(d,'user_id');require(target!==p.owner&&(uid===p.owner||uid===target),'Not allowed.',403);await q(c,'DELETE FROM members WHERE project_id=$1 AND user_id=$2',[p.id,target]);break;
 }
 default:throw new ApiError(404,'Not found.');
 }
 return ok();
}

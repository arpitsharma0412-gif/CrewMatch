import {DatabaseSync} from 'node:sqlite';import {getPool,transaction} from '../backend/db.mjs';
const source=process.argv[2];if(!source||process.argv[3]!=='--confirm-empty-target'){console.error('Usage: npm run import:sqlite -- "path/to/skillsync.db" --confirm-empty-target');process.exit(1);}
const src=new DatabaseSync(source,{readOnly:true});const pool=await getPool();
const columns={users:'id name email password course bio skills interests account_type college settings skill_meta links',projects:'id owner title description domain skills status progress created visibility',members:'project_id user_id role',requests:'id project_id sender recipient status message created',messages:'id sender recipient body created seen'};
try{
 if(src.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Source integrity check failed');
 // User password format is compatible. Old social-only accounts cannot authenticate in this edition.
 const rows=Object.fromEntries(Object.entries(columns).map(([table,cols])=>[table,src.prepare(`SELECT ${cols.split(' ').join(',')} FROM ${table}`).all()]));
 for(const u of rows.users){if(u.email.endsWith('@demo.test'))u.password='!demo';else if(!/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(u.password))throw Error('Unsupported password format or social-only account; set local passwords using the old edition first.');}
 const demoIds=new Set(rows.users.filter(u=>u.email.endsWith('@demo.test')).map(u=>u.id));
 // Preserve all real account data. Demo accounts are locked; historic records remain visible to their legitimate participants.
 await transaction(pool,true,async c=>{
  for(const t of Object.keys(columns)){if((await c.query(`SELECT 1 FROM ${t} LIMIT 1`)).rowCount)throw Error('Target must be empty. Do not run demo seed before importing.');}
  for(const [t,cols] of Object.entries(columns)){const keys=cols.split(' ');const sql=`INSERT INTO ${t}(${keys.join(',')}) VALUES(${keys.map((_,i)=>'$'+(i+1)).join(',')})`;for(const row of rows[t])await c.query(sql,keys.map(k=>row[k]));}
  for(const t of ['users','projects','requests','messages'])await c.query(`SELECT setval(pg_get_serial_sequence('${t}','id'),COALESCE(MAX(id),1),COUNT(*)>0) FROM ${t}`);
 });
 console.log('Import complete. Rows:',Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,v.length])),'Locked demo accounts:',demoIds.size,'Old sessions were not imported. Sign in again.');
}catch(e){console.error('Import failed; check source and empty target:',e.code||e.message);process.exitCode=1;}finally{src.close();await pool.end();}

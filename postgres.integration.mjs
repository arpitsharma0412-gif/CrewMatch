import test from 'node:test';import {getPool} from '../backend/db.mjs';import {workflow} from './workflow.mjs';
// Requires an initialized disposable PostgreSQL database, never your live database.
test('real PostgreSQL workflow', {skip:process.env.CREWMATCH_TEST_DATABASE!=='YES'}, async()=>{const p=await getPool();try{await workflow(p);}finally{await p.end();}});

let poolPromise;
export async function getPool() {
  if (!poolPromise) poolPromise=(async()=>{
    const connectionString=process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL missing');
    const url=new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Invalid database URL');
    if (process.env.CREWMATCH_LOCAL_DB!=='1' && !['require','verify-full'].includes(url.searchParams.get('sslmode'))) throw new Error('TLS required');
    const {default:pg}=await import('pg');
    pg.types.setTypeParser(20, v=>{const n=Number(v);if(!Number.isSafeInteger(n)) throw Error('Integer out of range');return n;});
    if (process.env.CREWMATCH_LOCAL_DB!=='1') url.searchParams.set('sslmode','verify-full');
    return new pg.Pool({connectionString:url.toString(),max:2,connectionTimeoutMillis:8000,idleTimeoutMillis:10000,allowExitOnIdle:true});
  })().catch(e=>{poolPromise=undefined;throw e;});
  return poolPromise;
}
export async function transaction(pool,write,fn) {
  const c=await pool.connect();
  try {
    await c.query(write?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    // Serialize mutations to preserve read-modify-write and request acceptance semantics.
    // A single global transaction lock is deliberately simple for a small pilot.
    if(write) await c.query('SELECT pg_advisory_xact_lock(51202501)');
    const out=await fn(c);
    await c.query('COMMIT'); return out;
  } catch(e) {try{await c.query('ROLLBACK');}catch{} throw e;}
  finally {c.release();}
}

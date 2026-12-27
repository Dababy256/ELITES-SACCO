// Run after wrangler deploy --dry-run --outdir dist. All outgoing storage traffic is stubbed.
const {Miniflare,convertV4MiniflareOptions,Response:MFResponse}=require('miniflare');
const assert=require('node:assert/strict');
(async()=>{
  const {fixture,code,member}=await import('./fixture.mjs');
  const f=await fixture();
  f.env.BIN_COMPRESSION='gzip';
  f.env.BIN_LIMIT_BYTES='100000';
  f.record.minutes.push({date:'2026-02-01',title:'Test records',body:'Minutes. '.repeat(9000)});
  f.env.EXPECTED_IMPORT_HASH=(await import('../scripts/prepare.mjs')).prepare(f.record).summary.revision;
  f.env.LEDGER_BACKEND='sqlite';
  const mf=new Miniflare(convertV4MiniflareOptions({
    modules:true,compatibilityFlags:['nodejs_compat'],scriptPath:'dist/index.js',compatibilityDate:'2025-09-01',
    bindings:f.env,durableObjects:{LEDGER:{className:'Ledger',useSQLite:true}},
    outboundService:async req=>{
      assert.equal(new URL(req.url).hostname,'api.jsonbin.io');
      assert.equal(req.headers.get('X-Access-Key'),'mock'.repeat(15));
      if(req.method==='PUT'){
        assert.equal(req.headers.get('X-Bin-Versioning'),'true');
        f.record=await req.json();f.writes++;
      }
      return MFResponse.json({record:f.record,metadata:{private:true}});
    }
  }));
  try{
    const call=async(body={kind:'read'},key=code)=>{
      const r=await mf.dispatchFetch('https://example.org/v1',{method:'POST',headers:{
        Origin:f.env.APP_ORIGIN,...(key?{Authorization:'Bearer '+key}:{}),'Content-Type':'application/json'},body:JSON.stringify(body)});
      assert.equal(r.headers.get('Access-Control-Allow-Origin'),f.env.APP_ORIGIN);
      return {status:r.status,...await r.json()};
    };
    const health=await mf.dispatchFetch('https://example.org/health');
    assert.deepEqual(await health.json(),{service:'Elites SACCO',mode:'active',initialBackup:'verified',access:'password-v1'});
    const status=await mf.dispatchFetch('https://example.org/health');
    assert.equal((await status.json()).storage,'sqlite-verified');
    const r=await call();
    assert.equal(r.status,200,r.error);
    const a={kind:'post',revision:r.revision,args:{member,type:'S',date:'2026-11-01',month:'2026-11',amt:150000}};
    const responses=await Promise.all([1,2].map(()=>call({...a,id:crypto.randomUUID()})));
    assert.deepEqual(responses.map(x=>x.status).sort(),[200,409],responses.map(x=>x.error).join(','));
    const m=await call({kind:'issue',member});
    const setup=await call({kind:'enroll',password:'Test proof of saving entries'},m.code);
    assert.equal(setup.status,200,setup.error);
    assert.equal((await call(undefined,setup.token)).data.members.length,1);
    const auth=await call({kind:'login',name:member,password:'Test proof of saving entries'},null);
    assert.equal(auth.status,200,auth.error);
    const worker=await mf.getWorker();
    await worker.scheduled({cron:'15 21 * * *'});
    const saved=await call();
    assert.equal(saved.health.backend,'sqlite');
    assert(saved.health.databaseBytes>0);
    assert.equal(saved.snapshots.length,4);
    assert.equal(f.writes,0);
    assert.equal((await call({kind:'journal'})).events.length,1);
    const b=saved.snapshots.at(-1);
    const res=await call({kind:'restore',args:{key:b.key,rev:b.rev},revision:saved.revision,id:crypto.randomUUID()});
    assert.equal(res.totals.netCash,r.totals.netCash);
    console.log('PASS workerd with SQLite Durable Object, SQLite cutover, race, role, scheduled backup, journal and restore');
  }finally{await mf.dispose();}
})().catch(e=>{console.error(e);process.exit(1);});

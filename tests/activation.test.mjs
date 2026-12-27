import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,code} from './fixture.mjs';
import {prepare} from '../scripts/prepare.mjs';
import {digest} from '../worker/index.mjs';
const init=async f=>{
  f.env.OWNER_HASH='invite-v1:'+(Date.now()+60000)+':'+await digest('elites-invite-v1:'+code);
  f.env.EXPECTED_IMPORT_HASH=prepare(f.record).summary.revision;
  f.env.WRITE_ENABLED='no';
};
test('one-time invitation never returns the ledger and expires on first use',async()=>{
  const f=await fixture();await init(f);
  const a='1'.repeat(48),b='2'.repeat(48);
  const first=await f.call();assert.equal(first.status,428);assert.equal(first.data,undefined);
  assert.equal((await f.call({kind:'journal'})).status,400);
  assert.equal((await f.call({kind:'activate',newHash:await digest(code)})).status,400);
  const choices=await Promise.all([a,b].map(async p=>f.call({kind:'activate',newHash:await digest(p)})));
  assert.deepEqual(choices.map(r=>r.status).sort(),[200,401]);
  const chosen=choices[0].status===200?a:b;
  f.restart();
  assert.equal((await f.call()).status,401);
  assert.equal((await f.call(undefined,chosen)).owner,true);
  assert.equal(f.writes,0);
  f.env.OWNER_HASH='invite-v1:'+(Date.now()-1000)+':'+await digest('elites-invite-v1:'+a);
  assert.equal((await f.call(undefined,a)).status,401);
  assert.equal((await f.call(undefined,chosen)).status,401);
});
test('startup check verifies backup without exposing the record, writing to JSONBin or fetching on every visit',async()=>{
  const f=await fixture();await init(f);
  const bin=f.worker.bin;let reads=0;
  f.worker.bin=async v=>{reads++;return bin(v);};
  const check=()=>f.worker.fetch(new Request('https://internal/health'));
  for(let i=0;i<2;i++)assert.deepEqual(await (await check()).json(),{ok:true});
  assert.equal(reads,1);assert.equal((await f.storage.get('snapshots')).length,1);
  f.env.WRITE_ENABLED='yes';assert.equal((await check()).status,200);assert.equal(reads,2);
  assert.equal(f.writes,0);
  const g=await fixture();await init(g);g.record.expenses[0].amt++;
  const fail=await g.worker.fetch(new Request('https://internal/health'));
  assert.equal(fail.status,409);assert.equal(await g.storage.get('snapshots'),undefined);
});

test('edge health permits a direct status visit without opening the ledger API',async()=>{
  const edge=(await import('../worker/index.mjs')).default;
  const f=await fixture();await init(f);
  f.env.LEDGER={idFromName:x=>x,get:()=>({fetch:url=>f.worker.fetch(new Request(url))})};
  const status=async (path,method='GET')=>edge.fetch(new Request('https://example.org'+path,{method}),f.env);
  for(const path of ['/health','/health/','/health?stage=verify']){
    const r=await status(path);
    assert.equal(r.status,200);
    assert.deepEqual(await r.json(),{service:'Elites SACCO',mode:'read-only',initialBackup:'verified',access:'password-v1'});
  }
  assert.equal((await status('/v1')).status,403);
  assert.equal((await status('/health','POST')).status,403);
  assert.equal((await status('/daily')).status,403);
  assert.equal(f.writes,0);
  f.env.WRITE_ENABLED='yes';f.record.expenses[0].amt++;
  const err=await status('/health');
  assert.equal(err.status,503);
  assert.deepEqual(await err.json(),{service:'Elites SACCO',status:'Setup incomplete',stage:'verification'});
});

test('a pinned ledger cannot post until the active backup has passed verification',async()=>{
  const f=await fixture();
  f.env.EXPECTED_IMPORT_HASH=prepare(f.record).summary.revision;
  const post=await f.command('post',{member:f.record.members[0],type:'S',date:'2026-11-03',month:'2026-11',amt:100000});
  assert.equal((await f.call(post)).status,503);assert.equal(f.writes,0);
  assert.equal((await f.worker.fetch(new Request('https://internal/health'))).status,200);
  assert.equal((await f.call(post)).status,200);assert.equal(f.writes,1);
});

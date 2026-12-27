import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,member} from './fixture.mjs';
const ready=async()=>{
 const f=await fixture();
 f.record.photos[member]='data:image/png;base64,AAAA';
 await f.call();await f.storage.put('startup:active',true);
 f.env.LEDGER_BACKEND='sqlite';
 return f;
};
test('SQLite migration preserves access, data, attachments, offline snapshots and write receipts',async()=>{
 const f=await ready();
 f.env.LEDGER_BACKEND='';
 const token=await f.issue(member);
 const before=await f.call(undefined,token);
 const original=structuredClone(f.record);
 f.env.LEDGER_BACKEND='sqlite';
 const state=await f.call();
 assert.equal(state.health.backend,'sqlite');
 assert.deepEqual(state.data,original);
 assert.deepEqual((await f.call(undefined,token)).data,before.data);
 f.restart();f.worker.bin=()=>{throw Error('offline')};
 const screenshot='data:image/png;base64,AAAA';
 const p=await f.command('request',{type:'S',date:'2026-11-07',month:'2026-11',amt:123456,screenshot},token);
 const a=await f.call(p,token);
 assert.equal(a.status,200);assert.equal(a.data.requests[0].screenshot,screenshot);
 const copy=await f.call({kind:'snapshot'});
 assert.equal([...f.storage.db.keys()].filter(k=>k.startsWith('media:')).length,1);
 f.restart();assert.equal((await f.call(p,token)).revision,a.revision);
 for(const b of copy.snapshots){
  const d=await f.call({kind:'download',key:b.key,rev:b.rev});
  assert.equal(d.status,200);assert.equal(d.data.photos[member],screenshot);
 }
 const b=copy.snapshots.at(-1);
 assert.equal((await f.submit('restore',{key:b.key,rev:b.rev})).data.requests.length,0);
 assert.equal(f.writes,0);assert.deepEqual(f.record,original);
});
test('changing source blocks activation, missing cloud data never falls back',async()=>{
 const f=await ready();
 let reads=0;f.worker.bin=async()=>{if(++reads===2)f.record.minutes.pop();return structuredClone(f.record)};
 assert.equal((await f.call()).status,409);
 assert.equal(await f.storage.get('cutover:v1'),undefined);
 const g=await ready();await g.call();
 await g.storage.delete(['primary:v1']);g.restart();
 assert.equal((await g.call()).status,503);
 assert.equal(g.writes,0);
});
test('unresolved writes block migration',async()=>{
 const f=await ready();await f.storage.put('intent',{after:'different'});
 assert.equal((await f.call()).paused,true);
 assert.equal(await f.storage.get('cutover:v1'),undefined);
});

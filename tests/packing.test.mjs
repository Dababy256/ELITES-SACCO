import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,sample,member} from './fixture.mjs';
import {pack,unpack,isPacked,bytes,MAX_RAW} from '../worker/packing.mjs';
import {prepare} from '../scripts/prepare.mjs';
import {totals} from '../worker/ledger.mjs';
import {randomBytes} from 'node:crypto';

test('small bins stay readable, packed exports restore offline with all amounts intact',async()=>{
  const d=sample();
  assert.equal(await pack(d,100000,true),d);
  d.minutes[0].body='Roster and attendance · 📝 '.repeat(1300);
  d.photos[member]='data:image/png;base64,'+randomBytes(30000).toString('base64');
  assert.equal(await pack(d,50000,false),d);
  const packed=await pack(d,50000,true);
  assert(isPacked(packed));assert(bytes(packed)<50000);
  assert.deepEqual(await unpack(packed),d);
  for(const doc of [packed,{record:packed}]){
    assert.deepEqual(prepare(doc).clean,d);
    assert.deepEqual(prepare(doc).summary.totals,totals(d));
  }
  for(const patch of [{payload:'aaaa'},{bytes:MAX_RAW+1},{bytes:20},{pin:'test only'},{bytes:packed.bytes+1}]){
    await assert.rejects(unpack({...packed,...patch}));
    assert.throws(()=>prepare({...packed,...patch}));
  }
});
test('read, submit, retry, restart, and download stay consistent with a compressed bin',async()=>{
  const f=await fixture();
  f.env.BIN_COMPRESSION='gzip';f.env.BIN_LIMIT_BYTES='20000';
  f.record.minutes[0].body='Verified text. '.repeat(1500);
  const original=structuredClone(f.record),p=await f.command('post',{type:'S',member,amt:10000,date:'2026-02-01',month:'2026-02'});
  const r=await f.call(p);assert.equal(r.status,200);
  assert(r.health.compressed);assert.equal(r.health.bytes,bytes(f.record));
  assert(r.health.bytes<r.health.plainBytes);assert.equal(r.totals.netCash,93750);
  f.restart();assert.equal((await f.call(p)).receipt,p.id);assert.equal(f.writes,1);
  const b=r.snapshots[0];assert.deepEqual((await f.call({kind:'download',key:b.key,rev:b.rev})).data,original);
  f.record.payload='aaaa';
  assert.equal((await f.call()).status,502);assert.equal(f.writes,1);
});
test('images cannot consume the remaining posting reserve',async()=>{
  const f=await fixture();f.env.BIN_LIMIT_BYTES='15000';
  const key=(await f.call({kind:'issue',member})).code;
  const r=await f.call(undefined,key);assert(r.imageBudget<3000);assert.equal(r.health,undefined);
  const screenshot='data:image/png;base64,'+'a'.repeat(8000);
  const entry={type:'S',amt:1,month:'2026-08',date:'2026-08-01'};
  assert.equal((await f.submit('request',{...entry,screenshot},key)).status,413);
  assert.equal((await f.submit('photo',{member,photo:screenshot},key)).status,413);
  assert.equal(f.writes,0);
  assert.equal((await f.submit('post',{...entry,member})).status,200);
});

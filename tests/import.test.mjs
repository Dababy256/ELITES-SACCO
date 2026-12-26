import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sample,member,fixture} from './fixture.mjs';
import {prepare,saveImport} from '../scripts/prepare.mjs';
test('raw and wrapped exports round-trip while legacy PINs stay out of the prepared bin',async t=>{
  const home=await mkdtemp(join(tmpdir(),'test-sacco-'));
  t.after(()=>rm(home,{recursive:true,force:true}));
  const record=sample();record[member].pin='private sample';
  const source=JSON.stringify({record,metadata:{private:true}});
  const file=join(home,'source.json');await writeFile(file,source);
  const {dir,summary}=await saveImport(file,home);
  assert.equal(await readFile(join(dir,'original.json'),'utf8'),source);
  assert.equal(await readFile(file,'utf8'),source);
  const prepared=JSON.parse(await readFile(join(dir,'ledger.json'),'utf8'));
  assert.deepEqual(prepared,sample());assert.deepEqual(prepared,prepare(record).clean);
  assert.equal(summary.removedPINs,1);assert.equal(summary.totals.netCash,83750);
  assert.notEqual((await saveImport(file,home)).dir,dir);
});
test('incomplete or duplicate rosters fail instead of merging accounts',()=>{
  const d=sample();d.members.push(member);assert.throws(()=>prepare(d));
  delete d[member];assert.throws(()=>prepare(d));
  assert.throws(()=>prepare({}));
});
test('empty accounts outside the roster keep their fields but lose their PINs',()=>{
  const original=sample();
  original.former={contributions:[],loans:[],pin:'test only',note:'retired'};
  const {clean,summary}=prepare({record:original});
  assert.deepEqual(clean.former,{contributions:[],loans:[],note:'retired'});
  assert.deepEqual(clean.members,original.members);
  assert.equal(original.former.pin,'test only');
  assert.equal(summary.removedPINs,1);
  assert.deepEqual(prepare(clean).clean,clean);
});
test('unlisted balances, incomplete accounts and unrelated credentials stop import',()=>{
  for(const former of [{contributions:[{amt:1}],loans:[]},{loans:[{amt:1}],contributions:[],pin:'test'},
    {pin:'other'},{contributions:[],loans:null},{credentials:{pin:'other'}}]){
    assert.throws(()=>prepare({...sample(),former}));
  }
});
test('a pinned import refuses the wrong starting ledger before any backup or post',async()=>{
  const f=await fixture(),expected=prepare(f.record).summary.revision;
  f.env.EXPECTED_IMPORT_HASH=expected;
  f.record.expenses[0].amt++;
  assert.equal((await f.call()).status,409);
  assert.equal((await f.worker.fetch(new Request('https://internal/daily'))).status,409);
  assert.equal(await f.storage.get('head'),undefined);
  assert.equal(await f.storage.get('snapshots'),undefined);
  assert.equal(f.writes,0);
  f.record=Object.fromEntries(Object.entries(sample()).reverse());
  assert.equal((await f.call()).revision,expected);
  assert.equal((await f.worker.fetch(new Request('https://internal/health'))).status,200);
  assert.equal((await f.submit('post',{type:'C',amt:100,date:'2026-10-01'})).status,200);
  f.restart();assert.equal((await f.call()).status,200);
});

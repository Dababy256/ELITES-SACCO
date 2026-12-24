import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sample,member} from './fixture.mjs';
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

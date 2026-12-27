import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,member} from './fixture.mjs';
import {FINANCE,OWNER} from '../worker/ledger.mjs';

test('only the chair can correct a name and no name can redirect another account',async()=>{
 const f=await fixture();
 await f.storage.put('startup:active',true);
 f.env.LEDGER_BACKEND='sqlite';
 const key=await f.issue(member),finance=await f.issue(FINANCE);
 const initial=await f.call();
 const args={member,value:'Correct Member'};
 assert.equal((await f.submit('profile',args,key)).status,200);
 for(const token of [key,finance])assert.equal((await f.submit('reviewName',args,token)).status,403);
 for(const value of [OWNER.toUpperCase(),FINANCE,'settings','Bad<name']){
   assert.equal((await f.submit('reviewName',{member,value})).status,422);
 }
 const approved=await f.submit('reviewName',args);
 assert.equal(approved.status,200);
 assert.deepEqual(initial.totals,approved.totals);
 assert.deepEqual(initial.data[member],approved.data[member]);
 assert.equal((await f.submit('addMember',{member:'correct member'})).status,422);
 assert.equal((await f.submit('reviewName',{member:FINANCE,value:'Correct Member'})).status,422);
 const mine=await f.call(undefined,key);
 assert.deepEqual(mine.data.members,[member]);
 assert.equal(mine.data.settings.directory[member].display,args.value);
 assert.equal((await f.submit('profile',{value:args.value},key)).status,200);
 const copy=approved.snapshots.at(-1);
 const restored=await f.submit('restore',{key:copy.key,rev:copy.rev});
 assert.equal(restored.data.settings.directory[member].display,args.value);
});

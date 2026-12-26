import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,code,member,sample} from './fixture.mjs';
import service,{jsonbin} from '../worker/index.mjs';
import {OWNER,FINANCE,totals,validate,day} from '../worker/ledger.mjs';

const post={type:'S',member,amt:150000,date:'2026-08-01',month:'2026-08'};
const jpeg='data:image/jpeg;base64,AA==';
const issue=async(f,m=member)=>(await f.call({kind:'issue',member:m})).code;

test('preserve selected target and reconcile cash from posted entries',async()=>{
  const f=await fixture(),before=await f.call();
  assert.equal(before.data.settings.monthlyTarget,100000);
  assert.equal(before.totals.netCash,83750);
  const r=await f.submit('post',post);
  assert.equal(r.totals.netCash,233750);
  assert.equal(r.data[member].contributions[0].ref,r.receipt+'-1');
  assert.equal(r.data.editLog.at(-1).by,OWNER);
  assert.equal(r.snapshots[0].rev,before.revision);
  assert.equal(f.writes,1);
  assert.equal((await f.submit('post',post)).status,422);
});
test('only one admin wins on a stale revision, even across external awaits',async()=>{
  const f=await fixture(), finance=await issue(f,FINANCE);
  const p=await f.command('post',post),other=await f.command('post',{...post,amt:220},finance);
  const bin=f.worker.bin;
  f.worker.bin=async v=>{await new Promise(r=>setTimeout(r,5));return bin(v);};
  const results=await Promise.all([f.call(p),f.call(other,finance)]);
  assert.deepEqual(results.map(r=>r.status),[200,409]);
  assert.equal(f.writes,1);
  assert.equal((await f.call(p)).receipt,p.id);
  assert.equal((await f.call({...p,args:{...post,amt:300}})).status,409);
  assert.equal(f.writes,1);
});
test('no records before sign-in, exact origin and no public cron',async()=>{
  const f=await fixture();
  for(const key of ['','bogus','d'.repeat(48)])assert.deepEqual(Object.keys(await f.call(undefined,key)),['status','error']);
  assert.equal((await service.fetch(new Request('https://test.invalid/v1'),f.env)).status,403);
  const options={method:'OPTIONS',headers:{Origin:f.env.APP_ORIGIN}};
  assert.equal((await service.fetch(new Request('https://test.invalid/v1',options),f.env)).status,204);
  assert.equal((await service.fetch(new Request('https://test.invalid/daily',options),f.env)).status,403);
});
test('member projection excludes other people, private notes, keys and backups',async()=>{
  const f=await fixture(),key=await issue(f);
  const r=await f.call(undefined,key);
  assert.equal(r.actor,member);assert.equal(r.data[OWNER],undefined);
  assert(!JSON.stringify(r).includes('Admin only'));
  assert.equal(r.snapshots,undefined);assert.equal(r.totals.netCash,83750);
  for(const kind of ['restore','snapshot','download','journal','issue','post','bulk','edit','settings','approve','revoke','reverse','unlock'])
    assert.equal((await f.submit(kind,post,key)).status,403,kind);
  assert.equal((await f.submit('photo',{member:OWNER,photo:jpeg},key)).status,403);
  await f.call({kind:'revoke',member});
  assert.equal((await f.call(undefined,key)).status,401);assert.equal(f.writes,0);
});
test('claims are self-only and approval posts once, even after retry',async()=>{
  const f=await fixture(), key=await issue(f);
  await f.submit('request',{type:'L',amt:45000,note:'Private'});
  const claim=await f.submit('request',{...post,member:OWNER,screenshot:jpeg,note:'He said "OK"'},key);
  assert.equal(claim.data.requests.length,1);
  assert.equal(claim.data.requests[0].member,member);
  const p=await f.command('approve',{...post,idx:1});
  const r=await f.call(p);
  assert.equal(r.data.requests[1].status,'APPROVED');
  assert.equal(r.data[member].contributions[0].requestRef,claim.receipt);
  assert.equal((await f.call(p)).receipt,r.receipt);
  assert.equal((await f.submit('approve',p.args)).status,422);
  assert.equal((await f.submit('cancel',{idx:0},key)).status,422);
  assert.equal((await f.call(undefined,key)).data.editLog.length,3);
  assert.equal(f.record[member].contributions.length,1);
});
test('malformed entries, duplicate fees, invalid dates, mixed bulk and broken loan links never partially post',async()=>{
  const f=await fixture();
  for(const patch of [{amt:Infinity},{amt:-5},{amt:0},{amt:'1e3'},{date:'2026-02-31'},{month:''},{member:'Someone'},
    {type:'R',loanId:'2'},{type:'R',loanId:'1',date:'2025-02-01'}])
    assert.equal((await f.submit('post',{...post,...patch})).status,422);
  assert.equal((await f.submit('bulk',{...post,entries:[post,{member:OWNER,amt:-1}]})).status,422);
  assert.equal((await f.submit('reverse',{cat:'L',member,idx:0,explanation:'Mistake'})).status,422);
  assert.equal(f.writes,0);
  assert.equal((await f.submit('post',{...post,type:'M'})).status,200);
  assert.equal((await f.submit('post',{...post,type:'M',amt:1})).status,422);
});
test('manual correction and reversal preserve originals and reasons',async()=>{
  const f=await fixture();
  await f.submit('post',post);
  const args={...post,cat:'S',idx:0,amt:11000,explanation:'Wrong amount'};
  const r=await f.submit('edit',args);
  assert.equal(JSON.parse(r.data.editLog.at(-1).before).amt,150000);
  const undone=await f.submit('reverse',args);
  assert.equal(undone.data[member].contributions.length,0);
  assert.equal(JSON.parse(undone.data.editLog.at(-1).before).amt,11000);
  assert.equal((await f.call({kind:'journal'})).events.length,3);
});
test('period lock guards posting, editing, waivers, restore and target history',async()=>{
  const f=await fixture(),finance=await issue(f,FINANCE);
  const lock={field:'closedThrough',value:'2026-09'};
  assert.equal((await f.submit('settings',lock,finance)).status,403);
  await f.submit('settings',lock);
  assert.equal((await f.submit('post',post)).status,422);
  assert.equal((await f.submit('waive',{...post,reason:'Test'})).status,422);
  assert.equal((await f.submit('restore',{})).status,422);
  assert.equal((await f.submit('edit',{...post,member:OWNER,cat:'S',idx:0,explanation:'Fix'})).status,422);
  const r=await f.submit('settings',{field:'monthlyTarget',value:200000});
  assert.equal(r.data.settings.targetOverrides['2026-07'],100000);
});
test('failed backup stops a write, external changes pause the service',async()=>{
  const f=await fixture(),p=await f.command('post',post);
  f.worker.snapshot=async()=>{throw Error('Quota');};
  assert.equal((await f.call(p)).status,503);assert.equal(f.writes,0);
  f.record[member].loans[0].amt=199999;
  assert.equal((await f.call(p)).status,409);assert.equal(f.writes,0);
});
test('lost response and interrupted verification recover on restart without a second PUT',async()=>{
  const f=await fixture(),p=await f.command('post',post),bin=f.worker.bin;
  f.worker.bin=async v=>{if(f.writes)throw Error('offline');await bin(v);if(v)throw Error('timeout');return bin();};
  assert.equal((await f.call(p)).status,503);
  f.restart();
  assert.equal((await f.call(p)).receipt,p.id);assert.equal(f.writes,1);
});
test('ambiguous PUT with unchanged bin blocks further writes until explicit review',async()=>{
  const f=await fixture(),p=await f.command('post',post),bin=f.worker.bin;
  f.worker.bin=async v=>{if(v)throw Error('timeout');return bin();};
  assert.equal((await f.call(p)).status,423);f.restart();
  assert.equal((await f.call(p)).status,423);
  assert.equal((await f.call({...p,kind:'unlock'})).status,409);
  const intent=await f.storage.get('intent');intent.when='2020-01-01';await f.storage.put('intent',intent);
  assert.equal((await f.call({...p,kind:'unlock'})).status,200);
  assert.equal((await f.call(p)).status,409);assert.equal(f.writes,0);
});
test('daily copy, authenticated download during outage and verified recovery',async()=>{
  const f=await fixture();
  assert.equal((await f.worker.fetch(new Request('https://internal/daily'))).status,200);
  const r=await f.submit('post',post),b=r.snapshots.find(s=>s.key.startsWith('daily:'));
  f.worker.bin=async()=>{throw Error('offline');};
  const download=await f.call({kind:'download',key:b.key,rev:b.rev});
  assert.deepEqual(download.data,sample());
  f.restart();
  assert.equal((await f.submit('restore',{key:b.key,rev:'bad'})).status,409);
  const restored=await f.submit('restore',b);
  assert.equal(restored.totals.netCash,totals(sample()).netCash);
  assert.equal(restored.snapshots[0].rev,r.revision);
  await f.storage.put(b.key,JSON.stringify(f.record));
  assert.equal((await f.submit('restore',b)).status,503);
});
test('read-only deployment and configured size ceiling fail closed',async()=>{
  const f=await fixture();f.env.WRITE_ENABLED='no';
  assert.equal((await f.submit('post',post)).status,403);
  f.env.WRITE_ENABLED='yes';f.env.BIN_LIMIT_BYTES='150';
  assert.equal((await f.submit('post',post)).status,413);assert.equal(f.writes,0);
});
test('reject PINs, untrusted images and executable markup',async()=>{
  const d=sample();d[member].pin='example';assert.throws(()=>validate(d));
  const f=await fixture();
  assert.equal((await f.submit('photo',{member,photo:'data:image/svg+xml;base64,AA=='})).status,422);
  assert.equal((await f.submit('request',{type:'L',note:'<b>text</b>',amt:2})).status,422);
});
test('JSONBin adapter checks HTTP failures, metadata, versions and restricted headers',async t=>{
  const f=await fixture(),p=await f.command('post',post);
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response('denied',{status:403}));
  await assert.rejects(jsonbin(f.env),{status:503});
  mock.mock.mockImplementation(async()=>Response.json({record:sample(),metadata:{private:false}}));
  await assert.rejects(jsonbin(f.env),{status:502});
  mock.mock.mockImplementation(async(_url,init)=> {
    if(init.method==='PUT')return new Response('too large',{status:413});
    return Response.json({record:sample(),metadata:{private:true}});
  });
  f.worker.bin=v=>jsonbin(f.env,v);
  assert.equal((await f.call(p)).status,413);assert.equal(await f.storage.get('intent'),null);
  const opts=mock.mock.calls.at(-1).arguments[1];
  assert.equal(opts.headers['X-Bin-Versioning'],'true');assert.equal(opts.headers['X-Access-Key'],'mock'.repeat(15));
});
test('day boundary uses East Africa time',()=>assert.equal(day(Date.parse('2026-07-31T21:30:00Z')),'2026-08-01'));

test('chair assigns and revokes minutes-only access independently of finance',async()=>{
  const f=await fixture(),key=await issue(f);
  const args={title:'Minutes',body:'Test',date:'2026-10-01'};
  assert.equal((await f.submit('minutes',args,key)).status,403);
  const chair=await f.call({kind:'issue',member,minutesEditor:true});
  assert.equal((await f.call(undefined,key)).status,401);
  assert.equal((await f.submit('minutes',args,chair.code)).data.minutes.length,3);
  assert.equal((await f.submit('post',post,chair.code)).status,403);
  assert.equal((await f.call({kind:'accessLog'},chair.code)).status,403);
  const events=(await f.call({kind:'accessLog'})).events;
  assert.equal(events.length,2);assert(!JSON.stringify(events).includes(chair.code));
});
test('fee requests, repayment, loan status, member setup, photo, waiver and indexed cancellation',async()=>{
  const f=await fixture(),key=await issue(f);
  const status={member,cat:'L',idx:0,explanation:'Test'};
  for(const mode of ['freeze','unfreeze','complete','reopen'])
    assert.equal((await f.submit('status',{...status,mode,frozenTotal:150000})).status,200);
  const claim=await f.submit('request',{type:'M',screenshot:jpeg,date:post.date},key);
  assert.equal(claim.data.requests[0].amt,50000);
  assert.equal((await f.submit('approve',{idx:0,date:post.date,amt:50000})).data.membershipFees.length,1);
  await f.submit('request',{type:'L',note:'Testing',amt:80000});
  await f.submit('request',{type:'L',note:'Request',amt:200000},key);
  await f.submit('cancel',{idx:1},key);
  assert.deepEqual(f.record.requests.map(r=>r.status),['APPROVED','PENDING','CANCELLED']);
  await f.submit('post',{type:'L',amt:100000,member,date:post.date});
  const r=await f.submit('post',{type:'R',loanId:'2',member,date:post.date,amt:50000});
  assert.equal(r.totals.activeLoanPrincipal,50000);
  assert.equal((await f.submit('addMember',{member:'Another Member'})).members,4);
  assert.equal((await f.submit('photo',{member,photo:jpeg},key)).data.photos[member],jpeg);
  assert.equal((await f.submit('waive',{...post,reason:'Test'})).data.waivers.length,1);
  assert.equal((await f.submit('unwaive',{idx:0})).data.waivers.length,0);
});

test('retention preserves daily, month-end, and yearly copies alongside recent manual ones',async t=>{
  const f=await fixture();
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2019-01-01T00:00:00Z')});
  async function daily(date) {
    t.mock.timers.setTime(Date.parse(date+'T21:15:00Z'));
    assert.equal((await f.worker.fetch(new Request('https://internal/daily'))).status,200);
  }
  for(let y=2019;y<2026;y++)await daily(y+'-11-30');
  for(let m=1;m<12;m++)await daily('2026-'+String(m).padStart(2,'0')+'-14');
  for(let i=1;i<=30;i++)await daily('2026-12-'+String(i).padStart(2,'0'));
  await daily('2026-12-30');
  for(let i=0;i<22;i++)assert.equal((await f.call({kind:'snapshot'})).status,200);
  const entries=(await f.call({kind:'backups'})).snapshots;
  const keys=entries.map(e=>e.key);
  assert.equal(new Set(keys).size,keys.length);
  assert.equal(keys.filter(k=>k.startsWith('before:')).length,20);
  assert(keys.includes('daily:2026-12-31'));
  assert(keys.includes('daily:2026-12-02'));
  assert(keys.includes('daily:2026-01-15'));
  assert(keys.includes('daily:2022-12-01'));
  assert(!keys.includes('daily:2021-12-01'));
  for(const k of f.storage.db.keys())if(/^(daily|before):/.test(k))assert(keys.includes(k));
  f.restart();f.worker.bin=async()=>{throw Error('offline');};
  for(const s of entries){
    assert.deepEqual((await f.call({kind:'download',key:s.key,rev:s.rev})).data,sample());
  }
});

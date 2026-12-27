import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sample,member} from './fixture.mjs';
import {OWNER,view} from '../worker/ledger.mjs';
import Report from '../report-data.js';
const today='2026-12-27';
const period=(from,to,d=sample(),name='')=>Report.build(d,from,to,today,name);
test('cash and loan balances ignore repayments after the close',()=>{
  const r=period('2026-07-17','2026-08-16');
  assert.equal(r.summary.balance,105000);
  assert.equal(r.flow.R,0);
  assert.equal(r.close.net,78750-100000);
  assert.equal(r.summary.principal,100000);
  assert.equal(r.summary.interest,0);
  assert.equal(r.loans[0].totalPaid,0);
  assert.equal(r.loans[0].opening,0);
  assert.equal(r.match,true);
});
test('same-day reporting includes both boundaries and separates interest from recovered capital',()=>{
  const r=period('2026-08-17','2026-08-17');
  assert.equal(r.loans[0].opening,105000);
  assert.equal(r.loans[0].principalPaid,100000);
  assert.equal(r.flow.R,105000);
  assert.equal(r.flow.inflow,105000);
  assert.equal(r.summary.interest,5000);
  assert.equal(r.summary.balance,0);
  assert.equal(r.rows[0].running,83750);
  assert.equal(period('2026-09-01',today).summary.interest,0);
  assert.equal(period('2026-09-01',today).loans.length,0);
  assert.equal(period('2026-09-01',today).lifetimeInterest,5000);
});
test('credit allocation, advance payments and cash receipts spanning year end stay distinct',()=>{
  const d=sample();
  d[member].joinedOn='2025-12-03';
  d[member].contributions=[
    {date:'2025-12-20',month:'2026-01',amt:120000},
    {date:'2026-01-01',month:'2025-12',amt:60000},
    {date:'2026-01-31',month:'2026-02',amt:40000}];
  const prior=period('2025-01-01','2025-12-31',d,member);
  assert.equal(prior.summary.gap,100000);
  assert.equal(prior.flow.S,120000);
  const jan=period('2026-01-01','2026-01-31',d,member);
  assert.equal(jan.flow.S,100000);
  assert.equal(jan.summary.credited,120000);
  assert.equal(jan.summary.gap,0);
  assert.equal(jan.summary.arrears,40000);
  assert.equal(jan.members[0].endSavings,220000);
  assert.equal(jan.summary.penalty,15000);
  assert.equal(jan.warnings.length,1);
  assert.equal(period('2026-01-11','2026-02-09',d,member).summary.dues,0);
});
test('waivers and loan adjustments take effect on their recorded date only',()=>{
  const d=sample();
  d[member].joinedOn='2026-07-01';
  d.waivers.push({member,month:'2026-07',date:'2026-07-18',reason:'Example'});
  Object.assign(d[member].loans[0],{manualStatus:'COMPLETE',manualAt:'2026-07-25',frozenTotal:103000,frozenAt:'2026-07-19'});
  const at=day=>period('2026-07-01','2026-07-'+day,d,member);
  assert.equal(at(17).summary.penalty,10000);
  assert.equal(at(18).summary.penalty,0);
  assert.equal(at(18).summary.balance,105000);
  assert.equal(at(19).summary.balance,103000);
  assert.equal(at(25).summary.balance,0);
  assert.equal(at(25).warnings.length,1);
  assert.equal(at(25).match,true);
  assert.equal(at(25).close.net,-100000);
});
test('comparison periods, empty windows and invalid selections',()=>{
  const r=period('2025-01-01','2025-12-31');
  assert.equal(r.compare.start,'2024-01-01');
  assert.equal(r.compare.end,'2024-12-31');
  assert.equal(r.compare.flow.S,80000);
  assert.equal(r.rows.length,0);
  assert.equal(r.months.length,12);
  assert.equal(r.match,true);
  for(const bounds of [['2023-12-30','2024-01-01'],['2025-02-29',today],[today,'2025-01-01'],[today,'2026-12-28']])
    assert.throws(()=>period(...bounds));
  assert.throws(()=>period('2024-01-01',today,sample(),'Nonmember'));
});
test('member scope excludes other accounts and society entries in every section',()=>{
  const d=sample(),r=period('2024-01-01',today,d,member);
  assert.deepEqual(r,period('2024-01-01',today,view(d,member),member));
  assert.equal(r.members.length,1);
  assert.equal(r.minutes.length,0);
  assert.equal(r.flow.E,0);
  assert(!JSON.stringify(r).includes(OWNER));
});
test('monthly totals reconcile to the cashbook with fees, investments and other income',()=>{
  const d=sample();
  d.membershipFees.push({date:'2025-02-01',member,amt:50000});
  d.investments.push({date:'2025-03-30',reason:'Term deposit',amt:45000});
  d.cashIn.push({date:'2025-12-31',source:'Interest',amt:224.15});
  const r=period('2025-01-01','2025-12-31',d);
  assert.equal(r.close.net,83974.15);
  assert.equal(r.flow.net,5224.15);
  assert.equal(r.months.at(-1).net,224.15);
  assert.equal(r.rows.at(-1).running,r.close.net);
  assert.equal(r.match,true);
});
test('requests and changes use the closing date and Kampala calendar',()=>{
  const d=sample();
  d.requests.push({member,type:'S',submittedAt:'2026-03-29',amt:20000,status:'APPROVED',approvedAt:'2026-04-01'});
  d.editLog.push({when:'2026-03-31T21:00:00Z',by:'Operator',action:'APPROVE'});
  const mar=period('2026-03-01','2026-03-31',d),apr=period('2026-04-01','2026-04-30',d);
  assert.equal(mar.requests[0].status,'PENDING');
  assert.equal(mar.audit.length,0);
  assert.equal(apr.requests[0].posted,20000);
  assert.equal(apr.audit[0].date,'2026-04-01');
});

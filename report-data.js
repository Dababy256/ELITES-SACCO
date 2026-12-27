// Same cut-off rules drive the dashboard, statement, printout and workbook.
const ReportData=(()=>{
  const calendarDate=s=>new Date(s+'T12:00:00');
function target(data,ms){
  // Per-month override takes first priority (admin can still manually override any single month)
  if(data.settings&&data.settings.targetOverrides&&data.settings.targetOverrides[ms]) return Number(data.settings.targetOverrides[ms]);
  const y=parseInt(ms.split('-')[0]),m=parseInt(ms.split('-')[1]);
  // Period 1: Feb–Jul 2024 = UGX 80,000 (founding period, locked)
  if(y===2024&&m>=2&&m<=7) return 80000;
  // Period 2: Aug 2024–Jun 2026 = UGX 100,000 (locked, do not change — history must be preserved)
  if((y===2024&&m>=8)||(y===2025)||(y===2026&&m<=6)) return 100000;
  // Period 3: Jul 2026 onward = UGX 150,000 default (R-01, Q2 2026 meeting) or admin-configured amount
  return(data.settings&&data.settings.monthlyTarget)?Number(data.settings.monthlyTarget):150000;
}

function loanAt(loan,loanId,account,asOf){
  if(!loan||loan.type!=='LOAN'||loan.date>asOf)return null;
  const principal=Number(loan.amt);
  const issueDate=calendarDate(loan.date);
  const today=asOf instanceof Date?new Date(asOf):calendarDate(asOf);today.setHours(23,59,59,999);
  const repayments=(account.loans||[])
    .filter(r=>r.type==='REPAYMENT'&&r.date<=asOf&&String(r.loanId)===String(loanId))
    .map(r=>({date:calendarDate(r.date),amt:Number(r.amt)}))
    .sort((a,b)=>a.date-b.date);
  const totalRepaid=repayments.reduce((a,r)=>a+r.amt,0);

  // Admin override: loan marked complete by hand (fixes calculation or record errors)
  if(loan.manualStatus==='COMPLETE'&&(!loan.manualAt||loan.manualAt<=asOf)){
    const pr0=Math.min(totalRepaid,principal);
    return{principal,outstanding:0,totalRepaid,
      interestCollected:Math.max(0,totalRepaid-pr0),
      interestAccrued:Math.max(0,totalRepaid-principal),
      isFullyPaid:true,isOverdue:false,monthsElapsed:0,loanStatus:'PAID',
      isFrozen:!!loan.frozenTotal,
      interestModel:loan.frozenTotal?'FROZEN':(loan.date>='2026-07-01'?'FLAT':'COMPOUND'),
      manualOverride:true};
  }
  // ── FROZEN LOAN: interest stops, outstanding = frozenTotal − repaid ──
  if(loan.frozenTotal&&Number(loan.frozenTotal)>0&&(!loan.frozenAt||loan.frozenAt<=asOf)){
    const frozen=Number(loan.frozenTotal);
    const outstanding=Math.max(0,Math.round(frozen-totalRepaid));
    const isFullyPaid=outstanding===0&&totalRepaid>0;
    const pr=Math.min(totalRepaid,principal);
    return{principal,outstanding,totalRepaid,
      interestCollected:Math.max(0,totalRepaid-pr),
      interestAccrued:Math.max(0,frozen-principal),
      isFullyPaid,isOverdue:false,monthsElapsed:0,
      loanStatus:isFullyPaid?'PAID':totalRepaid>0?'PARTIAL':'OUTSTANDING',
      isFrozen:true,frozenTotal:frozen,interestModel:'FROZEN'};
  }

  // ── FLAT INTEREST: loans issued on or after 1 July 2026 (R-02, Q2 2026) ──
  // Rule: month 1 interest applies immediately on issue date.
  // Each subsequent month's interest applies the day AFTER the monthly anniversary.
  // e.g. issued 17 Jul → month 2 from 18 Aug, month 3 from 18 Sep.
  // Repayments reduce outstanding but never affect the fixed monthly interest additions.
  if(loan.date>='2026-07-01'){
    // Months of flat interest in force on a given date:
    // month 1 from the issue day, then one more the day after each monthly anniversary.
    const monthsAt=(d)=>{
      let k=1,n=1;
      while(true){
        const anniv=new Date(issueDate);
        anniv.setMonth(anniv.getMonth()+n);
        if(anniv.getDate()!==issueDate.getDate())anniv.setDate(0);
        const trigger=new Date(anniv);
        trigger.setDate(trigger.getDate()+1);
        trigger.setHours(0,0,0,0);
        if(trigger>d)break;
        k++;n++;
      }
      return k;
    };
    // Interest stops the day payments reach the amount owed on that day.
    // After that, new months must not add anything to a cleared loan.
    let cum=0,clearedMonths=null;
    for(const r of repayments){
      cum+=r.amt;
      const mAt=monthsAt(r.date);
      if(cum>=principal*(1+0.05*mAt)-0.5){clearedMonths=mAt;break;}
    }
    const monthsElapsed=clearedMonths!==null?clearedMonths:monthsAt(today);
    const totalOwed=principal*(1+0.05*monthsElapsed);
    const outstanding=Math.max(0,Math.round(totalOwed-totalRepaid));
    const isFullyPaid=outstanding===0&&totalRepaid>0;
    const isOverdue=!isFullyPaid&&monthsElapsed>1&&totalRepaid===0;
    const pr=Math.min(totalRepaid,principal);
    return{principal,outstanding,totalRepaid,
      interestCollected:Math.max(0,totalRepaid-pr),
      interestAccrued:Math.max(0,Math.round(principal*0.05*monthsElapsed)),
      isFullyPaid,isOverdue,monthsElapsed,
      loanStatus:isFullyPaid?'PAID':totalRepaid>0?'PARTIAL':'OUTSTANDING',
      isFrozen:false,interestModel:'FLAT'};
  }

  // ── COMPOUND INTEREST: loans before 1 July 2026 (existing policy) ──
  let balance=principal*1.05;
  repayments.filter(r=>r.date<=issueDate).forEach(r=>{balance-=r.amt;});
  if(balance<=0){
    const ic=Math.max(0,totalRepaid-principal);
    return{principal,outstanding:0,totalRepaid,interestCollected:ic,interestAccrued:ic,
      isFullyPaid:true,isOverdue:false,monthsElapsed:0,
      loanStatus:'PAID',isFrozen:false,interestModel:'COMPOUND'};
  }
  let aN=1;
  while(true){
    const anniv=new Date(issueDate);anniv.setMonth(anniv.getMonth()+aN);
    if(anniv.getDate()!==issueDate.getDate())anniv.setDate(0);
    if(anniv>today)break;
    const pA=new Date(issueDate);pA.setMonth(pA.getMonth()+(aN-1));
    if(pA.getDate()!==issueDate.getDate())pA.setDate(0);
    repayments.filter(r=>r.date>pA&&r.date<=anniv).forEach(r=>{balance-=r.amt;});
    if(balance<=0){balance=0;break;}
    balance*=1.05;aN++;
  }
  const lA=new Date(issueDate);lA.setMonth(lA.getMonth()+(aN-1));
  if(lA.getDate()!==issueDate.getDate())lA.setDate(0);
  repayments.filter(r=>r.date>lA&&r.date<=today).forEach(r=>{balance-=r.amt;});
  if(balance<0)balance=0;
  const outstanding=Math.max(0,Math.round(balance));
  const isFullyPaid=outstanding===0&&totalRepaid>0;
  const monthsElapsed=aN-1;
  const isOverdue=!isFullyPaid&&monthsElapsed>=1&&totalRepaid===0;
  const pr=Math.min(totalRepaid,principal);
  return{principal,outstanding,totalRepaid,
    interestCollected:Math.max(0,totalRepaid-pr),
    interestAccrued:Math.max(0,Math.round(outstanding+totalRepaid-principal)),
    isFullyPaid,isOverdue,monthsElapsed,
    loanStatus:isFullyPaid?'PAID':totalRepaid>0?'PARTIAL':'OUTSTANDING',
    isFrozen:false,interestModel:'COMPOUND'};
}

const first='2024-01-01';
const day=(s,n)=>new Date(Date.parse(s)+86400000*n).toISOString().slice(0,10);
const monthShift=(m,n)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7)-1+n,1)).toISOString().slice(0,7);
const range=(a,b)=>{const out=[];for(let m=a.slice(0,7);m<=b.slice(0,7);m=monthShift(m,1))out.push(m);return out;};
const round=n=>Math.round(n*100)/100;
const sum=(items,key)=>round(items.reduce((v,r)=>v+Number(typeof key==='function'?key(r):r[key]||0),0));
const valid=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&day(s,0)===s;
const names={S:'Savings',M:'Membership fee',L:'Loan issued',R:'Repayment',C:'Other income',E:'Expense',I:'Investment'};
function entries(d,member){
  const all=[];
  function add(row,kind,person='',note=''){
    const amount=round(Number(row.amt));
    all.push({kind,who:person,date:row.date,amount,net:'LEI'.includes(kind)?-amount:amount,
      label:names[kind],detail:note,ref:row.ref||'',month:row.month});
  }
  for(const m of (member?[member]:d.members)){
    d[m].contributions.forEach(x=>add(x,'S',m,x.month));
    let id=0;
    for(const x of d[m].loans){
      if(x.type==='LOAN')add(x,'L',m,'#'+(++id)+(x.purpose?' · '+x.purpose:''));
      else add(x,'R',m,'#'+x.loanId);
    }
  }
  for(const x of d.membershipFees)if(!member||x.member===member)add(x,'M',x.member);
  if(!member){
    d.expenses.forEach(x=>add(x,'E','',x.reason));
    d.investments.forEach(x=>add(x,'I','',x.reason));
    d.cashIn.forEach(x=>add(x,'C','',x.source));
  }
  return all.sort((a,b)=>a.date.localeCompare(b.date));
}
function cash(rows){
  const sums=Object.fromEntries(Object.keys(names).map(k=>[k,sum(rows.filter(x=>x.kind===k),'amount')]));
  return {...sums,inflow:sum(rows.filter(x=>x.net>0),'amount'),outflow:sum(rows.filter(x=>x.net<0),'amount'),net:sum(rows,'net'),count:rows.length};
}
function compareWindow(from,to){
  if(from.startsWith('2024-01-01'))return null;
  let start,end;
  if(from.endsWith('-01-01')&&from.slice(0,4)===to.slice(0,4)&&(!to.endsWith('-01-31'))){
    start=(+from.slice(0,4)-1)+'-01-01';
    end=(+to.slice(0,4)-1)+to.slice(4);
    if(!valid(end))end=end.slice(0,7)+'-28';
  }else if(from.endsWith('-01')&&day(to,1).endsWith('-01')){
    end=day(from,-1);start=monthShift(from.slice(0,7),-range(from,to).length)+'-01';
  }else{end=day(from,-1);start=day(end,-((Date.parse(to)-Date.parse(from))/86400000));}
  return start>=first&&end<from?{start,end}:null;
}
function build(d,from,to,today,person=''){
  if(!valid(from)||!valid(to)||!valid(today)||from<first||from>to||to>today||person&&!d.members.includes(person))
    throw Error('Choose dates from January 2024 through today, with the start before or on the end date.');
  const people=person?[person]:d.members.filter(n=>!d[n].joinedOn||d[n].joinedOn<=to||[...d[n].contributions,...d[n].loans].some(x=>x.date<=to)||d.membershipFees.some(x=>x.member===n&&x.date<=to)),inWindow=s=>s>=from&&s<=to;
  const before=day(from,-1),all=entries(d,person).filter(r=>r.date<=to),rows=all.filter(r=>inWindow(r.date));
  const open=cash(all.filter(r=>r.date<from)),close=cash(all),flow=cash(rows);
  let running=open.net;
  for(const r of rows)r.running=running=round(running+r.net);
  const compare=compareWindow(from,to);
  if(compare)compare.flow=cash(all.filter(x=>x.date>=compare.start&&x.date<=compare.end));
  const months=range(from,to).map(month=>({month,...cash(rows.filter(x=>x.date.startsWith(month)))}));
  const loans=[],schedule=[],warnings=[];
  const members=people.map(name=>{
    const a=d[name],mine=rows.filter(r=>r.who===name),activity=cash(mine);
    const paidByMonth=new Map();
    for(const c of a.contributions.filter(c=>c.date<=to))paidByMonth.set(c.month,round((paidByMonth.get(c.month)||0)+Number(c.amt)));
    const join=a.joinedOn?.slice(0,7)||'2024-02';
    const dues=range(join<'2024-02'?'2024-02':join,to).map(month=>{
      const due=month+'-10',goal=target(d,month),paid=paidByMonth.get(month)||0;
      const waiver=d.waivers.find(w=>w.member===name&&w.month===month&&(!w.date||w.date<=to));
      const gap=round(Math.max(0,goal-paid));
      const age=Math.floor((Date.parse(to)-Date.parse(due))/86400000);
      const penalty=age<0||waiver||!gap?0:Math.min(15000,5000*(1+Math.floor(age/7)));
      return {month,name,due,goal,paid,gap,age,penalty,waiver:waiver?.reason||'',status:!gap?'Met':age<0?'Upcoming':paid?'Partial':'Unpaid'};
    });
    const selected=dues.filter(r=>inWindow(r.due)),outstanding=dues.filter(r=>r.gap>0&&r.age>=0);
    schedule.push(...dues.filter(x=>inWindow(x.due)||x.gap>0&&x.age>=0));
    const portfolio=a.loans.filter(x=>x.type==='LOAN').map((x,i)=>{
      if(x.date>to)return;
      const pre=loanAt(x,i+1,a,before),end=loanAt(x,i+1,a,to);
      const paid=round(end.totalRepaid-(pre?.totalRepaid||0));
      const principal=round(Math.max(0,end.principal-end.totalRepaid));
      const interest=round(end.interestCollected-(pre?.interestCollected||0));
      const manual=!!end.manualOverride,remaining=end.outstanding;
      const status=manual?'Closed manually':end.isFullyPaid?'Settled':end.isFrozen?'Frozen':end.isOverdue?'Overdue':paid||end.totalRepaid?'Partial':'Open';
      const age=Math.round((Date.parse(to)-Date.parse(x.date))/86400000);
      const loan={name,id:i+1,date:x.date,amount:Number(x.amt),purpose:x.purpose||'',opening:pre?.outstanding||0,
        issued:inWindow(x.date)?Number(x.amt):0,paid,interest,principal,remaining,age,status,model:end.interestModel,
        lifetimeInterest:round(end.interestCollected),totalPaid:round(end.totalRepaid),principalPaid:round(paid-interest),manual};
      if(manual&&principal)warnings.push(name+' #'+(i+1)+' was closed manually with an unrecovered principal amount of UGX '+principal.toLocaleString('en-US')+'.');
      if((x.frozenTotal&&!x.frozenAt)||(x.manualStatus==='COMPLETE'&&!x.manualAt))
        warnings.push(name+' #'+(i+1)+' has an undated adjustment. The current adjustment was applied to the historical estimate.');
      if(remaining>0||loan.opening||paid||loan.issued||principal)loans.push(loan);
      return loan;
    }).filter(Boolean);
    const startSavings=sum(a.contributions.filter(x=>x.date<from),'amt');
    return {name,...activity,join,startSavings,endSavings:round(startSavings+activity.S),
      fee:d.membershipFees.some(r=>r.member===name&&r.date<=to),goal:sum(selected,'goal'),credited:sum(selected,'paid'),
      gap:sum(selected,'gap'),met:selected.filter(r=>!r.gap).length,dues:selected.length,penalty:sum(outstanding,'penalty'),
      arrears:sum(outstanding,'gap'),old:sum(outstanding.filter(r=>r.age>=90),'gap'),interest:sum(portfolio,'interest'),
      lifetimeInterest:sum(portfolio,'lifetimeInterest'),principal:sum(portfolio,'principal'),balance:sum(portfolio,'remaining'),loans:portfolio.length};
  });
  const summary=Object.fromEntries(['goal','credited','gap','met','dues','penalty','arrears','old','interest','principal','balance'].map(k=>[k,sum(members,k)]));
  const lifetimeInterest=sum(members,'lifetimeInterest');
  const match=sum(members,'endSavings')===close.S&&round(open.net+flow.net)===close.net&&running===close.net&&
    sum(loans,'paid')===flow.R&&sum(loans,'issued')===flow.L&&
    round(close.S+close.M+close.C+lifetimeInterest-close.E-close.I-summary.principal)===close.net;
  if(!match)warnings.push('The movement totals do not reconcile. Check amounts before signing.');
  const included=x=>people.includes(x.member);
  const requests=d.requests.filter(r=>included(r)&&r.submittedAt<=to).map(r=>{
    const resolved=r.approvedAt||r.rejectedAt||r.cancelledAt;
    return {name:r.member,date:r.submittedAt,type:names[r.type],amount:Number(r.amt),status:!resolved||resolved>to?'PENDING':r.status,
      decided:resolved&&resolved<=to?resolved:'',posted:r.approvedAt<=to?Number(r.postedAmount??r.amt):0};
  }).filter(x=>inWindow(x.date)||inWindow(x.decided)||x.status==='PENDING');
  const minutes=person?[]:d.minutes.filter(x=>inWindow(x.date));
  const audit=person?[]:d.editLog.map(x=>{
    const t=Date.parse(x.when);
    return {date:Number.isFinite(t)?new Date(t+10800000).toISOString().slice(0,10):x.date,by:x.by,action:x.action,category:x.category,member:x.member,ref:x.ref};
  }).filter(r=>inWindow(r.date));
  const waived=d.waivers.filter(r=>included(r)&&(!r.date||r.date<=to)&&(inWindow(r.month+'-10')||inWindow(r.date)));
  const reported=rows.filter(x=>x.kind==='S'&&!inWindow(x.month+'-10'));
  if(reported.length)warnings.push(reported.length+' savings receipt(s) relate to due dates outside this period. They count toward cash on receipt.');
  const periods=range(from,to).filter(m=>inWindow(m+'-10')&&m>='2024-02');
  return {from,to,person,rows,open,close,flow,compare,months,periods,members,loans,schedule,summary,lifetimeInterest,requests,minutes,audit,waived,match,warnings};
}
return {build,loanAt,entries,target,cash,day,monthShift,range,first};
})();
if(typeof module!=='undefined')module.exports=ReportData;

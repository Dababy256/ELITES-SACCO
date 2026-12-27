'use strict';
// One set of statements for the screen, printable report and local workbook.
let periodChoice,reportSection;
function resetReport(){
  const d=localDay();
  periodChoice={from:d.slice(0,4)+'-01-01',to:d,person:''};
  reportSection='Highlights';
}
function getStatement(){
  const {from,to,person}=periodChoice;
  return ReportData.build(data,from,to,localDay(),snapshot.admin?person:user.name);
}
function reportTitle(r){
  const y=r.from.slice(0,4),jan=r.from===y+'-01-01';
  const term=jan&&r.to===y+'-12-31'?'Annual report · '+y:
    jan&&r.to===localDay()?'Year to date · '+y+' · Interim':'Period report';
  return (r.person?'Member statement · ':'')+term;
}
const reportDates=r=>displayDate(r.from)+' – '+displayDate(r.to);
const reportScope=r=>r.person||'Elites SACCO';
const pct=(v,total)=>total?(100*v/total).toFixed(1)+'%':'—';
const totalOf=(rows,key)=>Math.round(100*rows.reduce((v,x)=>v+(x[key]||0),0))/100;
const rptMoney=n=>Math.round(n*100)/100;
function reportFacts(r){
  const f=r.flow,s=r.summary;
  return r.person?
    [['Savings received',f.S],['Closing savings',r.close.S],['Loans received',f.L],['Repayments',f.R],['Loan balance',s.balance],['Savings arrears',s.arrears]]:
    [['Opening cash',r.open.net],['Receipts',f.inflow],['Payments',f.outflow],['Net movement',f.net],['Closing cash',r.close.net],['Loans outstanding',s.balance]];
}
function reportInsights(r){
  const {summary:s,loans,flow:f,months}=r;
  const peak=months.reduce((a,b)=>a.S>=b.S?a:b);
  const active=loans.filter(x=>x.remaining>0),flagged=active.filter(x=>x.status==='Overdue');
  return [
    s.dues?`${s.met} of ${s.dues} savings targets met (${pct(s.met,s.dues)}). ${money(s.gap)} still due against this period’s targets.`:'No monthly savings targets fell due in this period.',
    f.S?`${monthName(peak.month)} had the most savings receipts at ${money(peak.S)}.`:'No savings receipts in this period.',
    `${money(s.old)} of ${money(s.arrears)} in unpaid savings was at least 90 days old at the close.`,
    `${active.length} open loan(s) at the close. ${flagged.length} flagged overdue, with ${money(totalOf(flagged,'remaining'))} outstanding.`,
    r.person?`Of ${money(f.R)} repaid, ${money(s.interest)} was applied to interest.`:
      `Interest received was ${money(s.interest)}. After other income and expenses, the operating result was ${money(rptMoney(s.interest+f.C-f.E))}, excluding fees and investments.`,
    `${r.requests.filter(x=>x.status==='PENDING').length} request(s) awaiting a decision at the close.`
  ];
}
function reportSheets(r){
  const {open:o,flow:f,close:c,summary:s,person,compare,loans,months,members,rows}=r;
  const sheets=[];
  const column=kind=>label=>({label,kind});
  const num=column('num'),count=column('count'),date=column('date'),name=column('name'),
    state=column('state'),noteText=column('note'),reference=column('reference'),details=column('details');
  function add(group,title,columns,values,note=''){
    const headers=columns.map(c=>c.label||c),kinds=columns.map(c=>c.kind||'text');
    const sheet={group,title,headers,kinds,values,note};
    sheets.push(sheet);
    return sheet;
  }
  const h='Highlights',sav='Savings',loan='Loans',ops='Operations',control=person?'Requests':'Governance',book='Transactions',notes='Review';
  const events=[['S','Savings receipts'],['M','Membership fees'],['R','Loan repayments'],['L','Loans issued']];
  if(!person)events.push(['C','Other income'],['E','Expenses'],['I','Investments']);
  events.push(['inflow',person?'Paid to SACCO':'All receipts'],['outflow',person?'Received from SACCO':'All payments'],['net',person?'Net paid to SACCO':'Net cash movement']);
  add(h,person?'Account activity':'Cash movement',['Category',num('Before period'),num('In period'),num('To closing date')],
    events.map(([k,n])=>[n,o[k],f[k],c[k]]),person?'Member activity only. Net payments include loan movements and fees. See Savings for the savings balance.':
      'Cumulative amounts before and through the period. Net cash equals receipts less payments. Compare closing cash with independent account balances.');
  if(compare)add(h,'Period comparison',['Category',num('Earlier period'),num('This period'),num('Change'),num('Change %')],events.map(([k,n])=>{
    const old=compare.flow[k],now=f[k];return [n,old,now,rptMoney(now-old),pct(now-old,Math.abs(old))];
  }),`Earlier period from ${displayDate(compare.start)} to ${displayDate(compare.end)}. Change uses the absolute earlier amount as its base.`);
  let cash=o.net;
  const monthly=add(h,'Monthly movement',[date('Month'),num('Savings'),num('Fees'),num('Loans issued'),num('Repaid'),...(person?[]:[num('Other in'),num('Expenses'),num('Invested')]),num('Net'),person?num('Cumulative net'):num('Cash at close')],
    months.map(x=>[monthName(x.month),x.S,x.M,x.L,x.R,...(person?[]:[x.C,x.E,x.I]),x.net,cash=rptMoney(cash+x.net)]),
    'By posting date. First and last months include only dates within the range.');
  // Keep the ten-column society report readable on A4 without shrinking the type.
  if(!person)monthly.printGroups=[
    ['Receipts by month',[0,1,2,4,5]],
    ['Payments and closing cash by month',[0,3,6,7,8,9]]
  ];
  add(sav,'Savings balances',[name('Member'),num('Opening'),num('Received'),num('Closing'),num('Fees received'),state('Fee recorded')],
    members.map(x=>[x.name,x.startSavings,x.S,x.endSavings,x.M,x.fee?'Yes':'No']),
    'Balances reflect actual receipts. Fee status includes earlier periods.');
  add(sav,'Savings performance',[name('Member'),num('Target'),num('Credited'),num('Shortfall'),count('Met'),count('Due'),num('Coverage')],
    members.map(x=>[x.name,x.goal,x.credited,x.gap,x.met,x.dues,pct(x.goal-x.gap,x.goal)]),
    `Targets due in this period total ${money(s.goal)}. ${money(s.credited)} was allocated by the close. A surplus in one month does not clear a different month.`);
  const bands=[[0,29],[30,59],[60,89],[90,Infinity]];
  add(sav,'Age of unpaid savings',[name('Member'),num('0–29 days'),num('30–59 days'),num('60–89 days'),num('90+ days'),num('Total due'),num('Est. fines')],
    members.map(x=>[x.name,...bands.map(([lo,hi])=>totalOf(r.schedule.filter(v=>v.name===x.name&&v.age>=lo&&v.age<=hi),'gap')),x.arrears,x.penalty]),
    `All months through closing. Unpaid savings of ${money(s.arrears)} exclude estimated fines of ${money(s.penalty)}. Fines are estimates on unpaid amounts and are separate from cash receipts.`);
  add(sav,'Contributions due',[name('Member'),date('Due date'),num('Target'),num('Credited'),num('Gap'),num('Est. fine'),state('Status'),state('Waived')],
    r.schedule.map(x=>[x.name,x.due,x.goal,x.paid,x.gap,x.penalty,x.status,x.waiver?'Yes':'']),
    'Includes outstanding earlier months. Savings are due on the 10th. Amounts credited include payments received by the closing date, including advance payments.');
  add(sav,'Penalty waivers',[name('Member'),date('Month'),date('Recorded'),noteText('Reason')],r.waived.map(x=>[x.member,x.month,x.date||'Undated',x.reason]));
  const opening=totalOf(loans,'opening'),issued=totalOf(loans,'issued'),paid=totalOf(loans,'paid');
  const delta=rptMoney(s.balance-opening-issued+paid);
  add(loan,'Loan movement',['Item',num('Amount'),noteText('Explanation')],[
    ['Opening balance',opening,'Principal plus accrued interest before the period'],
    ['New lending',issued,'Principal issued in the period'],
    ['Less repayments',-paid,'All receipts allocated to loans'],
    ['Accruals and adjustments',delta,'Net change from interest charges, freezes and manual closures'],
    ['Closing balance',s.balance,'Outstanding including interest at the close'],
    ['Principal recovered',totalOf(loans,'principalPaid'),'Included in repayments'],
    ['Interest received',s.interest,'Included in repayments'],
    ['Unrecovered principal',s.principal,'Original principal less cash recovered, including any manual closures']
  ],'Receipts reduce principal first. Accrued interest is excluded from cash until paid. A manual closure can change the balance without a cash receipt.');
  add(loan,'Loan register',[name('Member'),state('No.'),date('Issued on'),num('Original'),num('Opening'),num('Issued'),num('Repaid'),num('Closing'),state('Status')],
    loans.map(x=>[x.name,'#'+x.id,x.date,x.amount,x.opening,x.issued,x.paid,x.remaining,x.status]),
    'Loans with activity, an opening or closing balance, or unrecovered principal. Numbers identify loans within each member’s account.');
  add(loan,'Recovery by loan',[name('Member'),state('No.'),num('Principal paid'),num('Interest paid'),num('Lifetime paid'),num('Principal left'),state('Model'),count('Age (days)')],
    loans.map(x=>[x.name,'#'+x.id,x.principalPaid,x.interest,x.totalPaid,x.principal,x.model,x.remaining?x.age:'—']),
    'Age runs from issue to closing for open loans. An overdue flag follows the ledger’s no-payment rule. Age alone does not establish default.');
  add(loan,'Open loans',[name('Member'),state('No.'),noteText('Purpose'),state('Status'),num('Principal left'),num('Balance due')],
    loans.filter(x=>x.remaining).map(x=>[x.name,'#'+x.id,x.purpose||'—',x.status,x.principal,x.remaining]));
  if(!person){
    add(ops,'Operating result',['Category',num('Amount'),noteText('Treatment')],[
      ['Loan interest received',s.interest,'Part of loan repayments'],
      ['Other income',f.C,'As classified under other income'],
      ['Expenses',-f.E,'Operating payments recorded'],
      ['Net operating result',rptMoney(s.interest+f.C-f.E),'Cash basis before fees and distributions'],
      ['Membership fees',f.M,'Reported separately'],
      ['Investments',f.I,'Cash invested during period'],
      ['Cumulative investments',c.I,'Historical cash outlay, excluding any revaluation']
    ],'Review other income for transfers or returned investment principal before using the result. This report does not determine distributable profit.');
    for(const [k,title,caption] of [['C','Other income','Source'],['E','Expenses','Reason'],['I','Investments','Purpose']]){
      const totals=new Map();
      for(const x of rows.filter(x=>x.kind===k)){const name=x.detail||'Unspecified',t=totals.get(name)||[name,0,0];t[1]++;t[2]=rptMoney(t[2]+x.amount);totals.set(name,t);}
      add(ops,title,[noteText(caption),count('Entries'),num('Amount'),num('Share')],[...totals.values()].sort((a,b)=>b[2]-a[2]).map(t=>[...t,pct(t[2],f[k])]),'Grouped by the exact description in the ledger. See Transactions for individual entries.');
    }
    if(f.S)add(ops,'Interest illustration',[name('Member'),num('Savings paid'),num('Share'),num('Illustration')],members.map(x=>[x.name,x.S,pct(x.S,f.S),rptMoney(s.interest*x.S/f.S)]),
      'Illustration only. Allocates interest received in proportion to period savings receipts before expenses, reserves and rounding. This is not an approved dividend.');
  }
  add(control,'Request decisions',[name('Member'),date('Submitted'),'Type',num('Requested'),state('Status'),date('Decided'),num('Approved')],
    r.requests.map(x=>[x.name,x.date,x.type,x.amount,x.status,x.decided,x.posted||'—']),
    'Submitted, decided or still pending in the period. Only posted transactions affect balances.');
  if(!person){
    add(control,'Meetings',[date('Date'),noteText('Recorded meeting')],r.minutes.map(x=>[x.date,x.title]),'Full minutes are available under Minutes.');
    add(control,'Edit history',[date('Date'),name('Operator'),'Action','Category',name('Member'),reference('Reference')],r.audit.map(x=>[x.date,x.by,x.action,x.category||'',x.member||'',x.ref||'']),
      'Changes recorded during the period, in East Africa Time. The ledger retains up to 500 recent changes. Older entries may be absent.');
  }
  add(book,person?'Transaction history':'Cashbook',[date('Date'),'Entry',...(person?[]:[name('Member')]),details('Details'),num('In'),num('Out'),person?num('Net paid to date'):num('Running cash'),reference('Reference')],
    rows.map(x=>[x.date,x.label,...(person?[]:[x.who||'—']),x.detail||'—',x.net>0?x.amount:'',x.net<0?x.amount:'',x.running,x.ref||'']),
    'In and out are from the SACCO’s perspective. Same-day order is for presentation. Savings details show the credited month.');
  const checks=[
    ['Savings',c.S,totalOf(members,'endSavings')],['Loan issues',f.L,issued],['Loan receipts',f.R,paid],['Closing net',c.net,rptMoney(o.net+f.net)]
  ];
  if(!person)checks.push(['Cash from components',c.net,rptMoney(c.S+c.C+c.M+r.lifetimeInterest-c.E-c.I-s.principal)]);
  add(notes,'Internal checks',['Check',num('Ledger'),num('Calculated'),num('Difference')],checks.map(([a,b,c])=>[a,b,c,rptMoney(b-c)]),'A zero difference checks internal arithmetic. It cannot verify a bank, phone or cash balance.');
  add(notes,'Basis and review',['Topic',noteText('Note')],[
    ['Scope',reportScope(r)+' · '+reportDates(r)+' · UGX · Both dates included.'],
    ['Basis','Current ledger, reconstructed by transaction date. Later corrections and changes to undated settings can affect earlier periods.'],
    ['Savings','Due on the 10th from February 2024 or the recorded joining month. The current rate applies from July 2026 except where a monthly override is recorded.'],
    ['Loans','The ledger applies 5% monthly on a reducing, compounded balance before July 2026 and 5% flat from July 2026. Recorded freezes and closures take precedence.'],
    ['Review',person?'Check receipts against your own records. Raise discrepancies with the chairperson.':'Reconcile closing cash against statements and counted cash. Check adjustments, unposted requests and arrears before signing.'],
    ...r.warnings.map(w=>['Please check',w])
  ]);
  return sheets;
}

function reportPeriodOptions(){
  const today=localDay(),year=+today.slice(0,4),month=today.slice(0,7),cur=+today.slice(5,7);
  const options=Array.from({length:year-2023},(_,i)=>[i?String(year-i):year+' · Year to date',(year-i)+'-01-01',i?(year-i)+'-12-31':today]);
  options.push(['This quarter',ReportData.monthShift(month,-((cur-1)%3))+'-01',today],['This month',month+'-01',today]);
  const prev=ReportData.monthShift(month,-1);
  if(prev>='2024-01')options.push(['Previous month',prev+'-01',ReportData.day(month+'-01',-1)]);
  options.push(['Since inception',ReportData.first,today]);
  return options;
}
function reportCentre(){
  if(!periodChoice||periodChoice.person&&!data.members.includes(periodChoice.person))resetReport();
  const r=getStatement(),today=localDay(),options=reportPeriodOptions(),index=options.findIndex(x=>x[1]===r.from&&x[2]===r.to);
  return `<div class="reports"><form class="surface r-filters" id="rFilters" onsubmit="applyReport(event)">
    <label>Period<select id="rPreset" onchange="setReportPeriod(this.value)">${options.map(([name],i)=>`<option value="${i}" ${i===index?'selected':''}>${name}</option>`).join('')}<option value="" ${index===-1?'selected':''}>Custom dates</option></select></label>
    ${snapshot.admin?`<label>Account<select id="rMember" onchange="reportPending()"><option value="">Entire SACCO</option>${data.members.map(n=>`<option value="${attr(n)}" ${r.person===n?'selected':''}>${attr(n)}</option>`).join('')}</select></label>`:''}
    ${[['From','rFrom',r.from],['Through','rTo',r.to]].map(([label,key,date])=>`<label>${label}<input type="date" id="${key}" min="${ReportData.first}" max="${today}" required value="${date}" oninput="reportPending(true)"></label>`).join('')}
    <button id="rApply" type="submit" class="primary">${icon('ListFilter',17)}Apply</button>
    <div role="status" id="rNotice"></div></form>
    <section id="reportContent">${reportContent(r)}</section>
    ${snapshot.admin&&!r.person?`<details class="r-future" ontoggle="if(this.open&&!this.lastElementChild.children.length){this.lastElementChild.innerHTML=repOutlook()+repLoans();watchTables()}"><summary>Current outlook &amp; loan projections · separate from this report</summary><div></div></details>`:''}
  </div>`;
}
function setReportPeriod(n){
  if(n===''){reportPending();byId('rFrom').focus();return;}
  const [,a,b]=reportPeriodOptions()[n];byId('rFrom').value=a;byId('rTo').value=b;
  applyReport();
}
function reportPending(custom=false){
  if(custom)byId('rPreset').value='';
  byId('rNotice').textContent='Apply the selection to update the report and exports.';
  byId('reportContent').hidden=true;
  const extra=document.querySelector('.r-future');if(extra)extra.hidden=true;
}
function applyReport(ev){
  ev?.preventDefault();
  const choice={from:field('rFrom'),to:field('rTo'),person:snapshot.admin?field('rMember'):user.name};
  try{ReportData.build(data,choice.from,choice.to,localDay(),choice.person);}
  catch(e){reportPending();byId('rNotice').textContent=e.message;return;}
  periodChoice=choice;reportSection='Highlights';render();
}
function changeReport(section){
  reportSection=section;
  byId('reportContent').innerHTML=reportContent(getStatement());
  watchTables();
  const el=document.querySelector('.r-tabs [aria-pressed=true]');
  el?.focus({preventScroll:true});
  if(el)el.parentNode.scrollLeft=Math.max(el.offsetLeft-el.parentNode.offsetWidth/2);
}
function reportNumbers(r){
  return `<div class="r-numbers">${reportFacts(r).map(([k,v])=>`<div><span>${k}</span><strong>${plainMoney(v)}</strong></div>`).join('')}</div>`;
}
function reportChart(r){
  const a=r.person?'S':'inflow',b=r.person?'R':'outflow';
  const graph=r.months.length>12?r.months.slice(-12):r.months;
  return `<div class="r-plot"><h3>${r.person?'Payments':'Cash flow'} by month ${r.months.length>12?'· last 12 shown':''}</h3>${miniTrend(graph,a,b,r.person?'Savings':'Money in',r.person?'Repayments':'Money out')}</div>`;
}
// Use the same column definition for every value, including missing amounts.
function statementTable(sheet,printing=false){
  const {title,headers,kinds,values,note}=sheet;
  const reference=kinds.indexOf('reference'),details=kinds.indexOf('details');
  // Long transaction references get a separate line inside Details on paper.
  const inlineRef=printing&&reference>=0&&details>=0;
  const cells=headers.map((_,i)=>i).filter(i=>!inlineRef||i!==reference);
  function grid(cols,subtitle=''){
    const heading=cols.map(i=>`<th scope="col" class="col-${kinds[i]}">${attr(headers[i])}</th>`).join('');
    const rows=values.map(row=>`<tr>${cols.map(i=>{
      const v=row[i],kind=kinds[i];
      const value=typeof v==='number'?plainMoney(v):v==null||v===''||v==='—'?'<span class="no-value">—</span>':attr(v);
      const ref=inlineRef&&i===details&&row[reference]?`<small class="ref-line">Ref. ${attr(row[reference])}</small>`:'';
      return `<td class="col-${kind}">${value}${ref}</td>`;
    }).join('')}</tr>`).join('');
    return `${subtitle?`<h4>${attr(subtitle)}</h4>`:''}<div class="r-scroll">
      <table class="r-grid${cols.length>=7?' dense':''}" aria-label="${attr(subtitle||title)}">
        <thead><tr>${heading}</tr></thead><tbody>${rows}</tbody>
      </table></div>`;
  }
  const tables=printing&&sheet.printGroups?sheet.printGroups.map(([caption,indices])=>grid(indices,caption)).join(''):grid(cells);
  return `<section class="r-sheet ${printing?'':'surface'}"><h3>${attr(title)}${!printing?` <span>${values.length}</span>`:''}</h3>
    ${note?`<p>${attr(note)}</p>`:''}
    ${values.length?tables:'<div class="r-empty">No entries for this selection.</div>'}
    </section>`;
}
function reportContent(r){
  const sheets=reportSheets(r),groups=[...new Set(sheets.map(x=>x.group))];
  if(!groups.includes(reportSection))reportSection=groups[0];
  const scope=attr(reportScope(r));
  return `<div class="r-banner">
    <div><small>${scope} &nbsp; / &nbsp; UGX</small><h2>${reportTitle(r)}</h2><p>${reportDates(r)}</p></div>
    <div class="r-actions"><button type="button" id="printReport" class="secondary" onclick="printReport()">${icon('Printer')}Print / Save PDF</button>
      <button type="button" id="excelReport" class="secondary" onclick="excelReport()">${icon('FileSpreadsheet')}Excel workbook</button></div>
    </div>
    <div class="r-tabs" aria-label="Report sections">${groups.map(g=>`<button type="button" aria-pressed="${g===reportSection}" onclick="changeReport('${g}')">${g}</button>`).join('')}</div>
    ${reportSection==='Highlights'?`<div class="surface r-summary">${reportNumbers(r)}
      <div class="r-brief">${reportChart(r)}<div><h3>At a glance</h3><ul>${reportInsights(r).map(x=>`<li>${attr(x)}</li>`).join('')}</ul></div></div></div>
      ${r.warnings.length?`<button class="r-warning" onclick="changeReport('Review')">${icon('Info')}${r.warnings.length} item(s) to check in Review ${icon('ChevronRight')}</button>`:''}`:''}
    ${sheets.filter(x=>x.group===reportSection).map(x=>statementTable(x)).join('')}
    <p class="r-foot">Both exports include all sections for ${scope}. Prepared from the current ledger · ${attr(snapshot.revision.slice(0,10))} · UGX</p>`;
}
function reportExport(){
  if(!user||activeTab!=='monthly'||byId('reportContent')?.hidden)return;
  const r=getStatement();
  if(draft||statusNote)r.warnings.unshift('There was an unconfirmed change or a sync message. Verify the latest ledger before using these figures.');
  return {r,sheets:reportSheets(r)};
}
function printReport(){
  const pack=reportExport();if(!pack)return;
  const {r,sheets}=pack;
  const area=byId('printArea');
  const name=attr(reportScope(r)),title=attr(reportTitle(r)),dates=reportDates(r);
  const header=`<div class="paper-id"><span>ELITES SACCO &nbsp; / &nbsp; ${name}</span><span>${dates} &nbsp; · &nbsp; UGX</span></div>`;
  const blocks=[...new Set(sheets.map(x=>x.group))];
  area.innerHTML=`<div class="r-paper">
    <section class="paper-cover"><div class="paper-brand">${emblem(44)} Elites SACCO</div>
    <h1>${title}</h1><h2>${name} &nbsp; · &nbsp; ${dates}</h2>
    <p>All amounts in Uganda shillings (UGX) &nbsp; / &nbsp; Prepared ${attr(localTime(Date.now()))} EAT &nbsp; / &nbsp; Record ${attr(snapshot.revision.slice(0,12))}</p>
    ${reportNumbers(r)}
    ${reportChart(r)}
    <h3>At a glance</h3><ul>${reportInsights(r).map(x=>`<li>${attr(x)}</li>`).join('')}</ul>
    <p class="paper-info">${r.match?'Internal totals agree.':'Check the differences in Review before use.'} ${r.warnings.length?`${r.warnings.length} item(s) to check in Review.`:''} ${r.person?'Private member statement.':'For internal review. Reconcile with independent statements before approval.'}</p>
    <div class="paper-map">${blocks.map((g,i)=>`<b>0${i+1} &nbsp; ${g}</b>`).join('')}</div></section>
    ${blocks.map((g,i)=>{
      const items=sheets.filter(x=>x.group===g);
      return `<section class="paper-group">${header}<h2>0${i+1} &nbsp; ${g}</h2>
      ${items.map(x=>statementTable(x,true)).join('')}
      ${g==='Review'?`<div class="paper-sign">${r.person?'':`<h3>Closing reconciliation</h3><p>Ledger cash &nbsp; ${money(r.close.net)} &nbsp; &nbsp; Bank ___________ &nbsp; &nbsp; Mobile money ___________ &nbsp; &nbsp; Cash on hand ___________</p><p>Total verified _____________ &nbsp; &nbsp; Difference _____________ &nbsp; &nbsp; Action __________________________________</p>`}
      <div>${(r.person?['Member','Reviewed by']:['Prepared by','Finance officer','Chairperson']).map(x=>`<span>${x} · Signature &amp; date</span>`).join('')}</div></div>`:''}
      </section>`;
    }).join('')}</div>`;
  window.addEventListener('afterprint',()=>area.replaceChildren(),{once:true});window.print();
}


// Write an OOXML workbook in memory. All user-supplied strings are literal text.
function excelReport(){
  const pack=reportExport();if(!pack)return;
  const {r,sheets}=pack;
  const preparation=localTime(Date.now())+' EAT';
  sheets.unshift({title:'Overview',headers:['Elites SACCO · UGX','Report details'],values:[
    ['Report',reportTitle(r)],['Account',reportScope(r)],['Period',reportDates(r)],
    ['Prepared',preparation],['Ledger revision',snapshot.revision.slice(0,12)],
    ...reportFacts(r),...reportInsights(r).map(x=>['Summary',x]),['Checks',r.match?'Internal totals agree':'Review differences'],
    ...sheets.map(x=>[x.title,x.group+(x.note?' · '+x.note:'')])
  ]});
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const rel='http://schemas.openxmlformats.org/package/2006/relationships';
  const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const folder={},xml=s=>attr(String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/_x(?=[\da-f]{4}_)/gi,'_x005f_x'));
  const put=(path,s)=>{folder[path]=LocalZip.strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s);};
  const each=fn=>sheets.map((sheet,i)=>fn(sheet,i+1)).join('');
  const link=(type,id,path)=>`<Relationship Id="rId${id}" Type="${office}/${type}" Target="${path}"/>`;
  put('_rels/.rels',`<Relationships xmlns="${rel}">${link('officeDocument',1,'xl/workbook.xml')}<Relationship Id="rId2" Type="${rel}/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  put('docProps/core.xml',`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>${xml(user.name)}</dc:creator><dc:title>Elites SACCO · ${xml(reportTitle(r))}</dc:title></cp:coreProperties>`);
  const override=(path,type)=>`<Override PartName="/xl/${path}.xml" ContentType="${mime}${type}+xml"/>`;
  put('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${override('workbook','sheet.main')}${override('styles','styles')}${each((_,i)=>override('worksheets/sheet'+i,'worksheet'))}</Types>`);
  put('xl/_rels/workbook.xml.rels',`<Relationships xmlns="${rel}">${link('styles',0,'styles.xml')}${each((_,i)=>link('worksheet',i,'worksheets/sheet'+i+'.xml'))}</Relationships>`);
  put('xl/workbook.xml',`<workbook xmlns="${ns}" xmlns:r="${office}"><sheets>${each((sheet,i)=>`<sheet name="${xml(sheet.title)}" sheetId="${i}" r:id="rId${i}"/>`)}</sheets></workbook>`);
  put('xl/styles.xml',`<styleSheet xmlns="${ns}">
    <fonts count="2"><font><sz val="11"/><color rgb="FF163834"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
    <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['FF0C4941','FFEFF5F3'].map(c=>`<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="8">${[[0,0,0],[1,2,0],[0,0,0],[0,3,0],[0,0,3],[0,3,3],[0,0,4],[0,3,4]].map(([f,b,n])=>`<xf numFmtId="${n}" fontId="${f}" fillId="${b}" borderId="0" xfId="0" applyAlignment="1" applyFill="1" applyFont="1" applyNumberFormat="1"><alignment vertical="center" wrapText="1"/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  sheets.forEach(({headers,values},i)=>{
    const col=j=>String.fromCharCode(65+j);
    const widths=headers.map((h,j)=>Math.min(85,Math.max(h.length+5,17,...values.map(row=>String(row[j]??'').length+3))));
    const sheetData=[headers,...values].map((row,k)=>{
      const lines=Math.max(1,...row.map((v,j)=>Math.ceil(String(v??'').length/(widths[j]*.84))));
      const cells=row.map((v,j)=>{
        const numeric=typeof v==='number'&&Number.isFinite(v),pos=col(j)+(k+1);
        if(numeric)return `<c r="${pos}" s="${(Number.isInteger(v)?4:6)+k%2}"><v>${v}</v></c>`;
        return `<c r="${pos}" s="${k?2+k%2:1}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
      }).join('');
      return `<row r="${k+1}" ht="${k?Math.min(400,lines*16+6):30}" customHeight="1">${cells}</row>`;
    }).join('');
    put('xl/worksheets/sheet'+(i+1)+'.xml',`<worksheet xmlns="${ns}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width,j)=>`<col min="${j+1}" max="${j+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${sheetData}</sheetData>${values.length&&i?`<autoFilter ref="A1:${col(headers.length-1)}${values.length+1}"/>`:''}<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddHeader>&amp;LElites SACCO · UGX&amp;R${xml(reportDates(r))}</oddHeader><oddFooter>&amp;LConfidential&amp;R&amp;P / &amp;N</oddFooter></headerFooter></worksheet>`);
  });
  saveFile(`Elites_${r.person?'statement':'report'}_${r.from}_${r.to}.xlsx`,LocalZip.zipSync(folder,{level:5}),mime+'sheet');
}


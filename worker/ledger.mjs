// JSONBin stays authoritative. Commands, never a client-supplied database, change it.
export const OWNER = "Apule Gerald Humble";
export const FINANCE = "Ameny Ronald";
export const isAdmin = n => n === OWNER || n === FINANCE;
export const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function check(condition, message = 'Invalid entry.', status = 422) {
  if (!condition) throw new Problem(status, message);
}
export const allow = condition => check(condition, 'Access denied.', 403);
export const day = (ms = Date.now()) => new Date(ms + 3*3600000).toISOString().slice(0,10);
const date = v => {
  check(typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v), 'Check the transaction date.');
  return v;
};
const month = v => {
  check(typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v), 'Choose a valid month.');
  return v;
};
function amount(v) {
  check((typeof v === 'number' || typeof v === 'string') && /^\d{1,13}(\.\d{1,2})?$/.test(String(v)) &&
    Number(v) > 0, 'Enter a positive amount with at most two decimal places.');
  return Number(v);
}
function str(v, max = 1000, required = false) {
  check(typeof v === 'string' && v.length <= max && (!required || v.trim()), 'Check the text or reason.');
  return v.trim();
}
function image(v, max = 200000) {
  check(typeof v === 'string' && v.length <= max && /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(v),
    'Choose a smaller JPEG, PNG or WebP image.');
  return v;
}
function name(v) {
  // The old HTML uses member names in inline event handlers and as object keys.
  check(typeof v === 'string' && /^[\p{L}][\p{L}\p{M} .’\-]{1,79}$/u.test(v) && v.trim() === v &&
    !(v in Object.prototype) && !['members','settings','photos',...lists].includes(v),
    'Check member name. Use letters, spaces, dots, curly apostrophes or hyphens.');
  return v;
}
const folded=v=>v.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
function uniqueName(d,value,except){
  const display=name(str(value,80,true).replaceAll("'",'’').normalize('NFC').replace(/\s+/gu,' '));
  check(!['SYSTEM','_commit','settings','photos','members',...lists].some(k=>folded(k)===folded(display)) &&
    (!Object.hasOwn(d,display)||display===except) &&
    !d.members.some(m=>m!==except && [m,d.settings.directory?.[m]?.display].some(n=>n&&folded(n)===folded(display))),
    'That name is already in use or reserved.');
  return display;
}
const lists = ['cashIn','expenses','investments','membershipFees','waivers','requests','minutes','editLog'];
const rows = ['cashIn','expenses','investments','membershipFees','contributions','loans'];
function safeTree(v, depth = 0) {
  check(depth <= 14, 'Record nesting too deep.');
  if (typeof v === 'string') check(!v.includes('<'), 'Remove HTML or less-than signs from text.');
  if (v && typeof v === 'object') for (const [k,x] of Object.entries(v)) {
    check(!['__proto__','constructor','prototype','pin','password','master_key'].includes(k.toLowerCase()) && !k.includes('<'),
      'Unsafe field. Use the private import tool to remove legacy PINs.');
    safeTree(x,depth+1);
  }
}
function loanFor(d,m,id) {
  check(/^[1-9]\d*$/.test(String(id)), 'Choose a valid loan.');
  const loan = d[m].loans.filter(l=>l.type==='LOAN')[Number(id)-1];
  check(loan,'Loan missing. Review repayments.');
  return loan;
}
export function validate(d) {
  check(object(d) && Array.isArray(d.members) && d.members.includes(OWNER), 'Check the owner name and roster.');
  check(new Set(d.members.map(m=>name(m).toLowerCase())).size === d.members.length, 'Duplicate member.');
  safeTree(d);
  for (const k of lists) {
    if (!Object.hasOwn(d,k)) d[k] = [];
    check(Array.isArray(d[k]) && d[k].every(object), 'Invalid list: '+k);
  }
  if (!Object.hasOwn(d,'settings')) d.settings = {};
  if (!Object.hasOwn(d,'photos')) d.photos = {};
  check(object(d.photos) && object(d.settings),'Invalid settings or photos.');
  const s = d.settings;
  s.monthlyTarget ??= 150000;
  s.membershipFee ??= 50000;
  s.targetOverrides ??= {};
  s.paymentInfo ??= '';
  amount(s.monthlyTarget); amount(s.membershipFee);
  check(object(s.targetOverrides) && typeof s.paymentInfo === 'string','Invalid settings.');
  for (const [k,v] of Object.entries(s.targetOverrides)) {month(k); amount(v);}
  if (s.closedThrough) month(s.closedThrough);
  for (const v of Object.values(d.photos)) if (v) image(v);
  for (const m of d.members) {
    check(object(d[m]) && Array.isArray(d[m].contributions) && Array.isArray(d[m].loans), 'Missing member ledger.');
    for (const c of d[m].contributions) {check(object(c)); amount(c.amt); month(c.month); date(c.date);}
    for (const l of d[m].loans) {
      check(object(l) && ['LOAN','REPAYMENT'].includes(l.type),'Unknown loan entry.');
      amount(l.amt); date(l.date);
      if (l.type==='REPAYMENT') check(loanFor(d,m,l.loanId).date <= l.date, 'Repayment predates loan.');
      if (l.frozenTotal != null) amount(l.frozenTotal);
    }
  }
  for (const k of rows.slice(0,4)) for (const r of d[k]) {amount(r.amt); date(r.date);}
  for (const f of d.membershipFees) check(d.members.includes(f.member),'Review fee member.');
  for (const w of d.waivers) {month(w.month); name(w.member);}
  for (const m of d.minutes) {date(m.date); check(typeof m.body==='string' && typeof m.title==='string');}
  for(const e of d.editLog) check(typeof e.action==='string' && typeof e.by==='string' && (!e.ref || typeof e.ref==='string'),'Check historical edit log.');
  for (const r of d.requests) {
    check(d.members.includes(r.member) && ['PENDING','APPROVED','REJECTED','CANCELLED'].includes(r.status) &&
      ['S','M','R','L'].includes(r.type),'Review request.');
    amount(r.amt); date(r.submittedAt);
    if (r.date) date(r.date);
    if (r.month) month(r.month);
    if (r.screenshot) image(r.screenshot);
    if (r.type==='R' && r.status==='PENDING') loanFor(d,r.member,r.loanId);
    if (r.type==='S' && r.status==='PENDING') month(r.month);
  }
  return d;
}
const sum = a => a.reduce((n,r)=>n+Number(r.amt),0);
export function totals(d) {
  let grossSavings=0,interestCollected=0,activeLoanPrincipal=0;
  for (const m of d.members) {
    grossSavings += sum(d[m].contributions);
    const loans=d[m].loans;
    loans.filter(l=>l.type==='LOAN').forEach((l,i)=>{
      const repaid=sum(loans.filter(r=>r.type==='REPAYMENT' && String(r.loanId)===String(i+1)));
      interestCollected+=Math.max(0,repaid-Number(l.amt));
      activeLoanPrincipal+=Math.max(0,Number(l.amt)-repaid);
    });
  }
  const cashIn=sum(d.cashIn), expenses=sum(d.expenses), investments=sum(d.investments), membershipFees=sum(d.membershipFees);
  return {grossSavings,interestCollected,activeLoanPrincipal,cashIn,expenses,investments,membershipFees,
    netCash:grossSavings+interestCollected+cashIn+membershipFees-expenses-activeLoanPrincipal-investments};
}
export function view(d, actor) {
  allow(d.members.includes(actor));
  if (isAdmin(actor)) return d;
  const mine = r => r.member === actor;
  const {monthlyTarget,membershipFee,targetOverrides,paymentInfo,closedThrough}=d.settings;
  return {members:[actor], [actor]:{loans:d[actor].loans,contributions:d[actor].contributions,...(d[actor].joinedOn?{joinedOn:d[actor].joinedOn}:{})},
    requests:d.requests.filter(mine),membershipFees:d.membershipFees.filter(mine),waivers:d.waivers.filter(mine),
    editLog:d.editLog.filter(mine),photos:{[actor]:d.photos[actor]||null},minutes:d.minutes,
    settings:{monthlyTarget,membershipFee,targetOverrides,paymentInfo,closedThrough,...(d.settings.directory?{directory:{[actor]:d.settings.directory[actor]||{}}}:{})},
    cashIn:[],expenses:[],investments:[]};
}

function entry(a, kind, d, m) {
  const item={amt:amount(a.amt),date:date(a.date)};
  switch (kind) {
    case 'S': item.month=month(a.month);break;
    case 'M': item.member=m;break;
    case 'L':
      item.type='LOAN'; item.purpose=str(a.purpose||'');
      item.loanType=a.loanType==='DEVELOPMENTAL'?'DEVELOPMENTAL':'REGULAR'; break;
    case 'R':
      check(loanFor(d,m,a.loanId).date<=item.date,'Repayment predates loan.');
      item.type='REPAYMENT';item.loanId=String(a.loanId);break;
    case 'C': item.source=str(a.source||'Donation');break;
    case 'I': case 'E': item.reason=str(a.reason||'');break;
    default: check(false,'Unknown transaction.');
  }
  return item;
}
const categories={S:'contributions',M:'membershipFees',R:'loans',L:'loans',C:'cashIn',E:'expenses',I:'investments'};
const at=(list,i)=>{check(Number.isSafeInteger(i) && i>=0 && i<list.length, 'Entry missing. Refresh first.');return list[i];};
function unlocked(d,row) {
  const limit=d.settings.closedThrough;
  if(limit && row) check((!row.date || row.date.slice(0,7)>limit) && (!row.month || row.month>limit),
    'This accounting period is closed. Contact the chairperson.');
}
function duplicate(list,row,except) {
  const same = r=>r!==except && Number(r.amt)===Number(row.amt) && ['date','month','type','member','source','reason']
    .every(k=>r[k]===row[k]) && String(r.loanId)===String(row.loanId);
  if (row.member) check(!list.some(r=>r!==except && r.member===row.member),'Membership fee already recorded.');
  check(!list.some(same),'Matching transaction already recorded. Review the ledger.');
}
export function apply(d,actor,cmd,minutesEditor=false) {
  const {kind,args:a,id}=cmd;
  check(object(a));
  safeTree(a);
  allow(d.members.includes(actor));
  if (!['request','cancel','photo','profile'].includes(kind)) allow(isAdmin(actor) || (minutesEditor && ['minutes','removeMinutes'].includes(kind)));
  const when=new Date().toISOString(), today=day();
  const changes=[];
  const member=m=>{check(d.members.includes(m),'Unknown member.');return m;};
  function log(action,category,m,before,after) {
    const describe = obj => obj ? JSON.stringify(obj,(k,v)=>k==='screenshot'?'[proof]':v) : null;
    const event={when,by:actor,action,category,member:m||'SYSTEM',before:describe(before),after:describe(after),ref:id};
    changes.push(event);
    d.editLog.push(event);
  }
  function post(t,m,fields,requestRef) {
    const k=categories[t];
    check(typeof t==='string' && Object.hasOwn(categories,t),'Unknown transaction.');
    const target=['S','M','R','L'].includes(t)?member(m):null;
    const list=['loans','contributions'].includes(k)?d[target][k]:d[k];
    const row=entry(fields,t,d,target);
    unlocked(d,row); duplicate(list,row);
    row.ref=id+'-'+(changes.length+1);
    if(requestRef) row.requestRef=requestRef;
    list.push(row);log('POST',k,target,null,row);
  }
  switch(kind) {
    case 'post': post(a.type,a.member,a);break;
    case 'bulk': {
      check(Array.isArray(a.entries) && a.entries.length>0 && a.entries.length<=d.members.length);
      const seen=new Set();
      for(const r of a.entries) {
        check(object(r) && !seen.has(r.member),'Duplicate member in batch.');
        seen.add(r.member);post('S',r.member,{amt:r.amt,date:a.date,month:a.month});
      }
      break;
    }
    case 'request': {
      const t=a.type;
      check(['S','M','R','L'].includes(t));
      const r={member:actor,type:t,amt:t==='M'?amount(d.settings.membershipFee):amount(a.amt),
        note:str(a.note||'',1000,t==='L'),submittedAt:today,status:'PENDING',ref:id};
      if(t!=='L') { r.date=date(a.date);r.screenshot=image(a.screenshot); }
      if(t==='S') r.month=month(a.month);
      if(t==='M') check(!d.membershipFees.some(f=>f.member===actor),'Fee already paid.');
      if(t==='R'){loanFor(d,actor,a.loanId);r.loanId=String(a.loanId);}
      check(!d.requests.some(x=>x.status==='PENDING' && x.member===actor && x.type===t &&
        (t==='M'||(Number(x.amt)===r.amt && x.month===r.month && x.date===r.date && String(x.loanId)===String(r.loanId)))),
        'Request already pending.');
      d.requests.push(r);log('SUBMIT','requests',actor,null,r);break;
    }
    case 'cancel': case 'approve': case 'reject': {
      const r=at(isAdmin(actor)?d.requests:d.requests.filter(x=>x.member===actor),a.idx);
      check(r.status==='PENDING','Request already processed.');
      const previous={...r};
      if(kind==='cancel') {allow(r.member===actor);r.status='CANCELLED';r.cancelledAt=today;}
      if(kind==='reject') {r.status='REJECTED';r.rejectedBy=actor;r.rejectedAt=today;r.rejectReason=str(a.reason||'');}
      if(kind==='approve') {
        r.ref ||= id;
        post(r.type,r.member,{...a,loanId:r.loanId},r.ref);
        r.status='APPROVED';r.approvedBy=actor;r.approvedAt=today;
        r.postedAmount=amount(a.amt);r.postedDate=a.date;
        if(r.type==='S') r.postedMonth=a.month;
        if(Number(r.amt)!==Number(a.amt)||(r.date && r.date!==a.date)||r.month!==r.postedMonth)
          r.adjustedNote='Posted UGX '+r.postedAmount+' on '+r.postedDate+(r.postedMonth?' for '+r.postedMonth:'');
      }
      log(kind.toUpperCase(),'requests',r.member,previous,r);break;
    }
    case 'edit': case 'reverse': case 'status': {
      check(typeof a.cat==='string' && Object.hasOwn(categories,a.cat));
      const k=categories[a.cat];
      const personal=k==='loans'||k==='contributions';
      const list=personal?d[member(a.member)][k]:d[k];
      const old=at(list,a.idx), m=personal?a.member:old.member;
      unlocked(d,old);
      const reason=str(a.explanation,250,true);
      let updated=null;
      if(kind==='reverse') {
        if(old.type==='LOAN') {
          const lid=list.filter(l=>l.type==='LOAN').length;
          check(!list.slice(a.idx+1).some(l=>l.type==='LOAN') &&
            !list.some(r=>r.type==='REPAYMENT' && Number(r.loanId)===lid) &&
            !d.requests.some(r=>r.type==='R' && r.member===m && Number(r.loanId)===lid),
            'Cannot reverse a referenced or earlier loan. Review linked repayments and later loans.');
        }
        list.splice(a.idx,1);
      } else if(kind==='edit') {
        check(k!=='membershipFees');
        updated={...old,amt:amount(a.amt),date:date(a.date)};
        if(k==='contributions') updated.month=month(a.month);
        if(k==='cashIn') updated.source=str(a.desc||'');
        if(['expenses','investments'].includes(k)) updated.reason=str(a.desc||'');
        unlocked(d,updated);duplicate(list,updated,old);
      } else {
        check(old.type==='LOAN');updated={...old};
        switch(a.mode) {
          case 'complete': updated.manualStatus='COMPLETE';updated.manualAt=today;updated.manualBy=actor;break;
          case 'reopen': delete updated.manualStatus;delete updated.manualAt;delete updated.manualBy;break;
          case 'freeze': updated.frozenTotal=amount(a.frozenTotal);updated.frozenAt=today;break;
          case 'unfreeze': delete updated.frozenTotal;delete updated.frozenAt;break;
          default:check(false);
        }
      }
      if(updated) list[a.idx]=updated;
      log((a.mode && kind==='status'?a.mode:kind).toUpperCase()+': '+reason,k,m,old,updated);
      break;
    }
    case 'settings': {
      const s=d.settings;
      check(['monthlyTarget','membershipFee','paymentInfo','closedThrough'].includes(a.field));
      const prev=s[a.field];
      if(a.field==='closedThrough') {
        allow(actor===OWNER);
        check(!a.value || month(a.value)<today.slice(0,7),'Only past months can be closed.');
        s.closedThrough=a.value;
      } else if (a.field==='paymentInfo') s.paymentInfo=str(a.value,2000);
      else {
        check(amount(a.value)>=(a.field==='membershipFee'?1000:80000));
        if(a.field==='monthlyTarget' && s.closedThrough >= '2026-07') {
          for(let i=Date.parse('2026-07-01');new Date(i).toISOString().slice(0,7)<=s.closedThrough;) {
            const ms=new Date(i).toISOString().slice(0,7);
            s.targetOverrides[ms] ??= s.monthlyTarget;
            const next=new Date(i);next.setUTCMonth(next.getUTCMonth()+1);i=next.getTime();
          }
        }
        s[a.field]=amount(a.value);
      }
      log('SET',a.field,null,{value:prev},{value:s[a.field]});break;
    }
    case 'waive': {
      member(a.member);month(a.month);unlocked(d,{month:a.month});
      check(!d.waivers.some(w=>w.member===a.member && w.month===a.month),'Already waived.');
      const w={member:a.member,month:a.month,reason:str(a.reason,500,true),date:today,by:actor};
      d.waivers.push(w);log('WAIVE','penalty',a.member,null,w);break;
    }
    case 'unwaive': {
      const w=at(d.waivers,a.idx);unlocked(d,{month:w.month});
      d.waivers.splice(a.idx,1);log('REINSTATE','penalty',w.member,w,null);break;
    }
    case 'minutes': {
      const v={title:str(a.title,200,true),date:date(a.date),body:str(a.body,40000,true)};
      d.minutes.push(v);log('ADD','minutes',null,null,{title:v.title,date:v.date});break;
    }
    case 'removeMinutes': {
      const v=at(d.minutes,a.idx);d.minutes.splice(a.idx,1);log('REMOVE','minutes',null,{title:v.title,date:v.date},null);break;
    }
    case 'photo': {
      const m=member(a.member);allow(m===actor||isAdmin(actor));
      if(a.photo===null) delete d.photos[m]; else d.photos[m]=image(a.photo,85000);
      log(a.photo?'UPLOAD':'REMOVE','photo',m,null,null);break;
    }
    case 'profile': case 'reviewName': {
      const reviewing=kind==='reviewName';
      if(reviewing)allow(actor===OWNER);
      const m=reviewing?member(a.member):actor;
      const directory=d.settings.directory??={};
      const old=directory[m]||{},current=old.display||m;
      const record={...old};
      if(reviewing){
        if(a.reject===true){
          check(old.pending,'No correction is waiting.');
          delete record.pending;record.declined=true;
        }else{
          record.display=uniqueName(d,a.value,m);
          delete record.pending;delete record.declined;delete record.confirmed;
        }
      }else{
        const proposed=uniqueName(d,a.value,m);
        delete record.declined;
        if(proposed===current){record.confirmed=today;delete record.pending;}
        else {record.pending=proposed;delete record.confirmed;}
      }
      directory[m]=record;
      log(reviewing?(a.reject?'DECLINE':'APPROVE'):(record.pending?'REQUEST':'CONFIRM'),'profile',m,old,record);
      break;
    }
    case 'addMember': {
      allow(actor===OWNER);
      const m=uniqueName(d,a.member);
      check(!Object.hasOwn(d,m) && !d.members.some(x=>x.normalize('NFC').replace(/\s+/gu,' ').toLowerCase()===m.normalize('NFC').replace(/\s+/gu,' ').toLowerCase()),'Member already exists.');
      d.members.push(m);d[m]={contributions:[],loans:[],joinedOn:today};
      if(a.photo) d.photos[m]=image(a.photo,85000);
      log('ADD','member',m,null,{name:m});break;
    }
    default:check(false,'Unsupported change.');
  }
  d.editLog=d.editLog.slice(-500);
  validate(d);
  return changes;
}

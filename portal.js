'use strict';
// Credentials stay in memory. One sealed, unconfirmed command per member per tab.
// Never render a draft as a posted transaction or replay it against a new revision.
const byId=id=>document.getElementById(id);
const field=id=>byId(id)?.value||'';
const money=n=>'UGX '+Number(n).toLocaleString('en-UG');
const localDay=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
// Represent a ledger day at local noon so date-only values never shift to the previous day.
const calendarDate=(date=localDay())=>new Date(date+'T12:00:00');
function shiftMonth(date,count){
  const moved=new Date(date.getFullYear(),date.getMonth()+count,1,12);
  const end=new Date(moved.getFullYear(),moved.getMonth()+1,0,12);
  moved.setDate(Math.min(date.getDate(),end.getDate()));
  return moved;
}
const localTime=t=>t?new Date(t).toLocaleString('en-UG',{timeZone:'Africa/Kampala',dateStyle:'medium',timeStyle:'short'}):'None recorded';
const apiURL=/^https:\/\/[A-Za-z0-9.-]+$/.test(WORKER_ORIGIN)?WORKER_ORIGIN+'/v1':
  (['localhost','127.0.0.1'].includes(location.hostname)?location.origin+'/v1':'');
const codec=new TextEncoder();
let session=null, snapshot=null, draft=null, busy=false, retryTimer, lastActivity=Date.now();
let statusNote='',canRetry=false,attempt=0;

async function api(payload,token=session?.token,keepalive=false) {
  if(!apiURL || (!token&&payload.kind!=='login')) throw Error('The secure service has not been configured.');
  const response=await fetch(apiURL,{method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
    redirect:'error',keepalive,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(36000)});
  const result=await response.json();
  if(response.status===401&&session?.token===token&&!['changePassword','logout'].includes(payload.kind)){
    logout(true);byId('loginError').textContent='Session ended. Sign in again on this tab to check any unconfirmed entry.';
  }
  if(!response.ok) throw Object.assign(Error(result.error||'Service error.'),{status:response.status});
  return result;
}
function attr(s){return escapeHTML(String(s??'')).replaceAll('"','&quot;').replaceAll("'",'&#39;');}
function adopt(r) {
  if(!r?.data?.members?.includes(r.actor)||!r.data[r.actor]||!r.revision||!r.totals||
      (user && user.account!==r.actor)) throw Error('Unexpected ledger response.');
  // Original roster keys stay stable for passwords, drafts, backups and permissions.
  const names=r.data.settings.directory||{};
  const display=m=>names[m]?.display||m;
  snapshot=r;user={name:display(r.actor),account:r.actor};data=structuredClone(r.data);
  if(user.name!==r.actor && savedNames().includes(r.actor)){
    rememberName(r.actor,false);rememberName(user.name,true);
  }
  data.members=r.data.members.map(display);
  for(const m of r.data.members){
    if(display(m)===m)continue;
    data[display(m)]=data[m];delete data[m];
    if(Object.hasOwn(data.photos,m)){data.photos[display(m)]=data.photos[m];delete data.photos[m];}
  }
  for(const rows of [data.requests,data.membershipFees,data.waivers,data.editLog])
    for(const row of rows)for(const k of ['member','by','approvedBy','rejectedBy'])if(row[k])row[k]=display(row[k]);
  for(const k of ['chair','finance'])if(r[k])r[k]=display(r[k]);
  for(const k of ['active','minutesEditors'])if(r[k])r[k]=r[k].map(display);
  if(r.accessModes)r.accessModes=Object.fromEntries(Object.entries(r.accessModes).map(([m,v])=>[display(m),v]));
  if(!data.members.includes(lastSelectedMember)) lastSelectedMember=null;
  editModalData=approveModal=viewingScreenshot=_rqShot=_nmp=null;
}
function setBusy(value) {
  busy=value;
  byId('root').inert=value;
  byId('root').setAttribute('aria-busy',String(value));
  if(value) showToast('Please wait…','info');
  else if(byId('toast')?.textContent==='Please wait…') byId('toast').remove();
}
async function draftSlot(keyMaterial){
    const slot=await crypto.subtle.digest('SHA-256',codec.encode('slot-v1:'+apiURL+':'+keyMaterial));
    return 'elites:'+location.pathname+':'+Array.from(new Uint8Array(slot).slice(0,12)).join('.');
}
async function enterPortal(auth) {
    const token=auth.token,keyMaterial=auth.draftKey||token;
    const r=await api({kind:'read'},token);
    const raw=await crypto.subtle.digest('SHA-256',codec.encode('draft-v1:'+keyMaterial));
    const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
    const id=await draftSlot(keyMaterial);
    session={token,key,id,password:!!auth.draftKey};adopt(r);
    activeTab='dashboard';lastActivity=Date.now();
    let stored;
    try{stored=sessionStorage.getItem(id);}catch{}
    if(stored)try {
      const box=JSON.parse(stored);
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(box.iv)},key,new Uint8Array(box.body));
      draft=JSON.parse(new TextDecoder().decode(plain));
      canRetry=true;statusNote='Recovered an unconfirmed change. Verify it before retrying.';
    }catch{statusNote='An unreadable draft remains in this tab. Verify the ledger before posting.';draft={args:{},kind:'unreadable',id:'unknown'};canRetry=false;}
    resetReport();render();
}
function logout(force=false) {
  if(busy&&!force)return;
  if(session?.password)api({kind:'logout'},session.token,true).catch(()=>{});
  resetReport();loginMode='password';setupToken=null;
  document.querySelectorAll('dialog').forEach(d=>d.remove());
  clearTimeout(retryTimer);
  session=user=snapshot=draft=lastSelectedMember=approveModal=editModalData=viewingScreenshot=_rqShot=_nmp=null;
  data={};statusNote=auditSearch='';attempt=0;canRetry=false;expandedMinutes={};requestType='S';activeTab='dashboard';
  byId('printArea').replaceChildren();byId('appContainer').style.display='block';
  byId('toast')?.remove();byId('codeDialog')?.remove();render();
}
for(const evt of ['pointerdown','keydown','touchstart']) window.addEventListener(evt,()=>lastActivity=Date.now(),{passive:true});
setInterval(()=>{if(user && !busy && Date.now()-lastActivity>15*60000)logout();},15000);
// Keep an active form alive without using the JSONBin request quota.
setInterval(()=>{
  if(user&&session?.password&&!busy&&navigator.onLine&&Date.now()-lastActivity<4*60000&&document.visibilityState==='visible')
    api({kind:'keepAlive'}).catch(()=>{});
},4*60000);
window.addEventListener('pagehide',()=>{if(!busy)logout(true);});
window.addEventListener('pageshow',e=>{if(e.persisted)logout(true);});
window.addEventListener('beforeunload',e=>{if(draft || busy){e.preventDefault();e.returnValue='';}});
async function seal(change) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const result=await crypto.subtle.encrypt({name:'AES-GCM',iv},session.key,codec.encode(JSON.stringify(change)));
  sessionStorage.setItem(session.id,JSON.stringify({iv:[...iv],body:[...new Uint8Array(result)]}));
}
function forget() {
  clearTimeout(retryTimer);
  try{sessionStorage.removeItem(session.id);}catch{}
  draft=null;statusNote='';attempt=0;canRetry=false;
}
function accountKey(m){
  const i=data.members.indexOf(m);
  return i<0?m:snapshot.data.members[i];
}
function send(kind,args) {
  if(!user||busy)return;
  if(draft || snapshot.readOnly || snapshot.paused) return showToast('Review the sync status first.','warn');
  args=structuredClone(args);
  if(args.member && kind!=='addMember')args.member=accountKey(args.member);
  if(kind==='bulk')for(const entry of args.entries)entry.member=accountKey(entry.member);
  draft={kind,args,id:crypto.randomUUID(),revision:snapshot.revision};
  return retry(true);
}
async function retry(first=false) {
  if(busy||!draft||!session||(!first&&!canRetry))return;
  clearTimeout(retryTimer);setBusy(true);
  let ok=false;
  try {
    if(first) {
      try{await seal(draft);}
      catch{forget();showToast('Private draft storage unavailable. Nothing sent.','danger');return;}
    }
    const r=await api(draft);
    if(r.receipt!==draft.id) throw Error('Unverified receipt');
    const ref=draft.id;
    adopt(r);forget();ok=true;
    render();showToast('Confirmed · '+ref.slice(0,8));
  } catch(err) {
    if(!session)return;
    if(ok){showToast('Saved. Reload to display the update.','warn');return;}
    if([400,403,413,422].includes(err.status)) {
      forget();showToast(err.message,'danger');return;
    }
    statusNote=err.status?err.message:'Save unconfirmed. Keep this tab open. Reconnect to verify.';
    canRetry=err.status!==409;
    editModalData=approveModal=viewingScreenshot=null;
    render();
    if(!err.status && navigator.onLine && attempt<2) retryTimer=setTimeout(()=>retry(),5000*++attempt);
  } finally {setBusy(false);}
}
function discard() {
  if(!draft || busy || !confirm('Clear the local draft? This cannot undo a server write. Refresh and check the ledger before re-entering.'))return;
  forget();render();refresh();
}
async function task(fn) {
  if(!session||busy)return;
  setBusy(true);
  try {await fn();}
  catch(e){if(session)showToast(e.status?e.message:'Connection interrupted. Verify before repeating.','danger');}
  finally{setBusy(false);}
}
function refresh() {
  return task(async()=>{adopt(await api({kind:'read'}));render();showToast('Records refreshed.','info');});
}
function network() {
  if(byId('sync'))byId('sync').innerHTML=syncContent();
}
window.addEventListener('offline',network);
window.addEventListener('online',()=>{network();if(draft&&canRetry)retry();});
function syncContent() {
  if(!snapshot)return '';
  const flag=snapshot.paused?'Writes paused':snapshot.readOnly?'Read only':draft?'Unconfirmed':!navigator.onLine?'Offline':'Verified';
  const info=draft?JSON.stringify(draft.args,(k,v)=>['photo','screenshot'].includes(k)?'[image]':v,2):'';
  return `<div class="sync-line"><strong style="color:${flag==='Verified'?'var(--green)':'#9b4800'}">${flag}</strong>
    <span>${localTime(snapshot.time)} EAT</span><button class="ghost sm" onclick="refresh()">Refresh</button></div>
    ${draft?`<div class="sync-hold" role="alert">${escapeHTML(statusNote)}
    <details><summary>${attr(draft.kind)} · ${attr(draft.id.slice(0,8))} · Review draft</summary>
    <pre>${escapeHTML(info)}</pre></details>
    ${canRetry?'<button class="gold sm" onclick="retry()">Verify / retry</button>':''}
    <button class="ghost sm" onclick="discard()">Clear local draft</button>
    <p>Only confirmed records are shown below. Keep this tab open until resolved.</p></div>`:''}
    ${snapshot.paused?'<div class="sync-hold">A storage update is unverified. The chairperson can review it in Settings.</div>':''}`;
}
function saveFile(name,content,type='application/json') {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function downloadBackup(){
  if(snapshot.owner) saveFile('elites-'+snapshot.revision.slice(0,12)+'.json',JSON.stringify(snapshot.data,null,2));
}
function exportJournal(){
  return task(async()=>{
    const events={journal:[],accessLog:[]};
    for(const kind of Object.keys(events)) {
      let cursor;
      do {
        const res=await api({kind,cursor});
        events[kind].push(...res.events);cursor=res.events.length===100?events[kind].at(-1).id:null;
      }while(cursor);
    }
    saveFile('elites-journal-'+localDay()+'.json',JSON.stringify(events,null,2));
  });
}
function codeFor(member,revoke=false) {
  const minutesEditor=snapshot.accessModes[member]==='Password'?snapshot.minutesEditors.includes(member):!revoke && member!==snapshot.finance && confirm('Should '+member+' also manage meeting minutes? OK grants minutes access. Cancel gives standard member access.');
  if(!confirm((revoke?'Disable access for ':'Verify the member privately first. This ends existing sign-ins and issues a single-use 48-hour code for ')+member+'? Financial history will stay intact.'))return;
  return task(async()=>{
    const result=await api({kind:revoke?'revoke':'issue',member:accountKey(member),minutesEditor});
    snapshot.minutesEditors=result.minutesEditors.map(m=>snapshot.data.settings.directory?.[m]?.display||m);
    snapshot.accessModes[member]=revoke?'Disabled':'Invited';
    snapshot.active=snapshot.active.filter(m=>m!==member);
    if(!revoke)snapshot.active.push(member);
    render();
    if(revoke) return showToast('Access disabled.');
    const dialog=document.createElement('dialog');dialog.id='codeDialog';
    dialog.innerHTML='<h3>Single-use setup code</h3><p></p><input readonly aria-label="New access code"><button class="gold">Copy</button> <button class="ghost">Close</button>';
    dialog.querySelector('p').textContent=member+' · Expires '+localTime(result.until)+' EAT. Share privately with this member only.';
    dialog.querySelector('input').value=result.code;
    dialog.querySelector('button').onclick=async()=>{
      dialog.querySelector('input').select();
      try{await navigator.clipboard.writeText(result.code);showToast('Copied.');}
      catch{showToast('Select the code and copy it manually.','info');}
    };
    dialog.lastElementChild.onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
  });
}
function recon() {
  const v=field('counted');
  byId('delta').textContent=v===''?'':"Difference from ledger: "+money(Number(v)-snapshot.totals.netCash);
}
function healthPanel() {
  const h=snapshot.health;
  const cloud=h.backend==='sqlite';
  const usage=cloud?(100*h.bytes/h.limit).toFixed(2):Math.ceil(100*h.bytes/h.limit);
  return `<div class="card-title">Storage &amp; reconciliation</div>
    <div class="health">
    <div><label>${cloud?'Cloudflare · Ledger safety limit':'Ledger size'} · ${usage}%</label>${h.bytes.toLocaleString()} / ${h.limit.toLocaleString()} bytes</div>
    <div><label>${cloud?'Remaining within app limit':'Space remaining'}</label>${Math.max(0,h.limit-h.bytes).toLocaleString()} bytes${h.compressed?' · Compressed':''}</div>
    ${cloud?`<div><label>Cloudflare database · including backups</label>${Number.isFinite(h.databaseBytes)?h.databaseBytes.toLocaleString()+' bytes':'Usage unavailable'} · 1 GB free-plan limit</div>`:''}
    <div><label>Last backup · EAT</label>${localTime(h.lastBackup)}</div>
    <div><label>Last daily copy · EAT</label>${localTime(h.daily)}${h.job?.ok===false?' · Last job failed':''}</div>
    <div><label>Ledger cash</label>${money(snapshot.totals.netCash)}</div></div>
    ${usage>=80?`<p class="sync-hold">Storage is running low. Keep a private backup and plan for more space. ${cloud?'Review the ledger size before adding more files.':'The last 8,000 bytes are reserved for entries.'}</p>`:''}
    <label>Cash counted across accounts (UGX, comparison only)</label><input type="number" id="counted" oninput="recon()"><p id="delta"></p>
    <p>Closed through ${data.settings.closedThrough||'no month'}</p>
    ${snapshot.owner?ownerPanel():''}`;
}
function ownerPanel(){
  return `<div class="divider"></div><label>Lock entries through a past month</label>
    <input id="closeMonth" type="month" value="${data.settings.closedThrough||''}">
    <button class="ghost" onclick="closePeriod()">Update lock</button>
    <p>Clear the month and update to reopen. Changes are logged.</p>
    <div class="divider"></div><div class="card-title">Private recovery copies</div>
    <button class="gold" onclick="makeCopy()">Back up online</button>
    <button class="ghost" onclick="downloadBackup()">Download current JSON</button>
    <button class="ghost" onclick="exportJournal()">Export journal</button>
    <button class="ghost" onclick="exportWorkbook()">Excel workbook (XML)</button>
    <p>Keep downloads private. A restore replaces the ledger and creates a recovery copy first.</p>
    ${snapshot.snapshots.length?`<select id="copies" aria-label="Backups" onchange="previewCopy()">${snapshot.snapshots.map((s,i)=>`<option value="${i}">${s.key.startsWith('daily:')?'Daily':'Copy'} · ${localTime(s.time)} · ${s.rev.slice(0,8)}</option>`).join('')}</select>
    <div id="preview">${copySummary(snapshot.snapshots[0])}</div>
    <button class="ghost" onclick="getCopy()">Download selected</button>
    <button class="del" onclick="restoreCopy()">Restore selected</button>`:'<p>No copies yet.</p>'}
    ${snapshot.pending?`<div class="sync-hold"><b>Unverified update · ${localTime(snapshot.pending.when)}</b>
      <pre>${escapeHTML(JSON.stringify(snapshot.pending,null,2))}</pre>
      Compare the private bin and its versions before releasing a failed update.
      <button class="ghost" onclick="releaseWrite()">Review and release</button></div>`:''}`;
}
function closePeriod(){
  if(confirm('Apply this accounting lock? A blank month reopens all periods.'))
    send('settings',{field:'closedThrough',value:field('closeMonth')});
}
function copySummary(s) {
  const labels={netCash:'Cash',grossSavings:'Savings',activeLoanPrincipal:'Loan principal out',expenses:'Expenses',investments:'Investments',interestCollected:'Collected interest',cashIn:'Cash in',membershipFees:'Fees'};
  return `<table class="ledger-grid"><thead><tr><th class="col-text" scope="col">UGX</th><th class="col-num" scope="col">Current</th><th class="col-num" scope="col">Selected</th></tr></thead><tbody>${Object.keys(labels).map(k=>`<tr><td class="col-text">${labels[k]}</td><td class="col-num">${snapshot.totals[k].toLocaleString()}</td><td class="col-num">${s.totals[k].toLocaleString()}</td></tr>`).join('')}</tbody></table>`;
}
function selected(){const {key,rev}=snapshot.snapshots[Number(field('copies'))];return {key,rev};}
function previewCopy(){
  byId('preview').innerHTML=copySummary(snapshot.snapshots[Number(field('copies'))]);
  watchTables();
}
function makeCopy(){return task(async()=>{adopt(await api({kind:'snapshot'}));render();showToast('Recovery copy created.');});}
function getCopy(){return task(async()=>{const s=selected();const r=await api({kind:'download',...s});saveFile('copy-'+s.rev.slice(0,12)+'.json',JSON.stringify(r.data,null,2));});}
function restoreCopy(){
  const s=selected();
  if(prompt('This replaces current records. Compare totals and download the copy first. Type RESTORE to proceed.')==='RESTORE') send('restore',s);
}
function releaseWrite(){
  if(prompt('Only after confirming the update was NOT recorded in JSONBin, type RELEASE to abandon the reference.')==='RELEASE')
    task(async()=>{adopt(await api({kind:'unlock',id:snapshot.pending.id,revision:snapshot.revision}));render();});
}

// Excel 2003 XML, explicit cell types. No macros or formulas from ledger text.
function exportWorkbook(){
  if(!snapshot.owner)return;
  const payments=[['Member','Type','Date','Period or loan','UGX','Reference','Description']];
  const accounts=[['Member','Total savings','Outstanding loans','Savings arrears and fines','Fee on file']];
  for(const m of data.members) {
    const records=data[m];
    accounts.push([m,records.contributions.reduce((n,r)=>n+Number(r.amt),0),getMemberLoanDebt(m),calcArrearsAndFines(m),hasMembershipFeePaid(m)?'Yes':'No']);
    records.contributions.forEach(r=>payments.push([m,'Savings',r.date,r.month,Number(r.amt),r.ref,'']));
    let number=0;
    records.loans.forEach(r=>payments.push([m,r.type,r.date,'#'+(r.type==='LOAN'?++number:r.loanId),Number(r.amt),r.ref,r.purpose]));
  }
  for(const kind of ['cashIn','expenses','investments','membershipFees'])
    data[kind].forEach(r=>payments.push([r.member||'SACCO',kind,r.date,'',Number(r.amt),r.ref,r.reason||r.source]));
  const summary=[['As of (EAT)',localTime(snapshot.time)],['Revision',snapshot.revision],...Object.entries(snapshot.totals)];
  const xml=v=>attr(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
  const sheet=(name,rows)=>`<Worksheet ss:Name="${name}"><Table>${rows[0].map(()=>'<Column ss:Width="135"/>').join('')}${rows.map(row=>`<Row>${row.map(v=>`<Cell><Data ss:Type="${typeof v==='number'?'Number':'String'}">${xml(v??'')}</Data></Cell>`).join('')}</Row>`).join('')}</Table></Worksheet>`;
  saveFile('elites-'+localDay()+'.xml',`<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${sheet('Summary',summary)}${sheet('Members',accounts)}${sheet('Transactions',payments)}</Workbook>`,'application/xml');
}

// The server enforces the final size using the exact serialized ledger.
async function fitImage(source,proof,done){
  const owner=session,file=source.files[0];
  if(!owner||!file)return;
  const current=()=>owner===session && source.isConnected && source.files[0]===file;
  const limit=Math.min(proof?24000:9000,snapshot.imageBudget||0);
  const warn=msg=>{if(current())showToast(msg,'warn');};
  if(limit<1500)return warn('Space is reserved for ledger entries. Contact the chairperson before uploading.');
  if(!/^image\/(png|jpeg|webp)$/i.test(file.type)||file.size>3*1024*1024)
    return warn('Choose a JPEG, WebP or PNG up to 3 MB.');
  let img;
  try{
    img=await createImageBitmap(file);
    if(!current())return;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    for(const max of (proof?[1000,850,720,600]:[220,180,140,100])){
      const scale=Math.min(1,max/Math.max(img.width,img.height));
      canvas.width=Math.max(1,Math.round(img.width*scale));
      canvas.height=Math.max(1,Math.round(img.height*scale));
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for(const q of [0.86,0.72,0.58,0.45]){
        const value=canvas.toDataURL('image/webp',q);
        const jpg=value.startsWith('data:image/webp;')?value:canvas.toDataURL('image/jpeg',q);
        if(jpg.length<=limit && jpg.startsWith('data:image/')){
          if(current())done(jpg);
          return;
        }
      }
    }
    warn('This image will not fit. Crop to the required details and try again.');
  }catch{warn('Could not prepare this image. Choose another file.');}
  finally{img?.close();}
}

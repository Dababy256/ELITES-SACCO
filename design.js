'use strict';
function emblem(s=38){
  return `<svg width="${s}" height="${s}" class="emblem" viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M24 2 44 13.5v21L24 46 4 34.5v-21Z" stroke="currentColor" stroke-width="2.3"/><path d="m12 17 13-7 11 6-13 7zm0 4 11 6 13-7v5l-13 7-11-6zm0 9 11 6 13-7v4L23 40l-11-6z" fill="currentColor"/></svg>`;
}
function landscape(){
  const tree=(x,y,h)=>`<g transform="translate(${x} ${y}) scale(${h/120})" fill="#092e2b"><path d="M-8 0Q-3-53-20-71l-36-21 10 1 33 17 14 22 20-21 34-13-28 17Q-5-50 7 0Z"/><path d="M-100-88Q-98-99-84-97q7-15 28-11 8-10 29-6 12-11 39-1l27 3 13 8q42-1 47 17l-16 4H60L46-78l-27-4H6l-21 8-30-5-23 1Z"/></g>`;
  return `<svg aria-hidden="true" class="landscape" viewBox="0 0 700 900" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#062e2d"/><stop offset=".28" stop-color="#134d49"/><stop offset=".48" stop-color="#5e8b77"/><stop offset=".63" stop-color="#e8b862"/><stop offset=".68" stop-color="#ffdd8e"/><stop offset=".701" stop-color="#9db588"/><stop offset="1" stop-color="#0d5046"/></linearGradient>
      <linearGradient id="water" x2="0" y2="1"><stop stop-color="#ebcf87"/><stop offset=".45" stop-color="#75a18d"/><stop offset="1" stop-color="#28594e"/></linearGradient>
      <radialGradient id="aura"><stop stop-color="#ffcb67" stop-opacity=".75"/><stop offset="1" stop-color="#ffcf84" stop-opacity="0"/></radialGradient>
      <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".74" numOctaves="3" stitchTiles="stitch"/></filter>
    </defs>
    <path fill="url(#sky)" d="M0 0H700V900H0Z"/>
    <circle cx="476" cy="541" r="260" fill="url(#aura)"/>
    ${[103,131,161,198,239,284].map(r=>`<circle cx="476" cy="541" r="${r}" stroke="#fff2ba" stroke-opacity=".14" fill="none"/>`).join('')}
    <circle cx="476" cy="541" r="76" fill="#ffdf89"/>
    <path d="M0 494Q91 480 226 545T435 562L563 534Q625 506 700 518V650H0Z" fill="#819776"/>
    <path d="M0 492Q69 494 191 568T408 610Q462 602 538 577T700 552V657H0Z" fill="#517f6b"/>
    <path d="M0 515Q118 533 186 581T376 628L0 642ZM700 530Q625 570 606 593T461 632L700 649Z" fill="#296556"/>
    <path d="M0 630H700V900H0Z" fill="url(#water)"/>
    ${Array.from({length:62},(_,i)=>`<path stroke="#ffe497" stroke-width="${(i%3)+.7}" opacity="${.78-i/95}" d="M${464+Math.sin(13*i)*(i+18)} ${632+i*2.7}h${3+(i*7)%51}"/>`).join('')}
    <path d="M0 570Q110 576 133 606T330 651L150 654L0 674ZM700 590Q654 607 648 627L548 649L700 652Z" fill="#154f45"/>
    <g fill="none" stroke="#143e36" stroke-width="3.3" stroke-linecap="round">${[[405,414,1.1],[444,394,.71],[462,429,.52],[370,395,.53]].map(([x,y,k])=>`<path transform="translate(${x} ${y}) scale(${k})" d="M-17-3Q-6-3 0 4Q4-4 17-8"/>`).join('')}</g>
    <path d="M0 649Q162 645 287 717Q377 758 503 789L700 764V900H0Z" fill="#1c594b"/>
    <path d="M700 663Q626 690 587 722T396 804L700 823Z" fill="#0f473d"/>
    <g fill="#183c34"><path d="M378 701q45 10 82-1l-17 11h-46zM418 705l4-16 8-4 6 21z"/><circle cx="427" cy="682" r="4"/><path d="m419 690 22 28" stroke="#183c34" stroke-width="2.7"/></g>
    ${tree(114,734,169)}${tree(20,712,104)}${tree(651,782,119)}
    <path d="M0 691 Q120 698 245 756T498 788Q623 735 700 743V900H0Z" fill="#0a332f"/>
    <path d="M0 778Q113 742 292 798T700 787V900H0Z" fill="#062b28"/>
    <path d="M0 0H700V900H0Z" filter="url(#grain)" opacity=".105" style="mix-blend-mode:soft-light"/>
  </svg>`;
}
function avatar(name,size=38){
  const parts=name.split(' '),initials=parts[0][0]+(parts.length>1?parts.at(-1)[0]:'');
  const ph=getPhoto(name);
  return `<span class="portrait tint-${data.members.indexOf(name)%5}" style="width:${size}px;height:${size}px">${ph?`<img alt="" src="${attr(ph)}">`:attr(initials.toUpperCase())}</span>`;
}
const plainMoney=v=>Number(v).toLocaleString('en-UG',{maximumFractionDigits:2});
const displayDate=(d,long=false)=>calendarDate(d).toLocaleDateString('en-GB',{day:'numeric',month:long?'long':'short',year:'numeric'});
const monthName=(m,year=true)=>calendarDate(m+'-01').toLocaleDateString('en-GB',{month:'short',...(year?{year:'numeric'}:{})});
function stat(label,value,glyph,desc,featured=false){
  return `<div class="metric ${featured?'lead':''}"><div class="metric-top"><span>${label}</span>${icon(glyph,19)}</div>
    <strong><small>UGX</small> ${plainMoney(value)}</strong><div>${desc}</div></div>`;
}
function miniTrend(months,a='S',b='R',tagA='Savings',tagB='Repayments'){
  const max=Math.max(...months.flatMap(x=>[x[a],x[b]]),1);
  const base=10**Math.floor(Math.log10(max));
  const top=Math.ceil(max/base*2)/2*base;
  const w=600,h=184,step=(w-75)/months.length,bw=Math.min(23,step*.29);
  const bar=(x,value,color,tag,m)=>`<rect x="${x}" y="${194-value/top*h}" width="${bw}" height="${value/top*h}" rx="3" fill="${color}"><title>${monthName(m)} · ${tag} · ${money(value)}</title></rect>`;
  return `<div class="plot"><svg class="trend" role="img" aria-label="${tagA} and ${tagB}, monthly values in shillings" viewBox="0 0 600 228">
  ${[4,3,2,1,0].map(i=>`<path stroke="#e2e9e6" stroke-dasharray="${i?'3 3':'0'}" d="M55 ${194-i*h/4}H594"/><text x="46" y="${199-i*h/4}" text-anchor="end">${fmtShort(top*i/4)}</text>`).join('')}
  ${months.map((r,i)=>{const x=60+(i+.5)*step;return bar(x-bw-2,r[a],'#167569',tagA,r.month)+bar(x+2,r[b],'#e7af4b',tagB,r.month)+`<text x="${x}" y="219" text-anchor="middle">${monthName(r.month,false)}</text>`;}).join('')}
  </svg></div><div class="plot-key"><span>${tagA}</span><span>${tagB}</span></div>`;
}
let dashSpan=6;
function dashboard(){
  const admin=snapshot.admin,today=localDay(),month=today.slice(0,7),me=user.name;
  const windowStart=ReportData.monthShift(month,1-dashSpan)+'-01';
  const r=ReportData.build(data,windowStart<ReportData.first?ReportData.first:windowStart,today,today,admin?'':me);
  const mine=r.members.find(x=>x.name===me),s=r.summary;
  const pending=data.requests.filter(x=>x.status==='PENDING').length;
  const people=r.members.filter(m=>m.join<=month);
  const goals=people.map(x=>({name:x.name,amount:ReportData.cash(ReportData.entries(data,x.name).filter(c=>c.kind==='S'&&c.month===month&&c.date<=today)).S}));
  const goal=getMonthlyTarget(month);
  const total=goals.length*goal,covered=goals.reduce((a,m)=>a+Math.min(m.amount,goal),0);
  const pct=total?Math.round(100*covered/total):0;
  const items=r.rows.slice(-6).reverse();
  return `<div class="metrics">
    ${admin?stat('Cash position',r.close.net,'Wallet','From recorded transactions',true)+stat('Total savings',r.close.S,'PiggyBank',snapshot.members+' members')+
      stat('Loan balances',s.balance,'HandCoins',r.loans.filter(l=>l.remaining>0).length+' open loans · incl. interest')+
      stat('Interest received',r.lifetimeInterest,'TrendingUp','All time · realised'):
      stat('My savings',mine.endSavings,'PiggyBank','All contributions',true)+stat('My loans',mine.balance,'HandCoins','Estimated amount due')+
      stat('Savings shortfall',mine.arrears,'CalendarDays','Through today, before fines')+
      stat('Estimated fines',mine.penalty,'Hourglass','After waivers')}
  </div>
  <div class="dashboard-grid">
  <section class="surface"><div class="surface-head"><h2>${admin?'Cash activity':'My payments'}</h2>
    <select aria-label="Chart period" onchange="dashSpan=Number(this.value);render()">${[3,6,12].map(n=>`<option value="${n}" ${n===dashSpan?'selected':''}>Last ${n} months</option>`).join('')}</select></div>
    ${admin?miniTrend(r.months,'inflow','outflow','Money in','Money out'):miniTrend(r.months)}
  </section>
  <section class="surface goal-card"><div class="surface-head"><h2>Monthly savings</h2><span class="muted">${monthName(month)}</span></div>
    <div class="goal-overview"><div class="progress-ring" style="--amount:${pct}%"><b>${pct}%</b></div>
      <div><b>${money(covered)}</b><small>of ${money(total)} target</small></div></div>
    <div class="goal-list">${goals.map(m=>`<div class="person-line">${avatar(m.name,29)}<span>${attr(m.name)}</span><b>${plainMoney(m.amount)}</b>
      ${m.amount>=goal?icon('CircleCheck',16):icon('Hourglass',16)}</div>`).join('')}</div>
    ${admin?'':`<p class="member-note">${covered>=total?'Your monthly target is complete.':money(total-covered)+' left to reach this month’s target.'}</p>
    <button class="secondary wide" onclick="switchTab('requests')">Submit payment proof ${icon('ArrowRight',16)}</button>`}
  </section>
  <section class="surface"><div class="surface-head"><h2>Recent transactions</h2><button class="textlink" onclick="switchTab('${admin?'audit':'ledger'}')">View all ${icon('ArrowRight',15)}</button></div>
    ${items.length?items.map(x=>`<div class="movement">
        <span class="flow-glyph ${x.net<0?'out':''}">${icon(x.net<0?'ArrowUpRight':'ArrowDownLeft')}</span>
        <div><b>${attr(x.who||x.label)}</b><small>${x.who?x.label+' · ':''}${displayDate(x.date)}</small></div>
        <strong>${x.net<0?'−':'+'} ${plainMoney(x.amount)}</strong></div>`).join(''):'<p class="muted">No entries in the selected months.</p>'}
  </section>
  <section class="surface shortcut"><div class="surface-head"><h2>Quick actions</h2></div>
    ${(admin?[['approvals','ListChecks','Review requests',pending+' awaiting a decision'],['monthly','FileChartColumn','Reports','Annual or custom dates'],['members','UsersRound','Manage members','Access, fees and profiles'],['settings','ShieldCheck','Storage & backups','Check the latest copy']]:
    [['requests','ReceiptText','Pay or request',pending+' pending'],['ledger','Wallet','My records','View your loan details'],['monthly','FileText','My statement','Print or download'],['minutes','BookOpen','Meeting minutes','View the latest decisions']])
    .map(([key,glyph,label,hint])=>`<button onclick="switchTab('${key}')">${icon(glyph,21)}<span>${label}<small>${hint}</small></span>${icon('ChevronRight',16)}</button>`).join('')}
  </section></div>`;
}
const pages={
 dashboard:['LayoutDashboard','Dashboard'],ledger:['Wallet','My records'],requests:['ReceiptText','Pay & requests'],monthly:['FileChartColumn','Reports'],
 activity:['Landmark','SACCO overview'],minutes:['BookOpen','Minutes'],approvals:['ListChecks','Approvals'],admin:['SquarePen','Post entries'],
 members:['UsersRound','Members'],audit:['History','Records & audit'],settings:['Settings','Settings']
};
function render(){
  const root=byId('root');
  if(!user){root.innerHTML=renderLogin();return;}
  const admin=snapshot.admin,who=(admin&&lastSelectedMember)||user.name;
  const role=snapshot.owner?'Chairperson':admin?'Finance':snapshot.minutesEditor?'Secretary':'Member';
  const canReview=admin||snapshot.minutesEditor;
  const pending=data.requests.filter(r=>r.status==='PENDING');
  const badges={members:snapshot.owner?Object.values(data.settings.directory||{}).filter(r=>r.pending).length:0,approvals:pending.length,requests:pending.filter(r=>r.member===user.name).length};
  if(activeTab==='bulk'&&admin){activeTab='admin';postMode='bulk';}
  const tabs={dashboard,ledger:()=>renderLedger(admin,who),requests:()=>renderRequests(admin),activity:renderActivity,
    minutes:()=>renderMinutes(canReview),settings:renderSettings,monthly:reportCentre,
    ...(admin?{approvals:renderApprovals,admin:()=>renderPostEntries(who),members:renderMemberMgmt,audit:renderAudit}:{})};
  if(!Object.hasOwn(tabs,activeTab))activeTab='dashboard';
  const title=k=>k==='monthly'&&!admin?'My statement':pages[k][1];
  const item=(k,short='',glyph='')=>`<button class="sb-item ${activeTab===k?'active':''}" ${activeTab===k?'aria-current="page"':''} onclick="switchTab('${k}')">
      ${icon(glyph||pages[k][0],19)}<span>${short||title(k)}</span>${badges[k]?`<i>${badges[k]}</i>`:''}</button>`;
  const group=(heading,...keys)=>`<div class="sb-section">${heading}</div>${keys.map(k=>item(k)).join('')}`;
  const home=activeTab==='dashboard';
  const action=admin?['admin','Post entry']:['requests','New request'];
  const content=tabs[activeTab]();
  root.innerHTML=`<div id="appShell">
    <aside id="sidebar">
      <div class="brand">${emblem(38)}<div>Elites <span>SACCO</span></div><button class="sidebar-x" onclick="closeSidebar()" aria-label="Close menu">${icon('X')}</button></div>
      <nav class="sb-nav" aria-label="Main navigation">
      ${group('Workspace','dashboard','ledger','requests','monthly')}
      ${admin?group('Management','admin','approvals','members','audit'):''}
      ${group('Society','activity','minutes','settings')}
      </nav>
      <div class="sb-footer">${avatar(user.name)}<div class="sb-user"><b>${attr(user.name)}</b><small>${role}</small></div><button class="sb-logout" aria-label="Sign out" title="Sign out" onclick="logout()">${icon('LogOut',19)}</button></div>
    </aside>
    <div id="sbOverlay" onclick="closeSidebar()"></div>
    <main id="mainContent">
      <header class="topbar"><button class="menu-open" onclick="toggleSidebar()" aria-label="Open menu">${icon('Menu',22)}</button>
        <div class="crumb">${icon(pages[activeTab][0],19)}<span>Elites SACCO</span>${icon('ChevronRight',14)}<b>${title(activeTab)}</b></div>
        <div id="sync" role="status">${syncContent()}</div>
        <button class="top-profile" aria-label="My settings" onclick="switchTab('settings')">${avatar(user.name,35)}</button></header>
      <div class="container">
      <div class="page-head"><div><h1>${home?'Welcome, '+attr(user.name.split(' ')[0]):title(activeTab)}</h1>
        ${home?`<p>${displayDate(localDay(),true)} &nbsp; · &nbsp; ${admin?'Society accounts':'Personal account'} in UGX</p>`:''}</div>
        ${home?`<button class="primary" onclick="switchTab('${action[0]}')">${icon('Plus')}${action[1]}</button>`:''}
      </div>
      <div class="page-body">${content}</div></div>
      <nav id="bottomNav" aria-label="Quick navigation">${item('dashboard','Home')}${admin?item('approvals','Review'):item('ledger','Records')}${item(action[0],admin?'Post':'Pay','Plus')}${item('monthly','Reports')}<button class="sb-item" onclick="toggleSidebar()">${icon('Menu')}<span>More</span></button></nav>
    </main></div>${editModalData?renderEditModal():''}`;
  polishForms();
  watchTables();
}
// Both a resized viewport and longer cell contents can change what fits.
const tableSizer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(entries=>{
  const wraps=new Set(entries.map(({target})=>target.tagName==='TABLE'?target.parentElement:target));
  for(const wrap of wraps){
    if(!wrap?.isConnected)continue;
    const wide=wrap.scrollWidth>wrap.clientWidth+1;
    wrap.classList.toggle('more-columns',wide);
    if(wide)wrap.tabIndex=0;
    else wrap.removeAttribute('tabindex');
  }
});
function watchTables(){
  if(!tableSizer)return;
  tableSizer.disconnect();
  for(const table of document.querySelectorAll('#root .r-grid,#root .ledger-grid')){
    tableSizer.observe(table);
    tableSizer.observe(table.parentElement);
  }
}
function polishForms(){
  // Map existing action symbols to one accessible outline icon set. Leave user text alone.
  const elms=document.querySelectorAll('.page-body button,.page-body .card-title,.page-body label,.page-body .seg button,.page-body .section-title');
  for(const el of elms){
    const t=el.firstChild;
    if(t?.nodeType!==3||!t.textContent.trim().match(/^[\p{Extended_Pictographic}✅❌⚠]/u))continue;
    const word=t.textContent.trim().replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u,'');
    const g=/print|pdf/i.test(word)?'Printer':/download|export/i.test(word)?'Download':/loan/i.test(word)?'HandCoins':/camera|photo/i.test(word)?'Camera':/save|post|approve/i.test(word)?'Check':/member/i.test(word)?'UsersRound':/remove|delete/i.test(word)?'X':/edit/i.test(word)?'Pencil':/payment|cash|expense/i.test(word)?'Wallet':'BookOpen';
    if(!word)continue;
    t.textContent=' '+word;
    el.insertAdjacentHTML('afterbegin',icon(g,16));
  }
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSidebar();});

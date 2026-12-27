// Exercise the rendered grids at phone, desktop and A4 printable widths.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const {demo}=await import('../scripts/demo.mjs');
  const {member}=await import('./fixture.mjs');
  const {server,url,code,f}=await demo();
  const d=f.record,ref=crypto.randomUUID(),date='2026-09-18';
  const longName='Example Member With A Longer Family Name';
  d.members.push(longName);
  d[longName]={contributions:[],loans:[
    {type:'LOAN',date:'2025-12-19',amt:78440000,ref,purpose:'Materials for a large community project'},
    {type:'REPAYMENT',date,amt:15920000,loanId:'1',ref},
    {type:'LOAN',date,amt:81972355,ref,purpose:'Transport'}
  ]};
  for(let i=1;i<=12;i++) {
    const month='2026-'+String(i).padStart(2,'0');
    d[longName].contributions.push({month,date:month+'-10',amt:12050000.25,ref});
  }
  d.minutes.push({date,title:'Review meeting',body:'Accounts'});
  d.waivers.push({member,month:'2026-05',date,by:d.members[0],reason:'Recorded waiver'});
  d.requests.push({member:longName,submittedAt:date,status:'REJECTED',rejectedAt:date,amt:23000000,type:'L',rejectReason:'Example'});
  d.editLog.push({when:date+'T05:00:00Z',by:longName,member:d.members[0],action:'EDIT',category:'Savings',ref,before:'Test',after:'New value'});
  d.expenses.push({amt:8612301.54,date,reason:'Transport and stationery for the annual meeting',ref});
  d.investments.push({amt:6450000,date,reason:'Fixed deposit',ref});
  d.cashIn.push({amt:20340525,date,source:'Long reference '+ 'A'.repeat(120),ref});
  await f.call({kind:'snapshot'});
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
  try{
    const p=await browser.newPage({timezoneId:'Africa/Kampala'});
    p.setDefaultTimeout(8000);
    await p.clock.setFixedTime(new Date('2026-12-27T09:00:00Z'));
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);
    await p.evaluate(()=>loginTab('legacy'));
    await p.fill('#accessCode',code);
    await p.click('#enterForm button[type=submit]');
    await p.waitForSelector('#appShell');
    const switchTo=t=>p.evaluate(t=>switchTab(t),t);
    const check=async(label,printing=false)=>{
      const problems=await p.evaluate(printing=>{
        const root=document.getElementById(printing?'printArea':'root');
        const problems=[],tables=root.querySelectorAll('table');
        if(!tables.length)problems.push('no tables');
        if(document.documentElement.scrollWidth>innerWidth+1)problems.push('page overflow');
        for(const table of tables){
          const head=table.tHead?.rows[0],title=table.getAttribute('aria-label')||head?.textContent;
          if(!head){problems.push('header missing');continue;}
          if(printing&&table.getBoundingClientRect().right>innerWidth+1)problems.push(title+' wider than paper');
          const alignment=el=>getComputedStyle(el).textAlign;
          for(const row of table.tBodies[0].rows){
            if(row.cells.length!==head.cells.length){problems.push(title+' missing cell');continue;}
            for(const [i,cell] of Array.from(row.cells).entries()){
              const h=head.cells[i],style=getComputedStyle(cell);
              const a=h.getBoundingClientRect(),b=cell.getBoundingClientRect();
              const why=msg=>problems.push(title+' / '+h.textContent+': '+msg);
              if(h.scope!=='col'||h.className!==cell.className||alignment(h)!==alignment(cell))why('heading mismatch');
              if(Math.abs(a.left-b.left)>.5||Math.abs(a.right-b.right)>.5)why('offset');
              if(cell.matches('.col-num,.col-count,.col-entry')&&alignment(cell)!=='right')why('numeric alignment');
              if(cell.matches('.col-num,.col-date,.col-count')&&style.whiteSpace!=='nowrap')why('wrapping');
              if(cell.scrollWidth>cell.clientWidth+1||h.scrollWidth>h.clientWidth+1)why('clipped');
            }
          }
          const wrap=table.parentElement;
          if(!printing&&wrap.scrollWidth>wrap.clientWidth+2){
            const anchor=Array.from(head.cells).find(x=>x.offsetWidth);
            const left=anchor.getBoundingClientRect().left;
            wrap.scrollLeft=wrap.scrollWidth;
            if(Math.abs(anchor.getBoundingClientRect().left-left)>1)problems.push(title+' unpinned');
            wrap.scrollLeft=0;
          }
        }
        return [...new Set(problems)];
      },printing);
      assert.deepEqual(problems,[],label+' '+problems.join(', '));
    };
    for(const width of [360,1360]){
      await p.setViewportSize({width,height:850});
      for(const t of ['ledger','audit','bulk','approvals','settings','activity']){
        await switchTo(t);await check(width+' '+t);
        if(t==='ledger'){
          const wrap=p.locator('.table-wrap').first();
          await p.waitForFunction(w=>document.querySelector('.table-wrap').classList.contains('more-columns')===w,width===360);
          assert.equal(await wrap.getAttribute('tabindex'),width===360?'0':null);
        }
      }
      await switchTo('monthly');
      for(const group of await p.locator('.r-tabs button').allTextContents()){
        await p.evaluate(g=>changeReport(g),group);
        await check(width+' '+group);
      }
      await p.locator('.r-future summary').click();
      await p.waitForSelector('.r-future table');
      await check(width+' forecasts');
    }
    await p.setViewportSize({width:703,height:1009});
    await p.emulateMedia({media:'print'});
    await p.evaluate(()=>{window.print=()=>{};});
    for(const kind of ['society','personal','ledger']){
      await p.evaluate(({kind,member})=>{
        if(kind==='ledger')triggerMemberPrint(member);
        else{if(kind==='personal')memberReport(data.members.indexOf(member));printReport();}
      },{kind,member});
      await check(kind,true);
      const pdf=await p.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});
      assert(pdf.length>1000);
      await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS headers, column alignment, dates, horizontal scrolling and A4 reports');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const {demo}=await import('../scripts/demo.mjs');
  const {server,f,url,code,memberCode}=await demo();
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true});
  const errors=[];
  try {
    const context=await browser.newContext({timezoneId:'Africa/Kampala'});
    const make=async(width=1350)=>{
      const p=await context.newPage();
      p.setDefaultTimeout(3500);
      await p.setViewportSize({width,height:850});
      p.on('pageerror',e=>{errors.push(e);console.log(e.message,e.stack?.slice(0,250));});
      await p.goto(url);
      return p;
    };
    const login=async(p,key)=>{
      await p.fill('#accessCode',key);
      await p.click('form button');
      await p.waitForSelector('#appShell');
      await p.waitForFunction(()=>!busy);
    };
    const tab=(p,t)=>p.evaluate(t=>switchTab(t),t);
    const p=await make();
    assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/v1')).length),0);
    await login(p,code);
    for(const t of ['requests','minutes','settings','members','ledger','monthly','audit','activity','approvals','admin']){
      await tab(p,t);assert(await p.locator('.page-head').count(),t);
    }
    assert.equal(await p.evaluate(()=>getMonthlyTarget('2026-08')),100000);
    assert.equal(await p.evaluate(()=>getMemberLoanDebt('Example Member')),0);
    await p.evaluate(()=>{postMode='bulk';render();});
    await p.fill('#bulk_0','50000');
    p.once('dialog',d=>d.dismiss());
    await p.click('button:has-text("Post All Entries")');
    assert.equal(await p.evaluate(()=>data[user.name].contributions.length),1);
    assert.equal(f.writes,0);
    await p.evaluate(()=>{postMode='single';render();});
    const stale=await make();
    await login(stale,code);
    await tab(stale,'admin');
    const post=async(page,v)=>{
      await page.fill('#amI',v);
      await page.click('button:has-text("Post Inflow")');
      await page.waitForFunction(()=>!busy);
    };
    await post(p,'42000');
    assert.equal(f.writes,1);
    await post(stale,'12500');
    assert.equal(f.writes,1);
    assert.match(await stale.innerText('#sync'),/Another change/);
    await tab(p,'minutes');
    p.once('dialog',d=>d.accept());
    await p.locator('.minutes-card .del').first().click();
    await p.waitForFunction(()=>!busy);
    assert.equal(f.record.minutes[0].title,'Older meeting');
    await tab(p,'settings');
    assert(await p.locator('#preview').count());
    await p.fill('#counted','125750');
    assert.match(await p.innerText('#delta'),/UGX 0$/);
    await tab(p,'admin');
    await context.setOffline(true);
    await post(p,'57555');
    assert.equal(f.writes,2);
    assert.match(await p.innerText('#sync'),/unconfirmed/i);
    assert(!JSON.stringify(await p.evaluate(()=>Object.entries(sessionStorage))).includes('57555'));
    assert.equal(await p.evaluate(()=>data[user.name].contributions.length),2);
    await context.setOffline(false);
    await p.waitForFunction(()=>!draft&&!busy);
    assert.equal(f.writes,3);
    await post(p,'57555');
    assert.equal(f.writes,3);
    assert.match(await p.innerText('#toast'),/matching/i);
    const m=await make(390);
    await login(m,memberCode);
    assert.equal(await m.evaluate(()=>data.members.length),1);
    assert.equal(await m.locator('.sb-item:has-text("Post Entries")').count(),0);
    for(const t of ['dashboard','activity','minutes','settings','ledger','requests']) {
      await tab(m,t);
      assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,t);
    }
    const png=Buffer.from(await m.evaluate(()=>{
      const c=document.createElement('canvas');c.width=600;c.height=1000;
      c.getContext('2d').fillText('Payment proof',60,60);
      return c.toDataURL().split(',')[1];
    }),'base64');
    await m.locator('#rqScreenshot').setInputFiles({name:'example.png',mimeType:'image/png',buffer:png});
    await m.waitForSelector('#rqScreenshotPrev img');
    assert(await m.evaluate(()=>_rqShot?.length>100 && _rqShot.length<=snapshot.imageBudget));
    await m.locator('#rqScreenshot').setInputFiles([]);
    assert.equal(await m.evaluate(()=>_rqShot),null);
    assert.equal(await m.locator('#rqScreenshotPrev img').count(),0);
    await m.locator('select').first().selectOption('L');
    await m.fill('#rqAmt','300000');
    await m.fill('#rqNote','Test application');
    await m.click('button:has-text("Submit Request")');
    await m.waitForFunction(()=>!busy);
    assert.equal(f.record.requests.length,1);
    await p.click('#sync button');
    await p.waitForFunction(()=>!busy);
    await tab(p,'approvals');
    await p.click('button:has-text("Approve")');
    await p.click('button:has-text("Approve & Post")');
    await p.waitForFunction(()=>!busy);
    assert.equal(f.record.requests[0].status,'APPROVED');
    assert.equal(f.record['Example Member'].loans.length,3);
    // A fresh sign-in can open a sealed draft, never a stale-write override.
    await stale.evaluate(()=>logout());
    await login(stale,code);
    assert.equal(await stale.evaluate(()=>draft.args.amt),'12500');
    await stale.click('button:has-text("Verify / retry")');
    await stale.waitForFunction(()=>!busy);
    assert.match(await stale.innerText('#sync'),/Another change/);
    assert.equal(f.writes,5);
    await p.click('.sb-logout');
    assert.equal(await p.evaluate(()=>!!(session||user||snapshot||Object.keys(data).length)),false);
    for(const timezoneId of ['Africa/Kampala','Africa/Juba','America/Los_Angeles']){
      const c=await browser.newContext({timezoneId});
      try {
        const local=await c.newPage();
        await local.clock.setFixedTime(new Date('2026-08-31T21:30:00Z'));
        await local.goto(url);
        await login(local,code);
        const check=await local.evaluate(()=>{
          const name='Example Member',testLoan={type:'LOAN',date:'2026-07-31',amt:100000};
          return [localDay(),calendarDate().getMonth()+1,calcMonthPenalty(name,'2026-09'),
            shiftMonth(calendarDate('2028-01-31'),1).getDate(),
            calcLoanBalance(testLoan,9,name,'2026-08-31').outstanding,
            calcLoanBalance(testLoan,9,name,'2026-09-01').outstanding];
        });
        assert.deepEqual(check,['2026-09-01',9,0,29,105000,110000],timezoneId);
      }finally{await c.close();}
    }
    const {digest}=await import('../worker/index.mjs');
    const invite='c'.repeat(48);
    f.env.OWNER_HASH='invite-v1:'+(Date.now()+60000)+':'+await digest('elites-invite-v1:'+invite);
    const fresh=await make(390);
    await fresh.fill('#accessCode',invite);await fresh.click('form button');
    await fresh.waitForSelector('#codeDialog');
    const personal=await fresh.getByLabel('New personal code').inputValue();
    assert.equal(personal.length,48);
    await fresh.fill('#confirmCode',invite);await fresh.click('button:has-text("Activate and sign in")');
    assert.match(await fresh.innerText('#codeDialog [role=alert]'),/differ/);
    await fresh.fill('#confirmCode',personal);await fresh.click('button:has-text("Activate and sign in")');
    await fresh.waitForSelector('#appShell');
    assert(await fresh.evaluate(()=>snapshot.owner));
    await fresh.evaluate(()=>logout());
    await login(fresh,personal);
    assert.equal((await f.call(undefined,invite)).status,401);
    assert.deepEqual(errors,[]);
    console.log('PASS desktop & mobile, roles, targets, loans, cancel bulk, stale write, minutes, recovery preview, reconciliation, offline retry, duplicate, request/approval, sign out');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});

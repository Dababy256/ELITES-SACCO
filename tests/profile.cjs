const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const {demo}=await import('../scripts/demo.mjs');
 const {member}=await import('./fixture.mjs');
 const {server,f,url,code,memberCode}=await demo();
 f.env.LEDGER_BACKEND='sqlite';await f.storage.put('startup:active',true);
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 try{
  const m=await browser.newPage({viewport:{width:380,height:800}}),a=await browser.newPage();
  for(const p of [m,a]){p.setDefaultTimeout(6000);await p.goto(url);}
  const submit=async p=>{await p.click('#enterForm button[type=submit]');await p.waitForFunction(()=>!busy)};
  const enroll=async(key,pass)=>{
    await m.fill('#accessCode',key);await submit(m);
    await m.fill('#newPass',pass);await m.fill('#repeatPass',pass);await submit(m);
    await m.waitForSelector('#appShell');
  };
  await m.getByText('Use a code',{exact:true}).click();
  await enroll(memberCode,'Amber!8p');
  const corrected='Example Corrected';
  await m.evaluate(()=>switchTab('settings'));
  await m.fill('#profileName',corrected);await m.getByText('Request correction',{exact:true}).click();
  await m.getByText(/Awaiting chairperson/).waitFor();
  assert.equal(await m.evaluate(()=>user.name),member);
  await a.evaluate(()=>loginTab('legacy'));await a.fill('#accessCode',code);await submit(a);
  await a.evaluate(()=>switchTab('members'));
  a.on('dialog',d=>d.accept());
  await a.locator('details[open]').getByText('Approve spelling').click();
  await a.getByText(corrected,{exact:true}).first().waitFor();
  await m.evaluate(()=>refresh());await m.waitForFunction(n=>user.name===n,corrected);
  await m.evaluate(()=>send('profile',{value:user.name}));
  await m.evaluate(()=>logout());await m.reload();
  await m.waitForSelector('#memberName');assert.equal(await m.getByText('Use a code',{exact:true}).count(),0);
  await m.fill('#memberName',corrected);await m.fill('#password','Amber!8p');await submit(m);
  await m.waitForSelector('#appShell');
  await m.evaluate(()=>logout());
  await a.evaluate(()=>refresh());
  await a.locator('.directory-person').filter({hasText:corrected}).getByText('Reset password').click();
  const reset=await a.inputValue('#codeDialog input');
  await m.getByText('Forgot password?').click();await m.getByText('Enter reset or invitation code').click();
  await enroll(reset,'Fresh!7p');
  assert.equal(await m.evaluate(()=>user.name),corrected);
  assert.equal((await f.call({kind:'setupInfo'},reset)).status,401);
  assert.equal((await f.call({kind:'login',name:corrected,password:'Amber!8p'},null)).status,401);
  assert.equal((await f.call({kind:'login',name:corrected,password:'Fresh!7p'},null)).status,200);
  console.log('PASS approved spelling, returning device, sign-in, reset and code expiry after use');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

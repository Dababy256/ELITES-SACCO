'use strict';
let loginMode='password',setupToken=null;
const nameKey='elites:saved-names:'+location.pathname;
function returning(){
  try{return localStorage.getItem(nameKey+':ready')==='yes'||savedNames().length>0;}catch{return false;}
}
function savedNames(){
  try{return JSON.parse(localStorage.getItem(nameKey)||'[]').filter(n=>typeof n==='string').slice(0,5);}catch{return [];}
}
function rememberName(name,save){
  try{
    const others=savedNames().filter(n=>n!==name);
    localStorage.setItem(nameKey,JSON.stringify((save?[name,...others]:others).slice(0,5)));
  }catch{}
}
function reveal(id,btn){
  const el=byId(id);el.type=el.type==='password'?'text':'password';
  btn.innerHTML=icon(el.type==='password'?'Eye':'EyeOff');
  btn.setAttribute('aria-label',el.type==='password'?'Show value':'Hide value');
}
function secretInput(id,title,placeholder,auto='new-password'){
  return `<label for="${id}">${title}</label><div class="secret-box">
    <input id="${id}" type="password" autocomplete="${auto}" spellcheck="false" autocapitalize="none" maxlength="256" placeholder="${placeholder}" required>
    <button type="button" class="reveal" aria-label="Show value" onclick="reveal('${id}',this)">${icon('Eye',19)}</button></div>`;
}
const newFields=()=>secretInput('newPass','New password','At least 8 characters')+
  '<p class="small-hint">Try a phrase of several unrelated words. Use 8 to 128 characters.</p>'+
  secretInput('repeatPass','Confirm password','Repeat your new password');
function loginTab(mode){if(busy)return;setupToken=null;loginMode=mode;render();}
function renderLogin(){
  const saved=savedNames(),password=loginMode==='password',setup=loginMode==='setup',legacy=loginMode==='legacy';
  const heading=setup?'Create your password':password?'Welcome back':legacy?'Personal code':'Set or reset your password';
  const desc=setup?'Use this name and your new password next time.':password?'Sign in to your Elites SACCO account.':legacy?'Use your existing personal code to finish a pending entry before switching.':'Enter your existing personal code, invitation or reset code.';
  return `<main class="identity">
    <section class="art"><div class="brand">${emblem(48)}<div>Elites <span>SACCO</span></div></div>
      ${landscape()}
      <div class="art-text"><div class="est"><i></i> MEMBER OWNED &nbsp; / &nbsp; EST. 2024</div><h2>Growing<br>together<span>.</span></h2></div>
      <div class="art-foot">${icon('ShieldCheck',17)} Private member portal</div>
    </section>
    <section class="entry-panel"><div class="entry">
      <div class="mini-brand">${emblem(37)} Elites SACCO</div>
      <h1>${heading}</h1><p class="desc">${desc}</p>
      <form onsubmit="signIn(event)" id="enterForm">
      ${password?`<label for="memberName">Member name</label>
        <input id="memberName" autocomplete="username" name="username" list="remembered" value="${attr(saved[0]||'')}" placeholder="Full name as registered" required maxlength="100">
        <datalist id="remembered">${saved.map(n=>`<option value="${attr(n)}"></option>`).join('')}</datalist>
        ${secretInput('password','Password','Enter your password','current-password')}`:
        setup?`<label for="setupName">Member name</label><input readonly id="setupName" autocomplete="username" value="${attr(setupToken.name)}">${newFields()}`:
        secretInput('accessCode','Personal access code','Paste your 48-character code','one-time-code')}
      ${password||setup?`<div class="remember-line"><label><input type="checkbox" id="remember" ${saved.length?'checked':''}> Remember my name</label>
      ${password?'<button type="button" class="textlink" onclick="byId(\'helpLogin\').hidden=!byId(\'helpLogin\').hidden">Forgot password?</button>':''}</div>`:''}
      <div hidden id="helpLogin" class="help-login">Ask the chairperson to verify your identity and send a private, single-use reset code. It expires in 48 hours. Chairpersons must use the private recovery procedure.
      <button type="button" class="textlink" onclick="loginTab('code')">Enter reset or invitation code</button></div>
      <div id="loginError" role="alert">${apiURL?'':'The sign-in service is unavailable.'}</div>
      <button class="primary wide" type="submit" ${apiURL?'':'disabled'}>${password||legacy?'Sign in':setup?'Save password and sign in':'Continue'} ${icon('ArrowRight',18)}</button>
      </form>
      <div class="auth-alt">${password?(returning()?'':`First time here? <button class="textlink" onclick="loginTab('code')">Use a code</button>`):`
        <button class="textlink" onclick="loginTab('password')">Back to sign in</button>
        ${setup||legacy?`<button class="textlink" onclick="loginTab('code')">Enter another code</button>`:`<button class="textlink" onclick="loginTab('legacy')">Finish a draft with my old personal code</button>`}`}</div>
      <div class="auth-note">${icon('LockKeyhole',14)} Your account locks after 15 minutes of inactivity.</div>
    </div></section></main>`;
}
function newPassword(){
  const value=field('newPass');
  if(value!==field('repeatPass'))throw new Error('Passwords do not match. Check both entries.');
  if([...value.normalize('NFC').trim()].length<8||[...value.normalize('NFC')].length>128)throw new Error('Use 8 to 128 characters for your new password.');
  return value;
}
function credentialError(e){
  return e.status?e.message:e.message?.startsWith('Passwords do')||e.message?.startsWith('Use 8')?e.message:
    'Connection interrupted. If you just saved a password, try signing in with it first.';
}
async function signIn(e){
  e.preventDefault();if(busy)return;
  const mode=loginMode,save=byId('remember')?.checked;
  const code=field('accessCode').trim();
  if(['code','legacy'].includes(mode)&&!/^[a-f0-9]{48}$/.test(code)){
    byId('loginError').textContent='Enter the complete 48-character code.';return;
  }
  byId('loginError').textContent='';setBusy(true);
  let credentials;
  try{
    if(mode==='code'){
      const info=await api({kind:'setupInfo'},code);
      const id=await draftSlot(code);
      let pending;
      try{pending=sessionStorage.getItem(id);}catch{}
      if(pending){
        byId('loginError').textContent='An unconfirmed change is saved in this tab. Finish the draft with this personal code before setting a password.';
        return;
      }
      setupToken={code,name:info.name};loginMode='setup';render();byId('newPass')?.focus();return;
    }
    credentials=mode==='password'?await api({kind:'login',name:field('memberName').trim(),password:field('password')},null):
      mode==='setup'?await api({kind:'enroll',password:newPassword()},setupToken.code):{token:code};
    if(!/^[a-f0-9]{48}$/.test(credentials.token))throw Error('Session missing.');
    setupToken=null;
    if(credentials.actor){
      try{localStorage.setItem(nameKey+':ready','yes');}catch{}
      rememberName(credentials.actor,save);
    }
    await enterPortal(credentials);
  }catch(err){
    if(credentials||session)logout(true);
    byId('loginError').textContent=credentials&&mode==='setup'?'Password saved. Use your full name and new password to sign in.':
      err.status===428?'Use the code setup screen to create a password.':credentialError(err);
  }finally{setBusy(false);}
}
function passwordPanel(){
  return `<section class="pass-panel"><h3>${icon('KeyRound')} Sign-in and security</h3>
  ${session.password?`<p>Changing your password signs you out on all other devices.</p>
    <details><summary>Change password</summary><form onsubmit="changePassword(event)">
    <input type="hidden" autocomplete="username" value="${attr(user.name)}">
    ${secretInput('currentPass','Current password','Your current password','current-password')}${newFields()}
    <button class="primary" type="submit">Update password</button><p role="alert" id="passError"></p></form></details>`:
    `<p>Set a password to retire your old personal code.</p><button class="primary" onclick="setupExisting()">Create password</button>`}</section>`;
}
function setupExisting(){
  if(draft)return showToast('Resolve the pending entry first.','warn');
  const info={name:user.name,code:session.token};logout();setupToken=info;loginMode='setup';render();
}
async function changePassword(e){
  e.preventDefault();if(busy)return;
  if(draft)return showToast('Check your pending entry first.','warn');
  setBusy(true);
  try{
    const auth=await api({kind:'changePassword',current:field('currentPass'),password:newPassword()});
    session.token=auth.token;render();showToast('Password updated. Other sessions closed.');
  }catch(e){if(byId('passError'))byId('passError').textContent=credentialError(e);}
  finally{setBusy(false);}
}

function profilePanel(){
  const row=snapshot.data.settings.directory?.[user.account]||{};
  return `<section class="pass-panel" style="margin-bottom:16px"><h3>My registered name</h3>
    <p>${row.pending?'Awaiting chairperson approval for <b>'+attr(row.pending)+'</b>.':row.declined?'Correction declined. Check the spelling with the chairperson.':row.confirmed?'Confirmed on '+attr(row.confirmed):'Check the spelling used on your statements.'}</p>
    <form onsubmit="event.preventDefault();send('profile',{value:field('profileName')})">
      <label>Full name<input id="profileName" required maxlength="80" value="${attr(row.pending||user.name)}"></label>
      <button type="button" onclick="this.form.requestSubmit()" class="secondary">${row.pending?'Update request':'Request correction'}</button>
      <button type="button" class="primary" onclick="send('profile',{value:user.name})">${row.pending?'Keep current name':'Confirm current name'}</button>
    </form></section>`;
}
function reviewPanel(i){
  const row=snapshot.data.settings.directory?.[snapshot.data.members[i]]||{};
  return `<details style="grid-column:1/-1;flex-basis:100%;min-width:0" ${row.pending?'open':''}>
    <summary style="cursor:pointer;color:var(--accent);font-weight:600;padding:8px 0">${row.pending?'Review name correction':row.confirmed?'Name confirmed · Edit spelling':'Edit name'}</summary>
    <label>Correct full name<input id="rename${i}" maxlength="80" value="${attr(row.pending||data.members[i])}"></label>
    <button class="primary" onclick="reviewName(${i})">Approve spelling</button>
    ${row.pending?`<button class="secondary" onclick="reviewName(${i},true)">Decline request</button>`:''}
  </details>`;
}
function reviewName(i,reject=false){
  const member=data.members[i],value=field('rename'+i).trim();
  if(confirm(reject?'Decline this correction for '+member+'?':'Confirm spelling for '+member+' as “'+value+'”? Both the original and approved name will work for sign-in.'))
    send('reviewName',{member,value,reject});
}


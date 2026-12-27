// Account state lives only in the Durable Object. Never place it in records or backups.
import {scryptSync,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {OWNER,check} from './ledger.mjs';

const MINUTE=60000;
const random=()=>randomBytes(24).toString('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const normal=s=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
const bad='Check the member name and password, or use an activation code.';
const invalid='This code has expired, was used or is invalid.';
const validPassword=x=>typeof x==='string' && [...x.normalize('NFC')].length<=128;
function policy(x,name){
  check(validPassword(x) && [...x.normalize('NFC').trim()].length>=8,
    'Use a passphrase of 8 to 128 characters. Try several unrelated words.');
  const compact=normal(x).replace(/[^\p{L}\p{N}]/gu,'');
  check(!/^(?:(?:password|qwerty|1234567890|letmein|elites|sacco|admin|welcome|abc|passw0rd|iloveyou|football|uganda)+\d*|\d+|abcdefghijklmnopqrstuvwxyz|(.{1,6})\1+)$/u.test(compact)
    && compact!==normal(name).replace(/\s/g,'') && !/^[a-fA-F0-9]{48}$/.test(x),
    'Choose a less predictable phrase. Keep it different from your access code.');
}
const hash=(password,salt)=>scryptSync(password.normalize('NFC'),salt,32,{N:16384,r:8,p:5,maxmem:33554432});
const make=(pass,name,seed,draft=random())=>{
  policy(pass,name);
  const salt=random();
  return {scheme:'scrypt-14-8-5',salt,hash:hash(pass,salt).toString('hex'),draft,seed,sessions:[]};
};
const live=s=>s.until>Date.now()&&s.seen+15*MINUTE>Date.now();
const event=(by,action,member=by)=>{
  const when=new Date().toISOString();
  return {['access:'+when+':'+crypto.randomUUID()]:{by,action,member,when}};
};
export class Access {
  constructor(store,env) { this.store=store;this.env=env; }
  seed(name){return name===OWNER?sha(this.env.OWNER_HASH):'member';}
  async accounts(){return await this.store.get('passwords')||{};}
  async limits(name,ip){
    // Both known and unknown names take the same path. Client IP comes only from the edge.
    const ids=['name:'+sha(normal(name)),'address:'+sha(ip),'all'];
    const buckets=await this.store.get('limits')||{};
    for(const key in buckets)if(buckets[key].until<=Date.now())delete buckets[key];
    ids.forEach((key,i)=>check((buckets[key]?.count||0)<[5,20,60][i],
      'Too many unsuccessful attempts. Wait 15 minutes before trying again.',429));
    return async ok=>{
      if(ok)delete buckets[ids[0]];
      else for(const key of ids){
        buckets[key]??={until:Date.now()+15*MINUTE,count:0};
        buckets[key].count++;
      }
      await this.store.put('limits',buckets);
    };
  }
  async verify(name,pass,ip,accounts) {
    check(typeof name==='string'&&name.length<=100&&validPassword(pass),bad,401);
    const aliases=await this.store.get('approvedNames')||{};
    name=Object.keys(aliases).find(m=>normal(aliases[m])===normal(name))||name;
    const limit=await this.limits(name,ip);
    const actor=Object.keys(accounts).find(m=>normal(m)===normal(name));
    const account=actor&&accounts[actor];
    const value=hash(pass,account?.salt||random());
    const ok=timingSafeEqual(value,Buffer.from(account?.hash||sha(random()),'hex'))&&!!account&&account.seed===this.seed(actor);
    await limit(ok);
    check(ok,bad,401);
    return actor;
  }
  async open(accounts,name,extra={}){
    const acc=accounts[name],token=random();
    acc.sessions=[...acc.sessions.filter(live).slice(-3),{id:sha(token),seen:Date.now(),until:Date.now()+480*MINUTE}];
    await this.store.put({...extra,passwords:accounts});
    return {actor:name,token,draftKey:acc.draft};
  }
  async login(p,ip){
    const accounts=await this.accounts();
    const name=await this.verify(p.name,p.password,ip,accounts);
    return this.open(accounts,name);
  }
  async session(token,logout=false){
    const accounts=await this.accounts(),id=sha(token);
    for(const [name,acc] of Object.entries(accounts)){
      if(acc.seed!==this.seed(name))continue;
      const s=acc.sessions.find(s=>s.id===id&&live(s));
      if(!s)continue;
      if(logout)acc.sessions=acc.sessions.filter(t=>t!==s);
      else s.seen=Date.now();
      await this.store.put('passwords',accounts);
      return name;
    }
    return null;
  }
  async change(name,p,ip) {
    const accounts=await this.accounts();
    const actor=await this.verify(name,p.current,ip,accounts);
    check(actor===name && p.password?.normalize?.('NFC')!==p.current.normalize('NFC'),'Choose a new password.');
    accounts[name]=make(p.password,name,this.seed(name),accounts[name].draft);
    return this.open(accounts,name,event(name,'passwordChanged'));
  }
  async setup(p,code,invite,legacyName,current) {
    const pending=await this.store.get('pendingCodes')||{};
    const owner=await this.store.get('owner');
    const keys=await this.store.get('keys')||{};
    const accounts=await this.accounts();
    let name=Object.keys(pending).find(m=>pending[m].hash===sha(code)&&pending[m].until>Date.now());
    if(invite&&sha('elites-invite-v1:'+code)===invite[2]){
      check(owner?.invitation!==invite[2] && Date.now()<Number(invite[1]),invalid,401);
      name=OWNER;
    }
    if(!name)name=await legacyName();
    check(name&&accounts[name]?.seed!==this.seed(name),invalid,401);
    if(p.kind==='setupInfo')return {name:(await this.store.get('approvedNames'))?.[name]||name};
    check(p.kind==='enroll'&&code!==p.password,invalid,401);
    policy(p.password,name);
    const {d}=await current();
    check(d.members.includes(name),invalid,401);
    accounts[name]=make(p.password,name,this.seed(name));
    delete keys[name];delete pending[name];
    const extra={keys,pendingCodes:pending,...event(name,'passwordSet')};
    if(name===OWNER)extra.owner={invitation:invite?.[2]||null};
    return this.open(accounts,name,extra);
  }
  async replace(name,issue,keys,minutesEditors){
    const accounts=await this.accounts(),pending=await this.store.get('pendingCodes')||{};
    const action=issue?(accounts[name]?'reset':'issue'):'revoke';
    const code=issue?random():null,until=Date.now()+48*60*MINUTE;
    delete accounts[name]; delete keys[name]; delete pending[name];
    if(code)pending[name]={hash:sha(code),until};
    const e=event(OWNER,action,name);Object.values(e)[0].minutesEditor=minutesEditors.includes(name);
    const limits=await this.store.get('limits')||{};
    delete limits['name:'+sha(normal(name))];
    await this.store.put({passwords:accounts,keys,minutesEditors,limits,pendingCodes:pending,...e});
    return {code,until:code?until:null,minutesEditors};
  }
  async modes(members) {
    const pending=await this.store.get('pendingCodes')||{},accounts=await this.accounts(),keys=await this.store.get('keys')||{};
    return Object.fromEntries(members.map(m=>[m,accounts[m]?.seed===this.seed(m)?'Password':
      pending[m]?pending[m].until>Date.now()?'Invited':'Expired':keys[m]||m===OWNER?'Code':'Disabled']));
  }
}

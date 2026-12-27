import {Access} from './access.mjs';
import {apply,validate,totals,view,isAdmin,OWNER,Problem,check,allow,object,day} from './ledger.mjs';
import {bytes,pack,unpack,isPacked,MAX_RAW,canonical as stable} from './packing.mjs';

const enc=new TextEncoder();
const reserve=8000;
const now=()=>new Date().toISOString();
const hex=a=>Array.from(a,n=>n.toString(16).padStart(2,'0')).join('');
export const digest=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))));
const hash=x=>digest(stable(x));
const invitation=env=>/^invite-v1:(\d{13}):([a-f0-9]{64})$/.exec(env.OWNER_HASH);
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const reply=(o,status=200)=>Response.json(o,{status,headers:{'Cache-Control':'no-store'}});
function failure(e) {
  return e instanceof Problem ? reply({error:e.message},e.status) : reply({error:'Service interrupted. Refresh to verify.'},503);
}

// The edge handles CORS. Only the internal scheduled entry point can run the daily job.
function stub(env) {
  return env.LEDGER.get(env.LEDGER.idFromName('elites-v1'));
}
export default {
  async fetch(req,env) {
    const origin=req.headers.get('Origin');
    const path=new URL(req.url).pathname;
    if((req.method==='GET'||req.method==='HEAD') && (path==='/health'||path==='/health/')){
      // No public bin reads on refresh. Only the initial check for each mode loads the pinned record.
      let stage='service';
      try{
        const r=await stub(env).fetch('https://internal/health');
        if(r.ok)return reply({...(env.LEDGER_BACKEND==='sqlite'?{storage:(await r.json()).storage}:{}),service:'Elites SACCO',mode:env.WRITE_ENABLED==='yes'?'active':'read-only',initialBackup:'verified',access:'password-v1'});
        // Never forward a provider response, account name or ledger details to this public route.
        const error=(await r.json()).error;
        if(error==='Service configuration incomplete.')stage='configuration';
        else if(error==='Configuration pending.')stage='pending';
        else if(/^Storage returned /.test(error))stage=/^Storage returned (\d{3} \w+)\./.exec(error)?.[1]||'storage';
        else if(error==='Check the access key format.')stage='access';
        else if(error==='Private storage response required.')stage='privacy';
        else if(r.status===409||r.status===422)stage='verification';
      }catch{}
      return reply({service:'Elites SACCO',status:'Setup incomplete',stage},503);
    }
    if (!env.APP_ORIGIN || origin!==env.APP_ORIGIN || path!=='/v1')
      return reply({error:'Portal access required.'},403);
    const headers={'Access-Control-Allow-Origin':origin,'Vary':'Origin','Cache-Control':'no-store',
      'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization'};
    if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
    let res;
    try {
      check(req.method==='POST' && req.headers.get('Content-Type')?.split(';')[0]==='application/json','JSON POST required.',400);
      check(Number(req.headers.get('Content-Length'))<=320000,'Request too large.',413);
      res=await stub(env).fetch(req);
    } catch(e) {res=failure(e);}
    return new Response(res.body,{status:res.status,headers:{...headers,'Content-Type':'application/json'}});
  },
  async scheduled(_event,env) {
    const r=await stub(env).fetch('https://internal/daily',{method:'POST'});
    if (!r.ok) throw Error('Daily ledger snapshot failed');
  }
};

export async function jsonbin(env,record) {
  const headers={'X-Access-Key':env.JSONBIN_ACCESS_KEY,'Cache-Control':'no-cache',
    Accept:'application/json','User-Agent':'ElitesSACCO/1.0 (Cloudflare Worker)'};
  if(!record)headers['X-Bin-Meta']='true';
  if(record) Object.assign(headers,{'Content-Type':'application/json','X-Bin-Versioning':'true'});
  const url='https://api.jsonbin.io/v3/b/'+env.JSONBIN_ID+(record?'':'/latest');
  const response=await fetch(url,{method:record?'PUT':'GET',headers,redirect:'manual',
    signal:AbortSignal.timeout(9000),body:record?JSON.stringify(record):undefined});
  if(!response.ok) {
    const definite=record && [400,401,403,404,413,422,429].includes(response.status);
    let category='upstream';
    if(response.headers.get('content-type')?.includes('application/json')){
      const reason=String((await response.json().catch(()=>null))?.message||'');
      category=/access.key|permission|master.key/i.test(reason)?'permission':
        /requests exhausted|quota/i.test(reason)?'quota':/bin/i.test(reason)?'bin':'provider';
    }
    const error=new Problem(response.status===413?413:503,'Storage returned '+response.status+' '+category+'. Check access, size and quota.');
    error.definite=!!definite;
    throw error;
  }
  const body=await response.json();
  check(body?.metadata?.private===true && object(body.record),'Private storage response required.',502);
  return body.record;
}

export class Ledger {
  constructor(ctx,env) {
    this.store=ctx.storage;this.env=env;this.access=new Access(ctx.storage,env);
    // Requests can interleave across network awaits in a Durable Object.
    this.tail=Promise.resolve();
    this.bin=record=>jsonbin(env,record);
  }
  async fetch(req) {
    let payload,code,daily;
    try {
      const path=new URL(req.url).pathname;
      daily=path==='/daily';
      if(path==='/health')payload={kind:'systemHealth'};
      else if(!daily) {
        code=req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];

        const raw=await req.text();
        check(enc.encode(raw).length<=320000,'Request too large.',413);
        payload=JSON.parse(raw);check(object(payload),'Invalid request.',400);
        check(code || payload.kind==='login','Check your sign-in details.',401);
      }
    } catch(e) {return failure(e instanceof SyntaxError?new Problem(400,'Invalid JSON.'):e);}
    const op=this.tail.then(()=>this.run(payload,code,daily,req.headers.get("CF-Connecting-IP")||"local"));
    this.tail=op.then(()=>{},()=>{});
    try{return reply(await op);}catch(e){return failure(e);}
  }
  async identify(code) {
    const h=await digest(code);
    const invite=invitation(this.env);
    if(!invite && h===this.env.OWNER_HASH){
      check((await this.access.accounts())[OWNER]?.seed!==this.access.seed(OWNER),'Code already used.',401);
      return OWNER;
    }
    if(invite){
      const owner=await this.store.get('owner');
      if(owner?.invitation===invite[2] && owner.hash===h)return OWNER;
    }
    const keys=await this.store.get('keys')||{};
    const member=Object.keys(keys).find(m=>keys[m]===h);
    check(member && member!==OWNER,'Sign in again or check your code.',401);
    return member;
  }
  async activation(p,code,invite){
    const [,expires,expected]=invite;
    const prior=await this.store.get('owner');
    check(prior?.invitation!==expected && Date.now()<Number(expires),'Invitation expired or already used.',401);
    if(p.kind==='read')throw new Problem(428,'Save a new personal access code to finish activation.');
    check(p.kind==='activate' && typeof p.newHash==='string' && /^[a-f0-9]{64}$/.test(p.newHash)
      && p.newHash!==await digest(code),'Invalid activation.',400);
    const {d}=await this.current();
    allow(d.members.includes(OWNER));
    const time=now();
    await this.store.put({owner:{hash:p.newHash,invitation:expected},
      ['access:'+time+':'+crypto.randomUUID()]:{when:time,by:OWNER,action:'activate'}});
    return {activated:true};
  }
  async verifyStartup(){
    const key='startup:'+(this.env.WRITE_ENABLED==='yes'?'active':'read-only');
    if(await this.store.get(key)){
      if(this.wantCloud && !this.cloud)await this.current();
      return {ok:true,storage:this.cloud?'sqlite-verified':undefined};
    }
    check(this.env.JSONBIN_ACCESS_KEY.length>=32 &&
      !/\s/.test(this.env.JSONBIN_ACCESS_KEY),'Check the access key format.',503);
    check(/^[a-f0-9]{64}$/.test(this.env.EXPECTED_IMPORT_HASH) &&
      Date.now()>(await this.store.get('startupRetry')||0),'Configuration pending.',503);
    await this.store.put('startupRetry',Date.now()+120000);
    const {d,rev,intent}=await this.current();
    check(!intent && rev===this.env.EXPECTED_IMPORT_HASH,'Check initial ledger.',409);
    await this.snapshot(d,rev,'before');
    const copy=(await this.store.get('snapshots'))[0];
    check(copy.rev===rev,'Initial copy mismatch.',503);
    await this.backup(copy);
    await this.store.put({[key]:true,bin:this.env.JSONBIN_ID,startupRetry:0});
    return {ok:true,storage:this.cloud?'sqlite-verified':undefined};
  }
  async manage(actor,p) {
    const m=p.member;
    allow(actor===OWNER && typeof m==='string' && m!==OWNER);
    const {d}=await this.current();
    allow(d.members.includes(m));
    const keys=await this.store.get('keys')||{};
    const issue=p.kind==='issue';
    const editors=new Set(await this.store.get('minutesEditors')||[]);
    if(issue && p.minutesEditor===true && !isAdmin(m))editors.add(m);else editors.delete(m);
    return this.access.replace(m,issue,keys,[...editors]);
  }
  // Immutable media are shared across revisions. A failed staging write cannot
  // alter the live pointer. Only server-generated manifests are dereferenced.
  async stage(d,rev){
    check(bytes(d)<=12000000,'Ledger safety limit reached. Review capacity with the chair.',413);
    const body={...d,photos:{...d.photos},requests:d.requests.map(r=>({...r}))};
    const links=[];
    const save=async (target,k,kind,index)=>{
      const value=target[k];
      if(!value)return;
      const key='media:'+await digest(value);
      const prev=await this.store.get(key);
      if(prev===undefined)await this.store.put(key,value);
      else check(prev===value,'Image verification failed.',503);
      links.push([kind,index,key]);
      target[k]=null;
    };
    for(const name of Object.keys(body.photos))await save(body.photos,name,'photo',name);
    for(const [i,r] of body.requests.entries())await save(r,'screenshot','proof',i);
    const manifest=JSON.stringify({body,links,rev});
    check(enc.encode(manifest).length<=3000000,'Ledger text safety limit reached. Review capacity.',413);
    const rebuilt=await this.expand(manifest,rev);
    check(stable(rebuilt)===stable(d),'Ledger round trip failed.',503);
    return manifest;
  }
  async expand(raw,rev){
    const {body,links,rev:saved}=JSON.parse(raw);
    check(saved===rev && Array.isArray(links),'Ledger revision mismatch.',503);
    for(const [kind,index,key] of links){
      check(/^media:[a-f0-9]{64}$/.test(key),'Invalid media reference.',503);
      const value=await this.store.get(key);
      check(typeof value==='string','Attachment unavailable. Check recovery copies.',503);
      if(kind==='photo')body.photos[index]=value;
      else body.requests[index].screenshot=value;
    }
    check(await hash(validate(body))===rev,'Ledger verification failed. Check recovery copies.',503);
    return body;
  }
  async cloudState(){
    const rev=await this.store.get('head'),raw=await this.store.get('primary:v1');
    check(raw && rev && !await this.store.get('intent'),'Cloud ledger unavailable. Review recovery copies.',503);
    const d=await this.expand(raw,rev);
    return {d,rev,intent:null,storedBytes:bytes(d),compressed:false,manifest:raw};
  }
  async migrate(state){
    const {d,rev,intent}=state;
    check(!intent && await this.store.get('head')===rev,'Check pending update before migration.',409);
    const manifest=await this.stage(d,rev);
    await this.snapshot(d,rev,'before');
    const meta=(await this.store.get('snapshots'))[0];
    const copy=await this.backup(meta);
    const again=validate(await unpack(await this.bin()));
    check(stable(d)===stable(again) && stable(copy)===stable(d) &&
      stable(totals(copy))===stable(totals(d)),'Source changed. Migration paused.',409);
    // Publish the verified revision and migration marker in one atomic batch.
    await this.store.put({'primary:v1':manifest,'cutover:v1':{rev,time:now()},head:rev});
    this.cloud=true;
    return this.cloudState();
  }

  async snapshot(d,rev,type,manifest) {
    if(this.cloud)manifest ||= await this.stage(d,rev);
    const time=now(),date=day(),key=type+':'+(type==='daily'?date:time+':'+crypto.randomUUID());
    const meta={key,time,rev,...(this.cloud?{format:'linked-v1'}:{}),bytes:bytes(d),totals:totals(d),members:d.members.length};
    const list=await this.store.get('snapshots')||[];
    const all=[meta,...list.filter(s=>s.key!==key)];
    const keep=new Set(all.filter(s=>s.key.startsWith('before:')).slice(0,20).map(s=>s.key));
    const days=all.filter(s=>s.key.startsWith('daily:'));
    // Keep 31 daily copies, the most recent copy of each of 12 months and 5 years.
    for (const [prefix,count] of [[10,31],[7,12],[4,5]]) {
      const seen=new Set();
      for (const s of days) {
        const period=s.key.slice(6,6+prefix);
        if(seen.size<count && !seen.has(period)) {seen.add(period);keep.add(s.key);}
      }
    }
    const expired=all.filter(s=>!keep.has(s.key)).map(s=>s.key);
    await this.store.put({[key]:this.cloud?manifest:JSON.stringify(d),snapshots:all.filter(s=>keep.has(s.key))});
    if(expired.length) await this.store.delete(expired);
  }
  async backup(p) {
    const meta=(await this.store.get('snapshots')||[]).find(s=>s.key===p.key);
    check(meta && p.rev===meta.rev,'Snapshot has changed. Refresh first.',409);
    if(meta.format==='linked-v1')return this.expand(await this.store.get(meta.key),meta.rev);
    const record=validate(JSON.parse(await this.store.get(meta.key)));
    check(await hash(record)===meta.rev,'Snapshot verification failed.',503);
    return record;
  }
  async finish(intent) {
    const {id,actor,fingerprint,after,changes}=intent;
    await this.store.put({intent:null,head:after,['receipt:'+id]:{actor,fingerprint,after,changes}});
  }
  async current() {
    if(this.cloud)return this.cloudState();
    const record=await this.bin(),storedBytes=bytes(record),compressed=isPacked(record);
    const d=validate(await unpack(record)),rev=await hash(d);
    let intent=await this.store.get('intent');
    if(intent && intent.after===rev) {await this.finish(intent);intent=null;}
    const head=await this.store.get('head');
    check(!head || head===rev,'Unexpected external change. Writes paused. Compare the bin with the private backups.',409);
    if(!head){
      check(!this.env.EXPECTED_IMPORT_HASH || this.env.EXPECTED_IMPORT_HASH===rev,
        'Initial import differs from the verified backup. Check the destination and ledger before continuing.',409);
      await this.store.put('head',rev);
    }
    const state={d,rev,intent,storedBytes,compressed};
    if(this.wantCloud && !intent && await this.store.get('startup:active'))return this.migrate(state);
    return state;
  }
  async response(actor,{d,rev,intent,storedBytes,compressed},receipt) {
    const minutesEditors=await this.store.get('minutesEditors')||[];
    const result={actor,minutesEditor:minutesEditors.includes(actor),admin:isAdmin(actor),owner:actor===OWNER,revision:rev,data:view(d,actor),
      totals:totals(d),members:d.members.length,paid:d.membershipFees.length,time:now(),receipt,
      paused:!!intent,readOnly:this.env.WRITE_ENABLED!=='yes',
      imageBudget:this.cloud?24000:Math.max(0,Math.min(120000,Math.floor((this.limit-storedBytes-reserve-4000)/1000)*1000))};
    if(isAdmin(actor)) {
      result.finance=d.members.find(m=>m!==OWNER && isAdmin(m));
      result.chair=OWNER;
      const snapshots=await this.store.get('snapshots')||[];
      result.health={...(this.cloud?{backend:'sqlite',databaseBytes:this.store.sql?.databaseSize}:{}),bytes:storedBytes,plainBytes:bytes(d),compressed,limit:this.cloud?12000000:this.limit,lastBackup:snapshots[0]?.time,
        daily:snapshots.find(s=>s.key.startsWith('daily:'))?.time,
        lastCommit:d._commit, job:await this.store.get('job')};
      if(actor===OWNER) {
        result.minutesEditors=minutesEditors;
        result.snapshots=snapshots;
        result.pending=intent && {id:intent.id,when:intent.when,actor:intent.actor,changes:intent.changes};
        result.accessModes=await this.access.modes(d.members);
        result.active=d.members.filter(m=>m!==OWNER&&result.accessModes[m]!=='Disabled');
      }
    }
    return result;
  }
  async run(p,code,daily,ip) {
    const env=this.env;
    this.limit=Number(env.BIN_LIMIT_BYTES||100000);
    check(/^[a-f0-9]{24}$/i.test(env.JSONBIN_ID) && env.JSONBIN_ACCESS_KEY &&
      (/^[a-f0-9]{64}$/.test(env.OWNER_HASH) || invitation(env)) && Number.isInteger(this.limit) && this.limit>0 && this.limit<=MAX_RAW,
      'Service configuration incomplete.',503);
    this.cloud=!!await this.store.get('cutover:v1');
    this.wantCloud=env.LEDGER_BACKEND==='sqlite' && env.WRITE_ENABLED==='yes';
    if(!this.cloud)check(!await this.store.get('primary:v1'),'Check migration state.',503);
    const priorBin=await this.store.get('bin');
    check(!priorBin || priorBin===env.JSONBIN_ID,'Use a separate deployment for a different bin.',503);
    if(!code && !daily && p?.kind==='systemHealth')return this.verifyStartup();
    if(daily) {
      if(!priorBin)await this.store.put('bin',env.JSONBIN_ID);
      try {
        const {d,rev}=await this.current();
        await this.snapshot(d,rev,'daily');
        await this.store.put({bin:env.JSONBIN_ID,job:{ok:true,time:now()}});
        return {ok:true};
      } catch (e) {await this.store.put('job',{ok:false,time:now()});throw e;}
    }
    if(p.kind==='login')return this.access.login(p,ip);
    const invite=invitation(env);
    if(['setupInfo','enroll'].includes(p.kind))
      return this.access.setup(p,code,invite,()=>this.identify(code),()=>this.current());
    if(invite && await digest('elites-invite-v1:'+code)===invite[2])return this.activation(p,code,invite);
    const signed=await this.access.session(code,p.kind==='logout');
    if(p.kind==='logout')return {ok:true};
    if(p.kind==='keepAlive'){check(!!signed,'Session ended. Please sign in again.',401);return {ok:true};}
    const actor=signed||await this.identify(code);
    if(p.kind==='changePassword'){
      allow(!!signed);
      return this.access.change(actor,p,ip);
    }
    if(!priorBin) await this.store.put('bin',env.JSONBIN_ID);
    if(['issue','revoke'].includes(p.kind)) return this.manage(actor,p);
    // Remains usable by the owner during a JSONBin outage.
    if(p.kind==='backups') {allow(actor===OWNER);return {snapshots:await this.store.get('snapshots')||[]};}
    if(p.kind==='download') {allow(actor===OWNER);return {data:await this.backup(p)};}
    if(p.kind==='journal'||p.kind==='accessLog') {
      allow(actor===OWNER);
      const prefix=p.kind==='journal'?'receipt:':'access:';
      const events=await this.store.list({prefix,limit:100,...(p.cursor?{startAfter:prefix+p.cursor}:{})});
      return {events:[...events].map(([k,v])=>({id:k.slice(prefix.length),...v}))};
    }
    const canRecordMinutes=['minutes','removeMinutes'].includes(p.kind) &&
      (await this.store.get('minutesEditors')||[]).includes(actor);
    if(!['read','request','cancel','photo','profile'].includes(p.kind)) allow(isAdmin(actor)||canRecordMinutes);
    if(['restore','unlock','snapshot','reviewName'].includes(p.kind)) allow(actor===OWNER);
    const state=await this.current(),{d,rev,intent}=state;
    allow(d.members.includes(actor));
    if(p.kind==='read') return this.response(actor,state);
    if(p.kind==='snapshot') {await this.snapshot(d,rev,'before');return this.response(actor,state);}
    if(p.kind==='unlock') {
      check(intent && p.id===intent.id && rev===intent.before && p.revision===rev &&
        Date.now()-Date.parse(intent.when)>120000,'Verify the bin and wait at least two minutes before releasing.',409);
      await this.store.put({intent:null,['receipt:'+intent.id]:{abandoned:true,actor,when:now(),intent}});
      return this.response(actor,{...state,intent:null});
    }
    check(typeof p.id==='string' && uuid.test(p.id),'Transaction reference missing.');
    const fingerprint=await hash(p),prior=await this.store.get('receipt:'+p.id);
    if(prior) {
      check(!prior.abandoned && prior.actor===actor && prior.fingerprint===fingerprint,'Reference already used or cancelled. Review the ledger.',409);
      return this.response(actor,state,p.id);
    }
    check(env.WRITE_ENABLED==='yes','Read-only mode. No change saved.',403);
    if(env.EXPECTED_IMPORT_HASH)check(await this.store.get('startup:active'),
      'Initial backup verification is required before posting.',503);
    check(!intent,'A write awaits verification. Ask the chairperson to review it.',423);
    check(rev===p.revision,'Another change was saved first. Review the new records before re-entering.',409);
    let next=structuredClone(d),changes;
    if(p.kind==='restore') {
      check(!d.settings.closedThrough,'Reopen closed periods before restoring.');
      next=await this.backup(p.args);
      check(stable(next.members)===stable(d.members),'Roster differs. Use the private recovery procedure.');
      // Keep account identity independent from a financial rollback.
      if(d.settings.directory)next.settings.directory=d.settings.directory;
      else delete next.settings.directory;
      changes=[{by:actor,when:now(),action:'RESTORE',ref:p.id,from:p.args.key,before:totals(d),after:totals(next)}];
      next.editLog.push({...changes[0],category:'snapshot',member:'SYSTEM',before:JSON.stringify(totals(d)),after:JSON.stringify(totals(next))});
    } else changes=apply(next,actor,p,canRecordMinutes);
    next._commit={id:p.id,by:actor,when:now()};
    if(this.cloud){
      const after=await hash(next);
      const manifest=await this.stage(next,after);
      await this.snapshot(d,rev,'before',state.manifest);
      // One SQLite transaction commits the ledger, revision and replay receipt.
      await this.store.put({'primary:v1':manifest,head:after,
        approvedNames:Object.fromEntries(next.members.filter(m=>next.settings.directory?.[m]?.display).map(m=>[m,next.settings.directory[m].display])),['receipt:'+p.id]:{actor,fingerprint,after,changes}});
      return this.response(actor,await this.cloudState(),p.id);
    }
    check(!this.wantCloud,'Cloud migration not verified. Posting paused.',503);
    const stored=await pack(next,this.limit,env.BIN_COMPRESSION==='gzip');
    const size=bytes(stored);
    check(size<=this.limit,'Storage limit reached. No write sent. Review attachments or capacity.',413);
    const addsImage=(p.kind==='request' && p.args.screenshot) ||
      (['photo','addMember'].includes(p.kind) && p.args.photo);
    check(!addsImage || size<=this.limit-reserve || size<state.storedBytes,
      'This image would use space reserved for entries. Try a smaller crop. Nothing was sent to storage.',413);
    const after=await hash(next);
    const pending={id:p.id,actor,fingerprint,before:rev,after,changes,when:now()};
    // Persist before the external request. A crash or timeout must not trigger a blind second PUT.
    await this.snapshot(d,rev,'before');
    await this.store.put('intent',pending);
    try {await this.bin(stored);}
    catch(e) {
      if(e.definite) {await this.store.put('intent',null);throw e;}
      // An ambiguous transport outcome is resolved only by a fresh read below.
    }
    const actual=await this.current();
    check(actual.rev===after,'Save unconfirmed. Writes paused for review.',423);
    return this.response(actor,actual,p.id);
  }
}

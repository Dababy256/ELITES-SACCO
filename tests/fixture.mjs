import {Ledger,digest} from '../worker/index.mjs';
import {OWNER,FINANCE,validate} from '../worker/ledger.mjs';

export const member='Example Member', code='a'.repeat(48);
export function sample(){
  return validate({
    members:[OWNER,FINANCE,member],
    [OWNER]:{contributions:[{amt:80000,month:'2024-02',date:'2024-02-07'}],loans:[]},
    [FINANCE]:{contributions:[],loans:[]},
    [member]:{contributions:[],loans:[{amt:100000,type:'LOAN',date:'2026-07-17'},
      {type:'REPAYMENT',date:'2026-08-17',amt:105000,loanId:'1'}]},
    settings:{monthlyTarget:100000},
    minutes:[{title:'Older meeting',body:'First',date:'2025-03-20'},{title:'Recent meeting',body:'Second',date:'2025-05-20'}],
    expenses:[{amt:1250,date:'2024-03-10',reason:'Admin only'}]
  });
}
class Memory {
  db=new Map();
  async get(k){return structuredClone(this.db.get(k));}
  async put(k,v){
    if(typeof k==='string') this.db.set(k,structuredClone(v));
    else for(const [key,value] of Object.entries(k))this.db.set(key,structuredClone(value));
  }
  async delete(keys){keys.forEach(k=>this.db.delete(k));}
  async list({prefix,startAfter,limit}){
    return new Map([...this.db].sort().filter(([k])=>k.startsWith(prefix)&&(!startAfter||k>startAfter)).slice(0,limit));
  }
}
export async function fixture(){
  const storage=new Memory();
  const env={JSONBIN_ID:'0'.repeat(24),JSONBIN_ACCESS_KEY:'mock'.repeat(15),OWNER_HASH:await digest(code),
    APP_ORIGIN:'http://127.0.0.1',WRITE_ENABLED:'yes',BIN_LIMIT_BYTES:'1000000'};
  const f={storage,env,record:sample(),writes:0};
  const bin=async value=>{
    if(value){f.record=structuredClone(value);f.writes++;}
    return structuredClone(f.record);
  };
  f.restart=()=>{f.worker=new Ledger({storage},env);f.worker.bin=bin;};
  f.restart();
  f.call=async (p={kind:'read'},key=code)=>{
    const r=await f.worker.fetch(new Request('https://testing.invalid/v1',{method:'POST',
      headers:{Authorization:'Bearer '+key},body:JSON.stringify(p)}));
    return {status:r.status,...await r.json()};
  };
  f.issue=async (name,minutesEditor=false)=>{
    const {code}=await f.call({kind:'issue',member:name,minutesEditor});
    const result=await f.call({kind:'enroll',password:'Sample suite river glass pencil'},code);
    if(result.status!==200)throw Error(result.error);
    return result.token;
  };
  f.command=async (kind,args,key=code)=>({kind,args,revision:(await f.call(undefined,key)).revision,id:crypto.randomUUID()});
  f.submit=async (kind,args,key=code)=>f.call(await f.command(kind,args,key),key);
  return f;
}

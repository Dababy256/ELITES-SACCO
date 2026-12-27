// Downloads only. No JSONBin reads, writes or automatic restores.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {canonical} from '../worker/packing.mjs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {createInterface} from 'node:readline/promises';
import {validate,OWNER} from '../worker/ledger.mjs';
const origin=process.argv[2];
if(!/^https:\/\/elites-ledger\.[a-z0-9-]+\.workers\.dev$/.test(origin)) throw Error('Use the verified Worker origin, with no trailing slash.');
if(!process.stdin.isTTY)throw Error('Run from a private terminal.');
console.log('Verify the destination against your Cloudflare dashboard before entering your details:',origin);
const rl=createInterface({input:process.stdin,output:process.stdout,terminal:true});
let closeSession;
try{
  const prompt=rl._writeToOutput;
  let token;
  const legacy=process.argv[3]==='--legacy';
  process.stdout.write(legacy?'Personal code (hidden): ':'Chairperson password (hidden): ');
  rl._writeToOutput=()=>{};
  let secret;
  try{secret=await rl.question('');}finally{rl._writeToOutput=prompt;console.log();}
  const api=async body=>{
    const r=await fetch(origin+'/v1',{method:'POST',headers:{Origin:'https://dababy256.github.io',
      ...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error'});
    if(!r.ok)throw Error('Recovery failed: '+r.status);
    return r.json();
  };
  if(legacy)token=secret.trim();
  else {
    token=(await api({kind:'login',name:OWNER,password:secret})).token;
    closeSession=()=>api({kind:'logout'});
  }
  secret='';
  const {snapshots}=await api({kind:'backups'});
  console.table(snapshots.map(s=>({time:s.time,members:s.members,cash:s.totals.netCash,rev:s.rev.slice(0,12)})));
  const index=await rl.question('Which row to download? Enter to cancel: ');
  if(/^\d+$/.test(index)&&snapshots[index]){
    const {key,rev}=snapshots[index];
    const {data}=await api({kind:'download',key,rev});
    const verified=value=>createHash('sha256').update(canonical(validate(value))).digest('hex')===rev;
    if(!verified(data))throw Error('Downloaded record does not match the selected revision.');
    const dir=join(homedir(),'Elites-Private');
    await mkdir(dir,{recursive:true,mode:0o700});
    const path=join(dir,'recovered-'+rev.slice(0,12)+'-'+Date.now()+'.json');
    await writeFile(path,JSON.stringify(data),{mode:0o600,flag:'wx'});
    if(!verified(JSON.parse(await readFile(path,'utf8'))))throw Error('Local copy failed verification.');
    console.log('Downloaded and verified',path);
  }
}finally{rl.close();if(closeSession)await closeSession().catch(()=>console.warn('Sign-out could not be confirmed.'));}

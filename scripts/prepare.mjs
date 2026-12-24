// Offline by design. Run on a trusted device with a raw export from the JSONBin dashboard.
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {validate,totals,object,check} from '../worker/ledger.mjs';

export function prepare(input) {
  const copy=structuredClone(input);
  const record=copy.members?copy:copy.record;
  check(Array.isArray(record?.members),'No member roster in export.');
  let removed=0;
  for(const m of record.members){
    check(typeof m==='string' && Object.hasOwn(record,m) && object(record[m]),'Missing account. Check the roster.');
    if(Object.hasOwn(record[m],'pin')){delete record[m].pin;removed++;}
  }
  const clean=validate(record);
  const count=k=>clean.members.reduce((n,m)=>n+clean[m][k].length,0);
  const summary={
    members:clean.members.length,contributions:count('contributions'),loanEntries:count('loans'),
    requests:clean.requests.length,minutes:clean.minutes.length,removedPINs:removed,
    bytes:Buffer.byteLength(JSON.stringify(clean)),monthlyTarget:clean.settings.monthlyTarget,
    membershipFee:clean.settings.membershipFee,totals:totals(clean)
  };
  return {clean,summary};
}
export async function saveImport(path,home=homedir()){
  const root=join(home,'Elites-Private');
  await mkdir(root,{recursive:true,mode:0o700});
  const dir=await mkdtemp(join(root,'import-'));
  const write=(file,body)=>writeFile(join(dir,file),body,{flag:'wx',mode:0o600});
  const source=await readFile(path);
  await write('original.json',source);
  const backup=await readFile(join(dir,'original.json'));
  check(backup.equals(source),'Original backup failed verification.');
  const {clean,summary}=prepare(JSON.parse(backup.toString('utf8').replace(/^\uFEFF/,'')));
  await write('ledger.json',JSON.stringify(clean));
  const verified=prepare(JSON.parse(await readFile(join(dir,'ledger.json'),'utf8')));
  check(JSON.stringify(verified.clean)===JSON.stringify(clean),'Prepared copy verification failed.');
  summary.originalSHA256=createHash('sha256').update(backup).digest('hex');
  await write('summary.json',JSON.stringify(summary,null,2));
  return {dir,summary};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try{
    if(!process.argv[2])throw Error('Supply the path to a raw JSONBin export.');
    const {dir,summary}=await saveImport(process.argv[2]);
    console.log('Private copies saved in',dir);
    console.table(summary.totals);
    console.log({...summary,totals:undefined});
    console.log('Check the member count, target and cash against the signed records before switching. Keep original.json private.');
    if(Number(summary.monthlyTarget)===100000)console.warn('Review the monthly target from July 2026. The old app displayed 150,000 when the stored value was 100,000.');
  }catch(e){
    console.error(e instanceof SyntaxError?'Invalid JSON export. No upload attempted.':e.message);
    process.exitCode=1;
  }
}

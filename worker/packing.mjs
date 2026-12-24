// JSONBin holds a single versioned JSON record. Local backups stay plain JSON.
import {check,object} from './ledger.mjs';

const utf8=new TextEncoder();
export const bytes=value=>utf8.encode(JSON.stringify(value)).byteLength;
export const canonical=value=>JSON.stringify(value,(_,v)=>object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export const FORMAT='elites-sacco.gzip-v1';
export const MAX_RAW=1_000_000;
export function isPacked(value){
  return object(value) && value.format===FORMAT;
}
export function checkEnvelope(value){
  check(isPacked(value) && Object.keys(value).length===3 &&
    Number.isSafeInteger(value.bytes) && value.bytes>0 && value.bytes<=MAX_RAW &&
    typeof value.payload==='string' && value.payload.length<=MAX_RAW &&
    value.payload.length%4===0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(value.payload),
    'Check the compressed backup format.',502);
}
export async function pack(d,limit,enabled) {
  const raw=utf8.encode(JSON.stringify(d));
  check(raw.length<=MAX_RAW,'Uncompressed ledger limit reached. Review storage before posting.',413);
  if(!enabled || raw.length < limit*0.8)return d;
  const stream=new Response(raw).body.pipeThrough(new CompressionStream('gzip'));
  const data=new Uint8Array(await new Response(stream).arrayBuffer());
  let payload='';
  // Each chunk except the last must contain a multiple of three bytes.
  for(let i=0;i<data.length;i+=24576)payload+=btoa(String.fromCharCode(...data.subarray(i,i+24576)));
  const wrapped={format:FORMAT,bytes:raw.length,payload};
  if(bytes(wrapped)>=raw.length)return d;
  // Round trip before any remote write.
  const restored=await unpack(wrapped);
  check(JSON.stringify(restored)===JSON.stringify(d),'Compression failed verification.',503);
  return wrapped;
}
export async function unpack(value) {
  if(!isPacked(value))return value;
  checkEnvelope(value);
  try{
    const gzip=Uint8Array.from(atob(value.payload),c=>c.charCodeAt(0));
    const reader=new Response(gzip).body.pipeThrough(new DecompressionStream('gzip')).getReader();
    const data=new Uint8Array(value.bytes);
    let offset=0;
    for(;;){
      const {value:chunk,done}=await reader.read();
      if(done)break;
      if(offset+chunk.length>data.length){await reader.cancel();throw Error();}
      data.set(chunk,offset);offset+=chunk.length;
    }
    if(offset!==data.length)throw Error();
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
  }catch{check(false,'Cannot verify compressed ledger. Use a verified backup.',502);}
}

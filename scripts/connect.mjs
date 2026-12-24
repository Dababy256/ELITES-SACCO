import {writeFile} from 'node:fs/promises';
const origin=process.argv[2]?.trim().replace(/\/$/,'');
if(!/^https:\/\/elites-ledger\.[a-z0-9-]+\.workers\.dev$/.test(origin))
  throw Error('Expected the HTTPS workers.dev address for elites-ledger from the verified Cloudflare deployment.');
await writeFile(new URL('../config.js',import.meta.url),'// Public service address only.\nconst WORKER_ORIGIN = '+JSON.stringify(origin)+';\n');
console.log('Updated config.js locally. Verify the hostname before publishing.');

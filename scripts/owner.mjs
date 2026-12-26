import {randomBytes,createHash} from 'node:crypto';
if(!process.stdout.isTTY||process.env.CI) throw Error('Use a private interactive terminal, never a CI log.');
const code=randomBytes(24).toString('hex');
console.log('Save the chairperson code in a password manager. Never commit or share it.\n'+code);
console.log('Use only the following digest for the Worker secret OWNER_HASH\n'+createHash('sha256').update(code).digest('hex'));

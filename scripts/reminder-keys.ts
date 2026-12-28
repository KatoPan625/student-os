import { randomBytes } from 'node:crypto';
import { generateVAPIDKeys } from 'web-push';

// Prints a new set for one deployment. Nothing is saved, so copy both parts before closing the terminal.
const { publicKey, privateKey } = generateVAPIDKeys();
const secret = randomBytes(32).toString('hex');
const url = new URL('/api/reminders', process.argv[2] ?? 'https://panstudentos.vercel.app').href;
console.log(`1. Vercel > Settings > Environment Variables (Production), rồi Redeploy:

VAPID_PUBLIC_KEY=${publicKey}
VAPID_PRIVATE_KEY=${privateKey}
REMINDER_SECRET=${secret}

2. Supabase > SQL Editor, chạy một lần:

delete from vault.secrets where name in ('reminder_url', 'reminder_secret');
select vault.create_secret('${url}', 'reminder_url'), vault.create_secret('${secret}', 'reminder_secret');
`);

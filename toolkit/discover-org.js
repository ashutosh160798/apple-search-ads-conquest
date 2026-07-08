// Mints a token and calls /acls to discover the orgId(s) these creds can access.
// The /acls endpoint does not require the X-AP-Context org header.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeClientSecret, requestAccessToken } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const cfg = {
  clientId: process.env.ASA_CLIENT_ID,
  teamId: process.env.ASA_TEAM_ID,
  keyId: process.env.ASA_KEY_ID,
  privateKeyPem: fs.readFileSync(process.env.ASA_PRIVATE_KEY_PATH || path.join(ROOT, 'secrets', 'private-key.pem'), 'utf8'),
};

const clientSecret = makeClientSecret(cfg);
const tok = await requestAccessToken({ clientId: cfg.clientId, clientSecret });

const res = await fetch('https://api.searchads.apple.com/api/v5/acls', {
  headers: { Authorization: `Bearer ${tok.access_token}` },
});
const text = await res.text();
if (!res.ok) {
  console.error(`/acls failed (${res.status}): ${text}`);
  process.exit(1);
}
const json = JSON.parse(text);
console.log('Accessible orgs:');
for (const acl of json.data || []) {
  console.log(`  orgId=${acl.orgId}  "${acl.orgName}"  roles=${(acl.roleNames || []).join(',')}  currency=${acl.currency}  tz=${acl.timeZone}`);
}

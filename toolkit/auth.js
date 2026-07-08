// Apple Search Ads API — OAuth2 client-credentials auth.
// Mints an ES256 client-secret JWT from your private key, exchanges it for a
// short-lived access token, and caches the token to disk until it expires.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TOKEN_CACHE = path.join(ROOT, 'secrets', '.token-cache.json');

const AUDIENCE = 'https://appleid.apple.com';
const TOKEN_URL = 'https://appleid.apple.com/auth/oauth2/token';

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

/**
 * Build a signed client-secret JWT (ES256). Valid up to 180 days, but we
 * default to a short window since we mint it fresh on demand.
 */
export function makeClientSecret({ clientId, teamId, keyId, privateKeyPem, ttlSeconds = 86400 * 180 }) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid: keyId };
  const payload = {
    sub: clientId,
    aud: AUDIENCE,
    iat: now,
    exp: now + ttlSeconds,
    iss: teamId,
  };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: privateKeyPem,
    dsaEncoding: 'ieee-p1363', // JOSE requires raw r||s, not DER
  });
  return `${signingInput}.${b64url(signature)}`;
}

/**
 * Exchange the client-secret JWT for an access token.
 * Returns { access_token, token_type, expires_in }.
 */
export async function requestAccessToken({ clientId, clientSecret }) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'client_credentials',
    scope: 'searchadsorg',
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Host: 'appleid.apple.com',
    },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Token request failed (${res.status}): ${text}`);
  }
  return res.json();
}

function loadConfig() {
  const env = process.env;
  const clientId = env.ASA_CLIENT_ID;
  const teamId = env.ASA_TEAM_ID;
  const keyId = env.ASA_KEY_ID;
  const orgId = env.ASA_ORG_ID;
  const keyPath = env.ASA_PRIVATE_KEY_PATH || path.join(ROOT, 'secrets', 'private-key.pem');

  const missing = [];
  if (!clientId) missing.push('ASA_CLIENT_ID');
  if (!teamId) missing.push('ASA_TEAM_ID');
  if (!keyId) missing.push('ASA_KEY_ID');
  if (!orgId) missing.push('ASA_ORG_ID');
  if (missing.length) {
    throw new Error(
      `Missing required env vars: ${missing.join(', ')}. ` +
      `Copy .env.example to .env and fill in the values from the Search Ads UI, ` +
      `then run with: node --env-file=.env src/asa.js ...`
    );
  }
  if (!fs.existsSync(keyPath)) {
    throw new Error(`Private key not found at ${keyPath}`);
  }
  return { clientId, teamId, keyId, orgId, privateKeyPem: fs.readFileSync(keyPath, 'utf8') };
}

/**
 * Returns a valid access token + orgId, using an on-disk cache to avoid
 * re-minting on every call. Refreshes 5 minutes before expiry.
 */
export async function getToken() {
  const cfg = loadConfig();

  try {
    const cached = JSON.parse(fs.readFileSync(TOKEN_CACHE, 'utf8'));
    if (cached.orgId === cfg.orgId && cached.expiresAt - 300_000 > Date.now()) {
      return { accessToken: cached.access_token, orgId: cfg.orgId };
    }
  } catch { /* no cache yet */ }

  const clientSecret = makeClientSecret(cfg);
  const tok = await requestAccessToken({ clientId: cfg.clientId, clientSecret });
  const record = {
    ...tok,
    orgId: cfg.orgId,
    expiresAt: Date.now() + tok.expires_in * 1000,
  };
  fs.writeFileSync(TOKEN_CACHE, JSON.stringify(record, null, 2), { mode: 0o600 });
  return { accessToken: tok.access_token, orgId: cfg.orgId };
}

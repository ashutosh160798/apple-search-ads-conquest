# Setup — credentials & toolkit

The toolkit talks to the **Apple Ads Campaign Management API v5** using OAuth2
(an ES256 client-secret JWT → short-lived access token). All amounts are in your
**account currency** (set `ASA_CURRENCY`).

## 1. Generate a keypair (local, one-time)

```bash
cd toolkit && mkdir -p secrets && umask 077
openssl ecparam -genkey -name prime256v1 -noout -out secrets/private-key.pem
openssl ec -in secrets/private-key.pem -pubout -out secrets/public-key.pem
chmod 600 secrets/private-key.pem
```

The **private key never leaves your machine** (git-ignored). Only the public key
goes to Apple.

## 2. Create an API user (Search Ads UI)

You must be an **Account Admin**. In [Apple Ads](https://ads.apple.com) →
**Account Settings** (gear) → **User Management** → **Invite Users**:

1. Enter a name + an email you control (a plus-alias like `you+asaapi@domain.com`
   keeps it distinct from your admin login).
2. Choose role **API Account Manager** (read + write — required for creating
   campaigns and changing bids). "API Account Read Only" blocks writes.
3. Submit.

> Note: the older "upload public key" field under the **API** tab only appears
> **after** an API user with an API role exists. The API tab's "Service Provider"
> list is a *different* mechanism (granting access to registered partner companies)
> — not what you want here.

## 3. Upload the public key → get IDs

Under **Account Settings → API**, upload the contents of
`secrets/public-key.pem`. Apple returns three values:
- **Client ID** → `ASA_CLIENT_ID`
- **Team ID** → `ASA_TEAM_ID`
- **Key ID** → `ASA_KEY_ID`

## 4. Configure `.env`

```bash
cp toolkit/.env.example .env      # at the repo root
# fill in ASA_CLIENT_ID / ASA_TEAM_ID / ASA_KEY_ID and ASA_CURRENCY
```

## 5. Discover your Org ID + verify

Your `orgId` and account currency come straight from the API — no need to hunt in
the UI:

```bash
node --env-file=.env toolkit/discover-org.js   # prints orgId, name, roles, currency
# put the orgId into .env as ASA_ORG_ID, then:
node --env-file=.env toolkit/asa.js test       # → ✅ Authenticated
```

## Security
`.env`, `secrets/`, and the token cache are git-ignored. Never commit them, and
never put the private key or credentials into a cloud/CI config that others can read.

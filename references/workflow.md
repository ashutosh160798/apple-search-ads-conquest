# Conquest campaign workflow (detailed)

The strategy: **bid on competitor app brand-names** so that a user who discovers a
rival via its TikTok/Instagram ads, then searches that rival's name in the App
Store, sees *your* app at the top and converts instead. You "steal" high-intent
demand that competitors paid to create.

All amounts below are in your **account currency** (`ASA_CURRENCY`). Pick numbers
sensible for that currency and your market — the examples use USD.

## Phase 1 — Understand the app

Fetch the app's App Store listing (WebFetch on `https://apps.apple.com/<cc>/app/id<ADAMID>`)
and note: category, subtitle, core features, positioning, price, and any competitors
named in the description. This defines which niches to conquest.

Record the numeric **adamId** (the `id...` in the URL).

## Phase 2 — Research competitors (dispatch a subagent)

Use `references/competitor-research-prompt.md` as the subagent prompt. Goal: a list
of apps **currently marketing heavily on TikTok/Instagram** in the app's niches —
those generate the App Store brand searches conquest feeds on. Output:
- New conquest brand keywords (with spelling/spacing variants + "<name> app"),
  tiered by search-demand / marketing intensity.
- Which competitors are dormant vs active.

## Phase 3 — Build the keyword set

Assemble a `keywords.json` (array of `{ text, matchType, bidAmount }`, EXACT match,
`bidAmount.currency` = account currency). Three buckets:
1. **Competitor brands** — the researched rivals + variants.
2. **Generics** — category terms (e.g. "calorie tracker", "workout app") at lower bids.
3. **Brand-defense** — YOUR OWN app name + variants + the common misspelling. Cheap,
   and stops competitors intercepting your own TikTok-driven searches.

**Bid heuristic:** to target a CPA, start bids near `target_CPA × expected tap→install rate`.
E.g. target CPA $6 at a 30% conversion rate → ~$1.80 cost-per-tap → bid ~$2. Keep
brand-defense slightly lower (high relevance wins cheaply). Don't over-bid on day one.

## Phase 4 — Create the campaign

Fill a `campaign.json` (see `templates/campaign.example.json`) with the adamId,
target countries, daily budget, default bid, and the keywords file. Then:

```bash
node --env-file=.env toolkit/create-conquest.js campaign.json
```

This creates campaign → ad group → keywords in one shot. **Keep `startPaused: true`**
so nothing spends until you've reviewed:

```bash
node --env-file=.env toolkit/asa.js keywords <campaignId> <adGroupId>
```

One campaign per country/region is the clean structure (budgets and bids differ by market).

## Phase 5 — Go live

```bash
node --env-file=.env toolkit/asa.js campaign-status <campaignId> ENABLED
```

Expect a **ramp-up / learning period** of several days — early spend is small and
CPA is noisy. Don't prune keywords or judge performance on the first few days.

## Phase 6 — Daily audit automation

Set your target CPA and brand prefixes in `.env`:
```
ASA_TARGET_CPA=6
ASA_BRAND_PREFIXES=myapp,my app
```
Test it, then schedule a **local cron** (not a cloud job — the audit needs your
local private key):
```bash
node --env-file=.env toolkit/daily-audit.js         # test run
crontab -e
# 0 9 * * *  /absolute/path/to/toolkit/daily-audit.sh   # 9am local, daily
```
It writes `reports/asa-<date>.md` and (on macOS) a desktop notification listing
action-flags: over-target CPA, wasteful keywords (spend, no installs), winners to
scale, and brand-defense CPT spikes.

## Ongoing optimization (data-driven, after ramp)
- **Winners** (CPA below target, ≥2 installs) → raise bids / add variants.
- **Waste** (spend, 0 installs, competitor confirmed dormant) → pause.
- **Over-target CPA** → lower bids toward `target_CPA × conversion_rate`.
- **Zero-impression keywords** on a *new* campaign = noise, not signal — wait for data.

## CLI quick reference
| Command | Purpose |
|---|---|
| `asa.js test` | verify auth |
| `asa.js campaigns` | list campaigns |
| `asa.js campaign-report [start] [end]` | per-campaign metrics |
| `asa.js adgroups <cId>` | list ad groups |
| `asa.js keywords <cId> <agId>` | list keywords |
| `asa.js keyword-report <cId> [s] [e]` | keyword performance |
| `asa.js searchterms <cId> [s] [e]` | search-term discovery |
| `asa.js add-keywords <cId> <agId> <file.json>` | bulk-add keywords |
| `asa.js set-bid <cId> <agId> <kwId> <amount>` | change a bid |
| `asa.js keyword-status <cId> <agId> <kwId> <ACTIVE\|PAUSED>` | pause/enable keyword |
| `asa.js campaign-status <cId> <ENABLED\|PAUSED>` | pause/enable campaign |
| `asa.js campaign-budget <cId> <amount>` | set daily budget |
| `create-conquest.js <config.json>` | one-shot campaign+adgroup+keywords |
| `daily-audit.js` | write dated audit report + flags |

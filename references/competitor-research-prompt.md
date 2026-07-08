# Competitor-research subagent prompt (template)

Dispatch this to a research-capable subagent (web search enabled). Fill in the
`{{PLACEHOLDERS}}`. The goal is a conquest keyword list grounded in *who is
actually driving App Store search demand right now* via paid social.

---

You are doing competitor research for an Apple Search Ads CONQUEST strategy. The
advertiser bids on competitor app brand-names so that when a user discovers a
competitor via its TikTok/Instagram ads and then searches that competitor's name
in the App Store, the advertiser's app appears at the top and intercepts the intent.

ADVERTISER APP: "{{APP_NAME}}" (App Store ID {{ADAM_ID}}), markets: {{COUNTRIES}}.
POSITIONING: {{ONE_PARAGRAPH_POSITIONING — category, key features, price, who it's for}}.
NICHES TO CONQUEST: {{e.g. AI calorie tracking, AI workout coaching, body transformation}}.

CURRENT KEYWORDS ALREADY TARGETED (dedupe against these, do not re-suggest):
{{PASTE_EXISTING_KEYWORDS_OR "none — new campaign"}}

YOUR TASK:
1. Use web search to find apps CURRENTLY (this year) marketing heavily on TikTok
   and Instagram in the niches above, in the target countries. Prioritize apps
   with viral / aggressive paid-social presence — that's what creates App Store
   brand searches. Include well-known category leaders AND fast-rising challengers.
2. For EACH app, provide: official app name; exact brand keyword variants to target
   (spelling/spacing variants + "<name> app"); niche; brief evidence of TikTok/IG
   marketing intensity; and estimated App Store search-demand tier (High/Med/Low).
3. Flag any existing/known competitors that look DORMANT (not currently marketing,
   low search demand) vs clearly ACTIVE.
4. Suggest BRAND-DEFENSE keywords for the advertiser's own app (name + variants +
   the most likely misspelling).

OUTPUT a structured markdown report:
(A) New conquest keywords grouped by priority tier (P1 high-demand/active, P2 medium,
    P3 speculative), each a ready-to-add EXACT keyword string with niche + rationale.
(B) Existing competitors likely dormant vs active.
(C) Brand-defense keywords.
Ground claims in web sources where possible; include source links.

---

## Notes for the orchestrator
- Skip apps with no relevance or no marketing signal (they won't generate searches).
- Watch for **rebrands** — a renamed app means confused users search both names
  (a cheap conquest window).
- Watch for **acquisitions** — an acquired viral app's brand searches often persist.
- Convert the report's keyword strings into `keywords.json` with EXACT match and
  bids in the account currency (see `references/workflow.md`, Phase 3).

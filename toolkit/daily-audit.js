// Generic daily ASA audit. Discovers all campaigns via the API, pulls 7-day +
// yesterday performance for each, plus keyword-level for ENABLED campaigns, and
// raises action-flags against a target CPA. Writes a dated markdown report to
// reports/ and prints a summary. App-agnostic — no hardcoded campaign IDs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { asa } from './client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REPORTS = path.join(ROOT, 'reports');

// ---- tunable thresholds (account currency). Set in .env. ----
const TARGET_CPA = Number(process.env.ASA_TARGET_CPA || 0);          // 0 = don't flag on CPA
const WASTE_SPEND = Number(process.env.ASA_WASTE_SPEND || 500);       // spend w/ 0 installs → waste
const BRAND_CPT_ALERT = Number(process.env.ASA_BRAND_CPT_ALERT || 200);
const WINNER_CPA = Number(process.env.ASA_WINNER_CPA || (TARGET_CPA || 500));
// Comma-separated prefixes identifying YOUR brand-defense keywords, e.g. "fit ang,fitang".
const BRAND_PREFIXES = (process.env.ASA_BRAND_PREFIXES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => iso(new Date(Date.now() - n * 86400_000));
const num = (v) => Number(v || 0);
const spendOf = (t) => num(t?.localSpend?.amount);
const instOf = (t) => num(t?.totalInstalls ?? t?.installs);
const fmt = (n) => n.toFixed(2);

function selector(start, end) {
  return {
    startTime: start, endTime: end,
    selector: { orderBy: [{ field: 'localSpend', sortOrder: 'DESCENDING' }], pagination: { offset: 0, limit: 1000 } },
    timeZone: 'ORTZ', returnRowTotals: true, returnRecordsWithNoMetrics: false,
  };
}

const start7 = daysAgo(7);
const yesterday = daysAgo(1);
const end = daysAgo(0);
const flags = [];
const lines = [];
const log = (s) => lines.push(s);
const isBrand = (t) => BRAND_PREFIXES.some((p) => t.toLowerCase().startsWith(p));

log(`# ASA Daily Audit — ${end}`);
log(`Window: last 7 days (${start7} → ${end}). Target CPA ${TARGET_CPA || '(unset)'}.`);

const campaigns = await asa.listCampaigns();
const campRows = await asa.campaignReport(selector(start7, end));
const yRows = await asa.campaignReport(selector(yesterday, end));

log(`\n## Campaigns (7-day)`);
log(`| Campaign | Status | Spend | Taps | Installs | CPA | CR |`);
log(`|---|---|---|---|---|---|---|`);
for (const c of campaigns) {
  const row = campRows.find((r) => String(r.metadata?.campaignId) === String(c.id));
  const t = row?.total || {};
  const spend = spendOf(t), taps = num(t.taps), inst = instOf(t);
  const cpa = inst ? spend / inst : null;
  const cr = taps ? (inst / taps) * 100 : 0;
  log(`| ${c.name} | ${c.status} | ${fmt(spend)} | ${taps} | ${inst} | ${cpa ? fmt(cpa) : '—'} | ${cr.toFixed(1)}% |`);

  if (c.status !== 'ENABLED') continue;
  if (TARGET_CPA && cpa && cpa > TARGET_CPA) flags.push(`⚠️ ${c.name} 7d CPA ${fmt(cpa)} exceeds target ${TARGET_CPA}.`);
  if (spend > 0 && inst === 0) flags.push(`🚨 ${c.name} spent ${fmt(spend)} in 7d with 0 installs.`);
  const ySpend = spendOf(yRows.find((r) => String(r.metadata?.campaignId) === String(c.id))?.total);
  const budget = num(c.dailyBudgetAmount?.amount);
  if (budget && ySpend >= budget * 0.95) flags.push(`📈 ${c.name} hit ~budget cap yesterday (${fmt(ySpend)} of ${fmt(budget)}) — delivery constrained.`);

  // keyword-level for this ENABLED campaign
  const kwRows = await asa.keywordReport(c.id, selector(start7, end));
  const kws = kwRows.map((r) => {
    const kt = r.total || {};
    const spend2 = spendOf(kt), taps2 = num(kt.taps), inst2 = instOf(kt);
    return { text: r.metadata?.keyword || '?', spend: spend2, taps: taps2, inst: inst2, cpa: inst2 ? spend2 / inst2 : null, cpt: taps2 ? spend2 / taps2 : 0 };
  }).filter((k) => k.spend > 0 || k.taps > 0);

  if (kws.length) {
    log(`\n### ${c.name} keywords with activity`);
    log(`| Keyword | Spend | Taps | Installs | CPA | CPT |`);
    log(`|---|---|---|---|---|---|`);
    for (const k of kws.sort((a, b) => b.spend - a.spend)) {
      log(`| ${k.text} | ${fmt(k.spend)} | ${k.taps} | ${k.inst} | ${k.cpa ? fmt(k.cpa) : '—'} | ${fmt(k.cpt)} |`);
    }
  }
  for (const k of kws) {
    if (k.spend >= WASTE_SPEND && k.inst === 0) flags.push(`🚨 Waste: "${k.text}" (${c.name}) spent ${fmt(k.spend)} / ${k.taps} taps / 0 installs — pause candidate.`);
    if (TARGET_CPA && k.cpa && k.cpa > TARGET_CPA * 1.5) flags.push(`⚠️ High CPA: "${k.text}" (${c.name}) ${fmt(k.cpa)} — consider lowering bid.`);
    if (k.cpa && k.cpa <= WINNER_CPA && k.inst >= 2) flags.push(`✅ Winner: "${k.text}" (${c.name}) ${fmt(k.cpa)} CPA (${k.inst} installs) — bid-up / scale candidate.`);
    if (isBrand(k.text) && k.cpt > BRAND_CPT_ALERT) flags.push(`🛡️ Brand-defense CPT high: "${k.text}" ${fmt(k.cpt)}/tap — a competitor may be conquesting your brand.`);
  }
}

log(`\n## 🔔 Action flags`);
if (flags.length) for (const f of flags) log(`- ${f}`);
else log(`- None. Nothing needs action today.`);

const report = lines.join('\n');
fs.mkdirSync(REPORTS, { recursive: true });
fs.writeFileSync(path.join(REPORTS, `asa-${end}.md`), report);
fs.writeFileSync(path.join(REPORTS, 'latest-flags.txt'), flags.join('\n'));
console.log(report);

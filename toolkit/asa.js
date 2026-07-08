#!/usr/bin/env node
// Apple Search Ads CLI. Run with env loaded:
//   node --env-file=.env src/asa.js <command> [args]
import fs from 'node:fs';
import { asa } from './client.js';
import { getToken } from './auth.js';

const [, , cmd, ...args] = process.argv;

// --- helpers ---------------------------------------------------------------
function daysAgo(n) {
  const d = new Date(Date.now() - n * 86400_000);
  return d.toISOString().slice(0, 10);
}
const today = () => new Date().toISOString().slice(0, 10);

function money(micros) {
  if (micros == null) return '—';
  const v = typeof micros === 'object' ? Number(micros.amount) : Number(micros);
  return v.toFixed(2);
}

function table(rows, cols) {
  if (!rows.length) { console.log('(no rows)'); return; }
  const widths = cols.map((c) => Math.max(c.label.length, ...rows.map((r) => String(c.get(r) ?? '').length)));
  const line = (cells) => cells.map((c, i) => String(c ?? '').padEnd(widths[i])).join('  ');
  console.log(line(cols.map((c) => c.label)));
  console.log(line(widths.map((w) => '-'.repeat(w))));
  for (const r of rows) console.log(line(cols.map((c) => c.get(r))));
}

// Reporting selector for a date range, grouped as needed.
function reportSelector({ start, end, granularity } = {}) {
  return {
    startTime: start || daysAgo(30),
    endTime: end || today(),
    selector: {
      orderBy: [{ field: 'localSpend', sortOrder: 'DESCENDING' }],
      pagination: { offset: 0, limit: 1000 },
    },
    ...(granularity ? { granularity } : {}),
    timeZone: 'ORTZ',
    returnRowTotals: true,
    returnRecordsWithNoMetrics: false,
    returnGrandTotals: true,
  };
}

function metricCols(nameGetter) {
  return [
    nameGetter,
    { label: 'Spend', get: (r) => money(r.total?.localSpend) },
    { label: 'Impr', get: (r) => r.total?.impressions ?? 0 },
    { label: 'Taps', get: (r) => r.total?.taps ?? 0 },
    { label: 'Installs', get: (r) => r.total?.totalInstalls ?? r.total?.installs ?? 0 },
    { label: 'TTR%', get: (r) => ((r.total?.ttr ?? 0) * 100).toFixed(1) },
    { label: 'CPA', get: (r) => money(r.total?.avgCPA) },
    { label: 'CPT', get: (r) => money(r.total?.avgCPT) },
    { label: 'CR%', get: (r) => ((r.total?.conversionRate ?? 0) * 100).toFixed(1) },
  ];
}

// --- commands --------------------------------------------------------------
const commands = {
  async test() {
    const { orgId } = await getToken();
    console.log(`✅ Authenticated. orgId=${orgId}`);
  },

  async campaigns() {
    const list = await asa.listCampaigns();
    table(list, [
      { label: 'ID', get: (c) => c.id },
      { label: 'Name', get: (c) => c.name },
      { label: 'Status', get: (c) => c.status },
      { label: 'Serving', get: (c) => c.servingStatus },
      { label: 'Daily', get: (c) => money(c.dailyBudgetAmount) },
      { label: 'Budget', get: (c) => money(c.budgetAmount) },
      { label: 'Countries', get: (c) => (c.countriesOrRegions || []).join(',') },
    ]);
    console.log(`\n${list.length} campaign(s).`);
  },

  async 'campaign-report'() {
    const rows = await asa.campaignReport(reportSelector({ start: args[0], end: args[1] }));
    table(rows, metricCols({ label: 'Campaign', get: (r) => r.metadata?.campaignName || r.metadata?.campaignId }));
  },

  async adgroups() {
    const campaignId = args[0];
    if (!campaignId) throw new Error('usage: adgroups <campaignId>');
    const list = await asa.listAdGroups(campaignId);
    table(list, [
      { label: 'ID', get: (a) => a.id },
      { label: 'Name', get: (a) => a.name },
      { label: 'Status', get: (a) => a.status },
      { label: 'Serving', get: (a) => a.servingStatus },
      { label: 'DefaultBid', get: (a) => money(a.defaultBidAmount) },
      { label: 'CPA goal', get: (a) => money(a.cpaGoal) },
    ]);
  },

  async keywords() {
    const [campaignId, adGroupId] = args;
    if (!adGroupId) throw new Error('usage: keywords <campaignId> <adGroupId>');
    const list = await asa.listKeywords(campaignId, adGroupId);
    table(list, [
      { label: 'ID', get: (k) => k.id },
      { label: 'Text', get: (k) => k.text },
      { label: 'Match', get: (k) => k.matchType },
      { label: 'Status', get: (k) => k.status },
      { label: 'Bid', get: (k) => money(k.bidAmount) },
    ]);
  },

  async 'keyword-report'() {
    const campaignId = args[0];
    if (!campaignId) throw new Error('usage: keyword-report <campaignId> [start] [end]');
    const rows = await asa.keywordReport(campaignId, reportSelector({ start: args[1], end: args[2] }));
    table(rows, metricCols({
      label: 'Keyword',
      get: (r) => `${r.metadata?.keyword} [${r.metadata?.matchType}]`,
    }));
  },

  async searchterms() {
    const campaignId = args[0];
    if (!campaignId) throw new Error('usage: searchterms <campaignId> [start] [end]');
    const rows = await asa.searchTermReport(campaignId, reportSelector({ start: args[1], end: args[2] }));
    table(rows, metricCols({
      label: 'Search term',
      get: (r) => r.metadata?.searchTermText || '(unknown)',
    }));
  },

  // Set a keyword bid: set-bid <campaignId> <adGroupId> <keywordId> <amountInDollars>
  async 'set-bid'() {
    const [campaignId, adGroupId, keywordId, amount] = args;
    if (!amount) throw new Error('usage: set-bid <campaignId> <adGroupId> <keywordId> <amount>');
    const res = await asa.updateKeywords(campaignId, adGroupId, [
      { id: keywordId, bidAmount: { amount: String(amount), currency: process.env.ASA_CURRENCY || 'USD' } },
    ]);
    console.log('Updated:', JSON.stringify(res.data, null, 2));
  },

  // Pause/enable a keyword: keyword-status <campaignId> <adGroupId> <keywordId> <ACTIVE|PAUSED>
  async 'keyword-status'() {
    const [campaignId, adGroupId, keywordId, status] = args;
    if (!status) throw new Error('usage: keyword-status <campaignId> <adGroupId> <keywordId> <ACTIVE|PAUSED>');
    const res = await asa.updateKeywords(campaignId, adGroupId, [{ id: keywordId, status }]);
    console.log('Updated:', JSON.stringify(res.data, null, 2));
  },

  // Enable/pause a campaign: campaign-status <campaignId> <ENABLED|PAUSED>
  async 'campaign-status'() {
    const [campaignId, status] = args;
    if (!status) throw new Error('usage: campaign-status <campaignId> <ENABLED|PAUSED>');
    const res = await asa.updateCampaign(campaignId, { status });
    console.log(`Campaign ${campaignId} → status=${res.data?.status} serving=${res.data?.servingStatus}`);
  },

  // Set a campaign daily budget: campaign-budget <campaignId> <amount>
  async 'campaign-budget'() {
    const [campaignId, amount] = args;
    if (!amount) throw new Error('usage: campaign-budget <campaignId> <amount>');
    const res = await asa.updateCampaign(campaignId, {
      dailyBudgetAmount: { amount: String(amount), currency: process.env.ASA_CURRENCY || 'USD' },
    });
    console.log(`Campaign ${campaignId} → dailyBudget=${money(res.data?.dailyBudgetAmount)}`);
  },

  // Bulk-add keywords from a JSON file: add-keywords <campaignId> <adGroupId> <file.json>
  // file = array of { text, matchType, bidAmount }
  async 'add-keywords'() {
    const [campaignId, adGroupId, file] = args;
    if (!file) throw new Error('usage: add-keywords <campaignId> <adGroupId> <file.json>');
    const kws = JSON.parse(fs.readFileSync(file, 'utf8'));
    const res = await asa.createKeywords(campaignId, adGroupId, kws);
    const created = res.data || [];
    console.log(`Added ${created.length} keyword(s).`);
    for (const k of created) console.log(`  ${k.id}  ${k.text}  ${k.matchType}  bid=${money(k.bidAmount)}  ${k.status}`);
  },

  // Create a campaign from a JSON file: create-campaign <file.json>
  async 'create-campaign'() {
    const file = args[0];
    if (!file) throw new Error('usage: create-campaign <file.json>');
    const body = JSON.parse(fs.readFileSync(file, 'utf8'));
    const res = await asa.createCampaign(body);
    console.log('Created campaign:', JSON.stringify(res.data, null, 2));
  },

  // Generic passthrough: raw GET <path>
  async raw() {
    const res = await asa.raw(args[0]);
    console.log(JSON.stringify(res, null, 2));
  },
};

async function main() {
  const fn = commands[cmd];
  if (!fn) {
    console.log(`Apple Search Ads CLI

Usage: node --env-file=.env src/asa.js <command> [args]

Read:
  test                                  verify auth works
  campaigns                             list all campaigns
  campaign-report [start] [end]         per-campaign metrics (default: last 30d)
  adgroups <campaignId>                 list ad groups
  keywords <campaignId> <adGroupId>     list targeting keywords
  keyword-report <campaignId> [s] [e]   keyword performance
  searchterms <campaignId> [s] [e]      search-term (discovery) report
  raw <path>                            raw GET, e.g. raw /acls

Write:
  set-bid <cId> <agId> <kwId> <amount>          change a keyword bid
  keyword-status <cId> <agId> <kwId> <status>   ACTIVE | PAUSED
  create-campaign <file.json>                   create from a JSON spec

Dates are YYYY-MM-DD.`);
    process.exit(cmd ? 1 : 0);
  }
  await fn();
}

main().catch((e) => { console.error('Error:', e.message); process.exit(1); });

// One-shot conquest campaign creator.
// Usage: node --env-file=.env src/create-conquest.js <config.json>
// Creates: campaign -> ad group -> keywords, in one go. Prints the new IDs.
//
// config.json shape:
// {
//   "name": "Transform Search US",
//   "adamId": 1234567890,                 // your app's App Store numeric ID
//   "countriesOrRegions": ["US"],
//   "currency": "USD",
//   "lifetimeBudget": "50000",            // optional
//   "dailyBudget": "2000",
//   "adGroupName": "Default",
//   "defaultBid": "280",
//   "keywordsFile": "keywords.json",      // array of { text, matchType, bidAmount }
//   "startPaused": true                    // create PAUSED so you can review before spend
// }
import fs from 'node:fs';
import path from 'node:path';
import { asa } from './client.js';

const cfgPath = process.argv[2];
if (!cfgPath) { console.error('usage: create-conquest.js <config.json>'); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const currency = cfg.currency || process.env.ASA_CURRENCY || 'USD';
const money = (amount) => ({ amount: String(amount), currency });

// 1) Campaign
const campaignBody = {
  name: cfg.name,
  adamId: cfg.adamId,
  budgetAmount: cfg.lifetimeBudget ? money(cfg.lifetimeBudget) : money(String(Number(cfg.dailyBudget) * 30)),
  dailyBudgetAmount: money(cfg.dailyBudget),
  countriesOrRegions: cfg.countriesOrRegions,
  adChannelType: 'SEARCH',
  supplySources: ['APPSTORE_SEARCH_RESULTS'],
  billingEvent: 'TAPS',
  ...(cfg.startPaused ? { status: 'PAUSED' } : {}),
};
const camp = (await asa.createCampaign(campaignBody)).data;
console.log(`✅ Campaign ${camp.id} "${camp.name}" (${camp.status}) — ${cfg.countriesOrRegions.join(',')}`);

// 2) Ad group
const now = new Date().toISOString().replace('Z', '');
const adGroupBody = {
  name: cfg.adGroupName || 'Default',
  defaultBidAmount: money(cfg.defaultBid),
  automatedKeywordsOptIn: false,
  startTime: now,
  pricingModel: 'CPC',
};
const ag = (await asa.createAdGroup(camp.id, adGroupBody)).data;
console.log(`✅ Ad group ${ag.id} "${ag.name}" — default bid ${cfg.defaultBid} ${currency}`);

// 3) Keywords
const keywords = JSON.parse(fs.readFileSync(path.resolve(path.dirname(cfgPath), cfg.keywordsFile), 'utf8'));
const created = (await asa.createKeywords(camp.id, ag.id, keywords)).data || [];
console.log(`✅ Added ${created.length} keyword(s).`);

console.log(`\nNext:`);
console.log(`  Review:   node --env-file=.env src/asa.js keywords ${camp.id} ${ag.id}`);
console.log(`  Go live:  node --env-file=.env src/asa.js campaign-status ${camp.id} ENABLED`);
console.log(`  campaignId=${camp.id} adGroupId=${ag.id}`);

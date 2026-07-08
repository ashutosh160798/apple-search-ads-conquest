// Thin wrapper over the Apple Search Ads Campaign Management API (v5).
// Handles auth headers, the X-AP-Context org header, pagination, and errors.
import { getToken } from './auth.js';

const API_BASE = 'https://api.searchads.apple.com/api/v5';

async function apiFetch(pathname, { method = 'GET', body, query } = {}) {
  const { accessToken, orgId } = await getToken();
  const url = new URL(API_BASE + pathname);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  }
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'X-AP-Context': `orgId=${orgId}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  if (!res.ok) {
    const errs = json?.error?.errors || json?.errors;
    const msg = errs ? JSON.stringify(errs) : text;
    throw new Error(`API ${method} ${pathname} failed (${res.status}): ${msg}`);
  }
  return json;
}

// Auto-paginate GET list endpoints (limit/offset).
async function apiList(pathname, { query = {}, pageSize = 1000 } = {}) {
  const out = [];
  let offset = 0;
  for (;;) {
    const json = await apiFetch(pathname, { query: { ...query, limit: pageSize, offset } });
    const batch = json.data || [];
    out.push(...batch);
    const total = json.pagination?.totalResults ?? batch.length;
    offset += batch.length;
    if (batch.length === 0 || offset >= total) break;
  }
  return out;
}

// POST a reporting request (reports use POST with a selector body).
async function apiReport(pathname, selector) {
  const json = await apiFetch(pathname, { method: 'POST', body: selector });
  return json.data?.reportingDataResponse?.row || [];
}

export const asa = {
  raw: apiFetch,

  // --- Campaigns ---
  listCampaigns: () => apiList('/campaigns'),
  getCampaign: (id) => apiFetch(`/campaigns/${id}`),
  createCampaign: (campaign) => apiFetch('/campaigns', { method: 'POST', body: campaign }),
  updateCampaign: (id, updates) =>
    apiFetch(`/campaigns/${id}`, { method: 'PUT', body: { campaign: updates } }),

  // --- Ad Groups ---
  listAdGroups: (campaignId) => apiList(`/campaigns/${campaignId}/adgroups`),
  getAdGroup: (campaignId, adGroupId) => apiFetch(`/campaigns/${campaignId}/adgroups/${adGroupId}`),
  createAdGroup: (campaignId, adGroup) =>
    apiFetch(`/campaigns/${campaignId}/adgroups`, { method: 'POST', body: adGroup }),
  updateAdGroup: (campaignId, adGroupId, updates) =>
    apiFetch(`/campaigns/${campaignId}/adgroups/${adGroupId}`, { method: 'PUT', body: updates }),

  // --- Keywords (targeting) ---
  listKeywords: (campaignId, adGroupId) =>
    apiList(`/campaigns/${campaignId}/adgroups/${adGroupId}/targetingkeywords`),
  createKeywords: (campaignId, adGroupId, keywords) =>
    apiFetch(`/campaigns/${campaignId}/adgroups/${adGroupId}/targetingkeywords/bulk`, {
      method: 'POST',
      body: keywords, // array of { text, matchType, bidAmount }
    }),
  updateKeywords: (campaignId, adGroupId, keywords) =>
    apiFetch(`/campaigns/${campaignId}/adgroups/${adGroupId}/targetingkeywords/bulk`, {
      method: 'PUT',
      body: keywords, // array of { id, bidAmount, status }
    }),

  // --- Negative keywords ---
  createNegativeKeywords: (campaignId, adGroupId, keywords) =>
    apiFetch(`/campaigns/${campaignId}/adgroups/${adGroupId}/negativekeywords/bulk`, {
      method: 'POST',
      body: keywords,
    }),

  // --- Reporting ---
  campaignReport: (selector) => apiReport('/reports/campaigns', selector),
  adGroupReport: (campaignId, selector) =>
    apiReport(`/reports/campaigns/${campaignId}/adgroups`, selector),
  keywordReport: (campaignId, selector) =>
    apiReport(`/reports/campaigns/${campaignId}/keywords`, selector),
  searchTermReport: (campaignId, selector) =>
    apiReport(`/reports/campaigns/${campaignId}/searchterms`, selector),
};

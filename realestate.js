// Core domain logic: budget parsing (lakh/crore/k/million), seeded inventory,
// matching, and lead scoring. Zero dependencies.

const LISTINGS = [
  { id: 'LHR-01', intent: 'buy', city: 'Lahore', area: 'DHA Phase 6', type: 'house', beds: 5, price: 65000000, title: '5-bed house, DHA Phase 6' },
  { id: 'LHR-02', intent: 'buy', city: 'Lahore', area: 'Bahria Town', type: 'house', beds: 4, price: 38000000, title: '4-bed house, Bahria Town' },
  { id: 'LHR-03', intent: 'buy', city: 'Lahore', area: 'Johar Town', type: 'flat', beds: 3, price: 14500000, title: '3-bed flat, Johar Town' },
  { id: 'LHR-04', intent: 'buy', city: 'Lahore', area: 'DHA Phase 9', type: 'plot', beds: 0, price: 15000000, title: '10-marla plot, DHA Phase 9' },
  { id: 'LHR-05', intent: 'rent', city: 'Lahore', area: 'Gulberg', type: 'flat', beds: 2, price: 85000, title: '2-bed flat, Gulberg' },
  { id: 'LHR-06', intent: 'rent', city: 'Lahore', area: 'DHA Phase 5', type: 'house', beds: 4, price: 220000, title: '4-bed house, DHA Phase 5' },
  { id: 'KHI-01', intent: 'buy', city: 'Karachi', area: 'Clifton', type: 'flat', beds: 3, price: 42000000, title: '3-bed flat, Clifton' },
  { id: 'KHI-02', intent: 'buy', city: 'Karachi', area: 'Gulshan-e-Iqbal', type: 'flat', beds: 2, price: 9500000, title: '2-bed flat, Gulshan-e-Iqbal' },
  { id: 'KHI-03', intent: 'rent', city: 'Karachi', area: 'DHA Phase 6', type: 'flat', beds: 3, price: 130000, title: '3-bed flat, DHA Phase 6' },
  { id: 'ISB-01', intent: 'buy', city: 'Islamabad', area: 'G-13', type: 'house', beds: 4, price: 55000000, title: '4-bed house, G-13' },
  { id: 'ISB-02', intent: 'rent', city: 'Islamabad', area: 'F-11', type: 'flat', beds: 2, price: 95000, title: '2-bed flat, F-11' },
  { id: 'RYK-01', intent: 'buy', city: 'Rahim Yar Khan', area: 'Model Town', type: 'house', beds: 4, price: 18000000, title: '4-bed house, Model Town RYK' },
  { id: 'RYK-02', intent: 'rent', city: 'Rahim Yar Khan', area: 'Model Town', type: 'house', beds: 3, price: 45000, title: '3-bed house, Model Town RYK' },
];

const MULTIPLIERS = [
  [/crores?\b|\bcr\b/, 10000000],
  [/lakhs?\b|lacs?\b/, 100000],
  [/millions?\b|\bmn\b|\bm\b/, 1000000],
  [/thousands?\b|\bk\b/, 1000],
];

// Parse a budget like "1.5 crore", "150 lakh", "85k", "2.5 million", "Rs 85,000".
// Returns rupees (number) or null.
// Bug found in edge testing (2026-12-30): the first version read only the
// first number+unit pair, so "1 crore 50 lakh" became Rs 1 crore (dropping
// the 50 lakh) and a range "50-60 lakh" became Rs 50. Fixed by summing every
// number+unit pair, and treating a range's upper end (with its unit) as the
// max budget. Regression tests pin both.
function parseBudget(text) {
  if (text == null) return null;
  const s = String(text).toLowerCase().replace(/,/g, '').replace(/rs\.?|pkr|rupees?/g, ' ').trim();
  // Range "50-60 lakh" / "50 to 60 lakh": upper end is the max budget.
  const range = s.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*([a-z]+)/);
  if (range) {
    for (const [re, mult] of MULTIPLIERS) if (re.test(range[3])) return Math.round(parseFloat(range[2]) * mult);
  }
  // Sum every number+unit pair: "1 crore 50 lakh" = 10,000,000 + 5,000,000.
  let total = 0, found = false;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*([a-z]*)/g)) {
    const value = parseFloat(m[1]), unit = m[2] || '';
    let mult = 1, matched = false;
    for (const [re, mm] of MULTIPLIERS) if (unit && re.test(unit)) { mult = mm; matched = true; break; }
    if (matched) { total += value * mult; found = true; }
    else if (!found) { total += value; found = true; } // bare number, e.g. Rs 85,000
  }
  return found ? Math.round(total) : null;
}

// Canonical phone for dedupe: 03001111111, 923001111111 and +923001111111
// are the same person. Bug found in edge testing: without this, a returning
// lead who typed the +92 format created a duplicate lead.
function normalizePhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+92')) return d;
  if (d.startsWith('92')) return '+' + d;
  if (d.startsWith('0')) return '+92' + d.slice(1);
  return d;
}

function fmtRs(n) {
  if (n == null) return '—';
  if (n >= 10000000) return `Rs ${parseFloat((n / 10000000).toFixed(2))} crore`;
  if (n >= 100000) return `Rs ${(n / 100000).toFixed(n % 100000 ? 1 : 0)} lakh`;
  return 'Rs ' + Number(n).toLocaleString('en-PK');
}

function matchListings({ intent, city, area, type, budget, beds }, listings = LISTINGS) {
  const norm = (x) => String(x || '').toLowerCase().trim();
  let pool = listings.filter(l => l.intent === intent);
  const exact = pool.filter(l =>
    (!type || l.type === type) &&
    (!beds || l.type === 'plot' || l.beds >= beds) &&
    (!budget || l.price <= budget * 1.1) &&
    (!city || norm(l.city) === norm(city)) &&
    (!area || norm(l.area).includes(norm(area)) || norm(area).includes(norm(l.area))));
  if (exact.length) return { matches: sortByFit(exact, budget), relaxed: null };
  // Relax area first, then stretch budget to +25%.
  const noArea = pool.filter(l =>
    (!type || l.type === type) && (!beds || l.type === 'plot' || l.beds >= beds) &&
    (!budget || l.price <= budget * 1.1) && (!city || norm(l.city) === norm(city)));
  if (noArea.length) return { matches: sortByFit(noArea, budget), relaxed: 'area' };
  const stretched = pool.filter(l =>
    (!type || l.type === type) && (!beds || l.type === 'plot' || l.beds >= beds) &&
    (!budget || l.price <= budget * 1.25));
  return { matches: sortByFit(stretched, budget), relaxed: stretched.length ? 'budget' : null };
}
function sortByFit(list, budget) {
  return [...list].sort((a, b) => Math.abs(a.price - (budget || 0)) - Math.abs(b.price - (budget || 0))).slice(0, 3);
}

// Score 0-100. Intent-aware: rent budgets (tens of thousands) are never
// compared against buy prices (lakhs/crores).
function scoreLead(lead, matchCount = 0) {
  let score = 0;
  const t = String(lead.timeline || '').toLowerCase();
  if (/immediate|now|this week|asap|urgent/.test(t)) score += 40;
  else if (/this month|1 month|one month|30 days/.test(t)) score += 32;
  else if (/2|3|two|three/.test(t)) score += 22;
  else if (t) score += 10;
  if (lead.phone) score += 25;
  if (matchCount > 0) score += 20;
  if (lead.viewing) score += 15;
  const band = score >= 70 ? 'hot' : score >= 40 ? 'warm' : 'cold';
  return { score, band };
}

module.exports = { LISTINGS, parseBudget, fmtRs, matchListings, scoreLead, normalizePhone };

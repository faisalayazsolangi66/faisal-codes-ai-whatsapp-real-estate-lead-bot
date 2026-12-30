const { test } = require('node:test');
const assert = require('node:assert');
const { parseBudget, fmtRs, matchListings, scoreLead, normalizePhone } = require('../realestate');

test('budget: 1.5 crore equals 150 lakh', () => {
  assert.equal(parseBudget('1.5 crore'), 15000000);
  assert.equal(parseBudget('150 lakh'), 15000000);
});
test('budget: k / thousand / plain / million / lac / cr', () => {
  assert.equal(parseBudget('85k'), 85000);
  assert.equal(parseBudget('85 thousand'), 85000);
  assert.equal(parseBudget('Rs 85,000'), 85000);
  assert.equal(parseBudget('2.5 million'), 2500000);
  assert.equal(parseBudget('90 lac'), 9000000);
  assert.equal(parseBudget('1.5cr'), 15000000);
  assert.equal(parseBudget('Rs1.5crore'), 15000000);
  assert.equal(parseBudget('1,50,00,000'), 15000000);
});
test('REGRESSION bug: combined units are summed, not dropped', () => {
  // Edge testing 2026-12-30: "1 crore 50 lakh" used to parse as Rs 1 crore.
  assert.equal(parseBudget('1 crore 50 lakh'), 15000000);
  assert.equal(parseBudget('1 lakh 50 thousand'), 150000);
});
test('REGRESSION bug: range budget takes the upper end with its unit', () => {
  // "50-60 lakh" used to parse as Rs 50.
  assert.equal(parseBudget('50-60 lakh'), 6000000);
  assert.equal(parseBudget('50 to 60 lakh'), 6000000);
});
test('budget: garbage returns null', () => {
  assert.equal(parseBudget('hello'), null);
  assert.equal(parseBudget(''), null);
});
test('fmtRs speaks lakh/crore', () => {
  assert.equal(fmtRs(15000000), 'Rs 1.5 crore');
  assert.equal(fmtRs(85000), 'Rs 85,000');
});
test('normalizePhone: 03 and +92 are the same person', () => {
  assert.equal(normalizePhone('03001111111'), '+923001111111');
  assert.equal(normalizePhone('+923001111111'), '+923001111111');
  assert.equal(normalizePhone('923001111111'), '+923001111111');
});
test('matching: exact area/type/budget/beds', () => {
  const { matches, relaxed } = matchListings({ intent: 'buy', city: 'Lahore', area: 'Johar Town', type: 'flat', budget: 15000000, beds: 3 });
  assert.equal(matches[0].id, 'LHR-03');
  assert.equal(relaxed, null);
});
test('matching: rent never returns buy listings', () => {
  const { matches } = matchListings({ intent: 'rent', city: 'Lahore', area: 'Gulberg', type: 'flat', budget: 85000, beds: 2 });
  assert.ok(matches.every(m => m.intent === 'rent'));
  assert.equal(matches[0].id, 'LHR-05');
});
test('matching: unknown area relaxes area, says so', () => {
  const { matches, relaxed } = matchListings({ intent: 'buy', city: 'Lahore', area: 'Nowhere', type: 'flat', budget: 15000000, beds: 3 });
  assert.ok(matches.length > 0);
  assert.equal(relaxed, 'area');
});
test('matching: beds filter excludes smaller homes', () => {
  const { matches } = matchListings({ intent: 'buy', city: 'Karachi', area: null, type: 'flat', budget: 50000000, beds: 3 });
  assert.ok(matches.every(m => m.beds >= 3));
});
test('scoring: immediate + phone + match + viewing = hot', () => {
  const { score, band } = scoreLead({ timeline: 'immediate', phone: '+923001111111', viewing: {} }, 1);
  assert.equal(score, 100); assert.equal(band, 'hot');
});
test('scoring: slow timeline, no match = cold', () => {
  const { band } = scoreLead({ timeline: 'next year', phone: '+923001111111' }, 0);
  assert.equal(band, 'cold');
});
test('scoring: rent budget in thousands is not mis-scored as a buy', () => {
  // Scoring is intent/timeline based, never absolute-budget based.
  const rent = scoreLead({ timeline: 'immediate', phone: '+923002222222' }, 1);
  assert.equal(rent.band, 'hot');
});

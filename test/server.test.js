const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { RealEstateBot } = require('../bot');
const { createServer, seedDemo } = require('../server');

let server, base;
before(async () => {
  process.env.WHATSAPP_VERIFY_TOKEN = 'test-token';
  const bot = new RealEstateBot({});
  seedDemo(bot);
  server = createServer(bot);
  await new Promise(r => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('dashboard 200 with seeded leads', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Ahmed Raza/);
  assert.match(html, /simulated webhook/);
});
test('webhook verify: challenge echoed for right token, 403 for wrong', async () => {
  const ok = await fetch(base + '/webhook?hub.verify_token=test-token&hub.challenge=CH123');
  assert.equal(await ok.text(), 'CH123');
  const bad = await fetch(base + '/webhook?hub.verify_token=wrong&hub.challenge=CH123');
  assert.equal(bad.status, 403);
});
test('webhook POST accepts Meta shape', async () => {
  const r = await fetch(base + '/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: '923009999999', text: { body: 'hi' } }] } }] }] }) });
  assert.deepEqual(await r.json(), { ok: true });
});
test('/simulate full flow qualifies a lead', async () => {
  const phone = '+923005555555';
  let last;
  for (const text of ['hi', 'rent', 'Karachi, DHA Phase 6', 'flat', '1.3 lakh', '3', 'immediate', 'Usman, 03005555555']) {
    const r = await fetch(base + '/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, text }) });
    last = await r.json();
  }
  assert.match(last.reply, /qualified/);
  assert.equal(last.lead.budget, 130000);
});
test('/api/stats returns counts plus leadList (no key collision)', async () => {
  const s = await (await fetch(base + '/api/stats')).json();
  assert.equal(typeof s.leads, 'number');
  assert.ok(Array.isArray(s.leadList));
  assert.ok(s.leads >= 3 && s.viewings >= 1);
});

// Zero-dependency Node server: owner dashboard + Meta webhook shape + /simulate demo.
// Honest limit: /simulate is a simulated webhook for demos — no live WhatsApp
// number is connected here. The /webhook endpoint already speaks the Meta
// Cloud API shape; add your tokens and a sendMessage call to go live.
const http = require('node:http');
const { RealEstateBot } = require('./bot');
const { fmtRs } = require('./realestate');

const json = (res, obj, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Seed demo leads through the real chat flow so the dashboard is not empty.
function seedDemo(bot) {
  const flow = (phone, msgs) => msgs.forEach(m => bot.handle(phone, m));
  flow('+923001111111', ['hi', 'buy', 'Lahore, Johar Town', 'flat', '1.5 crore', '3', 'immediate', 'Ahmed Raza, 03001111111', '1', 'tomorrow 5 PM']);
  flow('+923002222222', ['hi', 'rent', 'Lahore, Gulberg', 'flat', '85k', '2', 'this month', 'Sara Khan, 03002222222']);
  flow('+923003333333', ['hi', 'buy', 'Karachi, Clifton', 'flat', '4 crore', '3', 'in 3 months', 'Bilal Tariq, 03003333333']);
  return bot.stats();
}

function createServer(bot) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/webhook' && req.method === 'GET') {
      if (process.env.WHATSAPP_VERIFY_TOKEN &&
          url.searchParams.get('hub.verify_token') === process.env.WHATSAPP_VERIFY_TOKEN)
        return res.end(url.searchParams.get('hub.challenge') || '');
      res.writeHead(403); return res.end('bad verify token');
    }
    if (url.pathname === '/webhook' && req.method === 'POST') {
      const b = await body(req);
      const msg = b?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
      if (msg?.text?.body) console.log('reply:', bot.handle('+' + msg.from, msg.text.body).reply);
      return json(res, { ok: true });
    }
    if (url.pathname === '/simulate' && req.method === 'POST') {
      const b = await body(req);
      const out = bot.handle(b.phone || '+923001111111', b.text || 'hi');
      return json(res, { reply: out.reply, lead: out.lead || null, viewing: out.viewing || null, handoff: !!out.handoff });
    }
    if (url.pathname === '/api/stats')
      return json(res, { ...bot.stats(), leadList: [...bot.leads.values()], viewingList: bot.viewings });
    const s = bot.stats();
    const rows = [...bot.leads.values()].sort((a, b) => b.score - a.score)
      .map(l => `<tr><td>${esc(l.name)}</td><td>${esc(l.phone)}</td><td>${esc(l.intent)}</td><td>${esc(l.city)}${l.area ? ', ' + esc(l.area) : ''}</td><td>${esc(l.type)}${l.beds ? ' · ' + l.beds + '+ bed' : ''}</td><td>${fmtRs(l.budget)}${l.intent === 'rent' ? '/mo' : ''}</td><td>${esc(l.timeline)}</td><td>${l.score} (${esc(l.band)})</td><td>${esc((l.matches || []).join(', ') || '—')}</td><td>${l.viewing ? esc(l.viewing.ref + ' · ' + l.viewing.when) : '—'}</td></tr>`).join('');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><title>${esc(bot.businessName)} — Leads</title>
<h1>🏠 ${esc(bot.businessName)} — WhatsApp Leads</h1>
<p>Leads: ${s.leads} (🔥 hot ${s.hot} · warm ${s.warm} · cold ${s.cold}) · Viewings booked: ${s.viewings} · Listings: ${s.listings}</p>
<table border="1" cellpadding="6" cellspacing="0"><tr><th>Name</th><th>Phone</th><th>Intent</th><th>City/Area</th><th>Type</th><th>Budget</th><th>Timeline</th><th>Score</th><th>Matches</th><th>Viewing</th></tr>${rows}</table>
<p>Every WhatsApp chat is qualified (buy/rent, area, type, budget in lakh/crore/k, bedrooms, timeline, phone), scored hot/warm/cold, deduped by phone, and matched to inventory before an agent ever calls.</p>
<p>Try the simulated webhook: <code>curl -X POST localhost:3000/simulate -H 'Content-Type: application/json' -d '{"phone":"+923001111111","text":"hi"}'</code> · Stats JSON: <a href="/api/stats">/api/stats</a></p>
<p><em>Demo note: /simulate is a simulated webhook — no live WhatsApp number is connected in this starter. Leads are in memory and reset on restart.</em></p>`);
  });
}

if (require.main === module) {
  const bot = new RealEstateBot({
    businessName: process.env.BUSINESS_NAME || 'City Homes Realty',
    handoffPhone: process.env.HANDOFF_PHONE || '+92 3xx xxxxxxx',
  });
  seedDemo(bot);
  createServer(bot).listen(process.env.PORT || 3000, () => console.log('listening on', process.env.PORT || 3000));
}

module.exports = { createServer, seedDemo };

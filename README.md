# WhatsApp Real Estate Lead Bot — Claude Code + Node.js

A WhatsApp bot that **qualifies property buyers and renters before an agent ever calls**: buy/rent → city & area → property type → budget (understood in lakh / crore / k / million, the way Pakistan actually talks) → bedrooms → timeline → name & phone. It then **scores the lead hot/warm/cold, dedupes by phone, matches seeded inventory, and books a viewing** — with a human handoff at any point and an owner dashboard.

Built for the Faisal Codes AI tutorial: *Build a WhatsApp Real Estate Lead Bot with Claude Code + Node.js*.
Zero dependencies. Plain Node.js (18+).

## Run it

```bash
npm run demo   # simulated chat: buyer, renter, returning lead dedupe
npm test       # unit + server tests (node:test)
npm start      # dashboard + webhook + /simulate on http://localhost:3000
```

Try the simulated webhook:

```bash
curl -X POST localhost:3000/simulate -H 'Content-Type: application/json' \
  -d '{"phone":"+923001111111","text":"hi"}'
```

## What it does

- **Qualification flow** — one session per chat, invalid answers re-prompt instead of advancing.
- **Budget parsing** — `1.5 crore` = `150 lakh` = `1 crore 50 lakh` = Rs 15,000,000; rent `85k`, `1.3 lakh`, `Rs 95,000`; ranges `50-60 lakh` take the upper end.
- **Lead scoring (0–100)** — timeline (immediate 40 / this month 32 / 2–3 months 22), phone captured 25, inventory match 20, viewing booked 15. Hot ≥ 70, warm ≥ 40. Scoring is intent-aware: a rent budget in thousands is never compared against buy prices in crores.
- **Dedupe by phone** — `03001111111`, `923001111111` and `+923001111111` are the same person; a returning lead updates the existing record and increments `enquiries`.
- **Matching** — filters seeded inventory by intent, city, area, type, bedrooms and budget (+10% tolerance); relaxes area, then budget (+25%), and says so honestly.
- **Viewing booking** — pick a matched listing by number, give day/time, get a reference (`RE-1001`).
- **Human handoff** — type `human` anytime; type `bot` to return and resume the exact step.
- **Owner dashboard** at `/` and JSON at `/api/stats` (counts plus `leadList` / `viewingList`).

## Real bugs found & fixed (edge testing, 2026-12-30)

1. **Combined units dropped** — the first budget parser read only the first number+unit pair, so `1 crore 50 lakh` became Rs 1 crore, silently losing 50 lakh of budget (and `1 lakh 50 thousand` became Rs 1 lakh). Fixed by summing every number+unit pair. Regression test included.
2. **Range budget** — `50-60 lakh` parsed as **Rs 50** (the unit belongs to the second number). Fixed: a range takes its upper end with its unit → Rs 60 lakh. Regression test included.
3. **Duplicate lead across phone formats** — a returning customer who typed `+923001111111` after first giving `03001111111` created a second lead. Fixed with phone normalization before dedupe. Regression test included.

## Connect a real WhatsApp number (Meta Cloud API)

1. Create an app at [Meta for Developers](https://developers.facebook.com), add the **WhatsApp** product, use the free test number first.
2. Set environment variables (never commit them):
   - `WHATSAPP_VERIFY_TOKEN` — a token you choose; Meta echoes it during webhook verification.
   - `BUSINESS_NAME`, `HANDOFF_PHONE`, `PORT` — optional.
3. Host this server on public HTTPS and point Meta's webhook at `https://your-host/webhook`. `GET /webhook` already answers the verification challenge (wrong token → 403); `POST /webhook` already parses the Meta message shape.
4. In production, send the bot's reply back with the WhatsApp Cloud API `sendMessage` call using your access token + phone number ID (marked in `server.js`).

## Honest limits

- **No live WhatsApp number is connected in this starter.** `/simulate` is a simulated webhook for demos; the demo and video say so. The `/webhook` endpoint speaks the Meta Cloud API shape.
- **Leads, sessions and viewings are in memory** and reset on restart — add a database (Postgres/Mongo) before real customers.
- **Inventory is seeded demo data** (13 listings) in `realestate.js` — replace with your agency's listings or a CRM feed.
- Viewing times are free-text (`tomorrow 5 PM`) confirmed by the agent — no calendar conflict checking yet.
- Meta rules: customer-started chats sit in the 24-hour window; business-initiated messages outside it need approved templates and Meta charges per conversation — check current Pakistan pricing before quoting a client.

## Sell it

Every property dealer and agency in your city gets WhatsApp enquiries that die unqualified. Change the inventory, cities and business name in two files and this is a per-agency product with a monthly retainer.

MIT licensed. Built by Faisal Ayaz — [Coding Solution 24](https://www.codingsolution24.com) · [LinkedIn](https://www.linkedin.com/in/faisalayazsolangi) · [GitHub](https://github.com/faisalayazsolangi66)

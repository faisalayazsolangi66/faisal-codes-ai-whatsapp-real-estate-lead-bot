const { test } = require('node:test');
const assert = require('node:assert');
const { RealEstateBot } = require('../bot');

const flow = (bot, phone, msgs) => msgs.map(m => bot.handle(phone, m));
const BUY = ['hi', 'buy', 'Lahore, Johar Town', 'flat', '1.5 crore', '3', 'immediate', 'Ahmed Raza, 03001111111'];

test('happy path: buyer qualified, matched, viewing booked', () => {
  const bot = new RealEstateBot({});
  const out = flow(bot, '+923001111111', [...BUY, '1', 'tomorrow 5 PM']);
  assert.match(out.at(-3).reply, /hot lead, score 85\/100/);
  assert.match(out.at(-3).reply, /Johar Town/);
  assert.match(out.at(-1).reply, /Viewing booked! Ref RE-1001/);
  assert.equal(bot.stats().viewings, 1);
  assert.equal([...bot.leads.values()][0].score, 100); // +15 viewing
});
test('renter flow: 85k budget, rent match, hot', () => {
  const bot = new RealEstateBot({});
  const out = flow(bot, '+923002222222', ['hi', 'rent', 'Lahore, Gulberg', 'flat', '85k', '2', 'this month', 'Sara Khan, 03002222222']);
  assert.match(out.at(-1).reply, /Gulberg/);
  assert.match(out.at(-1).reply, /Rs 85,000\/month/);
  assert.equal([...bot.leads.values()][0].intent, 'rent');
});
test('REGRESSION bug: returning lead in +92 format dedupes, no duplicate', () => {
  const bot = new RealEstateBot({});
  flow(bot, '+923001111111', BUY);
  bot.sessions.delete('+923001111111');
  const out = flow(bot, '+923001111111', ['hi', 'buy', 'Lahore, DHA Phase 9', 'plot', '1 crore 50 lakh', 'in 3 months', 'Ahmed Raza, +923001111111']);
  assert.equal(bot.leads.size, 1);
  assert.match(out.at(-1).reply, /Welcome back/);
  assert.equal([...bot.leads.values()][0].enquiries, 2);
  assert.equal([...bot.leads.values()][0].budget, 15000000); // combined-units bug too
});
test('plot flow skips bedrooms', () => {
  const bot = new RealEstateBot({});
  const out = flow(bot, '+923003333333', ['hi', 'buy', 'Lahore, DHA Phase 9', 'plot', '150 lakh', 'immediate', 'Bilal, 03003333333']);
  assert.match(out.at(-1).reply, /plot/i);
});
test('invalid answers re-prompt instead of advancing', () => {
  const bot = new RealEstateBot({});
  bot.handle('+923001111111', 'hi');
  assert.match(bot.handle('+923001111111', 'maybe').reply, /BUY or RENT/);
  bot.handle('+923001111111', 'buy');
  assert.match(bot.handle('+923001111111', 'Paris').reply, /Which city/);
});
test('human handoff and return to bot resumes the step', () => {
  const bot = new RealEstateBot({});
  flow(bot, '+923001111111', ['hi', 'buy']);
  const h = bot.handle('+923001111111', 'human');
  assert.equal(h.handoff, true);
  assert.match(bot.handle('+923001111111', 'hello?').reply, /human will reply/i);
  assert.match(bot.handle('+923001111111', 'bot').reply, /Which city/);
});
test('sessions are isolated per chat', () => {
  const bot = new RealEstateBot({});
  flow(bot, '+923001111111', ['hi', 'buy']);
  assert.match(bot.handle('+923002222222', 'hi').reply, /BUY or RENT/);
  assert.match(bot.handle('+923001111111', 'Lahore').reply, /noted/);
});
test('bad phone re-prompts', () => {
  const bot = new RealEstateBot({});
  flow(bot, '+923001111111', BUY.slice(0, -1));
  assert.match(bot.handle('+923001111111', 'Ahmed, 12345').reply, /valid Pakistani mobile/);
});
test('stats count bands and viewings', () => {
  const bot = new RealEstateBot({});
  flow(bot, '+923001111111', [...BUY, '1', 'tomorrow 5 PM']);
  const s = bot.stats();
  assert.deepEqual([s.leads, s.hot, s.viewings], [1, 1, 1]);
});

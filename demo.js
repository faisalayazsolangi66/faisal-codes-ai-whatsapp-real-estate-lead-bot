// Honest simulated demo — no live WhatsApp number needed.
// Ahmed buys (1.5 crore = 150 lakh), Sara rents at 85k/month, Ahmed returns
// with the +92 phone format and updates his lead instead of duplicating it.
const { RealEstateBot } = require('./bot');
const bot = new RealEstateBot({ businessName: 'City Homes Realty' });

const chat = (id, text) => {
  const out = bot.handle(id, text);
  console.log(`\n👤 ${text}\n🤖 ${out.reply}`);
  return out;
};

console.log('--- Ahmed: buying a 3-bed flat in Johar Town, 1.5 crore ---');
['hi', 'buy', 'Lahore, Johar Town', 'flat', '1.5 crore', '3', 'immediate', 'Ahmed Raza, 03001111111', '1', 'tomorrow 5 PM']
  .forEach(m => chat('+923001111111', m));

console.log('\n--- Sara: renting in Gulberg at 85k/month ---');
['hi', 'rent', 'Lahore, Gulberg', 'flat', '85k', '2', 'this month', 'Sara Khan, 03002222222']
  .forEach(m => chat('+923002222222', m));

console.log('\n--- Ahmed returns, types +92 format: same lead, updated ---');
bot.sessions.delete('+923001111111');
['hi', 'buy', 'Lahore, DHA Phase 9', 'plot', '1 crore 50 lakh', 'in 3 months', 'Ahmed Raza, +923001111111']
  .forEach(m => chat('+923001111111', m));

console.log('\n📊 Stats:', JSON.stringify(bot.stats(), null, 2));
console.log('Leads:', [...bot.leads.values()].map(l => `${l.name} ${l.phone} ${l.band} ${l.score}/100 enquiries=${l.enquiries}`).join(' | '));

// Conversation state machine: qualify buyer/renter -> match -> viewing/handoff.
// One session per chat; leads deduped by phone.
const { LISTINGS, parseBudget, fmtRs, matchListings, scoreLead, normalizePhone } = require('./realestate');

const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rahim Yar Khan'];

class RealEstateBot {
  constructor({ businessName = 'City Homes Realty', handoffPhone = '+92 3xx xxxxxxx' } = {}) {
    this.businessName = businessName;
    this.handoffPhone = handoffPhone;
    this.sessions = new Map();
    this.leads = new Map(); // phone -> lead
    this.viewings = [];
    this.seq = 1000;
  }

  stats() {
    const leads = [...this.leads.values()];
    return {
      leads: leads.length,
      hot: leads.filter(l => l.band === 'hot').length,
      warm: leads.filter(l => l.band === 'warm').length,
      cold: leads.filter(l => l.band === 'cold').length,
      viewings: this.viewings.length,
      listings: LISTINGS.length,
    };
  }

  handle(phone, raw) {
    const text = String(raw || '').trim();
    const lower = text.toLowerCase();
    let s = this.sessions.get(phone);
    if (!s) { s = { step: 'intent', data: {} }; this.sessions.set(phone, s); }

    if (/\b(human|agent|person|call me)\b/.test(lower) && s.step !== 'handoff') {
      s.prevStep = s.step; s.step = 'handoff';
      return { reply: `Connecting you to a human at ${this.businessName}. Call/WhatsApp ${this.handoffPhone}. Type BOT anytime to return to the assistant.`, handoff: true };
    }
    if (s.step === 'handoff') {
      if (/\b(bot|menu|assistant)\b/.test(lower)) {
        s.step = s.prevStep || 'intent';
        return { reply: `Back with the assistant. ${this.prompt(s)}` };
      }
      return { reply: `A human will reply here shortly. (${this.handoffPhone}) Type BOT to return to the assistant.`, handoff: true };
    }
    if (/^(hi|hello|assalam|salam|start|menu)\b/.test(lower) && s.step === 'intent' && !s.data.intent) {
      return { reply: `Welcome to ${this.businessName}! Are you looking to BUY or RENT? Reply BUY or RENT. (Type HUMAN anytime for a person.)` };
    }

    switch (s.step) {
      case 'intent': {
        if (/\b(buy|purchase|kharid)/.test(lower)) s.data.intent = 'buy';
        else if (/\b(rent|kiraya)/.test(lower)) s.data.intent = 'rent';
        else return { reply: 'Please reply BUY or RENT so I can qualify you correctly.' };
        s.step = 'city';
        return { reply: `Great — ${s.data.intent === 'buy' ? 'buying' : 'renting'}. Which city and area? e.g. "Lahore, DHA Phase 6" or just "Karachi".` };
      }
      case 'city': {
        const city = CITIES.find(c => lower.includes(c.toLowerCase())) || (/ryk|rahim/.test(lower) ? 'Rahim Yar Khan' : null);
        if (!city) return { reply: `Which city? We cover ${CITIES.join(', ')}. Add an area if you have one, e.g. "Lahore, Johar Town".` };
        s.data.city = city;
        const areaPart = text.replace(new RegExp(city, 'i'), '').replace(/^[\s,]+/, '').trim();
        s.data.area = areaPart || null;
        s.step = 'type';
        return { reply: `${city}${s.data.area ? ', ' + s.data.area : ''} noted. Property type? Reply HOUSE, FLAT, or PLOT.` };
      }
      case 'type': {
        if (/house|home/.test(lower)) s.data.type = 'house';
        else if (/flat|apartment/.test(lower)) s.data.type = 'flat';
        else if (/plot|land/.test(lower)) s.data.type = 'plot';
        else return { reply: 'Please reply HOUSE, FLAT, or PLOT.' };
        s.step = 'budget';
        return { reply: s.data.intent === 'rent'
          ? 'Monthly rent budget? e.g. "85k", "1 lakh", or "Rs 95,000".'
          : 'Total budget? e.g. "1.5 crore", "150 lakh", or "2.5 million" — all understood.' };
      }
      case 'budget': {
        const budget = parseBudget(text);
        if (!budget || budget < 1000) return { reply: 'I could not read that budget. Try "1.5 crore", "150 lakh", "85k" (rent), or "Rs 95,000".' };
        s.data.budget = budget;
        s.step = s.data.type === 'plot' ? 'timeline' : 'beds';
        return { reply: s.step === 'beds'
          ? `Budget ${fmtRs(budget)} noted. How many bedrooms minimum? Reply a number, e.g. 3.`
          : `Budget ${fmtRs(budget)} noted. When do you want to move/close? e.g. "immediate", "this month", "in 3 months".` };
      }
      case 'beds': {
        const n = parseInt(lower.match(/\d+/)?.[0], 10);
        if (!n || n < 1 || n > 10) return { reply: 'How many bedrooms minimum? Reply a number from 1 to 10.' };
        s.data.beds = n; s.step = 'timeline';
        return { reply: `${n}+ bedrooms. When do you want to move/close? e.g. "immediate", "this month", "in 3 months".` };
      }
      case 'timeline': {
        if (text.length < 2) return { reply: 'When do you want to move/close? e.g. "immediate", "this month", "in 3 months".' };
        s.data.timeline = text; s.step = 'phone';
        return { reply: 'Last step: your name and mobile number for the agent, e.g. "Ahmed Raza, 03001234567".' };
      }
      case 'phone': {
        const m = text.match(/(\+?92|0)?[\s-]?3\d{2}[\s-]?\d{7}/);
        if (!m) return { reply: 'Please send a valid Pakistani mobile, e.g. "Ahmed Raza, 03001234567".' };
        s.data.name = text.replace(m[0], '').replace(/[,]/g, '').trim() || 'Customer';
        s.data.phone = normalizePhone(m[0]);
        return this.finishQualification(phone, s);
      }
      case 'matches': {
        const n = parseInt(lower.match(/\d+/)?.[0], 10);
        if (/view|visit|appointment|book/.test(lower) || (n >= 1 && n <= (s.matches || []).length)) {
          const pick = s.matches[(n || 1) - 1];
          if (!pick) return { reply: 'Reply with the listing number to book a viewing, e.g. "1".' };
          s.pick = pick; s.step = 'viewing_time';
          return { reply: `Viewing for ${pick.title} (${fmtRs(pick.price)}${s.data.intent === 'rent' ? '/month' : ''}). Which day and time? e.g. "tomorrow 5 PM".` };
        }
        return { reply: 'Reply with a listing number (1-3) to book a viewing, or HUMAN for an agent.' };
      }
      case 'viewing_time': {
        if (text.length < 3) return { reply: 'Which day and time? e.g. "tomorrow 5 PM".' };
        const ref = `RE-${++this.seq}`;
        const viewing = { ref, listingId: s.pick.id, title: s.pick.title, when: text, name: s.data.name, phone: s.data.phone };
        this.viewings.push(viewing);
        const lead = this.leads.get(s.data.phone);
        if (lead) { lead.viewing = viewing; Object.assign(lead, scoreLead(lead, s.matches.length)); }
        s.step = 'done';
        return { reply: `Viewing booked! Ref ${ref}: ${s.pick.title}, ${text}. Our agent will confirm on ${s.data.phone}. Type HUMAN for a person, or MENU to start a new search.`, viewing, lead };
      }
      case 'done': {
        if (/menu|new|again|search/.test(lower)) { this.sessions.delete(phone); return this.handle(phone, 'hi'); }
        return { reply: 'Type MENU for a new search, or HUMAN for an agent.' };
      }
      default:
        s.step = 'intent';
        return { reply: 'Are you looking to BUY or RENT? Reply BUY or RENT.' };
    }
  }

  prompt(s) {
    return { intent: 'Reply BUY or RENT.', city: 'Which city and area?', type: 'Reply HOUSE, FLAT, or PLOT.',
      budget: 'What is your budget?', beds: 'How many bedrooms minimum?', timeline: 'When do you want to move/close?',
      phone: 'Your name and mobile number?', matches: 'Reply with a listing number to book a viewing.',
      viewing_time: 'Which day and time for the viewing?', done: 'Type MENU for a new search.' }[s.step] || 'Reply BUY or RENT.';
  }

  finishQualification(chatPhone, s) {
    const { matches, relaxed } = matchListings(s.data);
    s.matches = matches; s.step = 'matches';
    const { score, band } = scoreLead(s.data, matches.length);
    const existing = this.leads.get(s.data.phone);
    const lead = existing || { phone: s.data.phone, enquiries: 0, createdAt: new Date().toISOString() };
    Object.assign(lead, { ...s.data, score, band, matches: matches.map(m => m.id) });
    lead.enquiries += 1;
    this.leads.set(s.data.phone, lead);
    const lines = matches.map((m, i) =>
      `${i + 1}. ${m.title} — ${m.beds ? m.beds + ' bed, ' : ''}${fmtRs(m.price)}${s.data.intent === 'rent' ? '/month' : ''} (${m.id})`);
    const head = existing
      ? `Welcome back, ${s.data.name} — updated your existing lead (no duplicate created).`
      : `Thanks ${s.data.name}! You are qualified (${band} lead, score ${score}/100).`;
    const body = matches.length
      ? `${relaxed ? `Closest matches (${relaxed === 'area' ? 'widened area' : 'slightly over budget'}):` : 'Best matches:'}\n${lines.join('\n')}\nReply with a number to book a viewing, or HUMAN for an agent.`
      : 'No exact match in current inventory — an agent will search off-market options. Type HUMAN to talk now.';
    return { reply: `${head}\n${body}`, lead, matches };
  }
}

module.exports = { RealEstateBot };

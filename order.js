const L = require('./_lib');
const ETA = ['Abhi aa raha hoon', '5 minute mein', '10 minute mein', '15 minute mein', '20 minute mein', '30 minute mein'];
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {            // customer checks status of own order
      const {date, no} = req.query || {};
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{3}$/.test(no || '')) return res.status(400).json({error: 'bad'});
      const v = await L.redis('HGET', 'orders:' + date, no);
      return v ? res.status(200).json({status: JSON.parse(v).status}) : res.status(404).json({error: 'nf'});
    }
    if (req.method !== 'POST') return res.status(405).json({error: 'method'});
    const b = L.body(req), sh = L.shop();
    if (!sh.open) return res.status(403).json({error: 'closed', message: sh.message});

    const name = String(b.name || '').trim().slice(0, 40), phone = String(b.phone || '').trim().slice(0, 14);
    const utr = String(b.utr || '').replace(/\s/g, '');
    if (!name) return res.status(400).json({message: 'Naam daalo.'});
    if (phone && !/^[0-9+\s-]{10,14}$/.test(phone)) return res.status(400).json({message: 'Mobile number sahi daalo.'});
    if (!/^\d{12}$/.test(utr) || /^(\d)\1{11}$/.test(utr)) return res.status(400).json({message: 'Sahi 12 digit UTR number daalo.'});
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 20) return res.status(400).json({message: 'Cart khaali hai.'});

    const lines = []; let total = 0;
    for (const it of b.items) {
      const m = L.MENU[it.id], qty = Math.floor(+it.qty), price = m && m.opts[it.label];
      if (!price || !(qty >= 1 && qty <= 20)) return res.status(400).json({message: 'Menu update ho gaya hai. Page refresh karo.'});
      lines.push({id: it.id, line: m.line, label: it.label, qty, price}); total += qty * price;
    }
    const who = 'rl:' + L.ip(req);
    const n = await L.redis('INCR', who); if (n === 1) await L.redis('EXPIRE', who, 3600);
    if (n > 15) return res.status(429).json({message: 'Bahut zyada orders. Thodi der baad try karo.'});

    const ukey = 'utr:' + utr;
    if (await L.redis('SET', ukey, sh.date, 'NX', 'EX', 7776000) !== 'OK')
      return res.status(409).json({message: 'Ye UTR pehle use ho chuka hai. Sahi UTR daalo.'});
    try {
      const c = await L.redis('INCR', 'ctr:' + sh.date); if (c === 1) await L.redis('EXPIRE', 'ctr:' + sh.date, 259200);
      const no = String(100 + ((c - 1) % 900));
      const order = {no, date: sh.date, ts: Date.now(), name, phone,
        eta: ETA.includes(b.eta) ? b.eta : '10 minute mein', note: String(b.note || '').slice(0, 120),
        lines, total, utr, status: 'new', paid: false};
      await L.redis('HSET', 'orders:' + sh.date, no, JSON.stringify(order));
      return res.status(200).json({no, date: sh.date, total, ts: order.ts});
    } catch (e) { await L.redis('DEL', ukey).catch(() => {}); throw e; }
  } catch (e) { console.error(e); return res.status(500).json({message: 'Server mein dikkat hai. Shop ko call karo.'}); }
};

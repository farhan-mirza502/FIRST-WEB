const L = require('./_lib');
const OK = ['new', 'preparing', 'ready', 'done', 'cancelled'];
module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).json({error: 'method'});
    if (!await L.adminOk(req, res)) return;
    const b = L.body(req);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || !/^\d{3}$/.test(b.no || '')) return res.status(400).json({error: 'bad'});
    const key = 'orders:' + b.date, v = await L.redis('HGET', key, b.no);
    if (!v) return res.status(404).json({error: 'nf'});
    const o = JSON.parse(v);
    if (b.status !== undefined) { if (!OK.includes(b.status)) return res.status(400).json({error: 'bad'}); o.status = b.status; o[b.status + 'At'] = Date.now(); }
    if (b.paid !== undefined) o.paid = !!b.paid;
    await L.redis('HSET', key, b.no, JSON.stringify(o));
    res.status(200).json({ok: true, order: o});
  } catch (e) { console.error(e); res.status(500).json({error: 'server'}); }
};

const L = require('./_lib');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!await L.adminOk(req, res)) return;
    const days = Math.min(90, Math.max(1, parseInt((req.query || {}).days) || 1));
    const dates = Array.from({length: days}, (_, i) => L.istDate(i));
    const out = await L.redisMulti(dates.map(d => ['HGETALL', 'orders:' + d]));
    const orders = [];
    out.forEach(flat => { for (let i = 1; i < (flat || []).length; i += 2) orders.push(JSON.parse(flat[i])); });
    orders.sort((a, b) => a.ts - b.ts);
    res.status(200).json({orders, menu: L.menuList(), today: L.istDate(0)});
  } catch (e) { console.error(e); res.status(500).json({error: 'server'}); }
};

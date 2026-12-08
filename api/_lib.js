const crypto = require('crypto');
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOK = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

/* ---- MENU (same prices as the website; server is the source of truth) ---- */
const MENU = {
  'st-soya':   {line:'Soya Veg Steam Momos', opts:{Half:40, Full:70}},
  'st-veg':    {line:'Veg Steam Momos',      opts:{Half:50, Full:90}},
  'st-paneer': {line:'Paneer Steam Momos',   opts:{Half:60, Full:100}},
  'ku-veg':    {line:'Veg Kurkure Momos',    opts:{Half:70, Full:120}},
  'ku-paneer': {line:'Paneer Kurkure Momos', opts:{Half:80, Full:140}},
  'cc':        {line:'Cold Coffee',          opts:{Small:50, Regular:80}},
  'hc':        {line:'Hot Coffee',           opts:{Small:30, Regular:50}},
  'tea':       {line:'Tea',                  opts:{Small:15, Regular:20}}
};
const menuList = () => Object.entries(MENU).flatMap(([id, m]) =>
  Object.entries(m.opts).map(([label, price]) => ({key: id + '|' + label, line: m.line, label, price})));

/* ---- Shop hours (India time): 4 PM - 10 PM, Tuesday closed, last order 9:45 PM ---- */
const OPEN = 16 * 60, LAST = 21 * 60 + 45;
function istNow() {
  const t = new Date(Date.now() + 19800000);
  return {day: t.getUTCDay(), mins: t.getUTCHours() * 60 + t.getUTCMinutes(), date: t.toISOString().slice(0, 10)};
}
function istDate(back = 0) { return new Date(Date.now() + 19800000 - back * 86400000).toISOString().slice(0, 10); }
function shop() {
  const n = istNow();
  const open = n.day !== 2 && n.mins >= OPEN && n.mins < LAST;
  return {open, date: n.date, message: open ? '' :
    n.day === 2 ? 'Aaj Tuesday hai, shop band hai. Kal shaam 4 baje se open.' :
    n.mins < OPEN ? 'Shop abhi band hai. Aaj shaam 4 baje khulegi.' :
    'Aaj ke orders band ho gaye (last order 9:45 PM). Shop kal shaam 4 baje se open.'};
}

/* ---- Redis: Upstash REST, or any normal Redis URL (e.g. Redis Cloud) ---- */
const RURL = process.env.REDIS_URL || process.env.REDISCLOUD_URL;
let client = null, connecting = null;
async function tcp() {
  if (client && client.isOpen) return client;
  client = null;
  if (!connecting) {
    const c = require('redis').createClient({url: RURL, socket: {connectTimeout: 8000, reconnectStrategy: false}});
    c.on('error', () => {});
    connecting = c.connect().then(() => { client = c; connecting = null; return c; }).catch(e => { connecting = null; throw e; });
  }
  return connecting;
}
const flat = r => r instanceof Map ? [...r].flat() : (r && !Array.isArray(r) && typeof r === 'object') ? Object.entries(r).flat() : r;
async function redis(...cmd) {
  if (!(URL_ && TOK) && RURL) { const c = await tcp(); return flat(await c.sendCommand(cmd.map(String))); }
  if (!URL_ || !TOK) throw new Error('Database not connected');
  const r = await fetch(URL_, {method: 'POST', headers: {Authorization: 'Bearer ' + TOK}, body: JSON.stringify(cmd)});
  const j = await r.json(); if (j.error) throw new Error(j.error); return j.result;
}
async function redisMulti(cmds) {
  if (!(URL_ && TOK) && RURL) return Promise.all(cmds.map(c => redis(...c)));
  const r = await fetch(URL_ + '/pipeline', {method: 'POST', headers: {Authorization: 'Bearer ' + TOK}, body: JSON.stringify(cmds)});
  const j = await r.json(); return j.map(x => { if (x.error) throw new Error(x.error); return x.result; });
}

/* ---- helpers ---- */
const ip = req => String((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket?.remoteAddress || 'x').trim();
const body = req => typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
async function adminOk(req, res) {
  const key = 'fail:' + ip(req);
  if ((+await redis('GET', key) || 0) >= 10) { res.status(429).json({error: 'locked', message: 'Bahut galat try. 10 minute baad aana.'}); return false; }
  const pin = process.env.ADMIN_PIN || '', got = String(req.headers['x-admin-pin'] || '');
  const ok = pin.length >= 4 && got.length === pin.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(pin));
  if (!ok) { await redis('INCR', key); await redis('EXPIRE', key, 600); res.status(401).json({error: 'pin'}); return false; }
  return true;
}
module.exports = {MENU, menuList, shop, istDate, redis, redisMulti, ip, body, adminOk};

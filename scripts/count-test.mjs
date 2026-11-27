// Tests api/count.js against an in-memory stand-in for its two Postgres tables. node scripts/count-test.mjs
const { default: handler, __setSql } = await import('../api/count.js');
const counts = new Map(), sources = new Map(), seen = [];
// a tagged-template stand-in that understands exactly the statements count.js sends
const fake = async (strings, ...v) => {
  const q = strings.join('?').replace(/\s+/g, ' ');
  seen.push(q);
  if (q.startsWith('CREATE TABLE')) return [];
  if (q.startsWith('INSERT INTO nglo_counts')) { const k = `${v[0]}|${v[1]}`; counts.set(k, (counts.get(k) || 0) + 1); return []; }
  if (q.startsWith('INSERT INTO nglo_sources')) { sources.set(v[0], (sources.get(v[0]) || 0) + 1); return []; }
  if (q.startsWith('SELECT event, SUM(n)')) { const s = {}; for (const [k, n] of counts) { const e = k.split('|')[1]; s[e] = (s[e] || 0) + n; } return Object.entries(s).map(([event, n]) => ({ event, n: String(n) })); }
  if (q.startsWith("SELECT to_char(day")) return [...counts].filter(([k]) => k.split('|')[0] >= v[0]).map(([k, n]) => ({ day: k.split('|')[0], event: k.split('|')[1], n: String(n) }));
  if (q.startsWith('SELECT src, n')) return [...sources].map(([src, n]) => ({ src, n: String(n) }));
  throw new Error('unexpected query: ' + q);
};
__setSql(fake);
const call = (method, { body, query, ua = 'Mozilla/5.0 Chrome' } = {}) => new Promise((resolve) => {
  const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; }, json(o) { resolve({ code: this.code, body: o }); }, end() { resolve({ code: this.code }); } };
  handler({ method, body, query: query || {}, headers: { 'user-agent': ua } }, res);
});
const ok = (cond, msg) => { console.log(cond ? 'ok  ' : 'FAIL', msg); if (!cond) process.exitCode = 1; };

ok((await call('POST', { body: '{"e":"visit","src":"linkedin"}' })).code === 204, 'visit from LinkedIn (sendBeacon sends text)');
ok((await call('POST', { body: { e: 'visit', src: 'nonsense' } })).code === 204, 'unknown source: visit counted, source dropped');
await call('POST', { body: { e: 'type' } });
for (let i = 0; i < 3; i++) await call('POST', { body: { e: 'remix' } });
await call('POST', { body: { e: 'download' } }); await call('POST', { body: { e: 'ttf' } }); await call('POST', { body: { e: 'share' } });
ok((await call('POST', { body: { e: 'hack' } })).code === 400, 'unknown events are refused');
ok((await call('POST', { body: 'not json' })).code === 400, 'garbage is refused');
ok((await call('POST', { body: { e: 'download' }, ua: 'Googlebot/2.1' })).code === 204, 'a bot gets 204…');
const g = await call('GET');
ok(g.body.totals.visit === 2 && g.body.totals.remix === 3 && g.body.fontsMade === 2, `…and isn't counted: totals ${JSON.stringify(g.body.totals)}, fontsMade ${g.body.fontsMade}`);
const d = await call('GET', { query: { days: '30' } });
ok(d.body.daily.length === 30 && d.body.daily.at(-1).remix === 3 && d.body.sources.linkedin === 1 && !('nonsense' in d.body.sources), 'daily series and sources');
ok(seen.filter((q) => q.startsWith('CREATE')).length === 2, 'tables created once, on first use');
ok(seen.every((q) => !/name|ip|agent|cookie/i.test(q)), 'no personal data in any statement');

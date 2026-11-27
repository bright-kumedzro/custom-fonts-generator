/* Anonymous usage counts for Ŋlɔ. POST adds 1 to an event's count for today; GET returns the totals (and, with
   ?days=N, the daily series and where visits came from). Nothing personal is stored: no names (they never leave
   the browser), no cookies, no IP addresses, no user agents. Storage: Neon Postgres (the Vercel integration sets
   DATABASE_URL), over Neon's serverless HTTP driver. Two small tables, created on first use:
     nglo_counts(day, event, n)   one row per day and event
     nglo_sources(src, n)         visits by where they came from */

const EVENTS = ['visit', 'type', 'remix', 'download', 'ttf', 'share'];
const SOURCES = ['linkedin', 'whatsapp', 'x', 'facebook', 'instagram', 'google', 'share', 'portfolio', 'github', 'direct', 'other'];
const BOT = /bot|crawl|spider|slurp|headless|preview|facebookexternalhit|whatsapp\/|linkedinbot|embedly|monitor|curl|wget|python|axios|node-fetch/i;
const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;

let sql = null, ready = null;
export function __setSql(fn) { sql = fn; ready = null; }   // tests swap in a stand-in
async function db() {
  if (!sql) { const { neon } = await import('@neondatabase/serverless'); sql = neon(DB_URL); }
  ready ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS nglo_counts (day date NOT NULL, event text NOT NULL, n bigint NOT NULL DEFAULT 0, PRIMARY KEY (day, event))`;
    await sql`CREATE TABLE IF NOT EXISTS nglo_sources (src text PRIMARY KEY, n bigint NOT NULL DEFAULT 0)`;
  })().catch((e) => { ready = null; throw e; });
  await ready;
  return sql;
}
const day = (d = new Date()) => d.toISOString().slice(0, 10);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!DB_URL && !sql) return res.status(503).json({ error: 'counter not configured' });

  if (req.method === 'POST') {
    if (BOT.test(req.headers['user-agent'] || '')) return res.status(204).end();
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
    const e = body?.e, src = SOURCES.includes(body?.src) ? body.src : null;
    if (!EVENTS.includes(e)) return res.status(400).json({ error: 'unknown event' });
    try {
      const q = await db(), d = day();
      await q`INSERT INTO nglo_counts (day, event, n) VALUES (${d}, ${e}, 1) ON CONFLICT (day, event) DO UPDATE SET n = nglo_counts.n + 1`;
      if (e === 'visit' && src) await q`INSERT INTO nglo_sources (src, n) VALUES (${src}, 1) ON CONFLICT (src) DO UPDATE SET n = nglo_sources.n + 1`;
    } catch { return res.status(502).json({ error: 'store unavailable' }); }
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    try {
      const q = await db();
      const rows = await q`SELECT event, SUM(n)::bigint AS n FROM nglo_counts GROUP BY event`;
      const t = Object.fromEntries(EVENTS.map((e) => [e, +(rows.find((r) => r.event === e)?.n || 0)]));
      const out = { totals: t, fontsMade: t.download + t.ttf };
      const days = Math.min(90, Math.max(0, parseInt(req.query?.days, 10) || 0));
      if (days) {
        const dates = [...Array(days)].map((_, i) => day(new Date(Date.now() - (days - 1 - i) * 864e5)));
        const recent = await q`SELECT to_char(day, 'YYYY-MM-DD') AS day, event, n FROM nglo_counts WHERE day >= ${dates[0]}`;
        out.daily = dates.map((d) => ({ date: d, ...Object.fromEntries(EVENTS.map((e) => [e, +(recent.find((r) => r.day === d && r.event === e)?.n || 0)])) }));
        const srcs = await q`SELECT src, n FROM nglo_sources`;
        out.sources = Object.fromEntries(SOURCES.map((s) => [s, +(srcs.find((r) => r.src === s)?.n || 0)]));
      }
      return res.status(200).json(out);
    } catch {
      return res.status(502).json({ error: 'store unavailable' });
    }
  }
  return res.status(405).end();
}

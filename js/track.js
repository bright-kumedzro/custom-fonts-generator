/* Counting, anonymously: which steps people reach (visit, type, remix, download, share) and where visits came
   from. Only the event's name is sent, never what anyone typed. Visits and first types count once per tab
   session; remixes at most 30 per session, so one keen visitor can't skew the numbers. */
const once = new Set(['visit', 'type']), CAP = { remix: 30 };

function source() {
  const p = new URLSearchParams(location.search).get('ref');
  if (p) return /^[a-z]+$/.test(p) ? p : 'other';
  let h = '';
  try { h = document.referrer ? new URL(document.referrer).hostname : ''; } catch { /* ignore */ }
  if (!h || h === location.hostname) return 'direct';
  if (/linkedin|lnkd\.in/.test(h)) return 'linkedin';
  if (/whatsapp|wa\.me/.test(h)) return 'whatsapp';
  if (/(^|\.)x\.com$|twitter|t\.co$/.test(h)) return 'x';
  if (/facebook|fb\.com/.test(h)) return 'facebook';
  if (/instagram/.test(h)) return 'instagram';
  if (/google\./.test(h)) return 'google';
  if (/brightkumedzro\.com$/.test(h)) return 'portfolio';
  if (/github/.test(h)) return 'github';
  return 'other';
}

function seen(e) {
  try {
    const k = `nglo:t:${e}`, n = +(sessionStorage.getItem(k) || 0);
    if (once.has(e) && n) return true;
    if (CAP[e] && n >= CAP[e]) return true;
    sessionStorage.setItem(k, n + 1);
  } catch { /* storage blocked: count anyway */ }
  return false;
}

export function track(e) {
  if (location.hostname === 'localhost' || location.protocol === 'file:' || navigator.webdriver) return;
  if (seen(e)) return;
  const body = JSON.stringify(e === 'visit' ? { e, src: source() } : { e });
  try {
    if (!navigator.sendBeacon?.('/api/count', body)) fetch('/api/count', { method: 'POST', body, keepalive: true }).catch(() => {});
  } catch { /* never let counting break the page */ }
}

/* the public "fonts made" figure, once it's big enough to be worth showing */
export async function fontsMade() {
  try {
    const r = await fetch('/api/count', { cache: 'no-store' });
    if (!r.ok) return 0;
    return (await r.json()).fontsMade || 0;
  } catch { return 0; }
}

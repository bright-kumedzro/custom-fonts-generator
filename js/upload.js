/* "Start from a font you like": the picker, the result card, Match the feel, and Remix an open font.
   The font file is read with File.arrayBuffer() and handed to a Worker (js/font-worker.js), which does all the
   parsing, measuring and outline work. The file is never sent anywhere: no request in this module carries it.
   Everything shown from the file (its names, licence text) goes in with textContent, never as HTML. */
import { SLIDERS, IDENTITY } from './remix.js';
import { nameProblem, clean } from './licence.js';
import { toWOFF, zip, css, specimen, remixReadme, fileBase } from './pack.js';
import { track } from './track.js';

const $ = (s) => document.querySelector(s);
const MAX_BYTES = 30 * 1024 * 1024;
const PREVIEW = ['Aa Gg Rr 123', 'Ɛɛ Ɔɔ Ŋŋ Ɖɖ Ʋʋ Ɣɣ Ƒƒ'];
const EXTRA = 'HBb';   // the kerning target (H) and the share card's line (Aa Bb Ɛɛ Ɔɔ Ŋŋ 123)
const WATCHDOG_MS = 20000;   // a request the worker hasn't answered by then is treated as stuck
const STUCK = 'Ŋlɔ took too long with this font and stopped. Try again, or pick another font.';

export function setupFonts(h) {
  let worker = null, session = 0, picked = null, info = null, set = { ...IDENTITY }, glyphs = new Map();
  let reqId = 0, inflight = false, pending = false, firstGlyphs = null;
  const waiters = new Map();   // request id → { resolve, reject, timer }

  /* ---------- picking a file ---------- */
  const file = $('#fontfile'), prog = $('#fprog'), fill = prog.querySelector('.fill'), bar = prog.querySelector('[role=progressbar]');
  const err = $('#ferr'), res = $('#fres');
  const showErr = (msg) => { prog.hidden = true; res.hidden = true; err.textContent = msg; err.hidden = false; h.announce(msg); };
  const showProgress = (p, label) => {
    prog.hidden = false; err.hidden = true;
    fill.style.width = `${Math.round(p * 100)}%`;
    bar.setAttribute('aria-valuenow', Math.round(p * 100));
    if (label) $('#fprogl').textContent = `${label}…`;
  };

  /* Every request to the worker has an id and a watchdog. If the worker fails or stops answering, it's
     terminated, everything waiting on it is told so (buttons come back), and the next request starts a fresh
     worker from the same file. Each worker belongs to one pick: replies from an older one are ignored. */
  function failAll(msg) {
    for (const w of waiters.values()) { clearTimeout(w.timer); w.reject(new Error(msg)); }
    waiters.clear();
    inflight = pending = false;
    if (firstGlyphs) { const f = firstGlyphs; firstGlyphs = null; f.reject(new Error(msg)); }
  }
  function kill(msg) { worker?.terminate(); worker = null; failAll(msg); }
  function call(msg, transfer = []) {
    if (!worker) return Promise.reject(new Error(STUCK));
    return new Promise((resolve, reject) => {
      const id = ++reqId;
      const timer = setTimeout(() => kill(STUCK), WATCHDOG_MS);
      waiters.set(id, { resolve, reject, timer });
      worker.postMessage({ ...msg, id }, transfer);
    });
  }
  // a fresh worker for this file (the old one is stopped); resolves with what it found
  async function openFile(f) {
    kill('');
    const mine = ++session;
    const buf = await f.arrayBuffer();
    if (mine !== session) throw new Error('');
    try {
      worker = new Worker(new URL('./font-worker.js', import.meta.url), { type: 'module' });
    } catch { throw new Error('This browser can’t read fonts in the background. Try a recent Chrome, Edge, Firefox or Safari.'); }
    worker.onmessage = (e) => { if (mine === session) onMessage(e.data); };
    worker.onerror = () => { if (mine === session) kill('Ŋlɔ couldn’t read this file. It may be damaged, or not a font. Try a .ttf or .otf.'); };
    const m = await call({ type: 'open', buf }, [buf]);   // transferred: the page keeps no copy
    return m.info;
  }
  // a worker that has this file open, starting one again if the last one was stopped
  async function ready() {
    if (worker) return;
    if (!picked) throw new Error('Pick a font file first.');
    await openFile(picked);
  }

  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';   // so picking the same file again still fires
    if (!f) return;
    h.leaveRemix();   // a remix belongs to the font it came from: picking another one ends it
    res.hidden = true; info = null; picked = null; glyphs = new Map();
    kill('');
    session++;   // anything still on its way for the last file is now stale
    if (f.size > MAX_BYTES) return showErr(`This file is ${(f.size / 1048576).toFixed(0)} MB. Ŋlɔ reads fonts up to 30 MB. Pick a smaller font file.`);
    if (!f.size) return showErr('This file is empty. Pick a .ttf or .otf font file.');
    showProgress(0.03, 'Reading the file');
    const mine = session + 1;   // openFile takes the next session number
    try {
      const found = await openFile(f);
      if (mine !== session) return;
      picked = f; info = found;
      showResult();
    } catch (e) {
      if (mine !== session || !e.message) return;   // a newer pick took over
      showErr(/\b(Use|Try|Pick)\b/.test(e.message) ? e.message : `${e.message} Try another .ttf or .otf file.`);
    }
  });

  function onMessage(m) {
    if (m.type === 'progress') return showProgress(m.p, m.label);
    const w = waiters.get(m.id);
    if (!w) return;   // nobody is waiting for it any more
    waiters.delete(m.id); clearTimeout(w.timer);
    if (m.type === 'error') w.reject(new Error(m.message)); else w.resolve(m);
  }

  /* ---------- what Ŋlɔ found ---------- */
  function showResult() {
    prog.hidden = true;
    const style = info.style && !/^regular$/i.test(info.style) ? ` ${info.style}` : '';
    $('#fname').textContent = `${info.family}${style}`;
    const lic = $('#flic');
    lic.textContent = '';
    lic.className = `lic ${info.licence.open ? 'open' : 'closed'}`;
    const line = (tag, text) => { const el = document.createElement(tag); el.textContent = text; lic.append(el); };
    if (info.licence.open) {
      line('b', `Licence: ${info.licence.name}`);
      line('span', info.licence.plain);
      if (info.tooComplex) line('span', info.tooComplex);
    } else {
      line('b', 'Remix isn’t available for this font');
      line('span', info.licence.why);
      if (info.licence.quote) line('span', `Its licence says: “${info.licence.quote}”`);
      line('span', 'You can still match its feel: Ŋlɔ draws all-new letters with a similar weight, width and roundness.');
    }
    $('#fsum').textContent = `${info.summary}.`;
    const notes = [];
    if (info.variableNote) notes.push(info.variableNote);
    if (info.missingRef.length > 3) notes.push(`It has no ${info.missingRef.join(' ')}, so the feel is a rough guess.`);
    $('#fnotes').textContent = notes.join(' ');
    $('#fnotes').hidden = !notes.length;
    const canRemix = info.licence.open && !info.tooComplex;
    $('#fremix').hidden = !canRemix;
    $('#fmatch').classList.toggle('primary', !canRemix);
    res.hidden = false;
    h.announce(`${info.family} is ready. ${info.licence.open ? 'You can match its feel or remix it.' : 'You can match its feel.'}`);
  }

  /* ---------- Match the feel ---------- */
  $('#fmatch').addEventListener('click', () => {
    if (!info) return;
    h.match(info.dials);
    const m = $('#matched');
    m.textContent = '';
    const b = document.createElement('b'); b.textContent = `Matched to ${info.family}:`;
    m.append(b, ` ${info.summary}. New letters, drawn by Ŋlɔ. Keep tuning, or tap your name for something new.`);
    m.hidden = false;
    h.openView('tune');
    h.announce(`Matched the feel of ${info.family}: ${info.summary}`);
  });

  /* ---------- Remix an open font ---------- */
  const rd = $('#rdials');
  for (const [key, d] of Object.entries(SLIDERS)) {
    const row = document.createElement('label');
    row.className = 'dial';
    row.innerHTML = `<span>${d.label}</span><input type="range" min="${d.min}" max="${d.max}" step="${d.step}" data-key="${key}">`;
    row.querySelector('input').addEventListener('input', (e) => { set[key] = +e.target.value; request(); });
    rd.append(row);
  }
  const syncSliders = () => { for (const el of rd.querySelectorAll('input')) el.value = set[el.dataset.key]; };

  const visible = () => [...new Set([...h.text(), ...PREVIEW.join(''), ...EXTRA])].filter((c) => c.trim());
  function request() {
    if (!info?.licence.open || info.tooComplex) return;
    if (inflight) { pending = true; return; }
    inflight = true;
    const mine = session;
    ready()
      .then(() => call({ type: 'remix', set: { ...set }, chars: visible() }))
      .then((m) => gotGlyphs(m, mine))
      .catch((e) => {
        inflight = false;
        if (firstGlyphs) { const f = firstGlyphs; firstGlyphs = null; f.reject(e); }
        if (e.message) h.announce(e.message);
      });
  }
  function gotGlyphs(m, mine) {
    inflight = false;
    if (!info) return;   // the font was replaced while this was on its way
    glyphs = new Map(Object.entries(m.glyphs));
    if (firstGlyphs) { const f = firstGlyphs; firstGlyphs = null; f.resolve(); }
    else { h.refresh(); drawPreview(); }
    if (pending) { pending = false; request(); }
  }
  // a letter typed while remixing: fetch it (and redraw the rest) at the current settings
  $('#type').addEventListener('input', () => { if (h.isRemix()) request(); });

  $('#fremix').addEventListener('click', async (e) => {
    if (!info?.licence.open || info.tooComplex) return;
    const btn = e.currentTarget, was = btn.textContent;
    btn.disabled = true; btn.textContent = 'Getting it ready…';
    set = { ...IDENTITY }; syncSliders();
    try {
      await new Promise((resolve, reject) => { firstGlyphs = { resolve, reject }; request(); });
    } catch (x) {
      if (x.message) { err.textContent = x.message; err.hidden = false; }   // no message: a newer pick took over
      return;
    } finally { btn.disabled = false; btn.textContent = was; }
    h.remix((ch) => glyphs.get(ch), info.dials);
    request();   // the name may have just been filled in: fetch its letters too
    $('#rtitle').textContent = `Remix ${info.family}`;
    const drawn = (info.drawn || []).filter((c) => !/[̀-ͯ]/.test(c));
    const marks = (info.drawn || []).length - drawn.length + (info.accents || []).length;
    const notes = [];
    if (drawn.length) notes.push(`${info.family} doesn’t have ${drawn.join(' ')}, so Ŋlɔ drew them to fit${marks ? `, along with ${marks} accent${marks > 1 ? 's' : ''}` : ''}.`);
    else if (marks) notes.push(`Ŋlɔ drew ${marks} accent${marks > 1 ? 's' : ''} this font doesn’t have.`);
    const sc = info.coverage.scripts;
    if (sc.length) {
      const [first, ...rest] = sc;
      notes.push(`${first} characters aren’t included yet${rest.length ? `, nor ${rest.length > 1 ? `${rest.slice(0, -1).join(', ')} or ${rest[rest.length - 1]}` : rest[0]}` : ''}. Your remix has Ŋlɔ’s ${info.coverage.of} characters.`);
    }
    $('#rnotes').textContent = notes.join(' ');
    $('#rkey').hidden = !drawn.length;
    const rl = $('#rlic');
    rl.textContent = {
      ofl: 'Your remix stays under the SIL Open Font License, like the original. Anyone may use, share and change it on the same terms. It can be sold as part of other work, but not as a font file on its own.',
      apache: 'Your remix stays under the Apache License 2.0, like the original. Anyone may use, share and change it on the same terms.',
      ufl: 'Your remix stays under the Ubuntu Font Licence, like the original. Anyone may use, share and change it on the same terms.',
    }[info.licence.kind];
    $('#rlicfile').textContent = info.licence.file;
    h.openView('tune');
    drawPreview();
    h.announce(`Remixing ${info.family}. Move the sliders to change it.`);
  });

  /* the preview strip: a few letters and the Ghanaian line, with the ones Ŋlɔ drew in the accent colour */
  const cv = $('#rprev');
  function drawPreview() {
    if (!h.isRemix() || !cv.clientWidth) return;
    const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(document.documentElement), ink = cs.getPropertyValue('--ink').trim(), acc = cs.getPropertyValue('--accent').trim();
    const drawn = new Set(info.drawn || []);
    const adv = (ch) => glyphs.get(ch)?.advance ?? 300;
    const widths = PREVIEW.map((l) => [...l].reduce((a, ch) => a + adv(ch), 0));
    const s = Math.min((W - 28) / Math.max(...widths), (H - 18) / 2 / 1000 * 1.05);
    PREVIEW.forEach((line, i) => {
      let x = (W - widths[i] * s) / 2;
      const base = 12 + (i + 0.78) * ((H - 18) / 2);
      for (const ch of line) {
        const g = glyphs.get(ch);
        if (g?.contours.length) {
          c.fillStyle = drawn.has(ch) ? acc : ink;
          c.beginPath();
          for (const ct of g.contours) { ct.forEach(([px, py], k) => (k ? c.lineTo : c.moveTo).call(c, x + px * s, base - py * s)); c.closePath(); }
          c.fill('nonzero');
        }
        x += adv(ch) * s;
      }
    });
  }
  addEventListener('themechange', drawPreview);
  addEventListener('resize', drawPreview);

  /* ---------- keeping a remix: a new name, the licence, the files ---------- */
  const fam = $('#family'), nameErr = $('#nameerr');
  function checkName() {
    const problem = h.isRemix() && info ? nameProblem(fam.value, info.blocked) : '';
    nameErr.textContent = problem; nameErr.hidden = !problem;
    fam.setAttribute('aria-invalid', problem ? 'true' : 'false');
    for (const id of ['download', 'ttf']) $(`#${id}`).disabled = !!problem;
    return problem;
  }
  fam.addEventListener('input', checkName);
  fam.addEventListener('check', checkName);

  async function download(kind) {
    if (!info?.licence.open) return;
    const family = clean(fam.value, 40), designer = clean($('#designer').value, 60);
    if (checkName()) return;
    const base = fileBase(family);
    let r;
    try { await ready(); r = await call({ type: 'build', set: { ...set }, family, designer }); }
    catch (e) { nameErr.textContent = e.message || STUCK; nameErr.hidden = false; h.announce(nameErr.textContent); return; }
    if (kind === 'ttf') {
      h.save(new Blob([r.ttf], { type: 'font/ttf' }), `${base}.ttf`);
      track('ttf'); h.announce(`${family}.ttf downloaded`);
      return;
    }
    const texts = await import('./licence-texts.js');
    const body = { ofl: texts.OFL, apache: texts.APACHE, ufl: texts.UFL }[info.licence.kind];
    // OFL and UFL copies carry the copyright notice above the licence, as the original's OFL.txt does
    const licenceFile = info.licence.kind === 'apache' ? body : `${r.copyright}\n\n${body}`;
    const ttf = new Uint8Array(r.ttf), woff = await toWOFF(r.ttf);
    const z = zip([
      { name: `${base}/${base}.ttf`, data: ttf },
      { name: `${base}/${base}.woff`, data: woff },
      { name: `${base}/${base}.css`, data: css(family, base, r.weightClass, r.slant > 0) },
      { name: `${base}/specimen.html`, data: specimen(family, designer, base) },
      { name: `${base}/README.txt`, data: remixReadme({ family, designer, base, original: info.family, licence: info.licence, copyright: r.copyright, drawn: info.drawn || [], accents: info.accents || [], scripts: info.coverage.scripts, blocked: info.blocked, chars: info.coverage.of }) },
      { name: `${base}/${info.licence.file}`, data: licenceFile },
    ]);
    h.save(new Blob([z], { type: 'application/zip' }), `${base}.zip`);
    track('download');
    h.announce(`${family} downloaded`);
  }

  return { download };
}

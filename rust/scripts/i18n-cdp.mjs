// The texts on the pages of a running Tai, to compare before and after a change (or between languages).
//   node rust/scripts/i18n-cdp.mjs dump <out.json> [name…]    every page below, or only those whose name starts so
//   node rust/scripts/i18n-cdp.mjs diff <a.json> <b.json>     exit code 1 when a text differs
// Needs a test instance: a copy of the data in TAI_ROOT, started with WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=
// "--remote-debugging-port=9333 --disable-backgrounding-occluded-windows" (icons load behind other windows too).
// Recording is paused first. The dumps hold real app and page names: keep them out of the repository. The page's clock
// says 2026-12-16 14:30, so dumps of different days compare.

import { readFileSync, writeFileSync } from 'node:fs';

const PORT = process.env.CDP_PORT ?? '9333';
const [mode, a, b, ...more] = process.argv.slice(2);

const PAGES = (ids) => ({
  'overview/live': '/',
  'overview/day': '/?r=day&d=2026-12-10',
  'overview/week': '/?r=week&d=2026-12-09',
  'overview/week-live': '/?r=week',
  'overview/range': '/?r=custom&s=2026-11-12&e=2026-12-06',
  'apps/day': '/apps?p=day&d=2026-12-10&tab=apps',
  'apps/week': '/apps?p=week&tab=apps',
  'apps/month': '/apps?p=month&d=2026-11-10&tab=apps',
  'apps/year': '/apps?p=year&tab=apps&scope=all&sort=ever',
  'apps/range': '/apps?p=custom&s=2026-11-12&e=2026-12-06&tab=apps',
  'apps/stale': '/apps?p=day&d=2026-12-10&tab=apps&scope=stale',
  'apps/none': '/apps?p=day&d=2026-12-10&tab=apps&q=zzzzzz',
  'sites/day': '/apps?p=day&d=2026-12-10&tab=sites',
  'sites/week': '/apps?p=week&d=2026-12-09&tab=sites',
  'sites/month': '/apps?p=month&d=2026-11-10&tab=sites',
  'categories/day': '/categories?p=day&d=2026-12-10',
  'categories/week': '/categories?p=week',
  'categories/month': '/categories?p=month&d=2026-11-10',
  'categories/range': '/categories?p=custom&s=2026-11-12&e=2026-12-06',
  'categories/sites': '/categories?p=month&d=2026-11-10&kind=site',
  'members/app': `/categories/app/${ids.cat}?p=week&d=2026-12-09`,
  'members/none': '/categories/app/0?p=month&d=2026-11-10',
  'members/site': `/categories/web/${ids.webCat}?p=month&d=2026-11-10`,
  'app/day': `/app/${ids.app}?p=day&d=2026-12-10`,
  'app/week': `/app/${ids.app}?p=week`,
  'app/month': `/app/${ids.app}?p=month&d=2026-11-10`,
  'app/year': `/app/${ids.app}?p=year`,
  'app/browser': `/app/${ids.browser}?p=day&d=2026-12-10`,
  'app/light': `/app/${ids.light}?p=month&d=2026-11-10`,
  'site/day': `/site/${ids.site}?p=day&d=2026-12-10`,
  'site/week': `/site/${ids.site}?p=week&d=2026-12-09`,
  'site/month': `/site/${ids.site}?p=month&d=2026-11-10`,
  'site/year': `/site/${ids.site}?p=year`,
  settings: '/settings',
});

/** In the page: every text in reading order, then what is only said in attributes. Text split over elements of one line
 *  stays split, but the spaces around it do not count. */
const COLLECT = `(() => {
  const out = [];
  const say = (kind, s) => { s = String(s ?? '').replace(/\\s+/g, ' ').trim(); if (s) out.push(kind ? kind + ': ' + s : s); };
  const seen = (e) => !e.closest('script, style, noscript') && getComputedStyle(e).display !== 'none';
  const walk = (n) => {
    if (n.nodeType === 3) return say('', n.data);
    if (n.nodeType !== 1 || !seen(n)) return;
    for (const a of ['title', 'aria-label', 'placeholder', 'alt', 'data-tip']) if (n.hasAttribute(a)) say(a, n.getAttribute(a));
    if (n.tagName === 'INPUT' && n.type !== 'checkbox' && n.type !== 'radio') say('value', n.value);
    n.childNodes.forEach(walk);
  };
  walk(document.body);
  return out;
})()`;

/** Runs before the page's own scripts. */
const SETUP = `(() => {
  const Real = Date, from = Real.now(), at = new Real(2026, 11, 16, 14, 30).getTime();
  const now = () => at + Real.now() - from;
  window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [now()])); } static now() { return now(); } };
  // the calls to the shell that have not come back
  const ask = window.fetch;
  window.__busy = 0;
  window.fetch = (...a) => (window.__busy++, ask(...a).finally(() => window.__busy--));
})()`;

/** No call is open and every icon in sight is there (the others load when scrolled to). */
const QUIET = `!window.__busy && [...document.images].every((i) => {
  const r = i.getBoundingClientRect();
  return i.complete || !r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth;
})`;

async function connect() {
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((p) => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, no) => ((ws.onopen = r), (ws.onerror = no)));
  let id = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = (m) => {
    const x = JSON.parse(m.data);
    if (x.id) {
      waiting.get(x.id)?.(x);
      waiting.delete(x.id);
    } else if (x.method === 'Runtime.exceptionThrown') errors.push(x.params.exceptionDetails.exception?.description ?? x.params.exceptionDetails.text);
    else if (x.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(x.params.type)) errors.push(x.params.args.map((v) => v.value ?? v.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  return { send, run, errors, close: () => ws.close() };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The page is ready when nothing is loading and its texts stay the same for a second. */
async function settled(run) {
  let last = '[]';
  let same = 0;
  for (let i = 0; i < 80 && same < 4; i++) {
    await sleep(250);
    const now = JSON.stringify(await run(COLLECT).catch(() => []));
    same = now === last && now.length > 300 && (await run(QUIET)) ? same + 1 : 0;
    last = now;
  }
  return { last, still: same >= 4 };
}

async function dump(file, only) {
  const { send, run, errors, close } = await connect();
  const call = (cmd, args = {}) => run(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`);
  if (!(await call('app_info', { retry: false })).sandbox) throw new Error('this is not a test instance (TAI_ROOT)');
  if ((await call('get_status')).state !== 'paused') await call('set_paused', { paused: true });
  const month = { start: '2026-11-01', end: '2026-11-30' };
  const top = await call('app_usage', { ...month, take: 60 });
  const browser = /^(msedge|chrome|firefox)$/i;
  const sites = await call('site_usage', { ...month, take: 5 });
  const light = (await call('app_usage', { start: '2026-01-01', end: '2026-12-16', take: 400 })).reverse().find((u) => u.seconds > 1800);
  const ids = {
    app: top.find((u) => !browser.test(u.app.name)).app.id,
    browser: (top.find((u) => browser.test(u.app.name)) ?? top[0]).app.id,
    light: light.app.id,
    site: sites[0]?.site.id ?? 1,
    cat: top.find((u) => u.app.categoryId)?.app.categoryId ?? 0,
    webCat: sites.find((u) => u.site.categoryId)?.site.categoryId ?? 0,
  };
  // the number of rows depends on the size of the page
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 0, mobile: false });
  const clock = (await send('Page.addScriptToEvaluateOnNewDocument', { source: SETUP })).result.identifier;
  const out = {};
  for (const [name, path] of Object.entries(PAGES(ids))) {
    if (only.length && !only.some((o) => name.startsWith(o))) continue;
    await settled(run);
    await run(`history.replaceState(null, '', ${JSON.stringify(`#${path}`)}), 0`);
    await send('Page.reload');
    const { last, still } = await settled(run);
    if ((await run('document.visibilityState')) !== 'visible') throw new Error(`${name}: the page is not drawn (window minimized or in the tray)`);
    out[name] = JSON.parse(last);
    console.log(`${name}: ${out[name].length} texts${still ? '' : ' (still changing)'}`);
  }
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: clock });
  await send('Emulation.clearDeviceMetricsOverride');
  await send('Page.reload');
  writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
  if (errors.length) console.log(`console:\n${[...new Set(errors)].join('\n')}`);
  close();
}

function diff(x, y) {
  const [p, q] = [x, y].map((f) => JSON.parse(readFileSync(f, 'utf8')));
  let bad = 0;
  for (const name of new Set([...Object.keys(p), ...Object.keys(q)])) {
    if (!p[name] || !q[name]) {
      console.log(`${name}: only in ${p[name] ? x : y}`);
      continue;
    }
    // what is left of each list after the longest common run of lines
    const [u, v] = [p[name], q[name]];
    const L = Array.from({ length: u.length + 1 }, () => new Uint16Array(v.length + 1));
    for (let i = u.length - 1; i >= 0; i--) for (let j = v.length - 1; j >= 0; j--) L[i][j] = u[i] === v[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const lines = [];
    for (let i = 0, j = 0; i < u.length || j < v.length; ) {
      if (i < u.length && j < v.length && u[i] === v[j]) i++, j++;
      else if (j >= v.length || (i < u.length && L[i + 1][j] >= L[i][j + 1])) lines.push(`  - ${u[i++]}`);
      else lines.push(`  + ${v[j++]}`);
    }
    if (!lines.length) continue;
    bad += lines.length;
    console.log(`${name}: ${lines.length} differ\n${lines.slice(0, 60).join('\n')}`);
  }
  console.log(bad ? `${bad} texts differ` : 'all the same');
  process.exitCode = bad ? 1 : 0;
}

if (mode === 'dump' && a) await dump(a, [b, ...more].filter(Boolean));
else if (mode === 'diff' && a && b) diff(a, b);
else {
  console.error('usage: node i18n-cdp.mjs dump <out.json> [name…] | diff <a.json> <b.json>');
  process.exitCode = 2;
}

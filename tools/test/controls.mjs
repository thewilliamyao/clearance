// The unit's body and buttons on phone-sized screens, upright and sideways, plus a desktop:
// screenshots of each layout, and checks that every control is on screen, nothing overlaps
// the picture, and that touches on the control wheel send the right directions (including
// sliding the thumb round the ring, and that no arm moves after a press). The unit is always
// sideways: on an upright phone it is turned a quarter (its top at the phone's right edge),
// so the drawn arms of the wheel, the buttons and the camera picture are checked in that
// frame too. Then the DEV touch test, the FILM flash and the work order coming back.
//   cd tools && node test/controls.mjs      (needs python3 serve.py running)
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';

// The one pixel of a 1x1 PNG screenshot (any row filter leaves a lone pixel as it is).
function onePixel(png) {
  const idat = [];
  for (let o = 8; o < png.length;) {
    const len = png.readUInt32BE(o), type = png.toString('ascii', o + 4, o + 8);
    if (type === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  return [raw[1], raw[2], raw[3]];
}

const BASE = process.env.BASE || 'http://localhost:8077/';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const OUT = fileURLToPath(new URL('./out/controls/', import.meta.url));
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const IMG = path.join(REPO, 'room-watch/ref/1.jpg');

const SIZES = [
  { name: 'iphone-portrait', width: 390, height: 664, dpr: 3, mobile: true },
  { name: 'iphone-landscape', width: 844, height: 340, dpr: 3, mobile: true, insets: true },
  { name: 'iphone-landscape-full', width: 844, height: 390, dpr: 3, mobile: true, insets: true },
  { name: 'se-portrait', width: 375, height: 548, dpr: 2, mobile: true },
  { name: 'se-landscape', width: 667, height: 326, dpr: 2, mobile: true },
  { name: 'android-portrait', width: 360, height: 680, dpr: 3, mobile: true },
  { name: 'android-landscape', width: 800, height: 312, dpr: 3, mobile: true },
  { name: 'desktop', width: 1280, height: 860, dpr: 2, mobile: false },
  { name: 'desktop-small', width: 1024, height: 680, dpr: 1, mobile: false },
  { name: 'tablet-portrait', width: 820, height: 1180, dpr: 2, mobile: true },
];

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const errors = [];
const fail = (m) => { errors.push(m); console.log('  !! ' + m); };

for (const sz of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: sz.width, height: sz.height }, deviceScaleFactor: sz.dpr, isMobile: sz.mobile, hasTouch: sz.mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`${sz.name}: ${e.message}`));
  await page.route('**/__fixture/**', (route) => route.fulfill({ body: readFileSync(IMG), contentType: 'image/jpeg' }));
  await page.goto(`${BASE}?image=${encodeURIComponent('/__fixture/' + encodeURIComponent(IMG))}`);
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.waitForFunction(() => window.__clearance && window.__clearance.camera.ready, null, { timeout: 15000 });
  await page.waitForTimeout(1600);

  // Geometry: every control inside the window, none overlapping the screen or each other.
  const geo = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    return { vw: innerWidth, vh: innerHeight, screen: r('#screen'), bezel: r('#bezel'), wheel: r('#wheel'), ok: r('#ok'), select: r('#select'), shutter: r('#shutter'), plate: r('#plate'), print: r('#print'), cls: document.getElementById('device').className };
  });
  const inside = (b) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= geo.vw + 0.5 && b.y + b.h <= geo.vh + 0.5;
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const k of ['bezel', 'wheel', 'select', 'shutter']) if (!inside(geo[k])) fail(`${sz.name}: ${k} is off screen ${JSON.stringify(geo[k])}`);
  for (const k of ['wheel', 'select', 'shutter', 'plate', 'print']) if (hit(geo.bezel, geo[k])) fail(`${sz.name}: ${k} overlaps the screen`);
  for (const [a, b] of [['wheel', 'select'], ['wheel', 'shutter'], ['select', 'shutter']]) if (hit(geo[a], geo[b])) fail(`${sz.name}: ${a} overlaps ${b}`);
  const turned = geo.cls.includes('turned');
  if (turned !== (sz.mobile && sz.height > sz.width && !geo.cls.includes('framed'))) fail(`${sz.name}: turned is ${turned} (${geo.cls})`);
  // The screen is always on the unit's left: the phone's top when turned.
  const mid = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  if (turned ? !(mid(geo.bezel).y < mid(geo.wheel).y) : !(mid(geo.bezel).x < mid(geo.wheel).x)) fail(`${sz.name}: the screen is not on the unit's left`);
  const sc = Math.max(geo.screen.w, geo.screen.h) / 320;
  console.log(`${sz.name.padEnd(22)} ${geo.cls.padEnd(12)} screen ${Math.round(geo.screen.w)}x${Math.round(geo.screen.h)} (${sc.toFixed(2)}x, ${(sc * sz.dpr).toFixed(2)} device px)  wheel ${Math.round(geo.wheel.w)}  shutter ${Math.round(geo.shutter.w)}`);
  if (sc < 0.85) fail(`${sz.name}: screen only ${sc.toFixed(2)}x`);
  if (geo.wheel.w < 120) fail(`${sz.name}: wheel only ${Math.round(geo.wheel.w)} px`);
  await page.screenshot({ path: path.join(OUT, `${sz.name}.png`) });

  // The wheel: touches in each quarter, a slide round the ring, then OK, SELECT and the shutter.
  if (sz.mobile) {
    await page.evaluate(() => {
      const inp = window.__clearance.input, log = (window.__log = []);
      const p = inp.press.bind(inp);
      inp.press = (b) => { log.push(b); p(b); };
    });
    const c = { x: geo.wheel.x + geo.wheel.w / 2, y: geo.wheel.y + geo.wheel.h / 2 }, R = geo.wheel.w * 0.38;
    // Angles in the unit's own frame; turned, the unit's up is the page's right.
    const rot = turned ? Math.PI / 2 : 0;
    const at = (a) => ({ x: c.x + Math.cos(a + rot) * R, y: c.y + Math.sin(a + rot) * R });
    const marks = () => page.evaluate(() => [...document.querySelectorAll('#wheel .mk')].map((m) => { const b = m.getBoundingClientRect(); return `${Math.round(b.left)},${Math.round(b.top)}`; }).join(' '));
    const before = await marks();
    const taps = [['UP', -Math.PI / 2], ['RIGHT', 0], ['DOWN', Math.PI / 2], ['LEFT', Math.PI], ['UP', -Math.PI / 2 + 0.6], ['RIGHT', -0.6]];
    for (const [want, a] of taps) {
      const p = at(a);
      await page.evaluate(() => { window.__log.length = 0; });
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForTimeout(60);
      const got = await page.evaluate(() => window.__log.join(','));
      if (got !== want) fail(`${sz.name}: tap at ${Math.round((a * 180) / Math.PI)}° gave "${got}", wanted ${want}`);
    }
    // Slide from UP round to RIGHT with a mouse-type pointer (pointer capture keeps it).
    await page.evaluate(() => { window.__log.length = 0; });
    const p0 = at(-Math.PI / 2);
    await page.mouse.move(p0.x, p0.y); await page.mouse.down();
    for (let k = 1; k <= 8; k++) { const p = at(-Math.PI / 2 + (k / 8) * (Math.PI / 2)); await page.mouse.move(p.x, p.y); }
    const held = await page.evaluate(() => document.getElementById('wheel').dataset.dir);
    await page.mouse.up();
    const slid = await page.evaluate(() => window.__log.join(','));
    if (slid !== 'UP,RIGHT') fail(`${sz.name}: slide UP→RIGHT gave "${slid}"`);
    if (held !== 'RIGHT') fail(`${sz.name}: wheel shows ${held} while RIGHT is held`);
    const after = await marks();
    if (before !== after) fail(`${sz.name}: the wheel's marks moved after presses (${before} → ${after})`);
    const left = await page.evaluate(() => document.getElementById('wheel').dataset.dir);
    if (left) fail(`${sz.name}: wheel still shows ${left} pressed after release`);
    for (const [sel, want] of [['#ok', 'OK'], ['#select', 'SELECT'], ['#shutter', 'SHUTTER']]) {
      const b = geo[sel.slice(1)];
      await page.evaluate(() => { window.__log.length = 0; });
      await page.touchscreen.tap(b.x + b.w / 2, b.y + b.h / 2);
      await page.waitForTimeout(60);
      const got = await page.evaluate(() => window.__log.join(','));
      if (got !== want) fail(`${sz.name}: tap on ${sel} gave "${got}"`);
    }
  }
  await ctx.close();
}

// The graphite body and the in-game BODY setting.
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.route('**/__fixture/**', (route) => route.fulfill({ body: readFileSync(IMG), contentType: 'image/jpeg' }));
  await page.goto(`${BASE}?image=${encodeURIComponent('/__fixture/' + encodeURIComponent(IMG))}`);
  await page.waitForFunction(() => window.__clearance && window.__clearance.camera.ready, null, { timeout: 15000 });
  await page.evaluate(() => { window.__clearance.game.save.settings.body = 'graphite'; });
  await page.waitForTimeout(1500);
  const body = await page.evaluate(() => document.getElementById('device').dataset.body);
  if (body !== 'graphite') fail(`graphite body not applied (${body})`);
  await page.screenshot({ path: path.join(OUT, 'graphite-landscape.png') });
  await ctx.close();
}

const fixture = async (page) => page.route('**/__fixture/**', (route) => route.fulfill({ body: readFileSync(IMG), contentType: 'image/jpeg' }));
const withImage = `image=${encodeURIComponent('/__fixture/' + encodeURIComponent(IMG))}`;
const upright = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

// The camera picture on an upright page: a portrait frame (top half red, bottom half blue,
// as an upright phone sends it) is turned a quarter left, so its top lands on the left of
// the picture; level, the same frame is only cropped (red above blue).
{
  const ctx = await browser.newContext(upright);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`turned camera: ${e.message}`));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__clearance && window.__clearance.camera, null, { timeout: 15000 });
  const res = await page.evaluate(async () => {
    const { camera } = window.__clearance;
    const c = document.createElement('canvas'); c.width = 300; c.height = 400;
    const x = c.getContext('2d'); x.fillStyle = '#f00'; x.fillRect(0, 0, 300, 200); x.fillStyle = '#00f'; x.fillRect(0, 200, 300, 200);
    await camera.useImage(c.toDataURL());
    const sample = () => {
      const o = document.createElement('canvas'); o.width = 64; o.height = 48;
      const g = o.getContext('2d'); camera.draw(g, 64, 48);
      const px = (x, y) => { const d = g.getImageData(x, y, 1, 1).data; return d[0] > 128 && d[2] < 128 ? 'red' : d[2] > 128 && d[0] < 128 ? 'blue' : 'other'; };
      return { left: px(8, 24), right: px(56, 24), top: px(32, 6), bottom: px(32, 42), w: camera.width, h: camera.height };
    };
    const turn = camera.turn, a = sample();
    camera.turn = false; const b = sample(); camera.turn = turn;
    return { turn, a, b };
  });
  if (!res.turn) fail('turned camera: camera.turn is off on an upright phone');
  if (res.a.left !== 'red' || res.a.right !== 'blue') fail(`turned camera: the frame's top should land on the left ${JSON.stringify(res.a)}`);
  if (res.a.w !== 400 || res.a.h !== 300) fail(`turned camera: ${res.a.w}x${res.a.h}, wanted 400x300`);
  if (res.b.top !== 'red' || res.b.bottom !== 'blue') fail(`level camera: wanted red above blue ${JSON.stringify(res.b)}`);
  console.log(`turned camera          ${res.a.w}x${res.a.h}, top of the frame on the ${res.a.left === 'red' ? 'left' : '?'}`);
  await ctx.close();
}

// DEV ▸ TOUCH TEST (?touchtest): a ring where the touch landed and what the page says was
// under it, here a tap on the drawn shutter of the turned unit.
{
  const ctx = await browser.newContext(upright);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`touch test: ${e.message}`));
  await fixture(page);
  await page.goto(`${BASE}?touchtest&${withImage}`);
  await page.waitForFunction(() => window.__clearance && document.getElementById('touchpanel'), null, { timeout: 15000 });
  await page.waitForTimeout(800);
  const b = await page.evaluate(() => { const r = document.getElementById('shutter').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.touchscreen.tap(b.x, b.y);
  await page.waitForTimeout(150);
  const txt = await page.textContent('#touchpanel');
  if (!/WAS ON: SHUTTER/.test(txt)) fail(`touch test: ${txt}`);
  const rings = await page.$$eval('#touchtest > div', (els) => els.length);
  if (rings !== 1) fail(`touch test: ${rings} rings`);
  await page.screenshot({ path: path.join(OUT, 'touchtest.png') });
  console.log(`touch test             ${txt.split('\n').pop()}`);
  await ctx.close();
}

// FILM reads left/max and flashes after every photo: white, or red once fewer are left than
// the open requests + 2 (not when coming back from the menu). OK hides and shows the bottom
// bar, never the request list; the bar comes back at a new shift and when a game is resumed.
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`film flash: ${e.message}`));
  await fixture(page);
  await page.goto(`${BASE}?${withImage}`);
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.waitForFunction(() => window.__clearance && window.__clearance.camera.ready, null, { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const g = window.__clearance.game, f = g.screens.field;
    g.jumpTo(1); g.save.phase = 'field'; g.go('field');
    const open = f.open().length;
    g.order.film = open + 1; f.enter(undefined, 'develop'); const low = { t: f.filmFlash, red: f.filmRed };
    g.order.film = open + 2; f.enter(undefined, 'develop'); const enough = { t: f.filmFlash, red: f.filmRed };
    g.order.film = open + 1; f.enter(undefined, 'menu'); const menu = f.filmFlash;
    f.enter(undefined, 'develop');
    return { open, low, enough, menu, film: g.order.film, size: g.filmSize, max: g.order.filmMax };
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, 'film-flash.png') });
  if (!(r.low.t > 0) || !r.low.red) fail(`film flash: wanted red with ${r.open + 1} film for ${r.open} open requests ${JSON.stringify(r.low)}`);
  if (!(r.enough.t > 0) || r.enough.red) fail(`film flash: wanted white with ${r.open + 2} film for ${r.open} open requests ${JSON.stringify(r.enough)}`);
  if (r.menu !== 0) fail('film flash: flashed coming back from the menu');
  if (r.size !== 6 || r.max !== 6) fail(`film: FILM I gives ${r.size} (max ${r.max}), wanted 6`);
  // OK hides the bar but not the list: the list's ink is still top left, the bar's is gone.
  const px = (x, y) => page.evaluate(([x, y]) => { const c = document.getElementById('screen'); const d = c.getContext('2d').getImageData(Math.round(c.width * x / 320), Math.round(c.height * y / 240), 1, 1).data; return `${d[0]},${d[1]},${d[2]}`; }, [x, y]);
  const ink = await page.evaluate(() => { const c = window.__clearance.game.P.ink; return `${c & 255},${(c >> 8) & 255},${(c >> 16) & 255}`; });
  await page.evaluate(() => { const g = window.__clearance.game; g.screens.field.filmFlash = 0; g.save.settings.hud = 1; });
  await page.waitForTimeout(200);
  const row = async () => { const out = []; for (let x = 130; x <= 200; x += 5) out.push(await px(x, 236)); return out.join(' '); };
  const hidden = { list: await px(3, 4), bar: await row() };
  await page.evaluate(() => { window.__clearance.game.save.settings.hud = 0; });
  await page.waitForTimeout(200);
  const shown = { list: await px(3, 4), bar: await row() };
  if (hidden.list !== ink) fail(`hidden UI: the request list is gone (${hidden.list}, ink ${ink})`);
  if (shown.bar.split(' ').some((c) => c !== ink)) fail(`the bottom bar doesn't come back (${shown.bar}, ink ${ink})`);
  if (hidden.bar === shown.bar) fail('OK did not hide the bottom bar');
  await page.screenshot({ path: path.join(OUT, 'film-bar.png') });
  const h = await page.evaluate(async () => {
    const g = window.__clearance.game;
    g.save.settings.hud = 1; g.startShift(); const shift = g.save.settings.hud;
    g.save.settings.hud = 1; await g.resume(); const resumed = g.save.settings.hud;
    return { shift, resumed };
  });
  if (h.shift !== 0) fail('bottom bar: still hidden at a new shift');
  if (h.resumed !== 0) fail('bottom bar: still hidden after resuming');
  // A save from before Nov 26, in the middle of a shift: its order has no filmMax, and its
  // roll was the published FILM I (12), so 7 left reads 07/12, not 07/07.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('clearance.save.v1'));
    s.phase = 'field'; s.order.film = 7; delete s.order.filmMax;
    localStorage.setItem('clearance.save.v1', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForFunction(() => window.__clearance && window.__clearance.camera.ready, null, { timeout: 15000 });
  const old = await page.evaluate(() => { const o = window.__clearance.game.order; return { film: o.film, max: o.filmMax }; });
  if (old.film !== 7 || old.max !== 12) fail(`an old save's film reads ${old.film}/${old.max}, wanted 7/12`);
  console.log(`film flash             ${r.open} open: red at ${r.open + 1} film, white at ${r.open + 2}; FILM I = ${r.size}; the list stays when OK hides the bar; an old save reads ${old.film}/${old.max}`);
  await ctx.close();
}

// Shift 4 is skipped (Dec 2): BEGIN SHIFT on shift 3's requisitions goes on to PROFILE, which
// reads SHIFT 4 OF 6, and a game left on shift 4 goes on to PROFILE with a fresh work order.
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`skipped shift: ${e.message}`));
  await fixture(page);
  await page.goto(`${BASE}?${withImage}`);
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.waitForFunction(() => window.__clearance && window.__clearance.camera.ready, null, { timeout: 15000 });
  const words = () => page.evaluate(async () => {
    const g = window.__clearance.game;
    const days = await import(new URL('src/game/days.js', location.href).href);
    const text = await import(new URL('src/game/text.js', location.href).href);
    return {
      state: g.stateName, day: g.day, phase: g.save.phase, orderDay: g.order && g.order.day,
      begin: text.t('shop.begin', { NEXT: days.shiftNo(days.nextDay(g.day)) }),
      title: text.t('order.title', { SHIFT: days.shiftNo(g.day), SHIFTS: days.shiftCount(), NAME: days.shiftLine(g.dayDef, 'code') }),
    };
  });
  await page.evaluate(() => {
    const g = window.__clearance.game;
    g.jumpTo(3); g.save.phase = 'field'; g.closeShift(); g.save.phase = 'shop'; g.go('shop');
    g.screens.shop.sel = g.offer().cards.length; // the button under the cards: BEGIN SHIFT
  });
  const shop = await words();
  await page.waitForTimeout(800); // the cards are dealt (an OK before that only finishes the deal)
  await page.evaluate(() => window.__clearance.press('OK'));
  await page.waitForTimeout(600);
  const next = await words();
  await page.screenshot({ path: path.join(OUT, 'skip-order.png') });
  if (shop.begin !== 'BEGIN SHIFT 4 ▸') fail(`shift 3's requisitions say "${shop.begin}", wanted BEGIN SHIFT 4 ▸`);
  if (next.state !== 'order' || next.day !== 5) fail(`BEGIN SHIFT after shift 3 went to ${next.state} on shift ${next.day}, wanted the work order of shift 5`);
  if (!next.title.startsWith('WORK ORDER · SHIFT 4 OF 6 · PROFILE')) fail(`PROFILE's work order reads "${next.title}"`);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('clearance.save.v1'));
    s.day = 4; s.phase = 'field'; s.order.day = 4;
    localStorage.setItem('clearance.save.v1', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForFunction(() => window.__clearance && window.__clearance.camera.ready, null, { timeout: 15000 });
  const moved = await words();
  if (moved.day !== 5 || moved.phase !== 'order' || moved.orderDay !== 5) fail(`a game left on shift 4 is on shift ${moved.day} (${moved.phase}, order for ${moved.orderDay}), wanted a new work order on 5`);
  console.log(`skipped shift          after shift 3: "${shop.begin}" → "${next.title}"; a game left on shift 4 → shift ${moved.day} ${moved.phase}`);
  await ctx.close();
}

// Dec 2 playtest. A tap counts on what's under the finger: NO on ARE YOU SURE ...? files
// nothing and pays nothing, KEEP SHOOTING keeps shooting, a tap beside a bubble's buttons does
// nothing, a tap on the picture takes no photo (on the request list it aims), and a list row
// is highlighted by one tap and chosen by the next. Then FILM LOW / LAST FRAME, running out of
// film short of the quota (RECALLED: the game is over), the Office's praise on the report, and
// Settings ▸ SCREEN. Real touches, sideways and upright (the unit turned a quarter).
for (const view of [{ name: 'sideways', viewport: { width: 844, height: 390 } }, { name: 'upright', viewport: { width: 390, height: 664 } }]) {
  const ctx = await browser.newContext({ viewport: view.viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const tag = `taps ${view.name}`;
  page.on('pageerror', (e) => fail(`${tag}: ${e.message}`));
  await fixture(page);
  await page.goto(`${BASE}?${withImage}`);
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.waitForFunction(() => window.__clearance && window.__clearance.camera.ready, null, { timeout: 15000 });
  const ev = (f, a) => page.evaluate(f, a);
  const press = async (b, wait = 300) => { await ev((x) => window.__clearance.press(x), b); await page.waitForTimeout(wait); };
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}-${view.name}.png`) });
  // A real touch on the picture's own pixel (x, y), wherever the picture sits on the page.
  const tapAt = async (x, y, wait = 250) => {
    const p = await ev(([x, y]) => {
      const r = document.getElementById('screen').getBoundingClientRect(), turned = window.__clearance.input.turned;
      return turned ? { x: r.right - (y / 240) * r.width, y: r.top + (x / 320) * r.height } : { x: r.left + (x / 320) * r.width, y: r.top + (y / 240) * r.height };
    }, [x, y]);
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(wait);
  };
  const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
  // First, that tapAt's sums put a touch where the picture really shows that pixel (the same
  // sums the unit uses for taps): a test card of four colours, then the page's own pixel at
  // the middle of each quarter.
  await ev(() => {
    const g = window.__clearance.game, s = window.__clearance.screen;
    g.update = () => {};
    g.draw = () => { for (let y = 0; y < 240; y++) for (let x = 0; x < 320; x++) s.buf[y * 320 + x] = x < 160 ? (y < 120 ? 0xff0000ff : 0xffff0000) : (y < 120 ? 0xff00ff00 : 0xffffffff); };
  });
  await page.waitForTimeout(200);
  const seen = [];
  for (const [x, y, want] of [[80, 60, 'red'], [240, 60, 'green'], [80, 180, 'blue'], [240, 180, 'white']]) {
    const p = await ev(([x, y]) => {
      const r = document.getElementById('screen').getBoundingClientRect(), turned = window.__clearance.input.turned;
      return turned ? { x: r.right - (y / 240) * r.width, y: r.top + (x / 320) * r.height } : { x: r.left + (x / 320) * r.width, y: r.top + (y / 240) * r.height };
    }, [x, y]);
    const [R, G, B] = onePixel(await page.screenshot({ clip: { x: Math.floor(p.x), y: Math.floor(p.y), width: 1, height: 1 } }));
    const got = R > 200 && G > 200 && B > 200 ? 'white' : R > 200 ? 'red' : G > 200 ? 'green' : B > 200 ? 'blue' : `${R},${G},${B}`;
    seen.push(got);
    if (got !== want) fail(`${tag}: the picture's ${want} quarter shows ${got} where a tap there lands`);
  }
  await ev(() => { const g = window.__clearance.game; delete g.update; delete g.draw; });
  const st = () => ev(() => {
    const g = window.__clearance.game, o = g.order, f = g.screens.field;
    return { state: g.stateName, merit: g.save.merit, film: o && o.film, closed: !!(o && o.closed), filed: g.filed(), bubble: f.bubble && f.bubble.kind, exposures: g.save.exposures, refusals: g.save.refusals, phase: g.save.phase, ending: g.save.ending };
  });

  // The field: a tap on the picture takes no photo; a tap on the list's second request aims at it.
  await ev(() => { const g = window.__clearance.game; g.jumpTo(1); g.save.phase = 'field'; g.go('field'); });
  await page.waitForTimeout(500);
  const before = await st();
  await tapAt(200, 150, 500);
  const after = await st();
  if (after.state !== 'field' || after.exposures !== before.exposures) fail(`${tag}: a tap on the picture took a photo (${JSON.stringify(after)})`);
  const rows = await ev(() => window.__clearance.game.screens.field.taskRows);
  await tapAt(rows.x + 30, rows.y + rows.rowH * 1.5);
  const focus = await ev(() => window.__clearance.game.screens.field.focus);
  if (focus !== 1) fail(`${tag}: a tap on the second request aimed at request ${focus}`);

  // A list: the first tap highlights WORK ORDER, the second opens it.
  await press('SELECT', 400);
  const L = await ev(() => window.__clearance.game.screens.menu.L);
  await tapAt(L.x + 40, L.y + L.rowH * 1.5);
  const m1 = await ev(() => ({ state: window.__clearance.game.stateName, sel: window.__clearance.game.screens.menu.sel }));
  await tapAt(L.x + 40, L.y + L.rowH * 1.5, 400);
  const m2 = await ev(() => window.__clearance.game.stateName);
  if (m1.state !== 'menu' || m1.sel !== 1 || m2 !== 'order') fail(`${tag}: menu taps: ${JSON.stringify(m1)} then ${m2}, wanted WORK ORDER highlighted, then opened`);

  // A question: END SHIFT short of the quota asks first. A tap beside its buttons does nothing,
  // KEEP WORKING goes back, END SHIFT (with a citation) ends it.
  const question = async () => {
    await ev(() => { const g = window.__clearance.game; g.go('field'); });
    await page.waitForTimeout(200);
    await press('SELECT', 300);
    await ev(() => { const m = window.__clearance.game.screens.menu; m.sel = m.items.findIndex((x) => x.id === 'end'); });
    await press('OK', 400);
    return ev(() => window.__clearance.game.screens.confirm.keys);
  };
  let keys = await question();
  await tapAt(160, 12);
  if ((await st()).state !== 'confirm') fail(`${tag}: a tap beside the question's buttons answered it`);
  await tapAt(...mid(keys[1]), 400);
  if ((await st()).state !== 'field') fail(`${tag}: KEEP WORKING went to ${(await st()).state}`);

  // Quota met: a tap beside the bubble does nothing, KEEP SHOOTING keeps shooting, END SHIFT
  // ends the shift, and the report has the Office's word of praise.
  const bubble = async () => {
    await ev(() => { const g = window.__clearance.game, o = g.order; o.requests.slice(0, o.quota).forEach((r) => { r.done = true; r.merit = 10; }); g.screens.field.enter('quota', 'develop'); });
    await page.waitForTimeout(500);
    return ev(() => window.__clearance.game.screens.field.bubbleKeys);
  };
  keys = await bubble();
  await tapAt(60, 200);
  if ((await st()).bubble !== 'quota') fail(`${tag}: a tap beside the quota bubble closed it`);
  await tapAt(...mid(keys[1]));
  let s = await st();
  if (s.state !== 'field' || s.bubble || s.closed) fail(`${tag}: KEEP SHOOTING didn't keep shooting ${JSON.stringify(s)}`);
  keys = await bubble();
  await tapAt(...mid(keys[0]), 1500);
  s = await st();
  if (s.state !== 'report' || !s.closed) fail(`${tag}: END SHIFT went to ${s.state}`);
  await shot('report-praise');

  // The requisition form (Dec 9): a tap highlights a card, a second signs for it; another card
  // is refused; the button begins the next shift.
  await page.waitForTimeout(400);
  await tapAt(160, 120, 1000);
  const form = await ev(() => { const g = window.__clearance.game; g.save.merit = 999; return { state: g.stateName, boxes: g.screens.shop.boxes, cards: g.save.offer && g.save.offer.cards }; });
  if (form.state !== 'shop' || !form.cards || form.cards.length !== 3) fail(`${tag}: the report led to ${form.state} with ${form.cards ? form.cards.length : 'no'} cards`);
  else {
    await tapAt(...mid(form.boxes[1]));
    const f1 = await ev(() => ({ sel: window.__clearance.game.screens.shop.sel, taken: window.__clearance.game.save.offer.taken }));
    await tapAt(...mid(form.boxes[1]), 400);
    const f2 = await ev(() => ({ taken: window.__clearance.game.save.offer.taken, merit: window.__clearance.game.save.merit }));
    if (f1.sel !== 1 || f1.taken !== -1 || f2.taken !== 1 || f2.merit !== 999 - form.cards[1].cost) fail(`${tag}: card taps: ${JSON.stringify(f1)} then ${JSON.stringify(f2)}, wanted the second card highlighted, then signed for`);
    await shot('requisition-signed');
    await tapAt(...mid(form.boxes[0])); await tapAt(...mid(form.boxes[0]), 400);
    const f3 = await ev(() => ({ taken: window.__clearance.game.save.offer.taken, merit: window.__clearance.game.save.merit }));
    if (f3.taken !== 1 || f3.merit !== f2.merit) fail(`${tag}: a second card was signed for ${JSON.stringify(f3)}`);
    await tapAt(...mid(form.boxes[3])); await tapAt(...mid(form.boxes[3]), 600);
    const f4 = await ev(() => ({ state: window.__clearance.game.stateName, day: window.__clearance.game.day }));
    if (f4.state !== 'order' || f4.day !== 2) fail(`${tag}: BEGIN SHIFT went to ${JSON.stringify(f4)}`);
  }

  // Shift 5's ARE YOU SURE ...? (the verdict is stubbed so every photo asks): a tap beside the
  // buttons and the shutter don't answer; NO files nothing and pays nothing; YES files.
  await ev(() => {
    const g = window.__clearance.game;
    g.jumpTo(5); g.save.phase = 'field'; g.go('field');
    g.analyze = async (photo) => {
      const o = g.order, i = o.requests.findIndex((r) => !r.done);
      photo.verdict = { ok: false, soft: true, key: o.requests[i].key, i, text: '', why: 'ARE YOU SURE THIS PERSON IS WAITING?', marks: [] };
      photo.lines = []; photo.found = {}; g.store.put(photo);
      return { cv: null, objects: [], faces: [] };
    };
  });
  await page.waitForTimeout(400);
  const ask = async () => { await press('SHUTTER', 2400); return ev(() => window.__clearance.game.screens.develop.askKeys); };
  const m0 = (await st()).merit;
  keys = await ask();
  if (!keys || keys.length !== 2) fail(`${tag}: the unit didn't ask (${JSON.stringify(keys)})`);
  await tapAt(40, 200);
  await press('SHUTTER', 300);
  s = await st();
  if (s.state !== 'develop' || s.merit !== m0) fail(`${tag}: a tap beside YES/NO or the shutter answered the question ${JSON.stringify(s)}`);
  await shot('ask');
  await tapAt(...mid(keys[1]), 500);
  s = await st();
  if (s.state !== 'field' || s.merit !== m0 || s.filed !== 0 || s.refusals !== 1) fail(`${tag}: NO ${JSON.stringify(s)}, wanted back in the field with no merit and nothing filed`);
  keys = await ask();
  await tapAt(...mid(keys[0]), 700);
  s = await st();
  if (s.filed !== 1 || !(s.merit > m0)) fail(`${tag}: YES didn't file ${JSON.stringify(s)}`);
  await tapAt(160, 120, 500); // continue

  // Film low: 2 left, then 1 (LAST FRAME), short of the quota; UNDERSTOOD closes it.
  for (const n of [2, 1]) {
    await ev((n) => { const g = window.__clearance.game; g.order.film = n; g.screens.field.enter(undefined, 'develop'); }, n);
    await page.waitForTimeout(500);
    const low = await ev(() => { const f = window.__clearance.game.screens.field; return { kind: f.bubble && f.bubble.kind, red: f.filmRed, flash: f.filmFlash, keys: f.bubbleKeys }; });
    if (low.kind !== 'low' || !low.red || !(low.flash > 0)) fail(`${tag}: ${n} left: ${JSON.stringify(low)}, wanted the FILM LOW bubble and a red flash`);
    await shot(`film-low-${n}`);
    if (low.keys && low.keys[0]) await tapAt(...mid(low.keys[0]));
    if ((await st()).bubble) fail(`${tag}: UNDERSTOOD didn't close the film-low bubble`);
  }

  // The last frame, NO, out of film short of the quota: RECALLED, and the game is over.
  keys = await ask();
  await tapAt(...mid(keys[1]), 800);
  s = await st();
  if (s.state !== 'ending' || s.ending !== 'recalled' || s.phase !== 'ended') fail(`${tag}: out of film short of the quota went to ${JSON.stringify(s)}, wanted the RECALLED ending`);
  await shot('recalled-notice');
  await press('OK', 900); await shot('recalled-stamp');
  await press('OK', 2600); await shot('recalled-off');
  await press('OK', 900);
  const title = await ev(() => { const g = window.__clearance.game; return { state: g.stateName, first: g.screens.title.items[0].id }; });
  if (title.state !== 'title' || title.first !== 'again') fail(`${tag}: after RECALLED: ${JSON.stringify(title)}, wanted the title with BEGIN AGAIN`);

  // Settings ▸ SCREEN: a tap highlights the row, each tap on it changes the screen. Grey: every
  // pixel grey. Black and white: every pixel black or white.
  if (view.name === 'sideways') {
    await ev(() => window.__clearance.game.go('settings'));
    await page.waitForTimeout(300);
    const L2 = await ev(() => { const sc = window.__clearance.game.screens.settings; return { L: sc.L, k: sc.items().findIndex((x) => x.id === 'screen') }; });
    const rowY = L2.L.y + (L2.k - L2.L.top + 0.5) * L2.L.rowH;
    const pixels = () => ev(() => {
      const c = document.getElementById('screen'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let grey = 0, bw = 0, n = 0;
      for (let i = 0; i < d.length; i += 4 * 7) { n++; if (d[i] === d[i + 1] && d[i + 1] === d[i + 2]) { grey++; if (d[i] === 0 || d[i] === 255) bw++; } }
      return { grey: grey / n, bw: bw / n };
    });
    const modes = [];
    for (const want of ['', 'grey', 'mono', 'colour']) {
      await tapAt(60, rowY, 300);
      const mode = await ev(() => window.__clearance.game.save.settings.screen);
      modes.push(mode);
      if (want && mode !== want) fail(`SCREEN: wanted ${want}, got ${mode}`);
      if (mode === 'grey' || mode === 'mono') {
        await shot(`settings-${mode}`);
        await ev(() => window.__clearance.game.go('field')); await page.waitForTimeout(400);
        const px = await pixels();
        await shot(`field-${mode}`);
        if (mode === 'grey' && px.grey < 1) fail(`SCREEN GREY: ${Math.round(px.grey * 100)}% of the pixels grey`);
        if (mode === 'mono' && px.bw < 1) fail(`SCREEN BLACK & WHITE: ${Math.round(px.bw * 100)}% of the pixels black or white`);
        await ev(() => window.__clearance.game.go('settings')); await page.waitForTimeout(300);
        await ev((k) => { window.__clearance.game.screens.settings.sel = k; }, L2.k);
      }
    }
    const colour = await pixels();
    if (colour.grey > 0.99) fail('SCREEN COLOUR: the picture is still grey');
    console.log(`screen setting         ${modes.join(' → ')}`);
  }
  console.log(`${tag.padEnd(22)} picture tap shot nothing, list rows, question, quota bubble, requisition cards, YES/NO, film low 2 and 1, RECALLED`);
  await ctx.close();
}

console.log(errors.length ? `\n${errors.length} PROBLEMS` : '\ncontrols ok');
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(errors.length ? 1 : 0);

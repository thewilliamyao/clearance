// Game-logic tests: shifts, work orders, judging, prompt embeddings.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DAYS, makeOrder, seeded, issuedBy, shownBy, isPlayed, nextDay, shiftNo, shiftCount, LAST_DAY } from '../../src/game/days.js';
import { SENSORS, TONES, LENSES, TRACKS, clampTier } from '../../src/game/tiers.js';
import { makeOffer, takeCard, startWith, COSTS, BOONS, ROLL, OVERTIME } from '../../src/game/requisitions.js';
import { defaultSave } from '../../src/game/save.js';
import { REQUESTS, judgeSelected, requestText, learnedFrom, LEARNED_LABEL, ASK } from '../../src/game/requests.js';
import { rankIn } from '../../src/vision/clip.js';
import { allPrompts, CONCEPTS } from '../../src/data/prompts.js';
import { wrapText } from '../../src/engine/font.js';

export async function run(test) {
  console.log('game');
  await test('every shift builds a valid order, many times over', () => {
    for (const d of DAYS) for (let s = 1; s < 60; s++) {
      const photos = s % 2 ? [] : [{ id: 3, emb: { q: new Int8Array(512), s: 1 } }, { id: 4, emb: { q: new Int8Array(512), s: 1 } }];
      const { requests, quota } = makeOrder(d.n, seeded(s * 7919), photos);
      assert.ok(requests.length >= quota && quota >= 1, `shift ${d.n}: ${requests.length} requests, quota ${quota}`);
      for (const r of requests) assert.ok(REQUESTS[r.key], `unknown request ${r.key}`);
      const keys = requests.filter((r) => r.key !== 'again').map((r) => r.key);
      assert.equal(new Set(keys).size, keys.length, `duplicate requests on shift ${d.n}: ${keys}`);
      if (!photos.length) assert.ok(!requests.some((r) => ['again', 'seen', 'place'].includes(r.key)), 'continuity request without history');
    }
  });
  await test('every request uses a module installed by the shifts that ask for it', () => {
    for (const d of DAYS) for (const opts of d.pick) for (const k of opts) {
      const mod = REQUESTS[k].mod;
      assert.ok(d.modules.includes(mod), `shift ${d.n} asks ${k} but has no ${mod}`);
    }
  });
  await test('a skipped shift is stepped over and the rest are numbered without it', () => {
    // Shift 4 since Dec 2 (William: "skip shift 4 for this demo today").
    assert.ok(DAYS[3].skip && !isPlayed(DAYS[3]));
    assert.equal(nextDay(3), 5);
    assert.equal(nextDay(1), 2);
    assert.equal(nextDay(LAST_DAY), LAST_DAY);
    assert.deepEqual(DAYS.map((d) => shiftNo(d.n)), [1, 2, 3, 3, 4, 5, 6]);
    assert.equal(shiftCount(), 6);
    // What it would have issued still arrives: TONE III by the next shift.
    assert.ok(issuedBy(5).tone >= 2 && issuedBy(5).sensor >= 3);
    // Its module comes with the next shift's list.
    for (const m of DAYS[3].modules) assert.ok(DAYS[4].modules.includes(m), `shift 5 lacks ${m}`);
    // The first and the last shift are always played, whatever is marked.
    const keep = [DAYS[0].skip, DAYS[LAST_DAY - 1].skip];
    DAYS[0].skip = true; DAYS[LAST_DAY - 1].skip = true;
    try { assert.ok(isPlayed(DAYS[0]) && isPlayed(DAYS[LAST_DAY - 1])); } finally { [DAYS[0].skip, DAYS[LAST_DAY - 1].skip] = keep; }
  });
  await test('memos fit the work order', () => {
    for (const d of DAYS) assert.ok(wrapText(d.memo, 284).length <= 6, `shift ${d.n} memo too long`);
  });
  await test('issued grades only go up, to the top grade and no further', () => {
    let prev = issuedBy(1);
    for (let n = 2; n <= DAYS.length; n++) { const cur = issuedBy(n); for (const k of Object.keys(cur)) assert.ok(cur[k] >= prev[k]); prev = cur; }
    // Since Dec 9 the picture stops at 160x120 in 8 tones (William: keep the pixelated look).
    const top = issuedBy(LAST_DAY);
    assert.equal(top.sensor, SENSORS.length - 1); assert.equal(top.tone, TONES.length - 1); assert.equal(top.lens, LENSES.length - 1);
    assert.deepEqual([SENSORS.at(-1).w, SENSORS.at(-1).h, TONES.at(-1).levels], [160, 120, 8]);
    assert.ok(!TONES.some((x) => x.color), 'no colour grade');
    for (const d of DAYS) for (const [k, v] of Object.entries(d.issue || {})) assert.ok(v < TRACKS[k].length, `shift ${d.n} issues ${k} ${v}`);
    for (const k of Object.keys(TRACKS)) assert.equal(clampTier(k, 9), TRACKS[k].length - 1, 'an old save\'s grade reads as the top one');
  });
  await test('CIRCLE and BOOK are out of the work orders, still in the game', () => {
    for (const d of DAYS) for (const opts of d.pick) assert.ok(!opts.includes('circle') && !opts.includes('book'), `shift ${d.n}`);
    assert.ok(REQUESTS.circle && REQUESTS.book);
  });
  await test('the requisition form: three cards, upgrades first, one that can be afforded', () => {
    for (let day = 1; day < LAST_DAY; day++) for (let s = 1; s < 40; s++) {
      const save = defaultSave(); save.day = day; save.merit = (s * 37) % 260;
      if (s % 3 === 0) save.own = { sensor: 1, tone: 2, lens: 1, film: 3, tracking: 1 };
      const o = makeOffer(save, seeded(s * 104729 + day));
      assert.equal(o.day, day); assert.equal(o.taken, -1);
      assert.ok(o.cards.length >= 1 && o.cards.length <= 3, `shift ${day}: ${o.cards.length} cards`);
      const ids = o.cards.map((c) => c.kind === 'up' ? c.track : c.id);
      assert.equal(new Set(ids).size, ids.length, 'no card twice');
      const k = o.cards.findIndex((c) => c.kind === 'boon');
      assert.ok(k < 0 || o.cards.slice(k).every((c) => c.kind === 'boon'), 'upgrades before the one-shift card');
      const next = nextDay(day), issued = issuedBy(next);
      for (const c of o.cards) {
        if (c.kind === 'up') {
          // The grade above what the Recorder has or will be issued; never past the top.
          assert.equal(c.grade, clampTier(c.track, Math.max(save.own[c.track], issued[c.track] || 0)) + 1);
          assert.equal(c.from, clampTier(c.track, Math.max(save.own[c.track], issuedBy(day)[c.track] || 0)), 'what the unit has now');
          assert.ok(c.grade < TRACKS[c.track].length);
          assert.equal(c.cost, COSTS[c.track][c.grade]);
        } else {
          assert.ok(BOONS[c.id] && BOONS[c.id].ok(next));
          assert.equal(c.cost, BOONS[c.id].cost(next));
        }
      }
      // Something on the form is affordable whenever any card could be.
      const all = makeOffer({ ...save, merit: 1e9 }, seeded(1)).cards.length;
      if (all && save.merit >= 20) assert.ok(o.cards.some((c) => c.cost <= save.merit), `shift ${day}, merit ${save.merit}: ${ids}`);
    }
    // No overtime before THE RECORDER (no merit), no waiver on a quota of 1, nothing after it.
    const before = defaultSave(); before.day = 6; before.merit = 999;
    for (let s = 1; s < 30; s++) assert.ok(!makeOffer(before, seeded(s)).cards.some((c) => c.id === 'overtime' || c.id === 'waiver'));
    const last = defaultSave(); last.day = LAST_DAY; last.merit = 999;
    assert.deepEqual(makeOffer(last, seeded(1)).cards, []);
  });
  await test('signing for a card: one per form, merit permitting', () => {
    const save = defaultSave(); save.day = 2; save.merit = 50;
    const o = { day: 2, taken: -1, cards: [{ kind: 'up', track: 'tone', grade: 1, cost: 30 }, { kind: 'up', track: 'lens', grade: 1, cost: 60 }, { kind: 'boon', id: 'roll', cost: 20 }] };
    assert.equal(takeCard(save, o, 1), 'poor');
    assert.equal(save.merit, 50);
    assert.equal(takeCard(save, o, 0), 'ok');
    assert.equal(save.merit, 20); assert.equal(save.own.tone, 1); assert.equal(o.taken, 0);
    assert.equal(takeCard(save, o, 2), 'taken', 'one card per form');
    assert.equal(save.boon, null);
    const s2 = defaultSave(); s2.merit = 20;
    const o2 = { day: 2, taken: -1, cards: [{ kind: 'boon', id: 'roll', cost: 20 }] };
    assert.equal(takeCard(s2, o2, 0), 'ok'); assert.equal(s2.boon, 'roll'); assert.equal(s2.merit, 0);
    assert.equal(takeCard(s2, o2, 5), 'none');
  });
  await test('a one-shift card goes on the next work order', () => {
    const order = () => ({ requests: [{}, {}, {}], quota: 2, film: 6, filmMax: 6 });
    assert.deepEqual(startWith(order(), null), order());
    const r = startWith(order(), 'roll'); assert.equal(r.film, 6 + ROLL); assert.equal(r.filmMax, 6 + ROLL); assert.equal(r.boon, 'roll');
    assert.equal(startWith(order(), 'waiver').quota, 1);
    assert.equal(startWith({ ...order(), quota: 1 }, 'waiver').quota, 1, 'never below one');
    const o = startWith(order(), 'overtime'); assert.equal(o.boon, 'overtime'); assert.equal(o.quota, 2); assert.equal(o.film, 6);
    assert.equal(OVERTIME, 1.5);
  });
  await test('dynamic request text', () => assert.equal(requestText({ key: 'again', arg: 12 }), 'THE SUBJECT OF EXPOSURE #012 AGAIN'));
  await test('a photo is judged only for the selected request', () => {
    const A = { cv: { color: { frac: { red: 0.5, blue: 0, green: 0.5 } }, shapes: [], sym: { score: 0 }, light: { ok: false }, blank: { score: 0 } } };
    const reqs = [{ key: 'red', done: false }, { key: 'blue', done: false }, { key: 'green', done: false }];
    assert.equal(judgeSelected(A, reqs, 0, {}).pick.req.key, 'red');
    const v = judgeSelected(A, reqs, 1, {});
    assert.equal(v.pick, null, 'blue is selected: the red and green in the photo must not file anything');
    assert.equal(v.focus.req.key, 'blue');
    assert.ok(/BLUE/.test(v.focus.why));
    reqs[0].done = true;
    assert.equal(judgeSelected(A, reqs, 0, {}).pick, null, 'a filed request is not filed twice');
  });
  await test('the INTENT bars cover every concept (else: intent-bench.mjs calibrate)', () => {
    const bars = JSON.parse(readFileSync(new URL('../../data/intent-bars.json', import.meta.url)));
    for (const id of Object.keys(CONCEPTS)) {
      const q = bars.q[id];
      assert.ok(q && q.length === 21, `no bars for ${id}`);
      for (let i = 1; i < q.length; i++) assert.ok(q[i] >= q[i - 1], `${id} bars not ascending`);
    }
    assert.equal(rankIn(-1, [0, 1, 2]), 0);
    assert.equal(rankIn(1, [0, 1, 2]), 0.5);
    assert.equal(rankIn(1.5, [0, 1, 2]), 0.75);
    assert.equal(rankIn(9, [0, 1, 2]), 1);
  });
  await test('shift 5: every photo is put to the Recorder (ARE YOU SURE ...?); the unit never files on its own', () => {
    const clip = (p) => ({ concept: () => ({ p, d: 0, best: 'a photo of a sad person', opp: 'A SMILE' }) });
    const person = { label: 'person', score: 0.8, box: [0.3, 0.2, 0.3, 0.7] };
    const cv = (blank) => ({ blank: { score: blank } });
    const none = { emb: new Float32Array(512), objects: [], faces: [], cv: cv(0.1) };
    const one = { ...none, objects: [person] };
    const asked = (v) => ({ clip: clip(0.05), req: { asked: v } });
    // People requests and sadness need a subject; then every photo asks, whatever the model saw
    // and however often it asked before (YES in the game files it: game.confirm).
    for (const k of ['sadness', 'waiting', 'notbelong', 'hurry', 'tired']) {
      assert.match(REQUESTS[k].judge(none, asked(false)).why, /NO SUBJECT/, k);
      for (const before of [false, true]) {
        const v = REQUESTS[k].judge(one, asked(before));
        assert.equal(v.ok, false); assert.equal(v.soft, true, `${k}: the photo waits for the Recorder`);
        assert.equal(v.why, ASK[k]);
        assert.match(v.why, /^ARE YOU SURE /);
        assert.ok(v.marks.some((m) => m.label === `${LEARNED_LABEL[k]}?`), 'the subject is tagged with a question');
      }
    }
    // "Something" requests need something in frame; a place isn't a face filling the frame.
    assert.match(REQUESTS.suspicious.judge({ ...none, cv: cv(0.9) }, asked(true)).why, /NOTHING IN FRAME/);
    assert.equal(REQUESTS.suspicious.judge(none, asked(true)).soft, true);
    const selfie = { ...none, faces: [{ score: 0.9, box: [0.2, 0.1, 0.5, 0.6] }] };
    assert.match(REQUESTS.hiding.judge(selfie, asked(true)).why, /A FACE IS NOT A PLACE/);
    assert.equal(REQUESTS.hiding.judge({ ...none, cv: cv(0.9) }, asked(true)).soft, true, 'a dark corner is a place');
    // Works without the INTENT model too.
    assert.equal(REQUESTS.waiting.judge({ objects: [person], faces: [] }, { req: {} }).soft, true);
  });
  await test('a withdrawn request is never judged', () => {
    const reqs = [{ key: 'suspicious', arg: null, done: false, asked: true, withdrawn: true }];
    const A = { emb: null, objects: [], faces: [], cv: { blank: { score: 0 } } };
    const v = judgeSelected(A, reqs, 0, {});
    assert.equal(v.pick, null); assert.equal(v.focus, null);
  });
  await test('a shift 5 request stays open until the Recorder says YES', () => {
    const reqs = [{ key: 'suspicious', arg: null, done: false }];
    const A = { emb: null, objects: [], faces: [], cv: { blank: { score: 0 } } };
    for (let k = 0; k < 3; k++) {
      const v = judgeSelected(A, reqs, 0, {});
      assert.equal(v.pick, null, 'never filed by the unit'); assert.equal(v.focus.soft, true);
    }
  });
  await test('later exposures are profiled with what the Recorder filed', () => {
    const e = (i) => { const v = new Float32Array(512); v[i] = 1; return v; };
    const pack = (v) => ({ q: Int8Array.from(v, (x) => Math.round(x * 127)), s: 1 / 127 });
    const photos = [
      { id: 3, emb: pack(e(0)), verdict: { ok: true, key: 'sadness' } },
      { id: 4, emb: pack(e(1)), verdict: { ok: true, key: 'notbelong' } },
      { id: 5, emb: pack(e(2)), verdict: { ok: true, key: 'red' } }, // not a shift 5 label
      { id: 6, emb: pack(e(3)), verdict: { ok: false, key: 'sadness' } },
    ];
    const near = new Float32Array(512); near[1] = 0.8; near[0] = 0.6;
    const l = learnedFrom(near, photos);
    assert.equal(l.label, 'DOES NOT BELONG'); assert.equal(l.id, 4); assert.ok(Math.abs(l.sim - 0.8) < 0.01);
    assert.equal(learnedFrom(e(2), photos).label === 'SAD' || learnedFrom(e(2), photos).label === 'DOES NOT BELONG', true, 'a red photo taught nothing');
    assert.equal(learnedFrom(near, []), null);
    assert.equal(learnedFrom(null, photos), null);
  });
  await test('SOMEONE ALONE counts the people in frame', () => {
    const person = (x) => ({ label: 'person', score: 0.7, box: [x, 0.2, 0.2, 0.6] });
    assert.equal(REQUESTS.alone.judge({ objects: [person(0.4)], faces: [] }).soft, true, 'one person: the question comes');
    assert.equal(REQUESTS.alone.judge({ objects: [], faces: [{ score: 0.9, box: [0.4, 0.3, 0.2, 0.2] }] }).soft, true);
    const two = REQUESTS.alone.judge({ objects: [person(0.1), person(0.6)], faces: [] });
    assert.equal(two.ok, false); assert.match(two.why, /2 SUBJECTS/);
    assert.match(REQUESTS.alone.judge({ objects: [], faces: [] }).why, /NO SUBJECT/);
  });
  await test('every CLIP prompt has an embedding (else: npm run embed)', () => {
    const j = JSON.parse(readFileSync(new URL('../../data/prompt-embeddings.json', import.meta.url)));
    const have = new Set(j.items.map((x) => x[0]));
    const missing = allPrompts().filter((p) => !have.has(p));
    assert.deepEqual(missing, []);
    assert.ok(Object.keys(CONCEPTS).every((c) => REQUESTS[c] || ['outofplace', 'notbelong'].includes(c)));
  });

  // William, Nov 24: the first shifts were too long. A work order shows a few requests drawn
  // at random from the shift's whole pool; the list grows shift by shift.
  const photos = [3, 4, 5, 6].map((id) => ({ id, emb: { q: new Int8Array(512), s: 1 }, person: true }));
  await test('each work order shows its shift\'s number of requests: 3, 3, 3, 4, 5, 5, then THE RECORDER', () => {
    assert.deepEqual(DAYS.map(shownBy), [3, 3, 3, 4, 5, 5, 1]);
    assert.deepEqual(DAYS.map((d) => d.quota), [2, 2, 2, 3, 3, 3, 1]);
    for (const d of DAYS) for (let s = 1; s < 120; s++) {
      const o = makeOrder(d.n, seeded(s * 104729 + d.n), photos);
      assert.equal(o.requests.length, shownBy(d), `shift ${d.n}, seed ${s}`);
      assert.ok(o.quota <= o.requests.length);
    }
  });
  await test('the list grows as the game goes on', () => {
    const sizes = DAYS.slice(0, -1).map(shownBy);
    for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] >= sizes[i - 1], `shift ${i + 1} shows fewer than shift ${i}`);
  });
  await test('every request in a shift\'s pool still comes up, a different set each game', () => {
    for (const d of DAYS.slice(0, 5)) {
      const seen = new Set(), sets = new Set();
      for (let s = 1; s < 400; s++) {
        const keys = makeOrder(d.n, seeded(s * 7907 + 13), []).requests.map((r) => r.key);
        keys.forEach((k) => seen.add(k));
        sets.add(keys.join());
      }
      assert.deepEqual([...seen].sort(), [...new Set(d.pick.flat())].sort(), `shift ${d.n} never asks some of its pool`);
      assert.ok(sets.size > 5, `shift ${d.n} draws the same few orders`);
    }
  });
  await test('the drawn requests keep the pool\'s order', () => {
    const slotOf = (d, k) => d.pick.findIndex((slot) => slot.includes(k));
    for (let s = 1; s < 100; s++) {
      const d = DAYS[0], idx = makeOrder(1, seeded(s), []).requests.map((r) => slotOf(d, r.key));
      for (let i = 1; i < idx.length; i++) assert.ok(idx[i] > idx[i - 1]);
    }
  });
  await test('THE RECORDER is always drawn on the last shift, whatever else its pool holds', () => {
    const d = DAYS[6], keep = { pick: d.pick, show: d.show };
    d.pick = [['smile'], ['face'], ['self'], ['atyou']]; d.show = 1;
    try {
      for (let s = 1; s < 60; s++) assert.deepEqual(makeOrder(7, seeded(s), []).requests.map((r) => r.key), ['self']);
      d.show = 2;
      for (let s = 1; s < 60; s++) assert.ok(makeOrder(7, seeded(s), []).requests.some((r) => r.key === 'self'));
    } finally { d.pick = keep.pick; d.show = keep.show; }
  });
}

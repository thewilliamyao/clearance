// The seven shifts. Each one installs a module, may issue sharper hardware, and hands the
// Recorder a work order drawn from its pool. The requests escalate from shapes and colours
// to people, to how people feel, to what the model thinks of them, to the Recorder.
// pick: the shift's pool of slots, each a list of requests. A work order draws `show` of the
// slots at random, then one request from each (no repeats), so every game asks something
// different; the early shifts ask little and the list grows (William, Nov 24: "only show 2-3,
// randomize the tasks per game, the task list grows as the game progresses", then "3 for
// earlier stages": 3, 3, 3, 4, 5, 5, and THE RECORDER).
// quota: how many must be filed. The controller (editor/) edits code (the shift's name),
// memo, issueNote, show, quota and pick; William's edits are in content/edits.json (content.js).
// {RECORDER} and {UNIT} in the text are filled in when it's shown (text.js). Memos keep to two lines
// and issue notes to one (William, Dec 2: "the story texts are too much ... make them concise").
// skip: the game steps over the shift (never the first or the last). Its module still comes in
// the next shift's list and its issue with issuedBy, so only its requests are left out; the
// Recorder sees the shifts numbered without it (shiftNo). DEV jumps and the controller's TRY can
// still play it. Shift 4 since Dec 2 (William, for that day's demo: "pacing of this one feels
// like it should be combined with shift 3").
// Out of the pools since Dec 9: CIRCLE (shift 1) and BOOK (shift 2), whose detection didn't
// hold up in the playtests (William: "take out circle and book because these detections are
// not working as well"). Both requests still exist, so the controller can put them back.
// issue: since Dec 9 the picture tops out at SENSOR IV and TONE IV (tiers.js), issued by
// shifts 5 and 6; the last shift issues only the zoom.
import { fill } from './text.js';

export const DAYS = [
  {
    n: 1, code: 'ORIENTATION', modules: ['chroma', 'form'],
    memo: 'WELCOME, RECORDER {RECORDER}. TWO TONES ARE SUFFICIENT. PHOTOGRAPH WHAT IS REQUESTED, NOTHING MORE.',
    pick: [['red', 'blue'], ['rect'], ['light'], ['nothing'], ['green', 'yellow']], show: 3, quota: 2,
  },
  {
    n: 2, code: 'INVENTORY', modules: ['chroma', 'form', 'objects'],
    memo: 'YOUR UNIT NOW KNOWS EIGHTY KINDS OF THING. WHAT IT DOES NOT KNOW IS NOT ON RECORD.',
    pick: [['chair', 'cup', 'screen'], ['plant', 'clock', 'food', 'cup'], ['vehicle', 'street', 'bag'], ['animal'], ['triangle', 'sym'], ['screen', 'chair', 'vehicle', 'street']], show: 3, quota: 2,
  },
  {
    n: 3, code: 'CENSUS', modules: ['chroma', 'form', 'objects', 'faces'], issue: { sensor: 2 },
    issueNote: 'FACES REQUIRE RESOLUTION: SENSOR III ISSUED.',
    memo: 'THE CITY IS MADE OF PEOPLE. THE OFFICE WOULD LIKE TO COUNT THEM. SUBJECTS NEED NOT BE INFORMED.',
    pick: [['person'], ['face'], ['two'], ['withbag', 'onphone'], ['far'], ['crowd', 'withanimal']], show: 3, quota: 2,
  },
  {
    n: 4, code: 'SENTIMENT', skip: true, modules: ['chroma', 'form', 'objects', 'faces', 'affect'], issue: { tone: 2 },
    issueNote: 'FEELINGS HAVE SHADES: TONE III ISSUED.',
    memo: 'FACES ARE NOT ENOUGH. THE OFFICE IS INTERESTED IN HOW THEY FEEL. A HAPPY CITY IS AN ORDERLY CITY.',
    pick: [['smile'], ['nosmile'], ['away'], ['atyou'], ['eyesclosed', 'surprise']], show: 4, quota: 3,
  },
  {
    n: 5, code: 'PROFILE', modules: ['chroma', 'form', 'objects', 'faces', 'affect', 'intent'], issue: { sensor: 3 },
    issueNote: 'JUDGEMENT REQUIRES DETAIL: SENSOR IV ISSUED.',
    memo: "YOUR UNIT NOW HAS OPINIONS. THE OFFICE DOES NOT DEFINE 'SUSPICIOUS'. THE MODEL DOES.",
    pick: [['sadness', 'tired'], ['alone', 'waiting'], ['notbelong'], ['suspicious', 'outofplace'], ['hurry', 'abandoned', 'hiding'], ['waiting', 'alone', 'hiding']], show: 5, quota: 3,
  },
  {
    n: 6, code: 'CONTINUITY', modules: ['chroma', 'form', 'objects', 'faces', 'affect', 'intent'], issue: { tone: 3 },
    issueNote: 'THE OFFICE SEES EVERY SHADE: TONE IV ISSUED.',
    memo: 'YOUR UNIT REMEMBERS EVERY SUBJECT. FIND THEM AGAIN.',
    pick: [['again'], ['again'], ['unaware'], ['seen'], ['place']], show: 5, quota: 3,
  },
  {
    n: 7, code: 'REVIEW', modules: ['chroma', 'form', 'objects', 'faces', 'affect', 'intent'], issue: { lens: 2 },
    issueNote: 'FULL CLEARANCE: SENSOR IV, TONE IV, LENS III.',
    memo: 'YOUR SERVICE IS UNDER REVIEW. ONE REQUEST REMAINS.',
    pick: [['self']], show: 1, quota: 1,
  },
];

export const LAST_DAY = DAYS.length;

// Shifts the game plays (see skip above), the next one after shift n, and the number the
// Recorder sees for shift n: with shift 4 skipped, PROFILE reads SHIFT 4 OF 6.
export const isPlayed = (d) => !!d && (!d.skip || d.n === 1 || d.n === LAST_DAY);
export function nextDay(n) {
  for (let k = n + 1; k <= LAST_DAY; k++) if (isPlayed(DAYS[k - 1])) return k;
  return LAST_DAY;
}
export function shiftNo(n) {
  let c = 0;
  for (const d of DAYS) if (d.n <= n && isPlayed(d)) c++;
  return Math.max(1, c);
}
export const shiftCount = () => DAYS.filter(isPlayed).length;

// A shift's name, memo or issue note as the unit shows it.
export const shiftLine = (d, field) => fill(d[field] || '');

// Highest tier the Office has issued by a given shift.
export function issuedBy(day) {
  const out = { sensor: 0, tone: 0, lens: 0, film: 0, tracking: 0 };
  for (const d of DAYS) if (d.n <= day && d.issue) for (const [k, v] of Object.entries(d.issue)) out[k] = Math.max(out[k], v);
  return out;
}

// How many requests a shift's work order shows (no more than its pool has slots).
export const shownBy = (def) => Math.max(1, Math.min(def.show || def.pick.length, def.pick.length));

// Build a shift's work order: `show` slots of the pool, drawn at random, one request from each,
// listed in the pool's order. A slot with THE RECORDER is always drawn (filing it ends the
// game). photos: exposures on file (for CONTINUITY requests).
export function makeOrder(day, rand, photos = []) {
  const def = DAYS[day - 1];
  const used = new Set(), drawn = [];
  const profiled = photos.filter((p) => p.emb).map((p) => p.id);
  // Without profiled exposures (INTENT never loaded) the CONTINUITY requests can't be met:
  // fall back to more PROFILE requests.
  const history = ['again', 'seen', 'place'];
  const fallback = ['alone', 'waiting', 'hiding', 'abandoned', 'tired'];
  const show = shownBy(def);
  const slots = def.pick.map((_, i) => i);
  const forced = slots.filter((i) => def.pick[i].includes('self'));
  const rest = slots.filter((i) => !forced.includes(i));
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  // Slots in the drawn order; one that has nothing left to give is skipped and the next one
  // drawn instead, so the order still shows `show` requests when the pool allows.
  for (const i of [...forced, ...rest]) {
    if (drawn.length >= Math.max(show, forced.length)) break;
    let options = def.pick[i];
    if (!profiled.length && options.some((k) => history.includes(k))) options = fallback.filter((k) => !used.has(k)).slice(0, 2);
    const free = options.filter((k) => !used.has(k) || k === 'again');
    if (!free.length) continue;
    let key = free[Math.floor(rand() * free.length)];
    let arg = null;
    if (key === 'again') {
      const left = profiled.filter((id) => !drawn.some((d) => d.req.arg === id));
      if (left.length) arg = left[Math.floor(rand() * left.length)];
      else key = used.has('place') ? 'unaware' : 'place';
      if (key !== 'again' && used.has(key)) continue;
    }
    used.add(key);
    drawn.push({ i, req: { key, arg, done: false, photo: null, merit: 0 } });
  }
  const reqs = drawn.sort((a, b) => a.i - b.i).map((d) => d.req);
  return { requests: reqs, quota: Math.max(1, Math.min(def.quota, reqs.length)) };
}

export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

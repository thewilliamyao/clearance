// The requisition form after each shift (since Dec 9). The Office offers three cards and the
// Recorder signs for one, if their merit covers it; unspent merit carries over. William, after
// the Dec 2 playtest: "lets keep merit, but i want the upgrade screen to look more like get a
// power up in rogue games like hades where you get 3 options and you get to choose 1 if you
// have the merit for it".
//
// Up to two cards are upgrades to the unit, kept for the rest of the game: the next grade of a
// track (tiers.js) above what the Recorder owns or the Office issues by the next shift. The
// third lasts the next shift only (BOONS). Which ones show is drawn at random, and the form is
// kept in the save (save.offer), so leaving and coming back shows the same three. A Recorder
// who can afford something always finds at least one card they can sign for.
import { TRACKS, clampTier } from './tiers.js';
import { DAYS, LAST_DAY, nextDay, issuedBy, shiftNo } from './days.js';

// What each grade costs, by track (grade 0 is what every unit starts with).
export const COSTS = {
  sensor: [0, 40, 90, 160],
  tone: [0, 30, 80, 140],
  lens: [0, 60, 140],
  film: [0, 40, 90, 160],
  tracking: [0, 80],
};

export const ROLL = 3; // SPARE ROLL: exposures added to the next shift's film
export const OVERTIME = 1.5; // OVERTIME: every filing pays this many times its merit

// One-shift cards. cost(next): merit, for the shift it would be used on (OVERTIME costs more as
// filings pay more). ok(next): whether it means anything on that shift: no waiver when the quota
// is already 1, no overtime on the last shift (THE RECORDER pays no merit).
export const BOONS = {
  roll: { cost: () => 20, ok: () => true },
  overtime: { cost: (next) => 15 * shiftNo(next), ok: (next) => next !== LAST_DAY },
  waiver: { cost: () => 45, ok: (next) => (DAYS[next - 1].quota || 1) > 1 },
};

function shuffle(a, rand) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// The form after shift save.day: { day, cards, taken } with cards [{ kind: 'up', track, grade,
// from, cost } | { kind: 'boon', id, cost }], upgrades first (from: the grade the unit had when
// the card was dealt). No cards after the last shift.
export function makeOffer(save, rand) {
  const day = save.day, out = { day, cards: [], taken: -1 };
  if (day >= LAST_DAY) return out;
  const next = nextDay(day), issued = issuedBy(next), now = issuedBy(day), own = save.own || {};
  const ups = [], boons = [];
  for (const track of Object.keys(COSTS)) {
    const grade = clampTier(track, Math.max(own[track] || 0, issued[track] || 0)) + 1;
    const from = clampTier(track, Math.max(own[track] || 0, now[track] || 0));
    if (grade < TRACKS[track].length && grade < COSTS[track].length) ups.push({ kind: 'up', track, grade, from, cost: COSTS[track][grade] });
  }
  for (const [id, b] of Object.entries(BOONS)) if (b.ok(next)) boons.push({ kind: 'boon', id, cost: b.cost(next) });
  shuffle(ups, rand); shuffle(boons, rand);
  const cards = [...ups.slice(0, 2), ...boons.slice(0, 1)];
  for (const c of [...boons.slice(1), ...ups.slice(2)]) if (cards.length < 3) cards.push(c); // fewer than three: fill up
  // Nothing here the Recorder can afford, but something left out they can: the dearest card
  // makes way for the cheapest of those.
  const merit = save.merit || 0;
  if (!cards.some((c) => c.cost <= merit)) {
    const spare = [...ups, ...boons].filter((c) => !cards.includes(c) && c.cost <= merit).sort((a, b) => a.cost - b.cost)[0];
    if (spare) cards[cards.reduce((m, c, i) => (c.cost > cards[m].cost ? i : m), 0)] = spare;
  }
  out.cards = [...cards.filter((c) => c.kind === 'up'), ...cards.filter((c) => c.kind === 'boon')];
  return out;
}

// Sign for card i: 'ok', or why not: 'taken' (one card per form), 'poor', 'none'.
export function takeCard(save, offer, i) {
  const c = offer && offer.cards[i];
  if (!c) return 'none';
  if (offer.taken >= 0) return 'taken';
  if ((save.merit || 0) < c.cost) return 'poor';
  save.merit -= c.cost;
  if (c.kind === 'up') save.own[c.track] = Math.max(save.own[c.track] || 0, c.grade);
  else save.boon = c.id;
  offer.taken = i;
  return 'ok';
}

// A new work order with the one-shift card signed for on the last form (or none) on it.
export function startWith(order, boon) {
  if (!boon || !BOONS[boon]) return order;
  order.boon = boon;
  if (boon === 'roll') { order.film += ROLL; order.filmMax += ROLL; }
  if (boon === 'waiver') order.quota = Math.max(1, order.quota - 1);
  return order;
}

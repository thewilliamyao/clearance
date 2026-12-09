// The camera's clarity tiers. SENSOR is the resolution the unit sees at (shown scaled up to
// the 320x240 screen); TONE is how many tones it can show, all in the theme's own colours. The
// first tier of each is what a new Recorder gets; the last is what the Office grants for the
// final review.
//
// Since Dec 9 the picture stops short of a normal camera (William, after the Dec 2 playtest:
// "people liked the old style pixelated vibe so i think we dont need to upgrade the phone all
// the way to its normal camera ... color can also stay similar"): the top grade is 160x120 in
// 8 tones. SENSOR V (320x240), CHROMA (16 colours) and TRUE COLOUR are gone; the developer
// (src/engine/develop.js) can still draw colour if they ever come back.

export const SENSORS = [
  { w: 40, h: 30, name: 'SENSOR I', spec: '40×30' },
  { w: 64, h: 48, name: 'SENSOR II', spec: '64×48' },
  { w: 80, h: 60, name: 'SENSOR III', spec: '80×60' },
  { w: 160, h: 120, name: 'SENSOR IV', spec: '160×120' },
];

// live: dither for the moving viewfinder; still: how a developed exposure is printed.
export const TONES = [
  { name: 'TONE I', spec: '1-BIT, NO DITHER', levels: 2, live: 'threshold', still: 'threshold' },
  { name: 'TONE II', spec: '1-BIT DITHERED', levels: 2, live: 'ordered', still: 'atkinson' },
  { name: 'TONE III', spec: '4 TONES', levels: 4, live: 'ordered', still: 'atkinson' },
  { name: 'TONE IV', spec: '8 TONES', levels: 8, live: 'ordered', still: 'floyd' },
];

export const LENSES = [
  { zoom: 1, name: 'LENS I', spec: 'FIXED 1×' },
  { zoom: 2, name: 'LENS II', spec: 'ZOOM TO 2×' },
  { zoom: 4, name: 'LENS III', spec: 'ZOOM TO 4×' },
];

// Film is meant to be scarce (Nov 26: half the first 12 / 18 / 24 / 36).
export const FILMS = [
  { n: 6, name: 'FILM I', spec: '6 EXPOSURES' },
  { n: 9, name: 'FILM II', spec: '9 EXPOSURES' },
  { n: 12, name: 'FILM III', spec: '12 EXPOSURES' },
  { n: 18, name: 'FILM IV', spec: '18 EXPOSURES' },
];

export const TRACKING = [
  { name: 'TRACKING OFF' },
  { name: 'TRACKING', spec: 'LIVE OBJECT BOXES' },
];

// Every upgrade track, by name (the save keeps the grade of each in save.own).
export const TRACKS = { sensor: SENSORS, tone: TONES, lens: LENSES, film: FILMS, tracking: TRACKING };

// A saved grade from before Dec 9 (SENSOR V, CHROMA, TRUE COLOUR) reads as the top one now.
export const clampTier = (track, n) => Math.max(0, Math.min(TRACKS[track].length - 1, n | 0));

// Merit multiplier for a sharper sensor: better evidence is worth more to the Office.
export const SENSOR_BONUS = [1, 1.1, 1.25, 1.4];

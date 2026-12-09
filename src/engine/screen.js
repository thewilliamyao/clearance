// The 320x240 framebuffer. Everything the player sees is drawn here pixel by pixel, then
// scaled up with nearest-neighbour in CSS. 320x240 is also the size of the small SPI/DPI
// screens the hardware build would use, so this file ports almost as-is.

export const W = 320;
export const H = 240;

// Colours are packed as little-endian ABGR so they can be written straight into ImageData.
export const rgb = (r, g, b) => ((255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
export const hex = (s) => {
  const n = parseInt(s.replace('#', ''), 16);
  return rgb((n >> 16) & 255, (n >> 8) & 255, n & 255);
};
export const unpack = (c) => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255];
export function mix(a, b, t) {
  const A = unpack(a), B = unpack(b);
  // Mix in (roughly) linear light so mid tones don't go muddy.
  const ch = (x, y) => Math.round(255 * Math.pow((1 - t) * Math.pow(x / 255, 2.2) + t * Math.pow(y / 255, 2.2), 1 / 2.2));
  return rgb(ch(A[0], B[0]), ch(A[1], B[1]), ch(A[2], B[2]));
}

// Settings ▸ SCREEN: how a different panel would show the picture. 'grey' is a greyscale
// screen; 'mono' a black and white one (1-bit: a Sharp memory LCD, a mono OLED, e-paper), with
// ink as black, paper as white, the Office's red as black, and every tone between them in a
// 4x4 ordered dither (still from frame to frame, like the live view's own). The tones are
// placed in linear light, as mix() makes them, so the theme's mid tone (dim text) comes out as
// an even 50% checker and a picture's tone ramp keeps its steps.
export const SCREENS = ['colour', 'grey', 'mono'];
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const luma = (c) => ((c & 255) * 77 + ((c >>> 8) & 255) * 150 + ((c >>> 16) & 255) * 29) >> 8;
const LIN = Float32Array.from({ length: 256 }, (_, v) => Math.pow(v / 255, 2.2));
const linLuma = (c) => 0.299 * LIN[c & 255] + 0.587 * LIN[(c >>> 8) & 255] + 0.114 * LIN[(c >>> 16) & 255];

export class Screen {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d', { alpha: false }) : null;
    this.img = this.ctx ? this.ctx.createImageData(W, H) : { data: new Uint8ClampedArray(W * H * 4) };
    this.buf = new Uint32Array(this.img.data.buffer);
    this.saved = new Uint32Array(W * H);
    this.mode = 'colour'; // main.js sets it from Settings ▸ SCREEN, with the theme's colours:
    this.ink = 0; this.paper = 0xffffffff; this.red = 0;
  }

  // Only what's shown changes: buf (and every photo taken) stays in colour.
  present() {
    if (!this.ctx) return;
    if (this.mode !== 'grey' && this.mode !== 'mono') { this.ctx.putImageData(this.img, 0, 0); return; }
    if (!this.out) { this.out = this.ctx.createImageData(W, H); this.out32 = new Uint32Array(this.out.data.buffer); }
    this.shown(this.mode, this.out32);
    this.ctx.putImageData(this.out, 0, 0);
  }
  shown(mode, out) {
    const src = this.buf, n = src.length;
    if (mode === 'grey') {
      for (let i = 0; i < n; i++) { const v = luma(src[i]); out[i] = ((255 << 24) | (v << 16) | (v << 8) | v) >>> 0; }
      return out;
    }
    const lo = linLuma(this.ink), span = Math.max(1e-6, linLuma(this.paper) - lo), BLACK = 0xff000000, WHITE = 0xffffffff;
    for (let y = 0, i = 0; y < H; y++) {
      const row = (y & 3) * 4;
      for (let x = 0; x < W; x++, i++) {
        const c = src[i];
        if (c === this.ink || c === this.red) { out[i] = BLACK; continue; }
        if (c === this.paper) { out[i] = WHITE; continue; }
        out[i] = (linLuma(c) - lo) / span > BAYER4[row + (x & 3)] ? WHITE : BLACK;
      }
    }
    return out;
  }
  clear(c) { this.buf.fill(c); }
  snapshot() { this.saved.set(this.buf); }
  restore() { this.buf.set(this.saved); }

  pset(x, y, c) {
    x |= 0; y |= 0;
    if (x >= 0 && y >= 0 && x < W && y < H) this.buf[y * W + x] = c;
  }

  rect(x, y, w, h, c) {
    let x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0);
    const x1 = Math.min(W, (x + w) | 0), y1 = Math.min(H, (y + h) | 0);
    for (let yy = y0; yy < y1; yy++) this.buf.fill(c, yy * W + x0, yy * W + x1);
  }

  hline(x0, x1, y, c) { if (x1 < x0) [x0, x1] = [x1, x0]; this.rect(x0, y, x1 - x0 + 1, 1, c); }
  vline(x, y0, y1, c) { if (y1 < y0) [y0, y1] = [y1, y0]; this.rect(x, y0, 1, y1 - y0 + 1, c); }

  frame(x, y, w, h, c) {
    this.hline(x, x + w - 1, y, c); this.hline(x, x + w - 1, y + h - 1, c);
    this.vline(x, y, y + h - 1, c); this.vline(x + w - 1, y, y + h - 1, c);
  }

  // A 50% checkerboard of colour c: the 1-bit way to dim or shade an area.
  checker(x, y, w, h, c, phase = 0) {
    const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0);
    const x1 = Math.min(W, (x + w) | 0), y1 = Math.min(H, (y + h) | 0);
    for (let yy = y0; yy < y1; yy++) for (let xx = x0 + ((yy + x0 + phase) & 1); xx < x1; xx += 2) this.buf[yy * W + xx] = c;
  }

  // 25% dots (every other pixel on every other row).
  dots(x, y, w, h, c) {
    const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0);
    const x1 = Math.min(W, (x + w) | 0), y1 = Math.min(H, (y + h) | 0);
    for (let yy = y0 + (y0 & 1); yy < y1; yy += 2) for (let xx = x0 + (x0 & 1); xx < x1; xx += 2) this.buf[yy * W + xx] = c;
  }

  // Bresenham line; dash = [on, off] lengths for dashed lines.
  line(x0, y0, x1, y1, c, dash) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, n = 0;
    const period = dash ? dash[0] + dash[1] : 0;
    for (;;) {
      if (!dash || n % period < dash[0]) this.pset(x0, y0, c);
      n++;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  poly(pts, c, dash) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.line(a[0], a[1], b[0], b[1], c, dash);
    }
  }

  circle(cx, cy, r, c) {
    let x = r, y = 0, err = 1 - r;
    while (x >= y) {
      for (const [px, py] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) this.pset(cx + px, cy + py, c);
      y++;
      if (err < 0) err += 2 * y + 1; else { x--; err += 2 * (y - x) + 1; }
    }
  }

  disc(cx, cy, r, c) {
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r - y * y + r * 0.8));
      this.hline(cx - w, cx + w, cy + y, c);
    }
  }

  // Corner brackets around a box (the surveillance "lock" look).
  brackets(x, y, w, h, c, len = 4) {
    x |= 0; y |= 0; w |= 0; h |= 0;
    const l = Math.max(2, Math.min(len, (w / 3) | 0, (h / 3) | 0));
    this.hline(x, x + l, y, c); this.vline(x, y, y + l, c);
    this.hline(x + w - l, x + w, y, c); this.vline(x + w, y, y + l, c);
    this.hline(x, x + l, y + h, c); this.vline(x, y + h - l, y + h, c);
    this.hline(x + w - l, x + w, y + h, c); this.vline(x + w, y + h - l, y + h, c);
  }

  // Draw a w*h array of packed colours, scaled up by an integer factor (nearest neighbour).
  blit(colors, w, h, dx, dy, scale = 1) {
    const buf = this.buf;
    for (let y = 0; y < h; y++) {
      for (let sy = 0; sy < scale; sy++) {
        const ty = dy + y * scale + sy;
        if (ty < 0 || ty >= H) continue;
        const row = ty * W;
        for (let x = 0; x < w; x++) {
          const c = colors[y * w + x];
          const tx0 = dx + x * scale;
          for (let sx = 0; sx < scale; sx++) {
            const tx = tx0 + sx;
            if (tx >= 0 && tx < W) buf[row + tx] = c;
          }
        }
      }
    }
  }

  // Nearest-neighbour blit into any destination rectangle.
  blitTo(colors, w, h, dx, dy, dw, dh) {
    const buf = this.buf;
    for (let y = 0; y < dh; y++) {
      const ty = dy + y;
      if (ty < 0 || ty >= H) continue;
      const sy = Math.min(h - 1, ((y * h) / dh) | 0);
      for (let x = 0; x < dw; x++) {
        const tx = dx + x;
        if (tx < 0 || tx >= W) continue;
        buf[ty * W + tx] = colors[sy * w + Math.min(w - 1, ((x * w) / dw) | 0)];
      }
    }
  }

  // A window onto a w*h picture drawn `scale` screen pixels per picture pixel: the rectangle
  // (dx, dy, dw, dh) shows the middle of it, at the size it would have full screen.
  blitWindow(colors, w, h, dx, dy, dw, dh, scale) {
    const buf = this.buf, ox = Math.round((w * scale - dw) / 2), oy = Math.round((h * scale - dh) / 2);
    for (let y = 0; y < dh; y++) {
      const ty = dy + y;
      if (ty < 0 || ty >= H) continue;
      const sy = Math.max(0, Math.min(h - 1, Math.floor((oy + y) / scale)));
      for (let x = 0; x < dw; x++) {
        const tx = dx + x;
        if (tx < 0 || tx >= W) continue;
        buf[ty * W + tx] = colors[sy * w + Math.max(0, Math.min(w - 1, Math.floor((ox + x) / scale)))];
      }
    }
  }

  // Swap colour a for b inside a rectangle (used for inverted text and flash effects).
  invert(x, y, w, h, a, b) {
    const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0);
    const x1 = Math.min(W, (x + w) | 0), y1 = Math.min(H, (y + h) | 0);
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const i = yy * W + xx, v = this.buf[i];
      this.buf[i] = v === a ? b : v === b ? a : v;
    }
  }
}

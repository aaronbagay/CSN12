// Floating-time helpers. A floating time is 'YYYY-MM-DDTHH:mm' (or 'YYYY-MM-DD'), no zone.
// Engines do all arithmetic on a UTC "carrier" so the device zone and DST never interfere.

export const pad = (n, w = 2) => String(n).padStart(w, '0');

export function parseLocal(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s);
  if (!m) throw new Error(`bad floating time: ${s}`);
  return { y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0) };
}

export const toUtcMs = (s) => {
  const p = parseLocal(s);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
};

export function fromUtcMs(ms) {
  const d = new Date(ms);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

// RFC 5545 basic format, e.g. 20270104T090000 (+ optional 'Z')
export function toRfcBasic(s, z = '') {
  const p = parseLocal(s);
  return `${pad(p.y, 4)}${pad(p.mo)}${pad(p.d)}T${pad(p.h)}${pad(p.mi)}00${z}`;
}

// UI-side conversion: floating -> JS Date in the DEVICE zone, then back to HH:mm for display.
// On a spring-forward day a nonexistent wall-clock time is shifted to the next valid minute by JS.
export function displayTime(s) {
  const p = parseLocal(s);
  const d = new Date(p.y, p.mo - 1, p.d, p.h, p.mi);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

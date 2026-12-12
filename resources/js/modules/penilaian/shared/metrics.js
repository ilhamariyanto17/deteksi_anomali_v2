// Rumus metrik. "Ragu" dikeluarkan dari penyebut oleh pemanggil.
export function wilson(x, n, z = 1.96) {
  if (!n) return { p: 0, lo: 0, hi: 0 };
  const p = x / n, d = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { p, lo: Math.max(0, c - h), hi: Math.min(1, c + h) };
}
// m = [a,b,c,d] tabel 2x2: a=ya/ya, b=ya/tidak, c=tidak/ya, d=tidak/tidak
export function cohenKappa([a, b, c, d]) {
  const n = a + b + c + d; if (!n) return 0;
  const po = (a + d) / n, pe = ((a + b) * (a + c) + (c + d) * (b + d)) / (n * n);
  return pe === 1 ? 1 : (po - pe) / (1 - pe);
}
export function rmseCe95(dx, dy) {
  const rm = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length);
  const rx = rm(dx), ry = rm(dy), rr = Math.sqrt(rx * rx + ry * ry);
  return { rmseX: rx, rmseY: ry, rmseR: rr, ce95: 1.7308 * rr };
}
export const sampleSize = (e, p = 0.5, z = 1.96) => Math.ceil((z * z * p * (1 - p)) / (e * e));
export const pct = (v) => (v * 100).toFixed(1).replace('.', ',') + '%';

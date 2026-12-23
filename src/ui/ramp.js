// The load ramp shared by title, gauge and legend: deep blue, teal, yellow, orange, white-hot red.
export const RAMP = [[0, [28, 58, 138]], [.3, [31, 158, 158]], [.55, [242, 206, 74]], [.78, [241, 128, 32]], [.93, [240, 57, 26]], [1, [255, 214, 190]]];
export function ramp(t) {
  t = Math.max(0, Math.min(1, t)); let i = 1; while (i < RAMP.length - 1 && RAMP[i][0] < t) i++;
  const [a, A] = RAMP[i - 1], [b, B] = RAMP[i], k = (t - a) / (b - a); return `rgb(${A.map((v, j) => Math.round(v + (B[j] - v) * k)).join(' ')})`;
}
export const RAMP_CSS = `linear-gradient(90deg, ${RAMP.map(([t, c]) => `rgb(${c.join(' ')}) ${t * 100}%`).join(', ')})`;

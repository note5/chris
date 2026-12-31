// The opening of the home page: 24 V plugged in over 1 m of cable, with and without the capacitor.
// The same circuit and values as the SPICE listing in /blog/why-plugging-in-24v-can-kill-a-chip.
export const SPAN = 100, TOP = 45; // the plot, in microseconds and volts
function run(fitted) {
  const L = 1e-6, R = 0.099, C = 8.1e-6, C1 = 100e-6, R1 = 0.6, dt = 2e-9;
  let i = 0, v = 0, v1 = 0, peak = { v: 0, t: 0 };
  const points = ['0 45'];
  for (let n = 1; n <= SPAN * 1e-6 / dt; n++) {
    const i1 = fitted ? (v - v1) / R1 : 0;
    i += (24 - i * R - v) / L * dt;
    v += (i - i1 - v / 1000) / C * dt;
    v1 += i1 / C1 * dt;
    const t = n * dt * 1e6;
    if (v > peak.v) peak = { v, t };
    if (n % 250 === 0) points.push(`${t.toFixed(1)} ${(TOP - v).toFixed(2)}`);
  }
  return { path: 'M' + points.join('L'), peak };
}
export const without = run(false), fitted = run(true);

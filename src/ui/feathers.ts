/* One feather, and rows of them (Dec 26). A feather is two shapes, never an outline: the light edge, then the darker vane a
   little up and in, so the edge tapers the way it does on a real wing. Worked out once, when the app loads. */
const f1 = (n: number) => n.toFixed(1);
/** From its root (x0,y0) to its tip (x1,y1), w wide, bent by k. */
export type Quill = [x0: number, y0: number, x1: number, y1: number, w: number, k: number];
export function feather(x0: number, y0: number, x1: number, y1: number, w: number, k = 0): string {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
  const P = (t: number, s: number) => { const b = k * 4 * t * (1 - t); return `${f1(x0 + dx * t + nx * (s * w + b))} ${f1(y0 + dy * t + ny * (s * w + b))}`; };
  return `M${P(0, -0.28)}C${P(0.3, -0.52)} ${P(0.62, -0.56)} ${P(0.8, -0.46)}C${P(0.95, -0.36)} ${P(1, -0.16)} ${P(1, 0)}C${P(1, 0.2)} ${P(0.93, 0.4)} ${P(0.76, 0.48)}C${P(0.6, 0.56)} ${P(0.3, 0.5)} ${P(0, 0.28)}Z`;
}
/** [light edge, dark vane] */
export type Vane = [string, string];
export const vanes = (row: Quill[], up = 1.3, inn = 2.2): Vane[] => row.map(([x0, y0, x1, y1, w, k]) => {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = uy * up, ny = -ux * up;
  return [feather(x0, y0, x1, y1, w, k), feather(x0 + nx, y0 + ny, x1 - ux * inn + nx, y1 - uy * inn + ny, w - up * 1.2, k)];
});

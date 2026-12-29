/* The Morning's sunrise (Dec 12), wearing today's weather (Dec 26, his words: "I want the image of the sun rising to
   imitate the weather for that day"). The sun always comes up behind the Coeur d'Alene hills; the weather decides what
   it comes up into. Shapes carry the meaning (drops, flakes, bands, a bolt), never color alone.
   Each layer is its own svg, so only whole layers move (light on the phone). Reduced motion: a still picture. */
import type { ReactNode } from "react";
import type { SkyLook } from "../lib/morning";

const W = 360, H = 176;
/** The same "random" every time: a scene never jumps between draws. */
function rand(seed: number) { let a = seed; return () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; }; }
const Layer = ({ c, children, tall }: { c: string; children: ReactNode; tall?: boolean }) => (
  <svg className={"sk-l " + c} viewBox={`0 0 ${W} ${tall ? H * 2 : H}`} preserveAspectRatio="xMidYMax slice" focusable="false">{children}</svg>
);

/* ---------- clouds ---------- */
/** One flat-bottomed cloud, about 100 wide and 46 tall at size 1. */
const Cloud = ({ x, y, s = 1, c = "sk-c1" }: { x: number; y: number; s?: number; c?: string }) => (
  <path className={c} transform={`translate(${x} ${y}) scale(${s})`} d="M17 46a15 15 0 0 1-1.500-29.900A17 17 0 0 1 35 9a23 23 0 0 1 41 5.500A16 16 0 0 1 84 46z" />
);
/** A covered sky: two rows of big clouds shoulder to shoulder, their tops showing, past both edges so a drift never shows a gap. */
const BACK: [number, number, number][] = [[-62, -16, 1.5], [44, -30, 1.75], [178, -20, 1.55], [286, -26, 1.6]];
const FRONT: [number, number, number][] = [[-52, 14, 1.25], [62, 30, 0.96], [146, 8, 1.4], [272, 24, 1.12], [374, 14, 1]];
const Row = ({ list, c }: { list: [number, number, number][]; c: string }) => <>{list.map(([x, y, s]) => <Cloud key={x} x={x} y={y} s={s} c={c} />)}</>;

/* ---------- what falls ---------- */
interface Bit { x: number; y: number; s: number }
function bits(n: number, seed: number): Bit[] {
  const r = rand(seed), cols = Math.ceil(Math.sqrt(n * 2)), rows = Math.ceil(n / cols), out: Bit[] = [];
  // One in each cell of a loose grid, so it's never clumped or bare.
  for (let i = 0; i < n; i++) out.push({ x: ((i % cols) + 0.15 + r() * 0.7) * (W / cols), y: (Math.floor(i / cols) + 0.1 + r() * 0.8) * (H / rows), s: r() });
  return out;
}
/** Two of the same tile, one above the other: it falls one tile and starts again with no seam. */
const Fall = ({ c, list, draw }: { c: string; list: Bit[]; draw: (b: Bit) => ReactNode }) => (
  <Layer c={"sk-fall " + c} tall>{[0, H].map((dy) => <g key={dy} transform={`translate(0 ${dy})`}>{list.map((b, i) => <g key={i}>{draw(b)}</g>)}</g>)}</Layer>
);
const drop = (len: number) => (b: Bit) => <line x1={b.x} x2={b.x} y1={b.y} y2={b.y + len * (0.7 + b.s * 0.6)} />;
const flake = (min: number, more: number) => (b: Bit) => <circle cx={b.x} cy={b.y} r={min + b.s * more} />;

function Weather({ look }: { look: SkyLook }) {
  const { kind, heavy } = look;
  if (kind === "drizzle") return <div className="sk-slant"><Fall c="sk-drop sk-soft" list={bits(26, 7)} draw={drop(6)} /></div>;
  if (kind === "rain" || kind === "storm") return (
    <div className="sk-slant">
      <Fall c="sk-drop sk-far" list={bits([14, 26, 52][heavy - 1], 5)} draw={drop(9)} />
      <Fall c="sk-drop" list={bits([12, 22, 44][heavy - 1], 17)} draw={drop(15)} />
    </div>
  );
  if (kind === "ice") return ( // freezing rain: drops and ice together
    <div className="sk-slant">
      <Fall c="sk-drop" list={bits(heavy === 1 ? 14 : 22, 17)} draw={drop(13)} />
      <Fall c="sk-pel" list={bits(heavy === 1 ? 14 : 22, 23)} draw={(b) => <rect x={b.x} y={b.y} width={4.2} height={4.2} rx={0.8} transform={`rotate(45 ${b.x} ${b.y})`} />} />
    </div>
  );
  if (kind === "snow") return (
    <>
      <div className="sk-sway"><Fall c="sk-flake sk-far" list={bits([18, 30, 56][heavy - 1], 5)} draw={flake(1.2, 0.8)} /></div>
      <div className="sk-sway sk-sway2"><Fall c="sk-flake" list={bits([10, 18, 34][heavy - 1], 17)} draw={flake(2.1, 1.3)} /></div>
    </>
  );
  if (kind === "fog") return (
    <>
      <svg className="sk-defs" width="0" height="0"><defs>
        <radialGradient id="sk-mist"><stop offset="0" style={{ stopColor: "var(--mist)" }} /><stop offset=".55" style={{ stopColor: "var(--mist)", stopOpacity: 0.72 }} /><stop offset="1" style={{ stopColor: "var(--mist)", stopOpacity: 0 }} /></radialGradient>
        <linearGradient id="sk-haze" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style={{ stopColor: "var(--mist)", stopOpacity: 0 }} /><stop offset="1" style={{ stopColor: "var(--mist)", stopOpacity: 0.8 }} /></linearGradient>
      </defs></svg>
      <Layer c="sk-mist"><rect x={0} y={70} width={W} height={H - 70} fill="url(#sk-haze)" /></Layer>
      <Layer c="sk-mist sk-drift">{[[60, 92, 150], [290, 112, 170], [90, 142, 190]].map(([x, y, w]) => <ellipse key={y} cx={x} cy={y} rx={w} ry={15} fill="url(#sk-mist)" />)}</Layer>
      <Layer c="sk-mist sk-drift sk-back">{[[270, 78, 120], [170, 122, 180], [280, 150, 180]].map(([x, y, w]) => <ellipse key={y} cx={x} cy={y} rx={w} ry={13} fill="url(#sk-mist)" />)}</Layer>
    </>
  );
  return null;
}

const SUN_Y = { full: 82, some: 96, faint: 102, none: 118 };
const STARS = bits(16, 41).map((b) => ({ ...b, y: b.y * 0.42 }));
/** A pine, its foot at x,y. */
const pine = (x: number, y: number, h: number) => `M${x} ${y - h}l${h * 0.24} ${h * 0.42}h-${h * 0.1}l${h * 0.2} ${h * 0.4}h-${h * 0.68}l${h * 0.2} -${h * 0.4}h-${h * 0.1}z`;

/** The other bookend (Dec 28): the Morning opens on a sunrise, Close the day on the same hills at dusk, with him on the wire. */
export function Dusk({ children }: { children?: ReactNode }) {
  return (
    <div className="mo-sky cd-sky" data-sky="dusk" aria-hidden="true">
      <div className="sk-bg" />
      <Layer c="sk-stars">{STARS.map((b, i) => <circle key={i} cx={b.x} cy={b.y + 6} r={0.7 + b.s * 0.7} />)}</Layer>
      <Layer c="cd-moon"><path d="M292 24a19 19 0 1 0 17 27 15.500 15.500 0 0 1-17-27z" /></Layer>
      <Layer c="sk-hills">
        <path className="sk-hb" d="M0 134C38 112 66 108 98 122c26 11 44 6 70-8 34-18 62-14 92 4 34 20 62 10 100-6v64H0z" />
        <path className="sk-hf" d="M0 156c46-18 92-20 142-8 58 14 128 12 218-14v42H0z" />
        <path className="sk-hf" d={[pine(26, 154, 30), pine(44, 150, 22), pine(12, 158, 20), pine(318, 148, 34), pine(338, 142, 24), pine(300, 150, 20)].join("")} />
        <path className="cd-wire" d="M0 104Q180 124 360 98" />
      </Layer>
      <span className="cd-bird">{children}</span>
    </div>
  );
}

export function Sky({ look }: { look: SkyLook }) {
  const { kind, heavy, sun, feel } = look;
  const covered = kind !== "plain" && kind !== "clear" && kind !== "partly" && kind !== "fog";
  const y = SUN_Y[sun];
  return (
    <div className={`mo-sky sk-${kind} sk-sun-${sun}${feel ? ` sk-${feel}` : ""}`} data-sky={kind} aria-hidden="true">
      <div key={kind} className="sk-bg" />
      {(kind === "clear" || kind === "partly") && <Layer c="sk-stars">{STARS.map((b, i) => <circle key={i} cx={b.x} cy={b.y + 6} r={0.7 + b.s * 0.7} />)}</Layer>}
      {kind === "partly" && <Layer c="sk-in sk-drift sk-back"><Cloud x={218} y={30} s={0.72} c="sk-c2" />{heavy > 1 && <Cloud x={32} y={22} s={0.62} c="sk-c2" />}</Layer>}
      <Layer c="sk-sun">
        <defs><radialGradient id="sk-glow"><stop offset="0" style={{ stopColor: "var(--sun)", stopOpacity: 0.62 }} /><stop offset=".5" style={{ stopColor: "var(--sun)", stopOpacity: 0.2 }} /><stop offset="1" style={{ stopColor: "var(--sun)", stopOpacity: 0 }} /></radialGradient></defs>
        <circle className="sk-glow" cx={W / 2} cy={y} r={112} fill="url(#sk-glow)" />
        <circle className="sk-ring" cx={W / 2} cy={y} r={42} />
        <circle className="sk-disc" cx={W / 2} cy={y} r={30} />
      </Layer>
      {kind === "partly" && <Layer c="sk-in sk-drift"><Cloud x={104} y={76} s={0.82} />{heavy > 1 && <Cloud x={238} y={66} s={0.94} />}</Layer>}
      {covered && <><Layer c="sk-in sk-drift sk-back"><rect className="sk-c2" x={-40} y={-20} width={W + 80} height={56} /><Row list={BACK} c="sk-c2" /></Layer><Layer c="sk-in sk-drift"><Row list={FRONT} c="sk-c1" /></Layer></>}
      {kind === "storm" && <Layer c="sk-bolt"><path d="M262 40l-24 38h16l-11 32 32-44h-17l14-26z" /></Layer>}
      <Layer c="sk-hills">
        <path className="sk-hb" d="M0 134C38 112 66 108 98 122c26 11 44 6 70-8 34-18 62-14 92 4 34 20 62 10 100-6v64H0z" />
        <path className="sk-hf" d="M0 156c46-18 92-20 142-8 58 14 128 12 218-14v42H0z" />
        <path className="sk-hf" d={[pine(26, 154, 30), pine(44, 150, 22), pine(12, 158, 20), pine(318, 148, 34), pine(338, 142, 24), pine(300, 150, 20)].join("")} />
      </Layer>
      <div key={`${kind}${heavy}`} className="sk-in"><Weather look={look} /></div>
    </div>
  );
}

/* The nest (redrawn Dec 26 to match the bird). Every closed day lays one twig, always in the same place, so the nest he
   sees tomorrow is today's and one more. A twig is thick in the middle and thin at the ends, lit along the top; behind
   them is the dark hollow, so it reads as a bowl a bird can sit in. */
import { memo, useMemo } from "react";
import type { Treasure } from "../lib/birdlife";
import { feather } from "./feathers";
import { Sitting, type Look } from "./Bird";

const f = (x: number) => x.toFixed(1);
const BARK = [["#A97B4C", "#D3A874"], ["#8F6540", "#BD8F5F"], ["#B98B5A", "#E2BD8B"], ["#7B5636", "#A87B50"], ["#9E7850", "#CFA97A"]];
type Curve = [x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w: number];
const lens = ([x0, y0, cx, cy, x1, y1, w]: Curve) => ({
  body: `M${f(x0)} ${f(y0)}Q${f(cx)} ${f(cy - w)} ${f(x1)} ${f(y1)}Q${f(cx)} ${f(cy + w)} ${f(x0)} ${f(y0)}Z`,
  top: `M${f(x0 + (x1 - x0) * 0.08)} ${f(y0 + (cy - y0) * 0.14)}Q${f(cx)} ${f(cy - w * 0.55)} ${f(x1 - (x1 - x0) * 0.08)} ${f(y1 + (cy - y1) * 0.14)}`,
});
interface T { q: Curve; c: number; i: number }
const MOST = 46;
function twigs(n: number): T[] {
  let a = 77; const r = () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646; };
  const out: T[] = [];
  for (let i = 0; i < Math.min(n, MOST) + 3; i++) {
    const k = Math.floor(i / 4) / 11.5, half = 17 + 17 * Math.min(1, k * 1.4) ** 0.55 + (r() - 0.5) * 6;
    const y = 40 - 23 * k + (r() - 0.5) * 4, dip = 14 - 2 * k + (r() - 0.5) * 4, cx = 40 + (r() - 0.5) * 6, t = (r() - 0.5) * 3;
    out.push({ q: [cx - half, y + t, cx, y + dip, cx + half, y - t, 3.3 + r() * 1.3], c: Math.floor(r() * 5), i });
    if (r() < 0.34) { const s = r() < 0.5 ? 1 : -1, bx = cx + s * (half - 6), by = y + 1.5, ex = bx + s * (9 + r() * 6), ey = by - 4 - r() * 6; out.push({ q: [bx, by, (bx + ex) / 2, (by + ey) / 2 + 1.5, ex, ey, 2.4], c: Math.floor(r() * 5), i }); }
  }
  return out;
}
/** How high the rim is with this many twigs. */
export const rimOf = (n: number) => 40 - 23 * (Math.floor((Math.min(n, MOST) + 2) / 4) / 11.5);
/** Half the width of the rim. */
const halfOf = (n: number) => Math.max(...twigs(n).slice(-4).map((x) => (x.q[4] - x.q[0]) / 2));
const Twig = ({ t, deep, fresh }: { t: T; deep?: boolean; fresh?: boolean }) => { const { body, top } = lens(t.q), [d, l] = BARK[t.c]; return <g className={fresh ? "n-new" : undefined}><path d={body} fill={d} stroke="#4A311D" strokeWidth=".55" strokeOpacity=".55" /><path d={top} fill="none" stroke={l} strokeWidth=".9" strokeLinecap="round" opacity={deep ? 0.35 : 0.9} /></g>; };

/* ---------- what he's brought home ---------- */
const G = "#6DBE86", G1 = "#9ADDAC", G2 = "#3F8F5C";
const TREASURE: Record<Treasure["key"], (rim: number, half: number) => React.ReactNode> = {
  leaf: (y, h) => <g transform={`translate(${f(35 + h)} ${f(y + 2)}) rotate(-14)`}><path d="M0 2C5-6 13-8 20-4C15 4 7 7 0 2Z" fill={G} /><path d="M0 2C5-6 13-8 20-4C12-3.500 6-1.500 0 2Z" fill={G1} /><path d="M-4 4C2 1 10-2.500 20-4M6-.6l2-4M11-2.300l2.200-3.300M7-1l4 2.600" fill="none" stroke={G2} strokeWidth=".9" strokeLinecap="round" /></g>,
  feather: (y, h) => <g transform={`translate(${f(54 - h)} ${f(y + 3)}) rotate(14)`}><path d={feather(0, 0, 0, -25, 8.5, -0.8)} fill="#7EC3F7" /><path d={feather(-0.8, -1, -0.6, -23.5, 6, -0.8)} fill="#2B86DB" /><path d="M0 4C-.6-6-.9-14-.2-23" fill="none" stroke="#E3F0FA" strokeWidth=".9" strokeLinecap="round" /><path d="M-3.600-9l3 1.600M-3.700-14l3.200 1.600M3.600-11l-3.700 1.800" stroke="#E3F0FA" strokeWidth=".6" opacity=".7" /></g>,
  berries: (y, h) => <g transform={`translate(${f((h - 34) * 0.7)} 0)`}><path d={`M56 ${f(y - 1)}C60 ${f(y - 6)} 66 ${f(y - 7)} 70 ${f(y - 6)}M62 ${f(y - 5.5)}l-1 5M66 ${f(y - 6.5)}l1 4`} fill="none" stroke={G2} strokeWidth="1.100" strokeLinecap="round" />{[[59.5, y + 2.2], [66.8, y], [63.6, y + 5.6]].map(([x, z]) => <g key={x}><circle cx={x} cy={z} r="3.400" fill="#D9457A" /><path d={`M${f(x - 3)} ${f(z + 1.6)}a3.400 3.400 0 0 0 6.200-.2`} fill="#A82A59" opacity=".65" /><circle cx={x - 1} cy={z - 1.2} r="1" fill="#FBD3E1" /></g>)}</g>,
  flower: (_y, h) => <g transform={`translate(${f(26 - h)} 0)`}><path d="M8 50C6 42 8 36 10.500 31" stroke={G2} strokeWidth="1.700" fill="none" strokeLinecap="round" /><path d="M7.600 44C2 43-1 39.500-1.500 36C4 36.500 7 39 7.600 44Z" fill={G} />{[20, 110, 200, 290].map((a) => <path key={a} d="M10.500 27.500C6 25.500 5 20 7.500 17.500C9 16.300 12 16.300 13.500 17.500C16 20 15 25.500 10.500 27.500Z" fill="#fff" stroke="#AEBBD6" strokeWidth=".7" transform={`rotate(${a} 10.500 27.500)`} />)}<circle cx="10.500" cy="27.500" r="2.900" fill="#F4B536" /><circle cx="9.800" cy="26.700" r="1" fill="#FFE3A0" /></g>,
  lights: (y) => <g><path d={`M8 ${f(y + 3)}Q24 ${f(y + 17)} 40 ${f(y + 9)}T73 ${f(y + 3)}`} fill="none" stroke="#2B2118" strokeWidth="1.100" />{[[16, 8.2], [27, 11.6], [39, 9.4], [51, 6.6], [63, 6]].map(([x, d], i) => <g key={x} className="n-light" style={{ animationDelay: `${i * 0.5}s` }}><circle cx={x} cy={y + d + 3} r="5.200" fill="#FFD67A" opacity=".28" /><path d={`M${f(x - 1.2)} ${f(y + d)}h2.400v1.600c1.600 1.200 1.500 4.600-1.200 5.400c-2.700-.8-2.800-4.200-1.200-5.400z`} fill="#FFD67A" /><path d={`M${f(x - 1.2)} ${f(y + d - 0.6)}h2.400v1.500h-2.400z`} fill="#2B2118" /></g>)}</g>,
  acorn: () => <g transform="translate(77 43) rotate(12)"><path d="M-5-1C-5 5-2 9 0 10.500C2 9 5 5 5-1Z" fill="#C98B4B" /><path d="M-5-1C-5 5-2 9 0 10.500C-1.500 7-2 3-1.800-1Z" fill="#E4B071" /><path d="M-6.500-1C-7-5-3.500-7.500 0-7.500S7-5 6.500-1C3 .4-3 .4-6.500-1Z" fill="#7B5636" /><path d="M-4.500-3l2 1.600M-1.500-5l3 3M1.800-6l3 3M-4.500-1.200l3-3.400M-.6-1l4-4.600" stroke="#A87B50" strokeWidth=".7" /><path d="M0-7.500q.2-2.600 1.800-3.600" stroke="#7B5636" strokeWidth="1.600" fill="none" strokeLinecap="round" /></g>,
  flag: (y) => <g transform="translate(20 0)"><path d={`M52 ${f(y + 5)}V${f(y - 23)}`} stroke="#A97B4C" strokeWidth="1.700" strokeLinecap="round" /><path d={`M52.800 ${f(y - 22.5)}C57 ${f(y - 25)} 61 ${f(y - 19.5)} 68 ${f(y - 21.5)}L65 ${f(y - 17)}L68.500 ${f(y - 11.5)}C61 ${f(y - 9.5)} 57 ${f(y - 14.5)} 52.800 ${f(y - 12)}Z`} fill="#7C9DF9" /><path d={`M52.800 ${f(y - 22.5)}C57 ${f(y - 25)} 61 ${f(y - 19.5)} 68 ${f(y - 21.5)}L66.600 ${f(y - 19.4)}C60.500 ${f(y - 17.5)} 57 ${f(y - 22)} 52.800 ${f(y - 19.8)}Z`} fill="#B3C6FF" /></g>,
  star: (y) => <g transform={`translate(4 ${f(y - 19)})`}><g className="n-star"><circle r="10.500" fill="#FFD67A" opacity=".2" /><path d="M0-8L2.400-2.700L8-2L3.900 2L4.900 7.700L0 4.900L-4.900 7.700L-3.900 2L-8-2L-2.400-2.700Z" fill="#F4B536" stroke="#F4B536" strokeWidth="1.400" strokeLinejoin="round" /><path d="M0-8L0 4.900L-4.900 7.700L-3.900 2L-8-2L-2.400-2.700Z" fill="#FFDF94" /></g></g>,
  gold: (y) => { const t = lens([6, y + 1, 40, y + 13, 75, y - 1, 5]); return <g><path d={t.body} fill="#E5A21F" stroke="#9A6410" strokeWidth=".6" /><path d={t.top} fill="none" stroke="#FFE9A8" strokeWidth="1.300" strokeLinecap="round" /></g>; },
};
const BEHIND: Treasure["key"][] = ["star", "flag", "feather", "flower"];

const Hollow = memo(({ n }: { n: number }) => {
  const rim = rimOf(n), last = twigs(n).slice(-4), hw = halfOf(n) - 2, deep = Math.min(7, 2.5 + n * 0.12);
  return <><path d={`M${f(40 - hw)} ${f(rim)}Q40 ${f(rim - deep * 1.6)} ${f(40 + hw)} ${f(rim)}Q40 ${f(rim + 14)} ${f(40 - hw)} ${f(rim)}Z`} fill="#3A2716" />
    {last.map((x, i) => { const [x0, y0, cx, , x1, y1, w] = x.q; return x1 - x0 < 20 ? null : <Twig key={i} deep t={{ ...x, q: [x0 + 2, y0, cx, rim - deep * 1.5 + i * 1.4, x1 - 2, y1, w] }} />; })}</>;
});
const Front = memo(({ n, fresh }: { n: number; fresh: boolean }) => { const t = twigs(n), end = t[t.length - 1].i; return <>{t.map((x, i) => <Twig key={i} t={x} fresh={fresh && x.i === end} />)}</>; });

/** `bird`: who's sitting in it. */
export function Nest({ n, treasures = [], size = 72, fresh = false, bird = null, birdClass = "" }: { n: number; treasures?: Treasure["key"][]; size?: number; fresh?: boolean; bird?: Look | null; birdClass?: string }) {
  const rim = rimOf(n), half = useMemo(() => halfOf(n), [n]);
  return (
    <svg className="nest" width={size} height={size} viewBox="-2 -34 88 88" aria-hidden="true" focusable="false">
      {treasures.filter((k) => BEHIND.includes(k)).map((k) => <g key={k}>{TREASURE[k](rim, half)}</g>)}
      <Hollow n={n} />
      {bird && <Sitting x={40} y={rim + 5} k={0.42} className={birdClass} {...bird} />}
      <Front n={n} fresh={fresh} />
      {treasures.filter((k) => !BEHIND.includes(k)).map((k) => <g key={k}>{TREASURE[k](rim, half)}</g>)}
    </svg>
  );
}
/** One treasure on its own (Your wins). */
export const TreasurePic = ({ k, size = 40 }: { k: Treasure["key"]; size?: number }) => {
  const box: Record<Treasure["key"], string> = { leaf: "64 -8 28 28", feather: "4 -24 36 36", berries: "51 -9 24 24", flower: "-17 14 40 40", lights: "6 -20 68 68", acorn: "64 30 26 26", flag: "64 -26 38 38", star: "-10 -28 28 28", gold: "2 -30 76 76" };
  return <svg width={size} height={size} viewBox={box[k]} aria-hidden="true" focusable="false">{TREASURE[k](5, 34)}</svg>;
};

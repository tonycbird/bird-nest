/* The bird: a mountain bluebird, Idaho's state bird, the one that sits on wires (Dec 26, his words: "Could we design the
   bird to be legit?"). Drawn from how the real one is put together: thin bill, dark eye, long folded wings with their rows of
   feathers, a slim tail, blue on top and white below. She is gray with blue wings; the little one is a spotted fledgling.
   Parts that move are their own groups (app.css "bird"): head, bill, eye, wing, tail. Feet stand at FOOT. */
import { memo, useId } from "react";
import type { Wear } from "../lib/birdlife";
import { vanes, type Quill, type Vane } from "./feathers";
import { KID_WEAR, WEAR } from "./BirdWear";

export type Who = "him" | "her" | "chick";
export interface Look { who?: Who; wear?: Wear | null; eye?: "open" | "shut" | "happy"; asleep?: boolean; sing?: boolean; talk?: boolean; sit?: boolean; fly?: boolean; twig?: boolean }
/** His page: 200 wide, 240 tall, feet on the wire here. */
export const FOOT = { x: 118, y: 181 };

interface Coat { crown: string; crown2: string; back: string; side: string; breast: string; belly: string; cov: string; covL: string; cov2: string; cov2L: string; sec: string; secL: string; prim: string; primL: string; tail: string; tailL: string; tail2: string; tail2L: string; lore: string; ring: string; shade: string }
const HIM: Coat = { crown: "#2B8AE4", crown2: "#5FB4F7", back: "#2A80D6", side: "#5DB0F1", breast: "#93CEF7", belly: "#E3F0FA", cov: "#3C9AEC", covL: "#8CCBF9", cov2: "#2B86DB", cov2L: "#6FBAF5", sec: "#1F6CBE", secL: "#4C9DE6", prim: "#173F77", primL: "#4A82C4", tail: "#1C5AA6", tailL: "#3F8AD8", tail2: "#143D74", tail2L: "#2C67AC", lore: "#1A5FAE", ring: "#CDE8FC", shade: "#1B4F8F" };
const HER: Coat = { crown: "#8E929E", crown2: "#B8BAC2", back: "#878C9A", side: "#B1B0B6", breast: "#DCC6B8", belly: "#F0EAE6", cov: "#7FA6CF", covL: "#BCD3EA", cov2: "#5E93CB", cov2L: "#A6C8E8", sec: "#3A7CC0", secL: "#7DB0E0", prim: "#2B3F5E", primL: "#6E8DB4", tail: "#2A67AE", tailL: "#5B9ADA", tail2: "#1E4677", tail2L: "#3D74B4", lore: "#5E687B", ring: "#F4F5F7", shade: "#4A5367" };
const COAT: Record<Who, Coat> = { him: HIM, her: HER, chick: HER };

/* ---------- feathers, row by row ---------- */
const TAIL_BACK = vanes([[60, 146, 17, 214, 10, 2], [63, 149, 24, 219, 10, 1]]), TAIL = vanes([[67, 151, 31, 222, 10.5, 0], [72, 153, 39, 223, 10.5, -1]]);
const PRIMARIES = vanes([[104, 124, 27, 197, 10, 6], [107, 127, 34.5, 195.5, 10, 6], [110, 130, 42, 192, 10, 6], [112, 133, 50, 187, 10, 6], [114, 135, 58, 181.5, 10, 6]], 1, 1.6);
const SECONDARIES = vanes([[116, 136, 67, 175.5, 12, 6], [111, 128, 63, 166, 13, 5], [107, 119, 60.5, 156, 13, 4], [104, 110, 61, 145, 13, 2]]);
const COVERTS = vanes([[136, 122, 111, 147, 13, 3], [130, 117, 103, 142, 13, 3], [125, 110, 95.5, 135, 13, 2], [119, 103, 89, 126.5, 13, 1], [113, 96, 84, 116, 13, 0]]);
const SHOULDER = vanes([[144, 111, 126, 132, 12, 2], [140, 106, 119.5, 126.5, 12, 2], [135, 100, 112.5, 119.5, 12, 1], [129, 94, 106, 111, 12, 0], [122, 88, 100, 102, 12, -1]]);
const AIR = { // the wing held open
  prim: vanes([[118, 34, 62, -34, 13, -4], [116, 36, 48, -22, 13, -4], [113, 40, 38, -7, 13, -4], [110, 45, 32, 9, 13, -3], [106, 51, 30, 25, 13, -3], [103, 57, 31, 40, 13, -3]], 1.1, 2),
  sec: vanes([[104, 62, 34, 55, 14, -3], [106, 69, 39, 68, 14, -3], [108, 76, 46, 80, 14, -2], [110, 83, 55, 91, 14, -2], [113, 89, 66, 100, 13, -1]]),
  cov: vanes([[122, 32, 80, 6, 14, -2], [121, 41, 74, 24, 14, -2], [120, 51, 72, 41, 14, -2], [120, 61, 73, 57, 14, -1], [121, 71, 78, 72, 14, -1], [122, 80, 86, 86, 13, 0]]),
  tailBack: vanes([[66, 126, -6, 122, 12, -2], [68, 128, -8, 131, 12, -1]]), tail: vanes([[70, 130, -7, 140, 12, 0], [72, 132, -3, 149, 12, 1]] as Quill[]),
};
const KID = {
  tail: vanes([[80, 146, 48, 192, 10, 1], [85, 149, 56, 196, 10, 0]]), sec: vanes([[112, 132, 64, 172, 11, 5], [112, 137, 73, 172, 11, 5]]),
  cov: vanes([[122, 124, 86, 158, 13, 4], [116, 116, 78, 148, 13, 3], [110, 108, 76, 136, 13, 2]]), top: vanes([[130, 116, 106, 140, 13, 2], [124, 108, 98, 130, 13, 1], [116, 100, 92, 119, 13, 0]]),
};
const Row = ({ v, d, l }: { v: Vane[]; d: string; l: string }) => <>{v.map(([edge, vane], i) => <g key={i}><path d={edge} fill={l} /><path d={vane} fill={d} /></g>)}</>;
const Tail = memo(({ c }: { c: Coat }) => <><Row v={TAIL_BACK} d={c.tail2} l={c.tail2L} /><Row v={TAIL} d={c.tail} l={c.tailL} /></>);
const Wing = memo(({ c }: { c: Coat }) => <><Row v={PRIMARIES} d={c.prim} l={c.primL} /><Row v={SECONDARIES} d={c.sec} l={c.secL} /><Row v={COVERTS} d={c.cov2} l={c.cov2L} /><Row v={SHOULDER} d={c.cov} l={c.covL} />
  <path d="M153 100C150 86 134 76 116 80C106 83 100 88 97 96C108 92 118 93 126 98C135 103 141 109 144 117C150 113 153.500 107 153 100Z" fill={c.side} /></>);
const OpenWing = memo(({ c, far }: { c: Coat; far?: boolean }) => <>
  <Row v={AIR.prim} d={far ? c.tail2 : c.prim} l={far ? c.tail : c.primL} /><Row v={AIR.sec} d={far ? c.tail : c.sec} l={far ? c.cov2 : c.secL} /><Row v={AIR.cov} d={far ? c.sec : c.cov2} l={far ? c.cov : c.cov2L} />
  <path d="M148 96C150 78 146 56 134 38C130 31 122 24 112 22C104 21 104 28 108 34C112 46 108 60 110 74C112 86 119 98 133 104C142 107 147 104 148 96Z" fill={far ? c.cov2 : c.cov} />
  {!far && <path d="M148 96C150 78 146 56 134 38C130 31 122 24 112 22C124 32 134 50 136 68C137 82 137 94 133 104C142 107 147 104 148 96Z" fill={c.covL} opacity=".75" />}</>);

/* ---------- shapes ---------- */
const BODY = "M120 44C101 62 84 88 71.500 117C64 135 56 146 56 156C57 165 68 170.500 84 173C104 178.500 128 176 145 160.500C163 143.500 171.500 120 167.500 97C165.500 86 160.500 79 158 70Z";
const NAP = "M112 58C98 72 84 92 71.500 117C64 135 56 146 56 156C57 165 68 170.500 84 173C104 178.500 128 176 146 160.500C164 143.500 171 121 165.500 101C160 84 148 72 130 64Z";
const PERCHED_LOW = "M120 44C101 62 84 88 71.500 117C64 135 56 146 56 156C57 165 68 170.500 84 173C104 178.500 128 176 145 160.500C163 143.500 172 121 169 98C167.500 86 160 72 155 55Z"; // in the nest: chest up, chin in
const AIRBORNE = "M168 66C142 66 112 82 88 100C74 110 60 118 52 126C50 132 56 136 66 136C96 146 138 147 164 135C177 129 186 118 188 104C190 92 184 70 168 66Z";
const HEAD = "M102 74C103 48 117 24.500 138.500 23C153.500 22 163 32.500 164.600 46C165.500 54.500 162.500 61 159.800 67C157.500 73 157.500 78 153 84C146 93 126 96 113 92C104 89 101 83 102 74Z";
const BILL_TOP = "M161 45.500C167 45.200 176 47.600 182.500 51.600C183.600 52.500 183 53.400 181.800 53.300C174 53.200 167 53 158 53Z", BILL_LOW = "M158 52.600C167 53.200 175 53.400 181 53.300C175.500 56.400 167 57.800 158 57.600Z";
const CHICK = "M124 78C100 80 82 100 76 126C72 142 76 160 90 168C106 178 134 178 150 164C166 150 170 126 164 106C160 92 148 78 124 78Z";
const bill = "var(--b-bill)", billLight = "var(--b-bill-2)", leg = "var(--b-leg)", dark = "#0B101C";

type Stop = [at: number, color: string, opacity?: number];
const Fade = ({ id, x1, y1, x2, y2, s }: { id: string; x1: number; y1: number; x2: number; y2: number; s: Stop[] }) => (
  <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>{s.map(([o, c, a]) => <stop key={o} offset={o} style={{ stopColor: c, stopOpacity: a ?? 1 }} />)}</linearGradient>
);
const Feet = ({ kid }: { kid?: boolean }) => (
  <g className="b-legs" fill="none" stroke={leg} strokeLinecap="round" transform={kid ? "translate(4 0)" : undefined}><path strokeWidth="3" d="M108 166L111 177M125 164L128.500 177" /><path strokeWidth="3.300" d="M107 179.500v4.200M111.200 178v7M115.400 179.500v4.200M124.300 179.500v4.200M128.500 178v7M132.700 179.500v4.200" /></g>
);

/** Crown to chin. It fades into the body at the bottom, so it can turn without a seam. */
function Head({ c, g, eye, asleep, open }: { c: Coat; g: string; eye: "open" | "shut" | "happy"; asleep?: boolean; open?: boolean }) {
  return (
    <>
      {!asleep && (open
        ? <><path d="M156 47L172 45L168 60L156 59Z" fill="#D98A5B" /><path className="b-b2" d={BILL_LOW} fill={bill} transform="rotate(15 158 54)" /><path className="b-b1" d={BILL_TOP} fill={billLight} transform="rotate(-11 158 50)" /></>
        : <><path d={BILL_TOP} fill={billLight} /><path d={BILL_LOW} fill={bill} /></>)}
      <path d={HEAD} fill={g} />
      <path d="M140 57C146 61 155 60 160.500 56C160 66 155 74 145 77C137 78 131 71 140 57Z" fill={c.side} opacity=".5" />
      {!asleep && <path d="M163.500 50.500C160 49 157 48.200 154 48.600C157 51.500 160 53 164 53.500Z" fill={c.lore} opacity=".75" />}
      <g className="b-eye">
        {eye === "open"
          ? <><ellipse cx="149" cy="46.200" rx="7.700" ry="7.500" fill={c.ring} opacity=".6" /><circle cx="149.300" cy="46.200" r="6.500" fill={dark} /><path d="M145 49.400a5.600 5.600 0 0 0 7.600 1.600" fill="none" stroke="#4A73AE" strokeWidth="1.200" strokeLinecap="round" opacity=".7" /><circle cx="151.600" cy="43.700" r="2" fill="#fff" /></>
          : <path d={eye === "shut" ? "M143 46.500q6 5.600 12.400 .6" : "M143 48.600q6-7 12.400-.4"} fill="none" stroke={dark} strokeWidth="2.700" strokeLinecap="round" />}
      </g>
    </>
  );
}

/** Just the drawing, in his own page (200 by 240), for putting inside another picture. */
export function BirdArt({ who = "him", wear = null, eye = "open", asleep, sing, talk, sit, fly, twig }: Look) {
  const id = "b" + useId().replace(/\W/g, ""), c = COAT[who], b = `url(#${id}b)`, h = `url(#${id}h)`;
  const bodyFade = (x1: number, y1: number, x2: number, y2: number) => <Fade id={id + "b"} {...{ x1, y1, x2, y2 }} s={[[0, c.back], [0.3, c.side], [0.56, c.breast], [0.82, c.belly], [1, "var(--b-vent)"]]} />;

  if (who === "chick") return (
    <>
      <defs>
        <Fade id={id + "b"} x1={88} y1={84} x2={144} y2={180} s={[[0, "#8E98AA"], [0.34, "#BFC4CD"], [0.62, "#E3E3E5"], [1, "var(--b-vent)"]]} />
        <Fade id={id + "h"} x1={118} y1={34} x2={132} y2={106} s={[[0, "#B7BECB"], [0.4, "#98A1B2"], [1, "#C3C8D0"]]} />
      </defs>
      <g className="b-tail"><Row v={KID.tail} d={c.tail} l={c.tailL} /></g>
      <Feet kid />
      <path d={CHICK} fill={b} />
      <path d="M150 112q3.500-1 5 2.500q-3.500 2.500-5-2.500zM140 118q3.500-1 5 2.500q-3.500 2.500-5-2.500zM152 126q3.500-1 5 2.500q-3.500 2.500-5-2.500zM141 133q3.500-1 5 2.500q-3.500 2.500-5-2.500zM150 141q3.500-1 5 2.500q-3.500 2.500-5-2.500zM133 146q3.500-1 5 2.500q-3.500 2.500-5-2.500zM143 153q3-1 4.500 2q-3 2.500-4.500-2z" fill="#7D8798" opacity=".62" />
      <g className="b-wing"><Row v={KID.sec} d={c.sec} l={c.secL} /><Row v={KID.cov} d={c.cov2} l={c.cov2L} /><Row v={KID.top} d="#98A6BD" l="#CFD8E5" /></g>
      <g className="b-head">
        <path d="M158 63C163 62.600 170 65 175 68.600C176 69.600 175 70.400 174 70.200L156 69.500Z" fill={billLight} /><path d="M155 69C163 69.800 169 70.400 173.500 70.200C169 73.800 162 75.600 154 74.600Z" fill={bill} /><path d="M155.500 66.500q6 3 5 8q-4 1.400-7 .4z" fill="#F3C04B" />
        <path d="M96 74C94 50 110 34 130 35C150 36 162 50 161 70C160 90 146 102 126 102C108 102 97 92 96 74Z" fill={h} />
        <path d="M118 38q-2-7 1-11q1 6 4 9M125 36q0-7 4-10q-.5 6 1.500 9" fill="none" stroke="#B7BECB" strokeWidth="2.400" strokeLinecap="round" />
        <g className="b-eye">{eye === "open" ? <><ellipse cx="142" cy="62" rx="8.600" ry="8.400" fill="#F4F5F7" opacity=".75" /><circle cx="142.400" cy="62" r="7.300" fill={dark} /><circle cx="145.200" cy="59" r="2.500" fill="#fff" /></> : <path d={eye === "shut" ? "M135 62q7 6 14 .5" : "M135 64.500q7-8 14-.5"} fill="none" stroke={dark} strokeWidth="3" strokeLinecap="round" />}</g>
        {wear === "party" && KID_WEAR.party}
      </g>
      {wear === "scarf" && KID_WEAR.scarf}
    </>
  );

  if (fly) return (
    <>
      <defs>{bodyFade(116, 80, 134, 142)}<Fade id={id + "h"} x1={150} y1={22} x2={108} y2={92} s={[[0, c.crown2], [0.25, c.crown], [0.46, c.crown], [0.62, c.crown, 0.7], [0.82, c.side, 0]]} /></defs>
      <g transform="translate(20 4)"><g className="b-up b-up2"><OpenWing c={c} far /></g></g>
      <g className="b-tail"><Row v={AIR.tailBack} d={c.tail2} l={c.tail2L} /><Row v={AIR.tail} d={c.tail} l={c.tailL} /></g>
      <path d={AIRBORNE} fill={b} />
      {twig && <g transform="rotate(-14 206 92)" strokeLinecap="round"><path d="M184 98L236 84" stroke="#8A6239" strokeWidth="5" /><path d="M185 96.800L236 83" stroke="#C99A64" strokeWidth="2" /><path d="M214 90l9-12" stroke="#8A6239" strokeWidth="3.400" /><path d="M223 78c5-7 12-7 15-4c-3 5-9 7-15 4z" fill="#8FD6A2" /></g>}
      <g transform="translate(28 40) rotate(4 130 70)"><Head c={c} g={h} eye={eye} />{wear && wear !== "scarf" && WEAR[wear]}</g>
      <g className="b-up"><OpenWing c={c} /></g>
    </>
  );

  const body = asleep ? NAP : sit ? PERCHED_LOW : BODY;
  const head = <Head c={c} g={h} eye={asleep ? "shut" : eye} asleep={asleep} open={sing || talk} />;
  const art = (
    <>
      <g className="b-tail"><g transform={sit ? "rotate(16 70 150)" : undefined}><Tail c={c} /></g></g>
      {!sit && <Feet />}
      <path d={body} fill={b} />
      <g clipPath={`url(#${id}c)`}>
        {!asleep && !sit && <path d="M128 90C142 92 154 84 160 70L176 80L172 108C156 112 140 106 128 90Z" fill={`url(#${id}s)`} />}
        <path d="M147 112C148 138 118 160 74 178L70 170L110 130Z" fill={c.shade} opacity=".13" />
        <path d="M152 116q2.600 2.400 5.400 1M157 127q2.400 2 4.800 .6M149 130q2.600 2.400 5.400 1M142 142q2.600 2.400 5.400 1M152 142q2.400 2 4.800 .6" fill="none" stroke="#fff" strokeWidth="1.200" strokeLinecap="round" opacity=".42" />
      </g>
      <g className="b-wing"><Wing c={c} /></g>
      <g transform={sit ? "rotate(-22 126 78)" : undefined}>
        {asleep // bill tucked into his back, the way they sleep
          ? <><g transform="translate(252 13) scale(-1 1) rotate(9 130 60)">{head}{wear && wear !== "scarf" && WEAR[wear]}</g><path d="M104 74C114 72 126 80 134 92C140 100 146 108 146 118C132 104 112 98 92 104C92 92 96 80 104 74Z" fill={c.side} /><path d="M88 108C94 90 104 82 116 86" fill="none" stroke={c.covL} strokeWidth="1.600" strokeLinecap="round" opacity=".7" /></>
          : <><g className="b-head"><g transform={sing ? "rotate(-9 130 74)" : undefined}>{head}{wear && wear !== "scarf" && WEAR[wear]}</g></g>{wear === "scarf" && WEAR.scarf}</>}
      </g>
    </>
  );
  return (
    <>
      <defs>
        {bodyFade(84, 74, 142, 184)}
        <Fade id={id + "h"} x1={124} y1={22} x2={138} y2={92} s={[[0, c.crown2], [0.3, c.crown], [0.56, c.crown], [0.72, c.crown, 0.8], [0.96, c.side, 0]]} />
        <Fade id={id + "s"} x1={140} y1={78} x2={136} y2={104} s={[[0, c.shade, 0.42], [1, c.shade, 0]]} />
        <clipPath id={id + "c"}><path d={body} /></clipPath>
      </defs>
      {sit ? <g transform="rotate(22 112 130)">{art}</g> : art}
    </>
  );
}

const cls = (p: Look) => `bird b-${p.who ?? "him"}${p.fly ? " b-fly" : ""}${p.sing || p.talk ? " b-sing" : ""}${p.asleep ? " b-nap" : ""}`;
export function Bird({ size = 72, flip = false, className = "", ...look }: Look & { size?: number; flip?: boolean; className?: string }) {
  return <svg className={`${cls(look)}${flip ? " b-flip" : ""} ${className}`} width={size} height={size * 1.2} viewBox="0 0 200 240" aria-hidden="true" focusable="false"><BirdArt {...look} /></svg>;
}
/** Him settled in a nest: tipped forward, tail over the rim. `at` is where his belly rests, in the nest's own numbers. */
export const Sitting = ({ x, y, k, className = "", ...look }: Look & { x: number; y: number; k: number; className?: string }) => (
  <g transform={`translate(${x - 112 * k} ${y - 160 * k}) scale(${k})`}><g className={`${cls(look)} b-sit ${className}`}><BirdArt sit {...look} /></g></g>
);

/**
 * The duck on the hairline. On a visitor's first view of the day it peeks over the line near the
 * right end, hops up, waddles to the end and sits there swinging its feet, then gets up, turns and
 * waddles back, pulling today's date into view behind it, and settles down beside the date.
 * Later views in the same session start with it already sitting there.
 *
 * Poses step at 12 frames a second, like a hand-drawn loop. The head turns towards a pointer that
 * comes close (or that rests on a row of the list), and the duck flinches when the pointer is on
 * it. Reduced motion shows the final, seated pose with the date and nothing moves. The loop stops
 * while the tab is hidden.
 *
 * The duck and the date are switches in Site settings. Without the duck the date simply sits at the
 * end of the line; without the date the duck walks back a few steps and sits on the line alone.
 *
 * Geometry: CSS pixels, y = 0 on the hairline, x = 0 at the right end of the rule (see Masthead).
 */

type Leg = { x: number; y: number; a: number };
interface Pose {
  x: number;
  y: number;
  dir: 1 | -1;
  /** Body offset and rock (degrees) and vertical squash. */
  by: number;
  rock: number;
  sy: number;
  /** Head tip (degrees, positive looks down), flipped to look back, and nudge. */
  tip: number;
  back: boolean;
  hx: number;
  hy: number;
  wing: number;
  far: Leg;
  near: Leg;
  blink: boolean;
  clip: boolean;
  /** Calm poses react to the pointer. */
  calm: boolean;
}

const FPS = 12;
const SIT_Y = 4.6;
const STAND_HIPS: [number, number] = [-1.8, 1.8];
const SEAT_HIPS: [number, number] = [1.2, 3.6];
const PEEK_X = -39;
const END_X = -6;
const EDGE_X = -5;
const SESSION = "ledger:duck";
const DAY = "ledger:duck-day";

/* Timeline, in seconds. The walk back and the arrival depend on the width of the date. */
const T = {
  peek: 1.9,
  up: 2.6,
  look: 3.0,
  lookBack: 3.55,
  blink: 3.9,
  dip: 4.2,
  hop: 4.5,
  land: 5.3,
  stand: 5.7,
  walkR: 7.2,
  edge: 9.8,
  sit1: 11.0,
  swing1: 11.5,
  up1: 16.6,
  stand1: 17.2,
  turn: 19.0,
  walkL: 19.4,
};
const SPEED_R = (END_X - PEEK_X) / (T.edge - T.walkR);
const SPEED_L = 16;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * clamp(k, 0, 1);
const ease = (k: number) => 1 - (1 - clamp(k, 0, 1)) ** 2;

function base(x: number, dir: 1 | -1): Pose {
  return {
    x,
    y: 0,
    dir,
    by: 0,
    rock: 0,
    sy: 1,
    tip: 0,
    back: false,
    hx: 0,
    hy: 0,
    wing: 0,
    far: { x: STAND_HIPS[0], y: -5.6, a: 0 },
    near: { x: STAND_HIPS[1], y: -5.6, a: 0 },
    blink: false,
    clip: false,
    calm: true,
  };
}

/** A blink now and then, from a time that keeps running. */
const blinking = (t: number) => t % 4.3 < 0.12;

function standing(x: number, dir: 1 | -1, t: number): Pose {
  const p = base(x, dir);
  p.blink = blinking(t);
  return p;
}

function walking(x: number, dir: 1 | -1, t: number): Pose {
  const p = base(x, dir);
  const phase = (t / 0.9) * Math.PI * 2;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  p.near.a = -24 * s;
  p.far.a = 24 * s;
  p.near.y -= Math.max(0, c) * 1.2;
  p.far.y -= Math.max(0, -c) * 1.2;
  p.rock = 5 * s;
  p.by = -0.9 * Math.abs(c);
  p.calm = false;
  return p;
}

function seated(x: number, dir: 1 | -1, t: number, k = 1): Pose {
  const p = base(x, dir);
  const swing = (t / 1.15) * Math.PI * 2;
  p.by = SIT_Y * k;
  p.far = { x: lerp(STAND_HIPS[0], SEAT_HIPS[0], k), y: lerp(-5.6, -1, k), a: k * (-26 + 20 * Math.sin(swing)) };
  p.near = { x: lerp(STAND_HIPS[1], SEAT_HIPS[1], k), y: lerp(-5.6, -1, k), a: k * (-26 + 20 * Math.sin(swing + Math.PI)) };
  p.blink = blinking(t + 1.7);
  p.calm = k >= 1;
  return p;
}

interface Plan {
  finalX: number;
  walkEnd: number;
  arrive: number;
  sit2: number;
  settled: number;
}

function plan(dateWidth: number, room: number): Plan {
  // Beside the date, or as far left as the line allows when the name leaves little room.
  const finalX = Math.max(-(dateWidth + 30.5), -(room - 16));
  const walkEnd = T.walkL + (EDGE_X - finalX) / SPEED_L;
  const arrive = walkEnd + 0.7;
  const sit2 = walkEnd + 2.4;
  return { finalX, walkEnd, arrive, sit2, settled: sit2 + 1.2 };
}

/** The choreographed pose at time t, and how far the date is still shifted (null: not shown yet). */
function poseAt(t: number, pl: Plan): { pose: Pose; shift: number | null; tilt: number } {
  let shift: number | null = null;
  let tilt = 0;
  let p: Pose;
  if (t < T.hop) {
    // Peeking over the line: only what is above the hairline shows.
    const rise = t < T.peek ? 0 : t < T.up ? ease((t - T.peek) / (T.up - T.peek)) : 1;
    p = standing(PEEK_X, 1, t);
    p.y = 34 - 12 * rise;
    if (t >= T.dip) p.y += 2 * ease((t - T.dip) / 0.2);
    p.back = t >= T.look && t < T.lookBack;
    p.tip = t >= T.lookBack && t < T.dip ? -8 : 0;
    p.blink = t >= T.blink && t < T.blink + 0.12;
    p.clip = true;
    p.calm = false;
  } else if (t < T.land) {
    // The hop: up and over the line, wings beating, feet tucked.
    const k = (t - T.hop) / (T.land - T.hop);
    p = base(PEEK_X, 1);
    p.y = 24 * (1 - k) - 16 * Math.sin(Math.PI * k);
    p.wing = 55 * Math.abs(Math.sin(3 * Math.PI * k));
    p.far.a = 38;
    p.near.a = 30;
    p.far.y = p.near.y = -6.6;
    p.clip = k < 0.9;
    p.calm = false;
  } else if (t < T.stand) {
    p = standing(PEEK_X, 1, t);
    const k = (t - T.land) / (T.stand - T.land);
    p.sy = k < 0.35 ? 0.86 : 1;
    p.by = k < 0.35 ? 0.8 : 0;
    p.wing = k < 0.35 ? 20 : 0;
    p.calm = false;
  } else if (t < T.walkR) {
    p = standing(PEEK_X, 1, t);
    p.back = t > 6.2 && t < 6.7;
  } else if (t < T.edge) {
    p = walking(PEEK_X + (t - T.walkR) * SPEED_R, 1, t - T.walkR);
  } else if (t < T.sit1) {
    // At the end of the rule, looking down over the edge.
    p = standing(END_X, 1, t);
    p.tip = t > 10.0 && t < 10.8 ? 26 : 0;
  } else if (t < T.up1) {
    const k = (t - T.sit1) / (T.swing1 - T.sit1);
    p = seated(lerp(END_X, EDGE_X, k), 1, t - T.swing1, Math.floor(ease(k) * 4) / 4);
  } else if (t < T.stand1) {
    const k = (t - T.up1) / (T.stand1 - T.up1);
    p = seated(EDGE_X, 1, 0, 1 - Math.floor(ease(k) * 4) / 4);
    p.wing = k > 0.3 && k < 0.7 ? 24 : 0;
    p.calm = false;
  } else if (t < T.walkL) {
    p = standing(EDGE_X, t < T.turn ? 1 : -1, t);
    if (t > 17.8 && t < 18.5) p.back = true;
  } else if (t < pl.walkEnd) {
    const x = EDGE_X - (t - T.walkL) * SPEED_L;
    p = walking(x, -1, t - T.walkL);
    shift = Math.max(0, x - pl.finalX);
    tilt = -(1.1 + 0.7 * Math.abs(Math.sin(((t - T.walkL) / 0.9) * Math.PI * 2)));
  } else if (t < pl.sit2) {
    p = standing(pl.finalX, t < pl.arrive ? -1 : 1, t);
    if (t >= pl.arrive && t < pl.arrive + 0.6) p.tip = 10;
    shift = 0;
  } else {
    const k = (t - pl.sit2) / 0.5;
    p = seated(pl.finalX, 1, t - pl.sit2, k >= 1 ? 1 : Math.floor(ease(k) * 4) / 4);
    shift = 0;
  }
  return { pose: p, shift, tilt };
}

const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

/**
 * Today's date in the format chosen in Site settings (`data-format` on the walk). A translated page
 * names its language (`data-locale`) and gets the same parts in that language; the default
 * language keeps its own style.
 */
function today(now: Date, format: string | undefined, locale?: string): string {
  const as = (fallback: string, options: Intl.DateTimeFormatOptions) => {
    if (locale) {
      try {
        return new Intl.DateTimeFormat(locale, options).format(now);
      } catch {
        // An unknown language tag: fall back to the default style.
      }
    }
    return new Intl.DateTimeFormat(fallback, options).format(now);
  };
  switch (format) {
    case "month_day":
      return as("en-US", { month: "long", day: "numeric" });
    case "weekday":
      return as("en-GB", { weekday: "long", day: "numeric", month: "long" });
    case "short":
      return as("en-GB", { day: "numeric", month: "short" });
    case "numeric":
      return as("en-GB", { day: "2-digit", month: "2-digit" });
    default:
      return as("en-GB", { day: "numeric", month: "long" });
  }
}

function start(walk: HTMLElement) {
  const svg = walk.querySelector<SVGSVGElement>("svg.duck");
  const clip = walk.querySelector<SVGGElement>("[data-clip]");
  const duck = walk.querySelector<SVGGElement>("[data-duck]");
  const body = walk.querySelector<SVGGElement>("[data-body]");
  const far = walk.querySelector<SVGGElement>('[data-leg="far"]');
  const near = walk.querySelector<SVGGElement>('[data-leg="near"]');
  const heads = Array.from(walk.querySelectorAll<SVGGElement>("[data-head]"));
  const wings = Array.from(walk.querySelectorAll<SVGGElement>("[data-wing]"));
  const eye = walk.querySelector<SVGPathElement>("[data-eye]");
  const slot = walk.querySelector<HTMLElement>("[data-slot]");
  const date = walk.querySelector<HTMLTimeElement>("[data-date]");
  const rule = walk.closest(".head")?.querySelector<HTMLElement>(".rule");

  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (date) {
    date.textContent = today(now, walk.dataset.format, walk.dataset.locale);
    date.dateTime = day;
  }
  if (!svg || !clip || !duck || !body || !far || !near || !eye) {
    // No duck: the date sits at the end of the line from the start.
    if (date) date.style.visibility = "visible";
    return;
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dateWidth = () => date?.offsetWidth ?? 0;
  let pl = plan(dateWidth(), walk.clientWidth);
  const measure = () => {
    if (rule) svg.style.top = `${rule.getBoundingClientRect().top - walk.getBoundingClientRect().top - 72}px`;
    pl = plan(dateWidth(), walk.clientWidth);
    last = -1;
  };

  // Where this visit starts: the whole arrival, straight to the date, or already seated.
  let seen = 0;
  try {
    const s = sessionStorage.getItem(SESSION);
    seen = s === "1" ? 2 : s === "date" ? 1 : 0;
  } catch {}
  let newDay = false;
  try {
    newDay = seen === 2 && localStorage.getItem(DAY) !== day;
  } catch {}
  const seatedOnly = reduced || (seen === 2 && !newDay);
  let t = seatedOnly ? 0 : seen === 1 && !newDay ? pl.walkEnd : 0;
  let stored = seatedOnly ? 2 : newDay ? 0 : seen;
  const remember = (level: 1 | 2) => {
    if (stored >= level) return;
    stored = level;
    try {
      sessionStorage.setItem(SESSION, level === 2 || sessionStorage.getItem(SESSION) === "1" ? "1" : "date");
      localStorage.setItem(DAY, day);
    } catch {}
  };

  // Pointer: where it is, and whether it rests on the list (full attention).
  let pointer: [number, number] | null = null;
  let onList = false;
  let touchTimer = 0;
  let look = 0;
  let flinch = 0;

  let last = -1;
  let raf = 0;
  let prev = 0;

  const setDate = (shift: number | null, tilt: number) => {
    if (!date || !slot) return;
    const visible = shift === null ? "hidden" : "visible";
    if (date.style.visibility !== visible) date.style.visibility = visible;
    const transform = shift ? `translate3d(${shift.toFixed(2)}px, 0, 0) rotate(${tilt.toFixed(2)}deg)` : "";
    if (date.style.transform !== transform) date.style.transform = transform;
    const fade = `${clamp(shift ?? 0, 0, 16).toFixed(1)}px`;
    if (slot.style.getPropertyValue("--fade") !== fade) slot.style.setProperty("--fade", fade);
  };

  const react = (p: Pose) => {
    let target = 0;
    let wantBack = false;
    let on = false;
    if (pointer) {
      const box = svg.getBoundingClientRect();
      const ox = box.right + p.x;
      const oy = box.top + 72 + p.y;
      const dx = (pointer[0] - (ox + 7.6 * p.dir)) * p.dir;
      const dy = pointer[1] - (oy - 25);
      on = Math.abs(pointer[0] - ox) < 15 && pointer[1] - oy > -33 && pointer[1] - oy < 9;
      const attention = onList ? 1 : 1 - clamp((Math.hypot(dx, dy) - 110) / 110, 0, 1);
      if (attention > 0 && !on) {
        wantBack = dx < -6 && attention > 0.5;
        target = clamp(Math.atan2(dy, Math.max(6, Math.abs(dx))), -0.75, 0.85) * attention;
      }
    }
    look += (target - look) * 0.4;
    if (Math.abs(target - look) < 0.02) look = target;
    flinch = clamp(flinch + (on ? 0.34 : -0.25), 0, 1);
    p.tip += (look * 180) / Math.PI / 1.6;
    if (wantBack) p.back = true;
    if (flinch > 0) {
      p.by += 1.8 * flinch;
      p.hx -= 1.2 * flinch;
      p.hy += 2.6 * flinch;
      p.sy *= 1 - 0.06 * flinch;
      if (flinch > 0.5) p.blink = true;
    }
  };

  const apply = (p: Pose) => {
    if (p.clip) clip.setAttribute("clip-path", "url(#duck-above)");
    else clip.removeAttribute("clip-path");
    duck.setAttribute("transform", `translate(${f2(p.x)} ${f2(p.y)})${p.dir < 0 ? " scale(-1 1)" : ""}`);
    body.setAttribute(
      "transform",
      `translate(0 ${f2(p.by)}) rotate(${f2(p.rock)} 0 -6)${p.sy !== 1 ? ` translate(0 -5) scale(1 ${f2(p.sy)}) translate(0 5)` : ""}`,
    );
    far.setAttribute("transform", `translate(${f2(p.far.x)} ${f2(p.far.y)}) rotate(${f2(p.far.a)})`);
    near.setAttribute("transform", `translate(${f2(p.near.x)} ${f2(p.near.y)}) rotate(${f2(p.near.a)})`);
    const head = `translate(${f2(p.hx)} ${f2(p.hy)}) rotate(${f2(p.back ? -p.tip : p.tip)} 7 -21)${p.back ? " translate(15.2 0) scale(-1 1)" : ""}`;
    for (const h of heads) h.setAttribute("transform", head);
    const wing = p.wing ? `rotate(${f2(p.wing)} 3 -13.4)` : "";
    for (const w of wings) w.setAttribute("transform", wing);
    eye.setAttribute("d", p.blink ? "M8.7 -26.2h1.8" : "M9.6 -26.4l0.01 0");
  };

  const frame = (stamp: number) => {
    raf = requestAnimationFrame(frame);
    t += prev ? Math.min(0.1, (stamp - prev) / 1000) : 0;
    prev = stamp;
    const step = Math.floor(t * FPS);
    if (step === last) return;
    last = step;
    const at = step / FPS;
    let out: { pose: Pose; shift: number | null; tilt: number };
    if (seatedOnly) {
      out = { pose: seated(pl.finalX, 1, at), shift: 0, tilt: 0 };
    } else {
      out = poseAt(at, pl);
      if (at >= pl.walkEnd) remember(1);
      if (at >= pl.settled) remember(2);
    }
    if (out.pose.calm) react(out.pose);
    apply(out.pose);
    setDate(out.shift, out.tilt);
  };

  measure();
  walk.dataset.ready = "";
  if (reduced) {
    const p = seated(pl.finalX, 1, 0);
    p.far.a = -30;
    p.near.a = -14;
    apply(p);
    setDate(0, 0);
    const still = () => {
      measure();
      apply(p);
    };
    new ResizeObserver(still).observe(walk);
    document.fonts?.ready.then(still);
    return;
  }

  const run = () => {
    cancelAnimationFrame(raf);
    prev = 0;
    if (!document.hidden) raf = requestAnimationFrame(frame);
  };
  document.addEventListener("visibilitychange", run);
  new ResizeObserver(measure).observe(walk);
  document.fonts?.ready.then(measure);

  const move = (e: PointerEvent) => {
    pointer = [e.clientX, e.clientY];
    onList = e.target instanceof Element && Boolean(e.target.closest(".work a, .work li, .work button"));
    clearTimeout(touchTimer);
    // A tap has no hover to end it: let the duck forget it after a moment.
    if (e.pointerType === "touch") touchTimer = window.setTimeout(() => (pointer = null), 1400);
  };
  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("pointerdown", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => {
    pointer = null;
    onList = false;
  });
  run();
}

const walk = document.querySelector<HTMLElement>("[data-walk]");
if (walk) start(walk);

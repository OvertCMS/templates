/**
 * The name in the left margin folds into a back chevron once the page scrolls (wide screens only):
 * the trailing letters fade first, then the rest, while the upright stroke bends into "‹" and
 * slides a little to the right. Scrolling back to the top unfolds it.
 */
const link = document.querySelector<HTMLAnchorElement>(".en-home[data-fold]");
const svg = link?.querySelector<SVGSVGElement>(".en-l svg");
const path = svg?.querySelector("path");
const end = link?.querySelector<HTMLElement>(".en-tail");

if (link && svg && path) {
  const wide = matchMedia("(min-width: 900px)");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  // Timings fitted to the reference: the tail fades in ~75ms, the rest in ~125ms, and the stroke
  // bends on a critically damped spring that settles in about half a second.
  const TAIL = 75;
  const REST = 125;
  const BEND = 520;
  const spring = (ms: number, w: number) => (ms >= BEND ? 1 : 1 - (1 + w * ms) * Math.exp(-w * ms));
  const ease = (t: number) => spring(t * BEND, 0.0178);
  const clamp = (t: number) => Math.min(1, Math.max(0, t));

  let target = 0; // 0 = name, 1 = chevron
  let shown = 0; // where the animation currently is, in ms along the fold
  let frame = 0;
  let last = 0;
  // The chevron settles about 6px in from the end of the name, wherever the stroke sits.
  let reach = 8.695;
  const place = () => {
    const from = svg.getBoundingClientRect().left - (shown ? reach * ease(Math.min(1, shown / BEND)) : 0);
    const to = (end && end.textContent ? end : link.querySelector<HTMLElement>(".en-l > span"))?.getBoundingClientRect().right;
    if (to) reach = Math.max(0, to - from - 6.3);
  };

  const paint = () => {
    const tail = 1 - clamp(shown / TAIL);
    const rest = 1 - clamp(shown / REST);
    const bend = spring(shown, 0.0192);
    const move = spring(shown, 0.0178);
    link.style.setProperty("--en-tail", tail.toFixed(3));
    link.style.setProperty("--en-rest", rest.toFixed(3));
    const dx = (3.215 * bend).toFixed(3);
    const dy = (4.469 - 1.365 * bend).toFixed(3);
    path.setAttribute("d", `M0.59375 5.0625m${dx} -${dy}L0.59375 5.0625l${dx} ${dy}`);
    svg.style.transform = `translateX(${(reach * move).toFixed(3)}px) scale(${(1 + 0.4 * move).toFixed(4)})`;
    link.toggleAttribute("data-drawn", shown > 0);
  };

  const step = (now: number) => {
    const dt = last ? now - last : 16;
    last = now;
    shown = target ? Math.min(BEND, shown + dt) : Math.max(0, shown - dt);
    paint();
    frame = (target && shown < BEND) || (!target && shown > 0) ? requestAnimationFrame(step) : 0;
    if (!frame) last = 0;
  };

  const update = () => {
    const next = wide.matches && scrollY > 16 ? 1 : 0;
    if (next === target) return;
    target = next;
    link.toggleAttribute("data-folded", next === 1);
    if (still.matches) {
      shown = next ? BEND : 0;
      paint();
      return;
    }
    if (!frame) frame = requestAnimationFrame(step);
  };

  place();
  document.fonts?.ready.then(place);
  addEventListener("scroll", update, { passive: true });
  wide.addEventListener("change", () => {
    place();
    update();
  });
  update();
}

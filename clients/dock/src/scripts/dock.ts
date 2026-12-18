/**
 * Dock magnification, measured from the reference: each icon is 40px at rest and grows linearly to
 * 60px as the pointer gets within 140px of its centre, following an overdamped spring
 * (mass 0.1, stiffness 150, damping 12). Only for fine pointers that can hover, and never for
 * visitors who prefer reduced motion.
 */
const REST = 40;
const PEAK = 60;
const REACH = 140;
const MASS = 0.1;
const STIFFNESS = 150;
const DAMPING = 12;

const dock = document.querySelector<HTMLElement>("[data-dock]");
const canHover = matchMedia("(hover: hover) and (pointer: fine)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

if (dock) {
  const items = [...dock.querySelectorAll<HTMLElement>("[data-dock-item]")].map((el) => ({
    el,
    width: REST,
    velocity: 0,
    target: REST,
  }));
  let pointerX: number | null = null;
  let frame = 0;
  let last = 0;

  const retarget = () => {
    for (const item of items) {
      if (pointerX === null) {
        item.target = REST;
        continue;
      }
      const box = item.el.getBoundingClientRect();
      const distance = Math.abs(pointerX - (box.left + box.width / 2));
      item.target = distance >= REACH ? REST : PEAK - ((PEAK - REST) * distance) / REACH;
    }
  };

  const step = (now: number) => {
    const elapsed = Math.min(0.064, (now - (last || now)) / 1000);
    last = now;
    let moving = false;
    // Semi-implicit Euler in 2ms slices keeps the stiff spring stable at any frame rate.
    const slices = Math.max(1, Math.ceil(elapsed / 0.002));
    const dt = elapsed / slices;
    for (const item of items) {
      for (let i = 0; i < slices; i++) {
        const force = -STIFFNESS * (item.width - item.target) - DAMPING * item.velocity;
        item.velocity += (force / MASS) * dt;
        item.width += item.velocity * dt;
      }
      if (Math.abs(item.width - item.target) < 0.01 && Math.abs(item.velocity) < 0.01) {
        item.width = item.target;
        item.velocity = 0;
      } else {
        moving = true;
      }
      item.el.style.width = `${item.width.toFixed(2)}px`;
    }
    frame = moving ? requestAnimationFrame(step) : 0;
    if (!moving) last = 0;
  };

  const kick = () => {
    if (!frame) frame = requestAnimationFrame(step);
  };

  dock.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || !canHover.matches || reduced.matches) return;
    pointerX = event.clientX;
    retarget();
    kick();
  });
  dock.addEventListener("pointerleave", () => {
    if (pointerX === null) return;
    pointerX = null;
    retarget();
    kick();
  });
}

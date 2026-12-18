/**
 * Light/dark switch in the dock. The swap is instant, like the reference. The initial theme is set
 * inline in <head>, so there is never a flash.
 */
const root = document.documentElement;

function label(button: HTMLButtonElement) {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  button.setAttribute("aria-label", `Switch to ${next} theme`);
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) {
  label(button);
  button.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    root.style.colorScheme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Private mode: the choice lasts for this page only.
    }
    label(button);
  });
}

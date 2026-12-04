import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { installInputModality } from "./lib/input-modality";

installInputModality();

async function mount() {
  if (import.meta.env.VITE_DEMO_MODE === "true") {
    const { installDemoFetch } = await import("./demo/installDemoFetch");
    installDemoFetch();
  }

  const rootEl = document.getElementById("root");
  if (!rootEl) {
    throw new Error("Root element #root not found");
  }

  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void mount();

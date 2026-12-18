import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";
import "./styles.css";

import { earlyBag } from "./lib/early-bag";

const router = getRouter();
async function mount() {
  const product = document.querySelector('meta[name="tuxar-product"]') && document.querySelector('[data-prerendered-home]');
  const home = /^\/(en|it|fr|de|es)\/?$/.test(location.pathname) && document.querySelector('[data-prerendered-home]');
  if (product || home) {
    // Keep the working HTML in place until the route and any click in flight are ready.
    await router.load().catch(() => {});
  }
  if (product) {
    // A shopper must never see enabled controls after their listeners detach.
    product.querySelectorAll<HTMLButtonElement>("button").forEach(button => { button.disabled = true; });
    earlyBag.closed = true;
    earlyBag.detach?.();
    earlyBag.detach = undefined;
    if (earlyBag.pending) await earlyBag.pending;
    earlyBag.pending = undefined;
  }

  // Build-time homepage tags/content belong to the initial response. Once the
  // client starts, React and HeadContent own the live page and its route changes.
  document.querySelectorAll('[data-tuxar-static-head]').forEach(tag => tag.remove());
  document.getElementById("root")?.removeAttribute("data-prerendered-home");

  const render = () => createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  if (product || home) flushSync(render);
  else render();
}
void mount();

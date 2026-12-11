import "./lib/password-recovery-bootstrap";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { registerServiceWorker } from "./lib/register-sw";
import { isNativeApp } from "./lib/platform";

registerServiceWorker();

// The "ResizeObserver loop completed with undelivered notifications" error is a
// known-benign browser notification (fired when an observer callback triggers a
// layout change in the same frame). It is harmless but gets picked up as an
// uncaught error and blanks the app, so swallow it before it reaches React.
const isResizeObserverLoopError = (message: unknown) =>
  typeof message === "string" &&
  (message.includes("ResizeObserver loop completed with undelivered notifications") ||
    message.includes("ResizeObserver loop limit exceeded"));

window.addEventListener("error", (event) => {
  if (isResizeObserverLoopError(event.message)) {
    event.stopImmediatePropagation();
    event.preventDefault();
  }
});
window.addEventListener("unhandledrejection", (event) => {
  if (isResizeObserverLoopError(event.reason?.message ?? event.reason)) {
    event.preventDefault();
  }
});

// Bundled native app: never show the marketing homepage — open the app welcome screen.
if (isNativeApp() && (window.location.pathname === "/" || window.location.pathname === "/index.html")) {
  window.history.replaceState(null, "", "/app");
}

const rootEl = document.getElementById("root")!;

// The homepage can already be on screen from its first-load HTML. Hold the page's height while
// the app replaces that copy, so a visitor reading further down is not thrown back to the top.
if (document.documentElement.classList.contains("first-paint")) {
  rootEl.style.minHeight = `${rootEl.offsetHeight}px`;
  window.setTimeout(() => { rootEl.style.minHeight = ""; }, 1500);
}

createRoot(rootEl).render(<App />);

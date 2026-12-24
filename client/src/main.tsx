import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// After a new release, an open tab may ask for a page file that no longer
// exists. Reload once to get the new version.
window.addEventListener("vite:preloadError", () => {
  const lastReload = Number(sessionStorage.getItem("reloaded-at") || 0);
  if (Date.now() - lastReload > 60_000) {
    sessionStorage.setItem("reloaded-at", String(Date.now()));
    window.location.reload();
  }
});

createRoot(document.getElementById("root")!).render(<App />);

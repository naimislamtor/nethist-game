// "Install the app" in settings: uses the phone's own install prompt when the browser offers it,
// otherwise says how to add it by hand.
import { useEffect, useState } from "react";
import { t } from "./i18n";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let saved: Prompt | null = null;
const subs = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); saved = e as Prompt; subs.forEach((f) => f()); });
  window.addEventListener("appinstalled", () => { saved = null; subs.forEach((f) => f()); });
}
const installed = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export function InstallRow() {
  const [, force] = useState(0);
  const [help, setHelp] = useState(false);
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  if (installed()) return <div className="menu-row"><span>📲</span><b>{t("App installed")}</b><span className="small muted">✓</span></div>;
  const go = async () => {
    if (!saved) return setHelp((h) => !h);
    await saved.prompt();
    await saved.userChoice.catch(() => null);
    saved = null;
    force((n) => n + 1);
  };
  return (
    <div className="install-wrap">
      <button className="menu-row install-row" onClick={() => void go()}>
        <span>📲</span><b>{t("Install the app (download)")}</b><span className="small muted">›</span>
      </button>
      {help && (
        <div className="small muted install-help">
          {/iPhone|iPad/.test(navigator.userAgent)
            ? t("In Safari: tap the Share button ⬆, then “Add to Home Screen”.")
            : t("In Chrome: tap ⋮ at the top right, then “Add to Home screen” → “Install”.")}
        </div>
      )}
    </div>
  );
}

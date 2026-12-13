// If any screen crashes, show a friendly message instead of a blank page.
import { Component, type ReactNode } from "react";
import { t } from "./i18n";

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error("screen crashed", error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="screen splash">
        <h1>{t("😕 Something went wrong")}</h1>
        <p className="muted">{t("Restarting should fix it.")}</p>
        <button className="btn primary big" onClick={() => location.reload()}>{t("Restart")}</button>
        <p className="muted small">{this.state.error.message}</p>
      </main>
    );
  }
}

// If any screen crashes, show a friendly message instead of a blank page.
import { Component, type ReactNode } from "react";

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error("screen crashed", error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="screen splash">
        <h1>😕 কিছু একটা ভুল হয়েছে</h1>
        <p className="muted">আবার চালু করলে ঠিক হয়ে যাবে।</p>
        <button className="btn primary big" onClick={() => location.reload()}>আবার চালু করুন</button>
        <p className="muted small">{this.state.error.message}</p>
      </main>
    );
  }
}

import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

/**
 * Keeps one broken row from taking the whole shell down. The rail and sidebar
 * stay mounted, so the user can navigate away and the next route starts clean.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("TickDone render error", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h1>This view could not be drawn</h1>
        <p className="muted">{error.message || "Unknown render error"}</p>
        <div className="seg">
          <button type="button" className="primary" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <button type="button" className="text-btn" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
        {error.stack && <pre>{error.stack.slice(0, 1200)}</pre>}
      </div>
    );
  }
}

import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { applyThemeToDocument, readStoredThemePreference } from './engine/theme';

applyThemeToDocument(readStoredThemePreference());

interface ErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Suppe Inc. runtime error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[var(--bg-canvas)] p-6 text-center text-[var(--text-primary)]">
          <h1 className="font-display text-lg font-bold text-[var(--accent-brass)]">
            Suppe Inc. konnte nicht geladen werden
          </h1>
          <p className="mt-2 max-w-md font-prose text-sm text-[var(--text-secondary)]">
            {this.state.error.message || 'Unbekannter Laufzeitfehler.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 bg-[var(--accent-brass)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-brass-hover)]"
          >
            Seite neu laden
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <RootErrorBoundary>
        <App />
      </RootErrorBoundary>
    </StrictMode>
  );
}

import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { STORAGE_KEY } from './exam';

interface State { error: Error | null }

/** Catches render errors anywhere in the app and offers a safe way back to the dashboard. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State { return { error }; }

  componentDidCatch(error: Error, info: ErrorInfo) { console.error('CertiPrep VUE error', error, info.componentStack); }

  private returnToDashboard = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const saved = raw ? JSON.parse(raw) : null;
      if (saved && typeof saved === 'object') localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, screen: 'dashboard' }));
    } catch { /* Navigation still resets below. */ }
    location.assign('/');
  };

  render() {
    if (!this.state.error) return this.props.children;
    return <main className="report-content" role="alert">
      <h1>Something went wrong</h1>
      <p>The practice simulator hit an unexpected error. Your saved progress has been kept where possible.</p>
      <button className="primary" autoFocus onClick={this.returnToDashboard}>Return to dashboard</button>
    </main>;
  }
}

import { Component } from 'react';
import type { ContextType, ErrorInfo, ReactNode } from 'react';
import { PRACTICE_VIEW_KEY, PracticeStorageContext } from './account-storage';

interface State { error: Error | null }

/** Catches render errors anywhere in the app and offers a safe way back to the dashboard. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  static contextType = PracticeStorageContext;
  declare context: ContextType<typeof PracticeStorageContext>;
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State { return { error }; }

  componentDidCatch(error: Error, info: ErrorInfo) { console.error('CertiPrep VUE error', error, info.componentStack); }

  private returnToDashboard = () => {
    try {
      this.context.session.setItem(PRACTICE_VIEW_KEY, 'dashboard');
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

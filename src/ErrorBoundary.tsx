import { Component } from 'react';
import type { ContextType, ErrorInfo, ReactNode } from 'react';
import { PRACTICE_VIEW_KEY, PracticeStorageContext } from './account-storage';
import { useI18n } from './i18n';

function ErrorFallback({ onReturn }: { onReturn: () => void }) {
  const { t } = useI18n();
  return <main className="report-content" role="alert">
    <h1>{t('error.boundaryTitle')}</h1>
    <p>{t('error.boundaryMsg')}</p>
    <button className="primary" autoFocus onClick={onReturn}>{t('common.returnToDashboard')}</button>
  </main>;
}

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
    return <ErrorFallback onReturn={this.returnToDashboard} />;
  }
}

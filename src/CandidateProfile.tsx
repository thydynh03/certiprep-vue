import { useEffect, useState } from 'react';
import type { AccountUser } from './account-client';
import { getExamHistory, type SavedHistory } from './attempt-client';
import { weakestDomains } from './history';
import { useI18n } from './i18n';
import { useTheme, type ThemeChoice } from './theme';
import type { Delivery, ExamMode } from './exam';
import ProfileAccount from './ProfileAccount';
import PracticeSettingsPanel from './PracticeSettings';

export default function CandidateProfile({ user, delivery, mode, onDelivery, onMode }: { user: AccountUser; delivery: Delivery; mode: ExamMode; onDelivery: (value: Delivery) => void; onMode: (value: ExamMode) => void }) {
  const { choice, selectTheme } = useTheme();
  const { locale, setLocale, t } = useI18n();
  const [entries, setEntries] = useState<SavedHistory[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const vi = locale === 'vi';
  useEffect(() => {
    function focusSection() {
      const id = location.hash.slice(1);
      if (id !== 'practice-progress' && id !== 'practice-preferences') return;
      const heading = document.getElementById(id);
      heading?.scrollIntoView({ block: 'start' });
      heading?.focus({ preventScroll: true });
    }
    focusSection();
    window.addEventListener('hashchange', focusSection);
    return () => window.removeEventListener('hashchange', focusSection);
  }, []);

  useEffect(() => {
    let mounted = true;
    setFailed(false);
    getExamHistory(true).then(({ entries }) => {
      if (mounted) setEntries(entries.filter(entry => entry.source === 'server').sort((a, b) => b.date - a.date));
    }).catch(() => { if (mounted) setFailed(true); });
    return () => { mounted = false; };
  }, [user.id, retry]);
  const number = new Intl.NumberFormat(locale);
  const results = entries?.filter(entry => entry.status === 'submitted') ?? [];
  const recent = entries?.slice(0, 5) ?? [];
  const stats = [
    [vi ? 'Bài thi đã nộp' : 'Submitted exams', number.format(results.length)],
    [vi ? 'Tỷ lệ đạt' : 'Pass rate', results.length ? new Intl.NumberFormat(locale, { style: 'percent' }).format(results.filter(entry => entry.passed).length / results.length) : '—'],
    [vi ? 'Điểm cao nhất' : 'Highest score', results.length ? number.format(Math.max(...results.map(entry => entry.score))) : '—'],
    [vi ? 'Phút luyện tập' : 'Practice minutes', number.format(Math.round((entries ?? []).reduce((sum, entry) => sum + entry.timeUsedMs, 0) / 60_000))],
  ];
  return <main className="candidate-profile">
    <div className="back-home-bar"><a className="secondary back-home-link" href="/"><span aria-hidden="true">← </span>{t('common.returnToDashboard')}</a></div>
    <h1>{t('dash.profileTitle')}</h1>
    <section className="profile-identity">
      <span className="profile-monogram" aria-hidden="true">{user.displayName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toLocaleUpperCase()}</span>
      <div><h2>{user.displayName}</h2><p>{user.email}</p><p>{user.role === 'admin' ? t('auth.adminDashboard') : t('dash.candidate')} <span className="profile-account-status">{vi ? 'Hoạt động' : 'Active'}</span></p></div>
    </section>
    <section className="profile-section">
      <div className="profile-section-heading"><h2 id="practice-progress" tabIndex={-1}>{t('dash.practiceProgress')}</h2><a className="text-link" href="/history">{t('dash.history')}</a></div>
      {failed ? <div role="alert"><p>{vi ? 'Không tải được lịch sử luyện thi.' : 'Could not load your practice history.'}</p><button type="button" className="text-link" onClick={() => setRetry(n => n + 1)}>{t('common.retry')}</button></div>
        : !entries ? <p role="status">{t('history.loading')}</p> : <>
        <dl className="profile-stats">{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {recent.length ? <div className="profile-progress">
          <section><h3>{vi ? 'Lượt thi gần đây' : 'Recent attempts'}</h3><ul>{recent.map(entry => <li key={entry.id}><span><a className="text-link" href={`/report/${encodeURIComponent(entry.id)}`}>{entry.examCode}</a> · {new Date(entry.date).toLocaleDateString(locale)}</span><strong>{entry.percent}%</strong></li>)}</ul></section>
          <section><h3>{t('history.weakTitle')}</h3>{weakestDomains(entries).length ? <ul>{weakestDomains(entries).map(domain => <li key={domain.domain}><span>{domain.domain}</span><strong>{domain.accuracy}%</strong></li>)}</ul> : <p>{t('report.noDomains')}</p>}</section>
        </div> : <p>{t('history.empty')}</p>}
      </>}
    </section>
    <ProfileAccount />
    <section className="profile-section">
      <h2 id="practice-preferences" tabIndex={-1}>{vi ? 'Tuỳ chọn' : 'Preferences'}</h2>
      <label className="exam-picker">{vi ? 'Ngôn ngữ' : 'Language'}<select value={locale} onChange={event => setLocale(event.target.value === 'vi' ? 'vi' : 'en')}><option value="en">English</option><option value="vi">Tiếng Việt</option></select></label>
      <label className="exam-picker">{vi ? 'Giao diện' : 'Theme'}<select value={choice} onChange={event => selectTheme(event.target.value as ThemeChoice)}><option value="system">{vi ? 'Theo hệ thống' : 'System'}</option><option value="light">{vi ? 'Sáng' : 'Light'}</option><option value="dark">{vi ? 'Tối' : 'Dark'}</option></select></label>
      <label className="exam-picker">{t('dash.delivery')}<select value={delivery} onChange={event => onDelivery(event.target.value as Delivery)}><option value="onvue">{t('dash.deliveryOnvue')}</option><option value="center">{t('dash.deliveryCenter')}</option></select></label>
      <label className="exam-picker">{t('dash.mode')}<select value={mode} onChange={event => onMode(event.target.value as ExamMode)}><option value="exam">{t('dash.modeExam')}</option><option value="practice">{t('dash.modePractice')}</option></select></label>
      <PracticeSettingsPanel />
    </section>
  </main>;
}

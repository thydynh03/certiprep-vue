import { useEffect, useState, type FormEvent } from 'react';
import { accountRequest } from './account-client';
import { requestExamQuota } from './attempt-client';
import { useI18n } from './i18n';

type Profile = {
  displayName: string;
  createdAt: number;
  session: { createdAt: number; expiresAt: number; activeCount: number };
};
type Quota = { used: number; allowed: number; remaining: number; windowHours: number };
type ProfileData = { profile: Profile; quota: Quota | null };

export default function ProfileAccount() {
  const { locale } = useI18n();
  const vi = locale === 'vi';
  const [data, setData] = useState<ProfileData>();
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    accountRequest<ProfileData>('/api/profile', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) { setData(result); setName(result.profile.displayName); }
    }).catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [revision]);

  async function act(work: () => Promise<void>, success: string) {
    if (pending) return;
    setPending(true);
    setFeedback(undefined);
    try {
      await work();
      setFeedback({ text: success, error: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : (vi ? 'Vui lòng thử lại.' : 'Please try again.'), error: true });
    } finally { setPending(false); }
  }

  function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const newPassword = values.get('newPassword');
    if (newPassword !== values.get('confirmPassword')) {
      setFeedback({ text: vi ? 'Mật khẩu xác nhận không khớp.' : 'The passwords do not match.', error: true });
      return;
    }
    void act(async () => {
      const { profile } = await accountRequest<{ profile: Profile }>('/api/profile/password', {
        body: { currentPassword: values.get('currentPassword'), newPassword },
      });
      setData(current => current && { ...current, profile });
      form.reset();
      if ('BroadcastChannel' in window) {
        const channel = new BroadcastChannel('certiprep-account');
        channel.postMessage('profile-session-changed');
        channel.close();
      }
    }, vi ? 'Đã đổi mật khẩu và đăng xuất các phiên khác.' : 'Password changed. Other sessions were signed out.');
  }

  if (loadError) return <section className="profile-section">
    <p role="alert">{vi ? 'Không tải được thông tin tài khoản.' : 'Could not load account details.'}</p>
    <button className="secondary" onClick={() => { setLoadError(false); setRevision(value => value + 1); }}>{vi ? 'Thử lại' : 'Try again'}</button>
  </section>;
  if (!data) return <p role="status">{vi ? 'Đang tải tài khoản…' : 'Loading account details…'}</p>;

  const { profile, quota } = data;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return <section className="profile-section profile-account">
    <h2>{vi ? 'Tài khoản và bảo mật' : 'Account and security'}</h2>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'fail' : 'pass'}>{feedback.text}</p>}
    <div className="profile-account-grid">
      <section>
        <h3>{vi ? 'Thông tin cá nhân' : 'Personal information'}</h3>
        <form onSubmit={event => {
          event.preventDefault();
          void act(async () => {
            const { profile } = await accountRequest<{ profile: Profile }>('/api/profile/name', { body: { displayName: name } });
            setData(current => current && { ...current, profile });
            setName(profile.displayName);
            window.dispatchEvent(new Event('certiprep-profile-updated'));
          }, vi ? 'Đã lưu tên hiển thị.' : 'Display name saved.');
        }}>
          <label>{vi ? 'Tên hiển thị' : 'Display name'}<input value={name} onChange={event => setName(event.target.value)} autoComplete="name" required /></label>
          <button type="submit" className="secondary" disabled={pending || !name.trim() || name.trim() === profile.displayName}>{vi ? 'Lưu tên' : 'Save name'}</button>
        </form>
        <dl className="profile-account-facts">
          <div><dt>{vi ? 'Thành viên từ' : 'Member since'}</dt><dd>{date.format(profile.createdAt)}</dd></div>
          <div><dt>{vi ? 'Phiên hiện tại bắt đầu' : 'Current session started'}</dt><dd>{dateTime.format(profile.session.createdAt)}</dd></div>
          <div><dt>{vi ? 'Phiên hiện tại hết hạn' : 'Current session expires'}</dt><dd>{dateTime.format(profile.session.expiresAt)}</dd></div>
          <div><dt>{vi ? 'Số phiên đang hoạt động' : 'Active sessions'}</dt><dd>{profile.session.activeCount}</dd></div>
        </dl>
      </section>
      <section>
        <h3>{vi ? 'Đổi mật khẩu' : 'Change password'}</h3>
        <form onSubmit={changePassword}>
          <label>{vi ? 'Mật khẩu hiện tại' : 'Current password'}<input name="currentPassword" type="password" autoComplete="current-password" required /></label>
          <label>{vi ? 'Mật khẩu mới' : 'New password'}<input name="newPassword" type="password" autoComplete="new-password" minLength={12} required /></label>
          <label>{vi ? 'Xác nhận mật khẩu mới' : 'Confirm new password'}<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} required /></label>
          <p>{vi ? 'Tối thiểu 12 ký tự. Đổi mật khẩu sẽ đăng xuất các phiên khác.' : 'Use at least 12 characters. Changing your password signs out other sessions.'}</p>
          <button type="submit" className="primary" disabled={pending}>{vi ? 'Đổi mật khẩu' : 'Change password'}</button>
        </form>
      </section>
    </div>
    <section className="profile-quota">
      <h3>{vi ? 'Hạn mức thi' : 'Exam allowance'}</h3>
      {quota ? <>
        <p>{vi ? `Còn ${quota.remaining}/${quota.allowed} lượt trong cửa sổ ${quota.windowHours} giờ.` : `${quota.remaining} of ${quota.allowed} attempts remaining in the rolling ${quota.windowHours}-hour window.`}</p>
        {quota.remaining === 0 && <button className="secondary" disabled={pending || requested} onClick={() => {
          void act(async () => {
            await requestExamQuota('Requested from candidate profile');
            setRequested(true);
          }, vi ? 'Đã gửi yêu cầu thêm lượt thi.' : 'Request for more attempts sent.');
        }}>{requested ? (vi ? 'Đã gửi yêu cầu' : 'Request sent') : (vi ? 'Yêu cầu thêm lượt thi' : 'Request more attempts')}</button>}
      </> : <p>{vi ? 'Không áp dụng hạn mức cho phiên làm việc này.' : 'No attempt limit applies to this workspace session.'}</p>}
    </section>
  </section>;
}

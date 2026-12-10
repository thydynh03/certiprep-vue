import { randomUUID } from 'node:crypto';
import { expect, test as base } from '@playwright/test';
import type { APIRequestContext, BrowserContext, Locator, Page } from '@playwright/test';
import type { ExamSnapshot } from '../src/attempt-client';

type Candidate = { id: string; email: string; storageKey: (key: string) => string };
export const candidatePassword = 'browser-fixture-passphrase';

export async function skipStudyNotice(context: BrowserContext) {
  await context.addInitScript(() => {
    try { localStorage.setItem('certiprep.notice.swipelate.v1', 'seen'); } catch { /* Ignore opaque origins. */ }
  });
}

export async function registerCandidate(context: BrowserContext, origin: string, { showStudyNotice = false } = {}): Promise<Candidate> {
  if (!showStudyNotice) await skipStudyNotice(context);
  await context.route(url => (url.protocol === 'http:' || url.protocol === 'https:')
    && !['127.0.0.1', 'localhost'].includes(url.hostname), route => route.abort());
  const email = `${randomUUID()}@candidate.example.test`;
  const response = await context.request.post(`${origin}/api/auth/register`, {
    headers: { Origin: origin },
    data: { email, password: candidatePassword, displayName: 'Practice Candidate' },
  });
  expect(response.status(), `Fixture registration at ${origin}`).toBe(201);
  const { user: { id } } = await response.json() as { user: { id: string } };
  return { id, email, storageKey: key => `certiprep.account.${encodeURIComponent(id)}:${key}` };
}

export const test = base.extend<{ candidate: Candidate }>({
  candidate: [async ({ context, baseURL }, use) => {
    if (!baseURL) throw new Error('Browser fixtures require a base URL.');
    await use(await registerCandidate(context, new URL(baseURL).origin));
  }, { auto: true }],
});

export { expect };

export async function readActiveAttempt(request: APIRequestContext, origin: string) {
  const response = await request.get(`${origin}/api/attempts/active`);
  await expect(response).toBeOK();
  return (await response.json() as { attempt: ExamSnapshot | null }).attempt;
}

export async function openPracticeAgreement(page: Page) {
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.getByRole('button', { name: 'Skip check-in (practice)', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Non-Disclosure Agreement' })).toBeVisible();
}

export async function expectExamQuestion(page: Page, number: number) {
  const question = page.getByRole('heading', { name: `Question ${number}`, exact: true });
  const resume = page.getByRole('button', { name: 'Resume Exam', exact: true });
  await expect(question.or(resume)).toBeVisible();
  if (await resume.isVisible()) await resume.click();
  await expect(question).toBeVisible();
}

export async function chooseAnswer(choice: Locator, checked = true) {
  if (await choice.isChecked() !== checked) await choice.click();
  if (checked) await expect(choice).toBeChecked();
  else await expect(choice).not.toBeChecked();
}

export async function isolateProctorSignals(page: Page) {
  await page.addInitScript(() => {
    window.__proctorFakeDetector = true;
    Element.prototype.requestFullscreen = async () => {};
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.hasFocus = () => true;
    AnalyserNode.prototype.getFloatTimeDomainData = samples => samples.fill(0);
  });
}

export async function installMediaFixture(page: Page, { denyFirst = false, delayMs = 0 } = {}) {
  await page.addInitScript(({ denyFirst, delayMs }) => {
    const captured: MediaStreamTrack[] = [];
    Object.assign(window, { capturedTracks: captured });
    const nativeGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (denyFirst) {
        denyFirst = false;
        throw new DOMException('Microphone permission denied.', 'NotAllowedError');
      }
      const stream = constraints?.audio ? await nativeGetUserMedia({ audio: constraints.audio }) : new MediaStream();
      if (constraints?.video) {
        // Use a real video track without depending on host camera or Edge fake-device availability.
        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const context = canvas.getContext('2d')!;
        context.fillStyle = '#177d91';
        context.fillRect(0, 0, canvas.width, canvas.height);
        const track = canvas.captureStream(10).getVideoTracks()[0];
        stream.addTrack(track);
        let frame = 0;
        const timer = setInterval(() => {
          if (track.readyState === 'ended') { clearInterval(timer); return; }
          context.fillStyle = frame++ % 2 === 0 ? '#234e70' : '#177d91';
          context.fillRect(0, 0, canvas.width, canvas.height);
        }, 100);
      }
      captured.push(...stream.getTracks());
      if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));
      return stream;
    };
  }, { denyFirst, delayMs });
}

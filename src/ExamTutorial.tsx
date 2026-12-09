import { useState } from 'react';
import { useI18n } from './i18n';

export default function ExamTutorial({ onReturn }: { onReturn: () => void }) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState('');
  const [flagged, setFlagged] = useState(false);

  return <main className="report-content exam-tutorial">
    <h1>{t('tutorial.title')}</h1>
    <p>{t('tutorial.lead')}</p>
    <section className="report-section" aria-labelledby="tutorial-step-title">
      <h2 id="tutorial-step-title">{[t('tutorial.step1Title'), t('tutorial.step2Title'), t('tutorial.step3Title')][step]}</h2>
      {step === 0 && <><p>{t('tutorial.step1Body')}</p><fieldset><legend>{t('tutorial.step1Legend')}</legend>{(['Previous', 'Flag for Review'] as const).map(option => <label className="answer-option" key={option}><input type="radio" name="tutorial-answer" value={option} checked={answer === option} onChange={() => setAnswer(option)} />{option === 'Previous' ? t('tutorial.optPrevious') : t('tutorial.optFlag')}</label>)}</fieldset></>}
      {step === 1 && <><p>{t('tutorial.step2Body')}</p><button className="secondary" aria-pressed={flagged} onClick={() => setFlagged(value => !value)}>{t('exam.flagForReview')}</button></>}
      {step === 2 && <><p>{t('tutorial.step3Body')}</p><p role="status">{t('tutorial.sampleStatus', { status: answer ? t('tutorial.answered') : t('tutorial.incomplete'), flagged: flagged ? t('tutorial.flaggedSuffix') : '' })}</p><p>{t('tutorial.step3EndHint')}</p></>}
    </section>
    <div className="tutorial-actions flex flex-wrap gap-2">
      <button className="secondary" onClick={onReturn}>{t('tutorial.backToAgreement')}</button>
      {step > 0 && <button className="secondary" onClick={() => setStep(step - 1)}>{t('tutorial.prevStep')}</button>}
      {step < 2 && <button className="primary" onClick={() => setStep(step + 1)}>{t('tutorial.nextStep')}</button>}
    </div>
  </main>;
}

import { useState } from 'react';

export default function ExamTutorial({ onReturn }: { onReturn: () => void }) {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState('');
  const [flagged, setFlagged] = useState(false);

  return <main className="report-content exam-tutorial">
    <h1>Exam tutorial</h1>
    <p>The exam clock starts when you accept the agreement and begin.</p>
    <section className="report-section" aria-labelledby="tutorial-step-title">
      <h2 id="tutorial-step-title">{['Navigate and answer', 'Flag an item', 'Review before submitting'][step]}</h2>
      {step === 0 && <><p>Use Previous and Next to move. Try a single-choice question here.</p><fieldset><legend>Which control returns to the previous item?</legend>{['Previous', 'Flag for Review'].map(option => <label className="answer-option" key={option}><input type="radio" name="tutorial-answer" value={option} checked={answer === option} onChange={() => setAnswer(option)} />{option}</label>)}</fieldset></>}
      {step === 1 && <><p>Mark an item so you can find it again before submitting.</p><button className="secondary" aria-pressed={flagged} onClick={() => setFlagged(value => !value)}>Flag for Review</button></>}
      {step === 2 && <><p>Review can show all, incomplete, or flagged questions. Leaving a case study closes that section.</p><p role="status">Sample item: {answer ? 'Answered' : 'Incomplete'}{flagged ? ', flagged' : ''}.</p><p>End Exam asks for confirmation twice. At the deadline, CertiPrep submits your saved answers.</p></>}
    </section>
    <div className="tutorial-actions flex flex-wrap gap-2">
      <button className="secondary" onClick={onReturn}>Back to agreement</button>
      {step > 0 && <button className="secondary" onClick={() => setStep(step - 1)}>Previous step</button>}
      {step < 2 && <button className="primary" onClick={() => setStep(step + 1)}>Next step</button>}
    </div>
  </main>;
}

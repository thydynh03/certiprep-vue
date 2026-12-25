import { useState } from 'react';
import type { BankRelease } from './data/exams/release-notes';
import { useI18n } from './i18n';

/** Exam banks added in one release, shortened to a preview until the reader expands it. */
export default function ReleaseBankList({ release, preview, listClass, toggleClass }: {
  release: BankRelease; preview: number; listClass?: string; toggleClass: string;
}) {
  const { t } = useI18n();
  const [showAll, setShowAll] = useState(false);
  const hidden = release.entries.length - preview;
  return <>
    <ul className={listClass}>
      {(showAll ? release.entries : release.entries.slice(0, preview)).map(item => (
        <li key={item.id}>
          <a className="text-link" href={`/courses/${item.code}`}><strong>{item.code}</strong></a> {item.title}
          <span>{t('updates.questionsCount', { count: item.totalQuestions })}</span>
        </li>
      ))}
    </ul>
    {hidden > 0 && (
      <button type="button" className={`text-link ${toggleClass}`} aria-expanded={showAll} onClick={() => setShowAll(prev => !prev)}>
        {showAll ? t('updates.showLess') : t('updates.showMore', { count: hidden })}
      </button>
    )}
  </>;
}

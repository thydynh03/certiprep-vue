import { examConfigs, examPlan } from './data/exams';

const providers: Record<string, string> = {
  'saa-c03': 'AWS', 'aif-c01': 'AWS', 'clf-c02': 'AWS',
  'az-900': 'Microsoft Azure', 'ai-900': 'Microsoft Azure', 'ai-102': 'Microsoft Azure',
  'gcp-cdl': 'Google Cloud', demo: 'Exam tutorial',
};

export default function CourseCatalog({ banks, selected, active, onSelect }: {
  banks: Record<string, number>; selected: string; active: boolean; onSelect: (id: string) => void;
}) {
  const courses = examConfigs.filter(course => banks[course.id] > 0);
  return <section aria-labelledby="course-catalog-title" className="course-catalog">
    <h1 id="course-catalog-title">Practice courses</h1>
    {active && <p>Finish the current attempt to switch courses.</p>}
    <ul className="course-grid">
      {courses.map(course => {
        const plan = examPlan(course, banks[course.id]);
        return <li className={course.id === selected ? 'course-selected' : undefined} key={course.id}>
          <button type="button" onClick={() => onSelect(course.id)} disabled={active && selected !== course.id}>
            <span className="course-provider">{providers[course.id]} <span>{course.code}</span></span>
            <strong>{course.title}</strong>
            <span className="course-details">{plan.count} questions · {plan.minutes} min</span>
            <span className="course-link">{active && course.id === selected ? 'View current attempt' : 'View practice details'} <span aria-hidden="true">→</span></span>
          </button>
        </li>;
      })}
    </ul>
  </section>;
}

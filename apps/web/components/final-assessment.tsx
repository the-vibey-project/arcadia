'use client';
// A book's final assessment and grade: the generic QuizPanel with the final's own words, its
// locked view (lessons and weekly challenges still needed) and the course grade beneath. A client
// component of its own because functions cannot be props from the prerendered page.
import { CourseGrade } from './course-grade';
import { QuizPanel } from './quiz-panel';

const COPY = {
  signIn: 'Sign in to see your grade and the final assessment.',
  pro: 'Grades, the final assessment and certificates are part of Pro.',
  unavailable: 'The final assessment is not available yet.',
};

export function FinalAssessment({ book }: { book: string }) {
  return (
    <QuizPanel
      endpoint={`/api/assessment/${book}`}
      copy={COPY}
      locked={(view) => (
        <div className="rise rounded-3xl border border-line bg-surface p-8">
          <p className="mb-2 font-display text-2xl">Not open yet</p>
          <p className="text-muted">
            {view.lessonsLeft > 0 &&
              `Finish ${String(view.lessonsLeft)} more lesson${view.lessonsLeft === 1 ? '' : 's'}. `}
            {view.challengesLeft > 0 &&
              `Take ${String(view.challengesLeft)} more weekly challenge${view.challengesLeft === 1 ? '' : 's'} that draw on this course.`}
            {view.opensAt &&
              `It opens on ${new Date(view.opensAt).toLocaleDateString(undefined, { dateStyle: 'long' })}, 14 days after your first weekly challenge.`}
          </p>
        </div>
      )}
      grade={(refresh) => <CourseGrade book={book} refresh={refresh} />}
    />
  );
}

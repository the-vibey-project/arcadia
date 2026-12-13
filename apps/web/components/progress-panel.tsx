'use client';
// The progress panel on /account (spec §8): level, streak, achievements, grades and
// certificates, for a signed-in learner. It reuses /api/habit, /api/achievements and one
// /api/grade/<book> per started course, whose 402 still carries a claimed certificate.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { AchievementView, CourseGradeView, PublicCertificate } from '@arcadia/application';
import { coursesStarted } from '../lib/courses-started';
import { gradeLabel, lessonsDone, levelProgress } from '../lib/progress-view';
import { useAccount } from './account';
import { useProgress } from './progress';

export interface CourseBook {
  readonly slug: string;
  readonly title: string;
  readonly lessonIds: readonly string[];
}

interface HabitView {
  readonly streak: number;
  readonly freezes: number;
  readonly xp: number;
  readonly level: number;
}

type CourseRow =
  | { readonly kind: 'graded'; readonly view: CourseGradeView }
  | { readonly kind: 'pro'; readonly certificate: PublicCertificate | null }
  | { readonly kind: 'error' };

const card = 'rise rounded-3xl border border-line bg-surface p-8';
const eyebrow = 'text-xs font-semibold uppercase tracking-[0.2em] text-accent-3';
const tile = 'rounded-2xl border border-line bg-surface-2 p-4';
const gradient = {
  background: 'linear-gradient(110deg, var(--accent-1), #ff7a9c 45%, var(--accent-3))',
};

function Stat({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={tile}>
      <p className="font-display text-3xl leading-none">{value}</p>
      <p className="mt-2 text-xs uppercase tracking-[0.15em] text-muted">{label}</p>
      {children}
    </div>
  );
}

async function courseRow(slug: string): Promise<CourseRow> {
  const r = await fetch(`/api/grade/${slug}`, { cache: 'no-store' });
  if (r.status === 402) {
    const { certificate } = await r.json<{ certificate?: PublicCertificate | null }>();
    return { kind: 'pro', certificate: certificate ?? null };
  }
  return r.ok ? { kind: 'graded', view: await r.json<CourseGradeView>() } : { kind: 'error' };
}

export function ProgressPanel({ courses }: { courses: readonly CourseBook[] }) {
  const account = useAccount();
  const { done } = useProgress();
  const [habit, setHabit] = useState<HabitView | null>(null);
  const [achievements, setAchievements] = useState<readonly AchievementView[]>([]);
  const [rows, setRows] = useState<Record<string, CourseRow>>({});
  const started = coursesStarted(done, courses).join(',');

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    fetch('/api/habit', { cache: 'no-store' })
      .then(async (r) => (r.ok ? await r.json<HabitView>() : null))
      .then(setHabit, () => undefined);
    fetch('/api/achievements', { cache: 'no-store' })
      .then(async (r) =>
        r.ok ? (await r.json<{ achievements: AchievementView[] }>()).achievements : [],
      )
      .then(setAchievements, () => undefined);
  }, [account.status]);

  useEffect(() => {
    if (account.status !== 'signed-in' || started === '') return;
    for (const slug of started.split(',')) {
      courseRow(slug).then(
        (row) => {
          setRows((all) => ({ ...all, [slug]: row }));
        },
        () => undefined,
      );
    }
  }, [account.status, started]);

  if (account.status !== 'signed-in') return null;
  const ordered = [
    ...achievements.filter((a) => a.earned),
    ...achievements.filter((a) => !a.earned),
  ];
  const shown = courses.filter((c) => started.split(',').includes(c.slug));
  const noPro = Object.values(rows).some((r) => r.kind === 'pro');

  const earned = achievements.filter((a) => a.earned).length;
  const progress = habit && levelProgress(habit.xp);

  return (
    <section aria-labelledby="progress-heading" className={card}>
      <p className={eyebrow}>Your progress</p>
      <h2 id="progress-heading" className="mt-3 font-display text-3xl">
        {progress ? `Level ${String(progress.level)}` : 'Your progress'}
      </h2>
      {habit && progress && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Level" value={String(progress.level)}>
            <div
              role="progressbar"
              aria-label={`Level ${String(progress.level)} progress`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.percent}
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
            >
              <div
                className="h-full rounded-full"
                style={{ ...gradient, width: `${String(progress.percent)}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-faint">
              {progress.toNext} XP to level {progress.level + 1}
            </p>
          </Stat>
          <Stat label="XP" value={habit.xp.toLocaleString('en')} />
          <Stat
            label={habit.streak === 1 ? 'Day streak' : 'Days streak'}
            value={`🔥 ${String(habit.streak)}`}
          />
          <Stat
            label={habit.freezes === 1 ? 'Freeze' : 'Freezes'}
            value={`❄ ${String(habit.freezes)}`}
          />
        </div>
      )}
      {habit && (
        <p className="mt-3 text-sm text-muted">
          <Link href="/help#streaks" className="underline decoration-line underline-offset-4">
            How streaks, freezes and XP work
          </Link>
        </p>
      )}

      {achievements.length > 0 && (
        <>
          <div className="mt-10 flex items-baseline justify-between">
            <h3 className="font-display text-xl">Achievements</h3>
            <p className="text-sm text-muted">
              {earned} of {achievements.length}
            </p>
          </div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {ordered.map((a) => (
              <li
                key={a.id}
                className={`flex items-start gap-3 rounded-2xl border p-4 ${
                  a.earned
                    ? 'border-accent-3/40 bg-accent-3/10'
                    : 'border-line bg-surface-2 opacity-60'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${
                    a.earned ? 'text-on-accent' : 'border border-line text-faint'
                  }`}
                  style={a.earned ? gradient : undefined}
                >
                  {a.earned ? '✓' : '·'}
                </span>
                <span>
                  <span className="block font-medium">{a.title}</span>
                  <span className="block text-sm text-muted">{a.description}</span>
                  <span className="sr-only">{a.earned ? 'Earned.' : 'Not earned yet.'}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {shown.length > 0 && (
        <>
          <h3 className="mt-10 font-display text-xl">Courses</h3>
          {noPro && <p className="mt-2 text-sm text-muted">Grades are part of Pro.</p>}
          <ul className="mt-4 space-y-3">
            {shown.map((c) => {
              const row = rows[c.slug];
              const certificate =
                row?.kind === 'graded'
                  ? row.view.certificate
                  : row?.kind === 'pro'
                    ? row.certificate
                    : null;
              const lessons = lessonsDone(done, c.lessonIds);
              return (
                <li
                  key={c.slug}
                  className={`${tile} flex flex-wrap items-center justify-between gap-3`}
                >
                  <span>
                    <Link href={`/courses/${c.slug}`} className="font-medium hover:text-accent-3">
                      {c.title}
                    </Link>
                    <span className="block text-sm text-muted">
                      {lessons.done} of {lessons.total} lessons
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {row?.kind === 'graded' && (
                      <Link
                        href={`/courses/${c.slug}/assessment`}
                        className="rounded-full border border-line px-3 py-1 text-sm hover:border-accent-3"
                      >
                        {gradeLabel(row.view.grade)}
                      </Link>
                    )}
                    {certificate && (
                      <Link
                        href={`/verify/${certificate.id}`}
                        className="rounded-full px-3 py-1 text-sm font-semibold text-on-accent"
                        style={gradient}
                      >
                        Certificate
                      </Link>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

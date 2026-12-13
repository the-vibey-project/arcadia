import { describe, expect, it } from 'vitest';
import type { CourseworkOutline, OutlineUnit } from '@arcadia/domain';
import {
  CheckCourse,
  assignmentKeyPath,
  isGradedCourse,
  publishedAssignments,
  skippedAssignments,
  type AssignmentKey,
  type Course,
  type CourseUnit,
} from '../src';

const quiz = (id: string, hours: number): AssignmentKey => ({
  id,
  book: 'demo',
  kind: 'quiz',
  reviewed: true,
  title: id,
  hours,
  questions: [{ prompt: 'Q?', choices: ['a', 'b'], answer: 1, quote: 'A quote.' }],
});
const first = quiz('demo/first', 3);
const second = quiz('demo/second', 2);

const course = (over: Partial<Course> = {}): Course => ({
  units: [{ week: 1, title: 'One', lessons: ['demo/c/a'], assignments: ['demo/first'] }],
  assignments: [first, second],
  ...over,
});

/** An outline of the given weeks, week n asking for demo/a<n>. */
const outlineOf = (weeks: number[]): CourseworkOutline => ({
  units: weeks.map((week): OutlineUnit => ({
    week,
    title: `Week ${String(week)}`,
    lessons: [`demo/c/${String(week)}`],
    assignment: { id: `demo/a${String(week)}`, title: `A${String(week)}`, brief: 'Do it.' },
  })),
});
const unitOf = (week: number, assignments: string[]): CourseUnit => ({
  week,
  title: `Week ${String(week)}`,
  lessons: [`demo/c/${String(week)}`],
  assignments,
});
/** A reviewed course with a unit per week, each listing the given assignments. */
const outlined = (units: [number, string[]][]): Course => ({
  units: units.map(([week, ids]) => unitOf(week, ids)),
  assignments: units.flatMap(([, ids]) => ids.map((id) => quiz(id, 1))),
});
/** Five weeks outlined; course.yaml has four of them (week 3's quiz never written or dropped). */
const FIVE = outlineOf([1, 2, 3, 4, 5]);
const fourOfFive = outlined([
  [1, ['demo/a1']],
  [2, ['demo/a2']],
  [4, ['demo/a4']],
  [5, ['demo/a5']],
]);
const allFive = outlined([1, 2, 3, 4, 5].map((w) => [w, [`demo/a${String(w)}`]]));

describe('skippedAssignments', () => {
  it('names an outlined quiz course.yaml does not have, with its week', () => {
    expect(skippedAssignments(fourOfFive, FIVE)).toEqual([{ id: 'demo/a3', week: 3 }]);
  });

  it('names an outlined quiz listed under another week, with both weeks', () => {
    const moved = outlined([
      [1, ['demo/a1', 'demo/a2']],
      [3, ['demo/a3']],
    ]);
    expect(skippedAssignments(moved, outlineOf([1, 2, 3]))).toEqual([
      { id: 'demo/a2', week: 2, listedUnder: 1 },
    ]);
  });

  it('names nothing when every outlined quiz sits in its week, or there is no outline', () => {
    expect(skippedAssignments(allFive, FIVE)).toEqual([]);
    expect(skippedAssignments(fourOfFive, null)).toEqual([]);
  });

  it('names a quiz defined in course.yaml that no unit lists as missing', () => {
    const unlisted = { ...allFive, units: allFive.units.filter((u) => u.week !== 3) };
    expect(skippedAssignments(unlisted, FIVE)).toEqual([{ id: 'demo/a3', week: 3 }]);
  });
});

describe('assignmentKeyPath', () => {
  it('puts each assignment’s private file under assignments/', () => {
    expect(assignmentKeyPath('demo/first')).toBe('assignments/demo/first.json');
  });
});

describe('CheckCourse', () => {
  const lessons = [{ id: 'demo/c/a', minutes: 600 }];

  it('passes a course whose lessons exist and whose hours cover its credits', () => {
    const problems = new CheckCourse().run('demo', course({ credits: 1 }), null, lessons, {
      checks: 600,
      cards: 300,
      exam: 25,
    });
    expect(problems).toEqual([]);
  });

  it('names a unit lesson the book does not have, and a shortfall in hours', () => {
    const problems = new CheckCourse().run(
      'demo',
      course({
        credits: 3,
        units: [{ week: 1, title: 'One', lessons: ['demo/c/missing'], assignments: [] }],
      }),
      null,
      lessons,
      { checks: 0, cards: 0, exam: 24 },
    );
    expect(problems).toEqual([
      'demo: unit 1 lists demo/c/missing, which is not a lesson of this book',
      'demo: 17.0 hours for 3 credits, 118.0 short of 135',
      'demo: declares 3 credits but has 24 reviewed exam items; a final assessment needs at least 25',
    ]);
  });

  it('names a unit with no assignment when another unit of the book has one', () => {
    const units = [
      { week: 1, title: 'One', lessons: ['demo/c/a'], assignments: ['demo/first'] },
      { week: 2, title: 'Two', lessons: [], assignments: [] },
      { week: 3, title: 'Three', lessons: [], assignments: [] },
    ];
    expect(
      new CheckCourse().run('demo', course({ units }), null, lessons, {
        checks: 0,
        cards: 0,
        exam: 0,
      }),
    ).toEqual([
      'demo: unit 2 has no assignment, though another unit has one; draft its quiz or the book is not graded',
      'demo: unit 3 has no assignment, though another unit has one; draft its quiz or the book is not graded',
    ]);
  });

  it('passes a book with no assignments at all: it is simply not graded', () => {
    const units = [
      { week: 1, title: 'One', lessons: ['demo/c/a'], assignments: [] },
      { week: 2, title: 'Two', lessons: [], assignments: [] },
    ];
    expect(
      new CheckCourse().run(
        'demo',
        course({ units, assignments: [] }),
        outlineOf([1, 2]),
        lessons,
        {
          checks: 0,
          cards: 0,
          exam: 0,
        },
      ),
    ).toEqual([]);
  });

  describe('against coursework-outline.yaml', () => {
    const none = { checks: 0, cards: 0, exam: 0 };
    const weekLessons = [1, 2, 3, 4, 5].map((w) => ({ id: `demo/c/${String(w)}`, minutes: 60 }));

    it('names the book and each outlined quiz course.yaml is missing', () => {
      expect(new CheckCourse().run('demo', fourOfFive, FIVE, weekLessons, none)).toEqual([
        'demo: course.yaml has no week 3 quiz demo/a3, which coursework-outline.yaml asks for; draft it (arcadia coursework demo) or the book is not graded',
      ]);
    });

    it('names an outlined quiz listed under another week', () => {
      const moved = outlined([
        [1, ['demo/a1']],
        [2, ['demo/a2', 'demo/a3']],
        [4, ['demo/a4']],
        [5, ['demo/a5']],
      ]);
      expect(new CheckCourse().run('demo', moved, FIVE, weekLessons, none)).toEqual([
        'demo: demo/a3 is outlined for week 3 but course.yaml lists it under week 2; move it to week 3 or the book is not graded',
      ]);
    });

    it('passes a complete course, and one with no quizzes yet (not drafted)', () => {
      expect(new CheckCourse().run('demo', allFive, FIVE, weekLessons, none)).toEqual([]);
      const empty: Course = { units: [], assignments: [] };
      expect(new CheckCourse().run('demo', empty, FIVE, weekLessons, none)).toEqual([]);
    });
  });

  it('checks no hours for a course without credits', () => {
    expect(
      new CheckCourse().run('demo', course(), null, lessons, { checks: 0, cards: 0, exam: 0 }),
    ).toEqual([]);
  });
});

describe('isGradedCourse', () => {
  it('is false for a course with no assignments', () => {
    expect(isGradedCourse(course({ assignments: [] }), null)).toBe(false);
  });

  it('is false when one of two assignments is unreviewed', () => {
    expect(
      isGradedCourse(course({ assignments: [first, { ...second, reviewed: false }] }), null),
    ).toBe(false);
  });

  it('is false when a unit has no assignment, even if every written one is reviewed', () => {
    const units = [
      { week: 1, title: 'One', lessons: ['demo/c/a'], assignments: ['demo/first'] },
      { week: 2, title: 'Two', lessons: ['demo/c/b'], assignments: [] },
    ];
    expect(isGradedCourse(course({ units, assignments: [first] }), null)).toBe(false);
    expect(publishedAssignments(course({ units, assignments: [first] }), null)).toEqual([]);
  });

  it('is false when an outlined week has no quiz, though every unit present is complete', () => {
    expect(isGradedCourse(fourOfFive, FIVE)).toBe(false);
    expect(publishedAssignments(fourOfFive, FIVE)).toEqual([]);
    expect(isGradedCourse(allFive, FIVE)).toBe(true);
    expect(publishedAssignments(allFive, FIVE)).toEqual(allFive.assignments);
  });

  it('is true when every unit sets an assignment and every assignment is reviewed', () => {
    expect(isGradedCourse(course({ assignments: [first, second] }), null)).toBe(true);
  });
});

describe('publishedAssignments', () => {
  it('publishes no assignment of a course that is not graded yet, reviewed or not', () => {
    expect(
      publishedAssignments(course({ assignments: [first, { ...second, reviewed: false }] }), null),
    ).toEqual([]);
  });

  it('publishes every assignment of a graded course', () => {
    expect(publishedAssignments(course({ assignments: [first, second] }), null)).toEqual([
      first,
      second,
    ]);
  });
});

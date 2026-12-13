import { describe, expect, it } from 'vitest';
import { MEETING_MINUTES, StudyGuidePlanner } from '../src/study/study-guide-planner';
import type { GuideSessionSource } from '../src/study/interfaces/study-guide.interface';

const source = (chapters: string, questions = ['Q1?', 'Q2?']): GuideSessionSource => ({
  title: 'A session',
  chapters,
  overview: 'Overview.',
  questions,
  thisWeek: 'Do one thing.',
  goDeeper: 'A paper.',
});
const chapters = Array.from({ length: 36 }, (_, index) => ({ id: `b/c${String(index)}`, index }));

describe('StudyGuidePlanner', () => {
  it('resolves ranges, single numbers and named readings to course chapters', () => {
    const planner = new StudyGuidePlanner({ names: { Epilogue: 34 } });
    const { sessions, unresolved } = planner.plan(
      [source('Chapters 1-3'), source('Chapters 31–33 and epilogue'), source('Chapter 7, 7 & 9')],
      chapters,
      false,
    );
    expect(sessions.map((s) => s.prepare)).toEqual([
      ['b/c1', 'b/c2', 'b/c3'],
      ['b/c31', 'b/c32', 'b/c33', 'b/c34'],
      ['b/c7', 'b/c9'],
    ]);
    expect(sessions.map((s) => s.number)).toEqual([1, 2, 3]);
    expect(unresolved).toEqual([]);
  });

  it('reads chapter numbers spelled out as words', () => {
    const planner = new StudyGuidePlanner({ names: { 'the Conclusion': 8 } });
    const { sessions, unresolved } = planner.plan(
      [
        source('Chapters One and Two'),
        source('Chapter Three'),
        source('Chapter Seven and the Conclusion'),
        source('Chapters Twenty-One and thirty'),
      ],
      chapters,
      false,
    );
    expect(sessions.map((s) => s.prepare)).toEqual([
      ['b/c1', 'b/c2'],
      ['b/c3'],
      ['b/c7', 'b/c8'],
      ['b/c21', 'b/c30'],
    ]);
    expect(unresolved).toEqual([]);
  });

  it('reports what it cannot resolve instead of guessing', () => {
    const { sessions, unresolved } = new StudyGuidePlanner().plan(
      [source('Chapters 40-41 and Appendix B'), source('')],
      chapters,
      false,
    );
    expect(sessions[0]?.prepare).toEqual([]);
    expect(unresolved).toEqual(['session 1: 40', 'session 1: 41', 'session 1: Appendix B']);
  });

  it('carries the guide text only when the text may be published in full', () => {
    const planner = new StudyGuidePlanner();
    const [excerpt] = planner.plan([source('Chapter 1')], chapters, false).sessions;
    const [full] = planner.plan([source('Chapter 1')], chapters, true).sessions;
    expect(excerpt?.text).toBeUndefined();
    expect(excerpt?.questionCount).toBe(2);
    expect(full?.text).toEqual({
      overview: 'Overview.',
      questions: ['Q1?', 'Q2?'],
      thisWeek: 'Do one thing.',
      goDeeper: 'A paper.',
    });
  });

  it('reserves the action step and gives discussion what is left', () => {
    const agenda = new StudyGuidePlanner({ minutes: 60 }).plan([source('')], [], false).sessions[0]
      ?.agenda;
    expect(agenda).toEqual([
      { label: 'Arrive and settle', minutes: 10 },
      { label: 'Recap the reading', minutes: 10 },
      { label: 'Discussion', minutes: 20 },
      { label: "This week's action step", minutes: 15 },
      { label: 'Close', minutes: 5 },
    ]);
    const total = new StudyGuidePlanner()
      .plan([source('')], [], false)
      .sessions[0]?.agenda.reduce((sum, step) => sum + step.minutes, 0);
    expect(total).toBe(MEETING_MINUTES);
  });

  it('refuses a meeting too short to discuss anything', () => {
    expect(() => new StudyGuidePlanner({ minutes: 50 })).toThrow(/at least 55 minutes/);
  });
});

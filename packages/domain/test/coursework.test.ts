import { describe, expect, it } from 'vitest';
import { OutlinePolicy, type OutlineUnit } from '../src';

const policy = new OutlinePolicy();
const facts = {
  book: 'b',
  lessonIds: ['b/1', 'b/2', 'b/3', 'b/4', 'b/5', 'b/6'],
};
const unit = (
  week: number,
  lessons: string[],
  id = `b/a${String(week)}`,
  title = 'A title',
  brief = 'A brief',
): OutlineUnit => ({
  week,
  title: `Unit ${String(week)}`,
  lessons,
  assignment: { id, title, brief },
});
const outline = (units: OutlineUnit[]) => ({ units });
const three = () => [unit(1, ['b/1', 'b/2']), unit(2, ['b/3', 'b/4']), unit(3, ['b/5', 'b/6'])];

describe('OutlinePolicy', () => {
  it('accepts three contiguous units covering every lesson in order', () => {
    expect(policy.problems(outline(three()), facts)).toEqual([]);
  });

  it('refuses 2 units and 6 units', () => {
    expect(
      policy.problems(
        outline([unit(1, ['b/1', 'b/2', 'b/3']), unit(2, ['b/4', 'b/5', 'b/6'])]),
        facts,
      ),
    ).toContain('needs 3 to 5 units');
    const six = facts.lessonIds.map((id, i) => unit(i + 1, [id]));
    expect(policy.problems(outline(six), facts)).toContain('needs 3 to 5 units');
  });

  it('refuses weeks that are not 1..n', () => {
    const units = three();
    units[1] = unit(5, ['b/3', 'b/4']);
    expect(policy.problems(outline(units), facts)).toContain('weeks must run 1 to 3');
  });

  it('refuses a lesson missing, repeated or out of order', () => {
    expect(
      policy.problems(
        outline([unit(1, ['b/1', 'b/2']), unit(2, ['b/3']), unit(3, ['b/5', 'b/6'])]),
        facts,
      ),
    ).toContain('b/4 is in no unit');
    expect(
      policy.problems(
        outline([unit(1, ['b/1', 'b/2']), unit(2, ['b/2', 'b/3', 'b/4']), unit(3, ['b/5', 'b/6'])]),
        facts,
      ),
    ).toContain('b/2 is in more than one unit');
    expect(
      policy.problems(
        outline([unit(1, ['b/2', 'b/1']), unit(2, ['b/3', 'b/4']), unit(3, ['b/5', 'b/6'])]),
        facts,
      ),
    ).toContain('lessons must follow the book in order');
    expect(
      policy.problems(
        outline([unit(1, ['b/1', 'b/2', 'x/9']), unit(2, ['b/3', 'b/4']), unit(3, ['b/5', 'b/6'])]),
        facts,
      ),
    ).toContain('x/9 is not a lesson of b');
  });

  it('refuses an assignment id outside the book or repeated', () => {
    const units = three();
    units[0] = unit(1, ['b/1', 'b/2'], 'x/a');
    expect(policy.problems(outline(units), facts)).toContain('x/a is not an assignment of b');
    const twice = three();
    twice[0] = unit(1, ['b/1', 'b/2'], 'b/a');
    twice[1] = unit(2, ['b/3', 'b/4'], 'b/a');
    expect(policy.problems(outline(twice), facts)).toContain('b/a is used twice');
  });

  it('refuses an empty title or brief', () => {
    const units = three();
    units[0] = unit(1, ['b/1', 'b/2'], 'b/a1', '  ', 'A brief');
    units[1] = unit(2, ['b/3', 'b/4'], 'b/a2', 'T', '');
    const found = policy.problems(outline(units), facts);
    expect(found).toContain('unit 1: the assignment needs a title and a brief');
    expect(found).toContain('unit 2: the assignment needs a title and a brief');
  });

  it('refuses a unit with no title', () => {
    const units = three();
    units[1] = { ...unit(2, ['b/3', 'b/4']), title: ' ' };
    expect(policy.problems(outline(units), facts)).toEqual(['unit 2 needs a title']);
  });
});

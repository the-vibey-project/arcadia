import { describe, expect, it } from 'vitest';
import { SourceOutline } from '../src/content/source-outline';
import type { Section } from '../src/content/interfaces/segmentation.interface';

const s = (depth: number, heading: string, sourceKey?: string): Section => ({
  depth,
  heading,
  body: heading.toLowerCase(),
  ...(sourceKey ? { sourceKey } : {}),
});
const doc = (sections: Section[]) => ({ bookSlug: 'b', sections });
const shape = (sections: readonly Section[]) => sections.map((x) => `${x.depth} ${x.heading}`);

describe('SourceOutline', () => {
  const paper = [
    s(1, 'Paper', '01'),
    s(2, 'Summary', '01'),
    s(2, 'Records', '01'),
    s(3, 'Tables', '01'),
    s(2, 'Discussion', '01'),
    s(1, 'ADR 0001', '02'),
    s(2, 'Context', '02'),
  ];

  it("promotes a chosen file's headings one level, never above a chapter", () => {
    const out = new SourceOutline().apply(doc(paper), { promoteKeys: ['01'] });
    expect(shape(out.sections)).toEqual([
      '1 Paper',
      '1 Summary',
      '1 Records',
      '2 Tables',
      '1 Discussion',
      '1 ADR 0001',
      '2 Context',
    ]);
  });

  it('drops an omitted section with everything beneath it, after promotion', () => {
    const out = new SourceOutline().apply(doc(paper), {
      promoteKeys: ['01'],
      omit: ['Records', 'Paper'],
    });
    expect(shape(out.sections)).toEqual(['1 Summary', '1 Discussion', '1 ADR 0001', '2 Context']);
  });

  it('leaves a document without rules as it was', () => {
    const plain = [s(1, 'One'), s(2, 'Two')];
    expect(new SourceOutline().apply(doc(plain), {}).sections).toEqual(plain);
  });

  it('refuses an omitted heading that matches nothing', () => {
    expect(() => new SourceOutline().apply(doc(paper), { omit: ['Recrods', 'Summary'] })).toThrow(
      'outline: no section is titled "Recrods"',
    );
  });
});

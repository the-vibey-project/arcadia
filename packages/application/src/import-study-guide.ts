// Use case: turn a book's discussion guide into small-group sessions for the site. The
// guide is part of the book, so its words follow the book's text rights: while the text is
// excerpt-only (KDP Select), groups get the structure (reading, agenda, question count) and
// the questions stay in the book; once the text may be published in full, they travel too.
import {
  RightsPolicy,
  StudyGuidePlanner,
  type RightsPolicyInterface,
  type StudyGuidePlannerInterface,
} from '@arcadia/domain';
import type { ClockInterface } from './interfaces/import-ports.interface';
import type {
  GroupGuideWriterInterface,
  ImportStudyGuideInterface,
  ImportStudyGuideRequest,
  ImportStudyGuideResult,
  StudyGuideReaderInterface,
} from './interfaces/study-guide-ports.interface';

export class ImportStudyGuide implements ImportStudyGuideInterface {
  constructor(
    private readonly reader: StudyGuideReaderInterface,
    private readonly writer: GroupGuideWriterInterface,
    private readonly clock: ClockInterface,
    private readonly planner: StudyGuidePlannerInterface = new StudyGuidePlanner(),
    private readonly rights: RightsPolicyInterface = new RightsPolicy(),
  ) {}

  async run(request: ImportStudyGuideRequest): Promise<ImportStudyGuideResult> {
    const today = this.clock.today();
    const sources = await this.reader.read(request.guidePath);
    if (sources.length === 0) {
      throw new Error(`${request.guidePath} has no "Session N: title" headings`);
    }
    const textIncluded = this.rights.decide(request.rights, [], today).text === 'full';
    const plan = this.planner.plan(sources, request.chapters, textIncluded);
    await this.writer.write({
      contract: 'arcadia.group-guide/v1',
      bookSlug: request.bookSlug,
      generatedOn: today,
      textIncluded,
      sessions: plan.sessions,
    });
    return { sessions: plan.sessions.length, textIncluded, unresolved: plan.unresolved };
  }
}

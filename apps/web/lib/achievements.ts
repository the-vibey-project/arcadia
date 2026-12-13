// The achievements' composition root for the Worker: three D1 reads and the catalog's chapters.
import { env } from 'cloudflare:workers';
import { DescribeAchievements, type ChapterIndexInterface } from '@arcadia/application';
import { D1AchievementCounts, D1Activity, D1ProgressStore } from '@arcadia/infrastructure/edge';
import { catalog } from './catalog';

const chapters: ChapterIndexInterface = {
  chapters: () =>
    catalog.books.flatMap((book) =>
      book.chapters.map((chapter) => ({
        book: book.slug,
        lessonIds: chapter.lessons.map((lesson) => lesson.id),
      })),
    ),
};

export const describeAchievements = () =>
  new DescribeAchievements(
    new D1ProgressStore(env.DB),
    new D1Activity(env.DB),
    new D1AchievementCounts(env.DB),
    chapters,
  );

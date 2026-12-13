// A lesson's slide deck as drafted and reviewed: content/sources/<book>/slides.yaml.

export interface DeckSlide {
  readonly title: string;
  /** Three or four points: the slide's ideas, in the lesson's own order. */
  readonly points: readonly string[];
  /** The `##` heading of the lesson section this slide covers; '' for the opening. */
  readonly section: string;
}

export interface LessonDeck {
  readonly lessonId: string;
  /** Only a reviewed deck replaces the slides the build makes on its own. */
  readonly reviewed: boolean;
  readonly slides: readonly DeckSlide[];
}

export interface DeckPolicyInterface {
  /** What keeps this deck from covering the lesson; empty when it does. */
  problems(slides: readonly DeckSlide[], lessonBody: string): string[];
}

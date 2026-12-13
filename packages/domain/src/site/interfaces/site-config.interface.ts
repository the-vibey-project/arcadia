// The shape of one site's settings (site-config.ts resolves them).
/** One of the three accent colours in the site's palette (`theme.accents`). */
export type AccentIndex = 0 | 1 | 2;

/** A shelf on the home page. Every course names one in its `book.yaml` (`category:`). */
export interface SiteCategory {
  readonly id: string;
  readonly label: string;
  /** One or two sentences under the shelf's heading. */
  readonly blurb: string;
  readonly accent: AccentIndex;
  /**
   * What a course on this shelf is called (its card's label, e.g. "Course" or "Essay track"),
   * and its chapters and lessons, singular and plural ("Chapter", "chapters", "lesson",
   * "short lessons").
   */
  readonly kind: {
    readonly label: string;
    readonly chapter: string;
    readonly chapters: string;
    readonly lesson: string;
    readonly lessons: string;
  };
}

/** A monthly or yearly subscription to the paid tier. */
export interface SubscriptionPlanConfig {
  readonly enabled: boolean;
  /** In the smallest unit of `billing.currency` (cents for USD). */
  readonly amount: number;
  readonly trialDays: number;
}

/** A one-time purchase of the paid tier for good. */
export interface LifetimePlanConfig {
  readonly enabled: boolean;
  readonly amount: number;
  /** How many may ever be sold (refunds give a seat back); `null` for no limit. */
  readonly seats: number | null;
  /** Its name on the pricing page, at checkout and in Stripe, e.g. "Founding Member". */
  readonly name: string;
}

export interface SiteConfig {
  /** As learners see it: page titles, emails, passkey prompts, the certificate. */
  readonly name: string;
  /** The words of the site's wordmark: the second is drawn in the first accent colour. */
  readonly wordmark: readonly [string, string];
  readonly tagline: string;
  /** The home page's description, for search results and link previews. */
  readonly description: string;
  /** The production address, e.g. `https://courses.example.com`; canonicals point here. */
  readonly origin: string;
  /** Who writes and teaches. Named as author in structured data and podcast feeds. */
  readonly owner: { readonly name: string; readonly url?: string };
  readonly legal: {
    /** The person or organisation that sells the paid tier and runs the site. */
    readonly seller: string;
    /** Whose law governs the terms, e.g. "Delaware" or "England and Wales". */
    readonly governingLaw: string;
    readonly minimumAge: number;
    /** The first payment of a yearly or lifetime plan is refundable for this many days. */
    readonly refundWindowDays: number;
    /** When the legal pages last changed, as shown on them. */
    readonly updated: string;
    /**
     * Set true once someone qualified has read the terms, privacy and refunds pages for your
     * site. Until then each says, at its top, that it is a template not yet reviewed.
     */
    readonly reviewed: boolean;
  };
  /** A chat or forum for learners; leave it out and every link to it disappears. */
  readonly community?: { readonly name: string; readonly href: string };
  readonly theme: {
    /** Three accent colours (hex) on the dark theme; categories and the wordmark pick from them. */
    readonly accents: readonly [string, string, string];
    /** The same three on the light theme: darker, so text in them keeps its contrast. */
    readonly accentsLight: readonly [string, string, string];
  };
  readonly categories: readonly SiteCategory[];
  readonly billing: {
    /** What the paid tier is called everywhere, e.g. "Pro". */
    readonly tierName: string;
    /** ISO 4217, lower case, as Stripe writes it. */
    readonly currency: string;
    /** BCP 47 locale for showing prices. */
    readonly locale: string;
    /** Stripe Tax product code; the default is "written online courses". */
    readonly taxCode: string;
    /** Stripe price lookup keys are `<prefix>_monthly`, `<prefix>_annual`, `<prefix>_lifetime`. */
    readonly lookupKeyPrefix: string;
    readonly monthly: SubscriptionPlanConfig;
    readonly annual: SubscriptionPlanConfig;
    readonly lifetime: LifetimePlanConfig;
  };
  readonly storage: {
    /**
     * Where the build's private files (answer keys, flashcard and exam banks, quizzes, paid
     * lessons) live. `worker`: compiled into the Worker, so no R2 is needed (Cloudflare asks for
     * a card before it turns R2 on); fine for a few courses, inside the 3 MiB Worker. `r2`: the
     * private bucket, uploaded at deploy; needed for narrated audio and for large catalogs.
     */
    readonly privateFiles: 'worker' | 'r2';
  };
  readonly email: {
    /**
     * Emails the site may send in a day, all kinds together: the free plan of your email
     * provider (Brevo's is 300). Sign-in links, the contact form and daily reminders split it.
     */
    readonly dailyBudget: number;
  };
  readonly crawlers: {
    /** Refuse crawlers that collect text to train models (robots.txt). */
    readonly blockTraining: boolean;
  };
  readonly rights: {
    /** While a book's text is `excerpt`, at most this share of its words is published. */
    readonly excerptFraction: number;
    /** While a book's audio is `excerpt`, each lesson's sample is at most this long. */
    readonly audioSampleSeconds: number;
  };
  readonly drafting: {
    /** The Claude model `arcadia enrich|slides|coursework` drafts with unless --model says otherwise. */
    readonly defaultModel: string;
  };
  readonly narration: {
    /** The Kokoro voice `arcadia audio` narrates with, e.g. "af_heart" or "am_michael". */
    readonly voice: string;
  };
  readonly sources: {
    /**
     * Folder names the importer refuses to read from, matched per path segment as a whole
     * word, on top of the built-in list (personal, legal, medical, financial…).
     */
    readonly deniedFolders: readonly string[];
  };
}

export type DeepPartial<T> = {
  [K in keyof T]?:
    | (T[K] extends readonly unknown[] ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K])
    | undefined;
};

/** What an operator writes in `arcadia.config.ts`: any part of `SiteConfig`. */
export type SiteConfigInput = DeepPartial<SiteConfig>;

// The parts every email is built from (M6 email design system). Every text and link passed in
// is plain text; the kit escapes it.

export interface EmailPageSpec {
  readonly title: string;
  /** The line inboxes show beside the subject; hidden in the message itself. */
  readonly preheader: string;
  /** The small label at the top right: "Daily", "Sign in", "Usage alarm"… */
  readonly kicker: string;
  /** HTML from the kit's parts. */
  readonly body: string;
  /** HTML from `footer()`. */
  readonly footer: string;
}

export interface EmailTile {
  readonly value: string;
  readonly label: string;
  readonly detail?: string;
  /** The amber accent (the streak). */
  readonly accent?: boolean;
}

export type DayState = 'kept' | 'frozen' | 'missed' | 'today' | 'todayKept';

export interface EmailDay {
  readonly label: string;
  readonly state: DayState;
}

export interface EmailLink {
  readonly text: string;
  readonly href: string;
}

export interface EmailKitInterface {
  /** The site the email comes from, for subjects and signatures. */
  readonly siteName: string;
  page(spec: EmailPageSpec): string;
  eyebrow(text: string): string;
  heading(text: string): string;
  paragraph(text: string): string;
  small(text: string): string;
  rule(): string;
  button(label: string, href: string): string;
  tiles(tiles: readonly EmailTile[]): string;
  week(days: readonly EmailDay[]): string;
  meter(spec: { label: string; used: string; limit: string; percent: number }): string;
  code(text: string): string;
  quote(text: string): string;
  chips(chips: readonly { text: string; accent?: boolean }[]): string;
  footer(lines: readonly string[], links?: readonly EmailLink[]): string;
}

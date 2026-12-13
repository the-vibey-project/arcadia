import type { SiteConfig } from '@arcadia/domain';

export interface SiteConfigLoaderInterface {
  /** Reads `arcadia.config.ts` (or the defaults when it is missing) and checks it. */
  load(file: string): Promise<SiteConfig>;
}

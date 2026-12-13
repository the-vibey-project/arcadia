/** Each bundled file's loader, by its key (or, before bucketLoaders, by its path). */
export type ObjectLoaders = Readonly<Record<string, () => Promise<string>>>;

/** What R2's get() returns, as far as the private-file adapters read it. */
export interface BundledObject {
  text(): Promise<string>;
  readonly body: ReadableStream;
  readonly size: number;
  readonly httpEtag: string;
}

/** Reads one audio file's length in seconds from its headers. */
export interface AudioProbeInterface {
  durationSeconds(path: string): Promise<number>;
}

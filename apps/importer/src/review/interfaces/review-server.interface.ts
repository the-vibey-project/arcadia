export interface RunningServer {
  /** Where to open the review screen, e.g. http://127.0.0.1:4321/ */
  readonly url: string;
  close(): Promise<void>;
}

export interface ReviewServerInterface {
  /** Listens on 127.0.0.1 only; port 0 picks a free port. */
  listen(port: number): Promise<RunningServer>;
}

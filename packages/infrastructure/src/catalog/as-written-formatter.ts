// The formatter a store uses when it is given none: the text goes out as it is.
import type { TextFormatterInterface } from './interfaces/text-formatter.interface';

export const AS_WRITTEN: TextFormatterInterface = { format: (text) => Promise.resolve(text) };

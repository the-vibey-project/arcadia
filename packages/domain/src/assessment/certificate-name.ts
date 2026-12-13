// The name a learner asks to have printed on a certificate (spec §5: "as given by the learner").
import type { CertificateNameInterface } from './interfaces/assessment.interface';

const MAX_NAME = 80;
// eslint-disable-next-line no-control-regex -- refusing control characters is the point
const UNPRINTABLE = /[\u0000-\u001f\u007f<>]/;

export class CertificateName implements CertificateNameInterface {
  clean(raw: unknown): string | null {
    if (typeof raw !== 'string' || UNPRINTABLE.test(raw)) return null;
    const name = raw.trim().replace(/\s+/g, ' ');
    return name.length >= 1 && name.length <= MAX_NAME ? name : null;
  }
}

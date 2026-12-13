// Prices as people read them, in the site's currency and locale (SITE.billing): "$120",
// "$1,200", "€9,99". Amounts are in the currency's smallest unit (cents for USD, yen for JPY),
// as Stripe and the site settings hold them; the minor digits show only when there are some.
import { SITE } from './site';

/** The two settings a price needs: ISO 4217 currency (any case) and a BCP 47 locale. */
export interface MoneySettings {
  readonly currency: string;
  readonly locale: string;
}

const formatter = (money: MoneySettings, options: Intl.NumberFormatOptions = {}) =>
  new Intl.NumberFormat(money.locale, {
    style: 'currency',
    currency: money.currency.toUpperCase(),
    ...options,
  });

/** How many minor digits the currency has: 2 for USD and EUR, 0 for JPY, 3 for KWD. */
export const minorDigits = (money: MoneySettings): number =>
  formatter(money)
    .formatToParts(1)
    .filter((part) => part.type === 'fraction')
    .reduce((digits, part) => digits + part.value.length, 0);

/** An amount in the currency's smallest unit, with minor digits only when they are not zero. */
export function formatPrice(amount: number, money: MoneySettings = SITE.billing): string {
  const minor = minorDigits(money);
  const unit = 10 ** minor;
  const digits = amount % unit === 0 ? 0 : minor;
  return formatter(money, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(
    amount / unit,
  );
}

/** The currency's name as a sentence says it: "US dollars", "euros". */
export const currencyName = (money: MoneySettings = SITE.billing): string =>
  formatter(money, { currencyDisplay: 'name' })
    .formatToParts(2)
    .filter((part) => part.type === 'currency')
    .map((part) => part.value.trim())
    .join('');

import { describe, expect, it } from 'vitest';
import { currencyName, formatPrice, minorDigits } from '../lib/money';

const USD = { currency: 'usd', locale: 'en-US' };

describe('formatPrice', () => {
  it('shows whole amounts without minor digits, in the site’s currency', () => {
    expect(formatPrice(12000)).toBe('$120');
    expect(formatPrice(1200, USD)).toBe('$12');
  });

  it('groups thousands', () => {
    expect(formatPrice(120000, USD)).toBe('$1,200');
    expect(formatPrice(480000, USD)).toBe('$4,800');
  });

  it('keeps cents when there are some', () => {
    expect(formatPrice(1999, USD)).toBe('$19.99');
  });

  it('follows the currency and the locale', () => {
    const euros = { currency: 'EUR', locale: 'de-DE' };
    expect(formatPrice(999, euros)).toBe('9,99 €');
    expect(formatPrice(120000, euros)).toBe('1.200 €');
    expect(formatPrice(1999, { currency: 'gbp', locale: 'en-GB' })).toBe('£19.99');
  });

  it('reads a currency without minor units in whole units', () => {
    const yen = { currency: 'jpy', locale: 'ja-JP' };
    expect(minorDigits(yen)).toBe(0);
    expect(minorDigits(USD)).toBe(2);
    expect(formatPrice(1500, yen)).toBe('￥1,500');
  });
});

describe('currencyName', () => {
  it('names the currency as a sentence would', () => {
    expect(currencyName()).toBe('US dollars');
    expect(currencyName({ currency: 'eur', locale: 'en-GB' })).toBe('euros');
  });
});

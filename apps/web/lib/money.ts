// Prices as people read them: "$120", "$1,200", "$4,800". Cents show only when there are some.

/** A whole-dollar amount with an en-US thousands separator; cents only when non-zero. */
export function formatDollars(cents: number): string {
  const digits = cents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents / 100);
}

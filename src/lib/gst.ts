/** GST worked out while typing, the same way the server saves it (all amounts in paise). Mirrors the web's estimateParts. */

export const GST_RATES = [0, 5, 12, 18, 28] as const;

/** Split an amount over weights in proportion, exactly (largest remainder), as the server does. */
function allocate(weights: number[], amount: number): number[] {
  const total = weights.reduce((a, w) => a + w, 0);
  if (!amount || total <= 0) return weights.map(() => 0);
  const shares = weights.map((w) => Math.floor((amount * w) / total));
  const order = weights.map((w, i) => ({ i, r: (amount * w) % total })).sort((a, b) => b.r - a.r);
  let left = amount - shares.reduce((a, s) => a + s, 0);
  for (const { i } of order) {
    if (left <= 0) break;
    shares[i]! += 1;
    left -= 1;
  }
  return shares;
}

/** Half away from zero, on whole paise. */
const roundDiv = (n: number, d: number) => Math.sign(n) * Math.floor((Math.abs(n) * 2 + d) / (2 * d));

/**
 * Each line's taxable value and GST after its share of the discount.
 * Before GST: the line after discount is taxable and GST is added on top. Including GST: the tax is inside the price.
 */
export function lineTaxes(lines: { gross: number; rate: number }[], discount: number, gst: { on: boolean; inclusive: boolean }): { taxable: number; tax: number }[] {
  const shares = allocate(lines.map((l) => Math.max(0, l.gross)), discount);
  return lines.map((l, i) => {
    const bp = Math.round((gst.on ? l.rate : 0) * 100);
    const net = l.gross - shares[i]!;
    if (!bp) return { taxable: net, tax: 0 };
    if (gst.inclusive) {
      const taxable = roundDiv(net * 10000, 10000 + bp);
      return { taxable, tax: net - taxable };
    }
    return { taxable: net, tax: roundDiv(net * bp, 10000) };
  });
}

export interface Totals {
  gross: number;
  discount: number;
  taxable: number;
  tax: number;
  total: number;
}

export function totals(lines: { gross: number; rate: number }[], discount: number, gst: { on: boolean; inclusive: boolean }): Totals {
  const parts = lineTaxes(lines, discount, gst);
  const taxable = parts.reduce((a, p) => a + p.taxable, 0);
  const tax = parts.reduce((a, p) => a + p.tax, 0);
  return { gross: lines.reduce((a, l) => a + l.gross, 0), discount, taxable, tax, total: taxable + tax };
}

/** An HSN code as it is typed: digits only, 8 at most. */
export const hsnDigits = (v: string) => v.replace(/\D/g, '').slice(0, 8);

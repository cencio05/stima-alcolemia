const bacFormat = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const oneDecimal = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const integer = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });

/** Tasso alcolemico con due decimali ("0,62"). */
export function formatBac(value: number): string {
  return bacFormat.format(value < 0.005 ? 0 : value);
}

/** "0,48 – 0,71" (o un solo valore se i due estremi coincidono). */
export function formatBacRange(low: number, high: number): string {
  const a = formatBac(low);
  const b = formatBac(high);
  return a === b ? a : `${a} – ${b}`;
}

export function formatGrams(grams: number): string {
  return `${integer.format(grams)} g`;
}

export function formatAlcoholUnits(units: number): string {
  const text = oneDecimal.format(units);
  return `${text} ${text === '1,0' ? 'unità alcolica' : 'unità alcoliche'}`;
}

export function formatAxisBac(value: number): string {
  return oneDecimal.format(value);
}

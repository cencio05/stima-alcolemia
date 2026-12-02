/** Densità dell'etanolo (g/ml): converte i ml di alcol puro in grammi. */
export const ETHANOL_DENSITY_G_PER_ML = 0.789;

/** Unità alcolica secondo la convenzione italiana (g di alcol puro). */
export const GRAMS_PER_ALCOHOL_UNIT = 12;

export interface Drink {
  id: string;
  name: string;
  volumeMl: number;
  /** Gradazione alcolica in % vol. */
  abv: number;
  count: number;
  custom: boolean;
}

export type DrinkPreset = Pick<Drink, 'id' | 'name' | 'volumeMl' | 'abv'>;

export const PRESET_DRINKS: readonly DrinkPreset[] = [
  { id: 'birra-piccola', name: 'Birra piccola', volumeMl: 200, abv: 5 },
  { id: 'birra-media', name: 'Birra media', volumeMl: 400, abv: 5 },
  { id: 'vino', name: 'Calice di vino', volumeMl: 125, abv: 12 },
  { id: 'spritz', name: 'Spritz', volumeMl: 200, abv: 7 },
  { id: 'cocktail', name: 'Cocktail / long drink', volumeMl: 200, abv: 10 },
  { id: 'negroni', name: 'Negroni', volumeMl: 90, abv: 27 },
  { id: 'shot', name: 'Shot', volumeMl: 40, abv: 40 },
  { id: 'amaro', name: 'Amaro / digestivo', volumeMl: 40, abv: 30 },
];

/** Grammi di alcol puro in un singolo drink. */
export function alcoholGrams(volumeMl: number, abv: number): number {
  if (!Number.isFinite(volumeMl) || !Number.isFinite(abv)) return 0;
  if (volumeMl <= 0 || abv <= 0) return 0;
  return volumeMl * (abv / 100) * ETHANOL_DENSITY_G_PER_ML;
}

/** Grammi di alcol puro di tutti i drink, moltiplicati per la quantità. */
export function totalAlcoholGrams(drinks: readonly Drink[]): number {
  return drinks.reduce(
    (sum, d) => sum + Math.max(0, d.count) * alcoholGrams(d.volumeMl, d.abv),
    0,
  );
}

export function toAlcoholUnits(grams: number): number {
  return grams / GRAMS_PER_ALCOHOL_UNIT;
}

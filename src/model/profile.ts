export type Sex = 'M' | 'F';

export interface Profile {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
}

/** Frazione d'acqua nel sangue (L/L), usata per passare dall'acqua corporea al sangue. */
export const BLOOD_WATER_FRACTION = 0.8;

/**
 * Limiti entro cui il calcolo viene eseguito.
 * Età: popolazione dello studio di Watson (17–86 anni), con minimo a 18 per scelta.
 * Peso e altezza: limiti prudenziali per adulti, oltre i quali la formula
 * dell'acqua corporea perde affidabilità.
 */
export const LIMITS = {
  ageYears: { min: 18, max: 86 },
  heightCm: { min: 145, max: 210 },
  weightKg: { min: 40, max: 150 },
} as const;

/**
 * Acqua corporea totale in litri (Watson, Watson & Batt, Am J Clin Nutr 1980).
 * Uomini: 2,447 − 0,09516·età + 0,1074·altezza + 0,3362·peso
 * Donne: −2,097 + 0,1069·altezza + 0,2466·peso
 */
export function watsonTotalBodyWater(p: Profile): number {
  if (p.sex === 'M') {
    return 2.447 - 0.09516 * p.ageYears + 0.1074 * p.heightCm + 0.3362 * p.weightKg;
  }
  return -2.097 + 0.1069 * p.heightCm + 0.2466 * p.weightKg;
}

/** Fattore di distribuzione di Widmark r (L/kg) ricavato dall'acqua corporea di Watson. */
export function widmarkFactor(p: Profile): number {
  return watsonTotalBodyWater(p) / (BLOOD_WATER_FRACTION * p.weightKg);
}

/** Limite legale di riferimento in Italia: 0 g/L sotto i 21 anni, altrimenti 0,5 g/L. */
export function legalLimit(ageYears: number): number {
  return ageYears < 21 ? 0 : 0.5;
}

export interface RawProfile {
  sex: Sex | null;
  age: string;
  height: string;
  weight: string;
}

export type ProfileField = 'sex' | 'age' | 'height' | 'weight';

export interface ProfileParseResult {
  profile: Profile | null;
  /** Messaggi d'errore da mostrare accanto ai campi. */
  errors: Partial<Record<ProfileField, string>>;
  /** Campi non ancora compilati (nessun errore da mostrare, ma niente calcolo). */
  missing: ProfileField[];
}

export function parseNumber(raw: string): number | null {
  const text = raw.trim().replace(',', '.');
  if (text === '') return null;
  if (!/^\d+(\.\d+)?$/.test(text)) return Number.NaN;
  return Number(text);
}

const INVALID_NUMBER = 'Inserisci un numero valido.';

function checkAge(age: number): string | null {
  if (!Number.isInteger(age)) return 'Inserisci l’età in anni interi.';
  if (age < LIMITS.ageYears.min) {
    return (
      'Il calcolo è riservato ai maggiorenni: la formula di Watson, usata per stimare ' +
      'l’acqua corporea, è stata ricavata su persone adulte e per chi ha meno di 18 anni ' +
      'la stima non sarebbe attendibile.'
    );
  }
  if (age > LIMITS.ageYears.max) {
    return (
      'La formula di Watson è stata ricavata su persone tra i 17 e gli 86 anni: ' +
      'oltre questa età la stima non sarebbe attendibile.'
    );
  }
  return null;
}

function checkRange(
  value: number,
  limits: { min: number; max: number },
  what: string,
  unit: string,
): string | null {
  if (value < limits.min || value > limits.max) {
    return (
      `Il calcolo accetta ${what} tra ${limits.min} e ${limits.max} ${unit}. ` +
      'Con valori più estremi la composizione corporea si allontana troppo da quella ' +
      'su cui è stata costruita la formula dell’acqua corporea (Watson) e la stima ' +
      'non sarebbe attendibile.'
    );
  }
  return null;
}

export function parseProfile(raw: RawProfile): ProfileParseResult {
  const errors: ProfileParseResult['errors'] = {};
  const missing: ProfileField[] = [];

  if (raw.sex === null) missing.push('sex');

  const age = parseNumber(raw.age);
  if (age === null) missing.push('age');
  else if (Number.isNaN(age)) errors.age = INVALID_NUMBER;
  else {
    const e = checkAge(age);
    if (e) errors.age = e;
  }

  const height = parseNumber(raw.height);
  if (height === null) missing.push('height');
  else if (Number.isNaN(height)) errors.height = INVALID_NUMBER;
  else {
    const e = checkRange(height, LIMITS.heightCm, 'altezze', 'cm');
    if (e) errors.height = e;
  }

  const weight = parseNumber(raw.weight);
  if (weight === null) missing.push('weight');
  else if (Number.isNaN(weight)) errors.weight = INVALID_NUMBER;
  else {
    const e = checkRange(weight, LIMITS.weightKg, 'pesi', 'kg');
    if (e) errors.weight = e;
  }

  const ok =
    missing.length === 0 &&
    Object.keys(errors).length === 0 &&
    raw.sex !== null &&
    age !== null &&
    height !== null &&
    weight !== null;

  return {
    profile: ok ? { sex: raw.sex!, ageYears: age!, heightCm: height!, weightKg: weight! } : null,
    errors,
    missing,
  };
}

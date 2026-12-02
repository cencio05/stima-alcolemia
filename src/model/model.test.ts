import { describe, expect, it } from 'vitest';
import { estimate, simulate, type SimulationInput } from './bac';
import { alcoholGrams, totalAlcoholGrams, toAlcoholUnits, type Drink } from './drinks';
import {
  legalLimit,
  parseProfile,
  watsonTotalBodyWater,
  widmarkFactor,
  type Profile,
} from './profile';
import { defaultTimes, formatHHMM, formatRelativeTime, resolveSession } from './time';

const MAN: Profile = { sex: 'M', ageYears: 30, heightCm: 175, weightKg: 70 };
const WOMAN: Profile = { sex: 'F', ageYears: 30, heightCm: 165, weightKg: 60 };
const H = 3_600_000;
const T0 = new Date(2026, 11, 2, 20, 0).getTime();

function input(overrides: Partial<SimulationInput> = {}): SimulationInput {
  return {
    profile: MAN,
    grams: 36,
    startMs: T0,
    endMs: T0,
    stomach: 'fasting',
    nowMs: T0,
    ...overrides,
  };
}

describe('drink', () => {
  it('converte volume e gradi in grammi di alcol', () => {
    expect(alcoholGrams(400, 5)).toBeCloseTo(15.78, 2);
    expect(alcoholGrams(90, 27)).toBeCloseTo(19.17, 2);
    expect(alcoholGrams(0, 40)).toBe(0);
    expect(alcoholGrams(-10, 40)).toBe(0);
  });

  it('somma i drink moltiplicando per la quantità', () => {
    const drinks: Drink[] = [
      { id: 'a', name: 'Birra media', volumeMl: 400, abv: 5, count: 2, custom: false },
      { id: 'b', name: 'Shot', volumeMl: 40, abv: 40, count: 1, custom: false },
      { id: 'c', name: 'Vino', volumeMl: 125, abv: 12, count: 0, custom: false },
    ];
    expect(totalAlcoholGrams(drinks)).toBeCloseTo(2 * 15.78 + 12.624, 2);
    expect(toAlcoholUnits(24)).toBe(2);
  });
});

describe('profilo', () => {
  it('calcola l’acqua corporea con le formule di Watson', () => {
    expect(watsonTotalBodyWater(MAN)).toBeCloseTo(41.921, 3);
    expect(watsonTotalBodyWater(WOMAN)).toBeCloseTo(30.338, 3);
  });

  it('ricava il fattore di Widmark dall’acqua corporea', () => {
    expect(widmarkFactor(MAN)).toBeCloseTo(41.921 / 56, 3);
    expect(widmarkFactor(WOMAN)).toBeLessThan(widmarkFactor(MAN));
  });

  it('usa limite 0 sotto i 21 anni e 0,5 dai 21 in su', () => {
    expect(legalLimit(18)).toBe(0);
    expect(legalLimit(20)).toBe(0);
    expect(legalLimit(21)).toBe(0.5);
  });

  it('accetta un profilo valido, anche con la virgola decimale', () => {
    const r = parseProfile({ sex: 'F', age: '25', height: '168', weight: '62,5' });
    expect(r.errors).toEqual({});
    expect(r.profile).toEqual({ sex: 'F', ageYears: 25, heightCm: 168, weightKg: 62.5 });
  });

  it('segnala i campi mancanti senza errori', () => {
    const r = parseProfile({ sex: null, age: '', height: '', weight: '' });
    expect(r.profile).toBeNull();
    expect(r.missing).toEqual(['sex', 'age', 'height', 'weight']);
    expect(r.errors).toEqual({});
  });

  it('blocca i minorenni spiegando il motivo', () => {
    const r = parseProfile({ sex: 'M', age: '17', height: '175', weight: '70' });
    expect(r.profile).toBeNull();
    expect(r.errors.age).toMatch(/maggiorenni/);
    expect(r.errors.age).toMatch(/Watson/);
  });

  it('blocca peso e altezza fuori limite spiegando il motivo', () => {
    const r = parseProfile({ sex: 'M', age: '30', height: '230', weight: '180' });
    expect(r.profile).toBeNull();
    expect(r.errors.weight).toMatch(/tra 40 e 150 kg/);
    expect(r.errors.height).toMatch(/tra 145 e 210 cm/);
  });

  it('rifiuta valori non numerici', () => {
    const r = parseProfile({ sex: 'M', age: 'trenta', height: '175', weight: '70' });
    expect(r.errors.age).toBe('Inserisci un numero valido.');
  });
});

describe('orari', () => {
  const now = new Date(2026, 11, 2, 1, 30).getTime(); // 02/12 01:30

  it('gestisce il passaggio della mezzanotte', () => {
    const s = resolveSession('22:30', '01:15', now)!;
    expect(new Date(s.startMs)).toEqual(new Date(2026, 11, 1, 22, 30));
    expect(new Date(s.endMs)).toEqual(new Date(2026, 11, 2, 1, 15));
  });

  it('interpreta una fine "futura" come il giorno prima', () => {
    const s = resolveSession('20:00', '23:00', now)!;
    expect(new Date(s.endMs)).toEqual(new Date(2026, 11, 1, 23, 0));
    expect(new Date(s.startMs)).toEqual(new Date(2026, 11, 1, 20, 0));
  });

  it('accetta inizio e fine uguali (tutto in un istante)', () => {
    const s = resolveSession('01:00', '01:00', now)!;
    expect(s.endMs - s.startMs).toBe(0);
  });

  it('rifiuta orari non validi', () => {
    expect(resolveSession('25:00', '01:00', now)).toBeNull();
    expect(resolveSession('', '01:00', now)).toBeNull();
  });

  it('propone fine = adesso arrotondato ai 5 minuti e inizio 2 ore prima', () => {
    const t = defaultTimes(new Date(2026, 11, 2, 0, 47, 31).getTime());
    expect(t).toEqual({ start: '22:45', end: '00:45' });
  });

  it('formatta gli orari relativi ad adesso', () => {
    const ref = new Date(2026, 11, 2, 23, 0).getTime();
    expect(formatHHMM(ref)).toBe('23:00');
    expect(formatRelativeTime(ref + 3 * H, ref)).toBe('domani alle 02:00');
    expect(formatRelativeTime(ref - 30 * 60_000, ref)).toBe('alle 22:30');
  });
});

describe('simulazione', () => {
  const c0 = 36 / (widmarkFactor(MAN) * MAN.weightKg);

  it('parte da zero e non supera mai il tasso ad assorbimento istantaneo', () => {
    const sim = simulate(input());
    expect(sim.central[0]).toBe(0);
    expect(Math.max(...sim.pessimistic)).toBeLessThan(c0);
    expect(Math.max(...sim.pessimistic)).toBeGreaterThan(c0 * 0.7);
  });

  it('mantiene pessimistico ≥ centrale ≥ ottimistico in ogni istante', () => {
    const sim = simulate(input({ endMs: T0 + 2 * H }));
    for (let i = 0; i < sim.times.length; i++) {
      expect(sim.pessimistic[i]!).toBeGreaterThanOrEqual(sim.central[i]!);
      expect(sim.central[i]!).toBeGreaterThanOrEqual(sim.optimistic[i]!);
    }
  });

  it('a stomaco vuoto un drink raggiunge il picco in circa mezz’ora', () => {
    const e = estimate(input({ grams: 12 }));
    const minutes = (e.peak.timeMs - T0) / 60_000;
    expect(minutes).toBeGreaterThan(20);
    expect(minutes).toBeLessThan(45);
  });

  it('dopo aver mangiato il picco è più basso e più tardivo', () => {
    const fasting = estimate(input({ grams: 48 }));
    const fed = estimate(input({ grams: 48, stomach: 'fed' }));
    expect(fed.peak.central).toBeLessThan(fasting.peak.central);
    expect(fed.peak.timeMs).toBeGreaterThan(fasting.peak.timeMs);
    const fedMinutes = (fed.peak.timeMs - T0) / 60_000;
    expect(fedMinutes).toBeGreaterThan(60);
    expect(fedMinutes).toBeLessThan(120);
  });

  it('dopo l’assorbimento scende di β all’ora', () => {
    const sim = simulate(input({ grams: 60 }));
    const i = 4 * 60; // 4 ore dopo: assorbimento ormai completo
    const drop = sim.central[i]! - sim.central[i + 60]!;
    expect(drop).toBeCloseTo(0.15, 2);
  });

  it('distribuisce l’alcol nel tempo: bere in 3 ore dà un picco più basso', () => {
    const quick = estimate(input({ grams: 48 }));
    const slow = estimate(input({ grams: 48, endMs: T0 + 3 * H }));
    expect(slow.peak.central).toBeLessThan(quick.peak.central);
  });

  it('senza alcol resta a zero', () => {
    const e = estimate(input({ grams: 0 }));
    expect(e.peak.central).toBe(0);
    expect(e.cleared).toEqual({ kind: 'never' });
    expect(e.belowThreshold).toEqual({ kind: 'never' });
  });
});

describe('stima', () => {
  it('calcola il tasso adesso come intervallo', () => {
    const e = estimate(input({ grams: 48, nowMs: T0 + 1.5 * H }));
    expect(e.now.low).toBeLessThan(e.now.central);
    expect(e.now.central).toBeLessThan(e.now.high);
    expect(e.alcoholUnits).toBe(4);
  });

  it('calcola la discesa sotto 0,5 e lo smaltimento con lo scenario pessimistico', () => {
    const e = estimate(input({ grams: 60, nowMs: T0 + H }));
    expect(e.belowThreshold.kind).toBe('future');
    expect(e.cleared.kind).toBe('future');
    if (e.belowThreshold.kind !== 'future' || e.cleared.kind !== 'future') return;

    const sim = e.simulation;
    const iBelow = (e.belowThreshold.timeMs - T0) / sim.stepMs;
    expect(sim.pessimistic[iBelow]!).toBeLessThan(0.5);
    expect(sim.pessimistic[iBelow - 1]!).toBeGreaterThanOrEqual(0.5);

    // Smaltimento ≈ picco pessimistico / 0,10 g/L/h dopo il picco.
    const hoursToClear = (e.cleared.timeMs - T0) / H;
    const c = 60 / (widmarkFactor(MAN) * MAN.weightKg);
    expect(hoursToClear).toBeGreaterThan(c / 0.1 - 0.5);
    expect(hoursToClear).toBeLessThan(c / 0.1 + 1);
    expect(e.cleared.timeMs).toBeGreaterThan(e.belowThreshold.timeMs);
  });

  it('segnala quando la stima non supera 0,5', () => {
    const e = estimate(input({ grams: 12 }));
    expect(e.belowThreshold).toEqual({ kind: 'never' });
    expect(e.cleared.kind).toBe('future');
  });

  it('segnala come "già passato" un orario prima di adesso', () => {
    const e = estimate(input({ grams: 60, nowMs: T0 + 20 * H }));
    expect(e.belowThreshold.kind).toBe('past');
    expect(e.cleared.kind).toBe('past');
    expect(e.now.high).toBe(0);
    // La simulazione arriva comunque fino ad adesso.
    expect(e.simulation.times.at(-1)!).toBeGreaterThanOrEqual(T0 + 20 * H);
  });
});

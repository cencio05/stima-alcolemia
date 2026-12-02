import { toAlcoholUnits } from './drinks';
import { widmarkFactor, type Profile } from './profile';

export type Stomach = 'fasting' | 'fed';

/** Costante di assorbimento di primo ordine (h⁻¹). */
export const ABSORPTION_RATE_PER_HOUR: Record<Stomach, number> = {
  fasting: 3.0,
  fed: 1.2,
};

/** Velocità di eliminazione β (g/L all'ora) per i tre scenari. */
export const ELIMINATION_RATE = {
  optimistic: 0.2,
  central: 0.15,
  pessimistic: 0.1,
} as const;

const MIN_ELIMINATION_RATE = Math.min(...Object.values(ELIMINATION_RATE));

/** Oltre questo orizzonte la simulazione si ferma comunque. */
const MAX_SIMULATION_HOURS = 48;

/** Sotto questa soglia (g/L) il tasso si considera zero. */
const ZERO_EPSILON = 1e-9;

export interface SimulationInput {
  profile: Profile;
  grams: number;
  startMs: number;
  endMs: number;
  stomach: Stomach;
  nowMs: number;
  stepMinutes?: number;
}

export interface Simulation {
  stepMs: number;
  times: number[];
  optimistic: number[];
  central: number[];
  pessimistic: number[];
}

/**
 * Simula il tasso alcolemico (g/L) nel tempo con un modello a due compartimenti:
 * l'alcol entra nello stomaco a ritmo costante tra inizio e fine, passa nel sangue
 * con cinetica di primo ordine (ka) e viene eliminato a velocità costante (β).
 * I tre scenari condividono l'assorbimento e differiscono solo per β.
 *
 * La simulazione prosegue finché l'alcol è smaltito in tutti gli scenari
 * e comunque almeno fino ad adesso.
 */
export function simulate(input: SimulationInput): Simulation {
  const stepMinutes = input.stepMinutes ?? 1;
  const stepMs = stepMinutes * 60_000;
  const dtHours = stepMinutes / 60;

  const r = widmarkFactor(input.profile);
  // Tasso che si avrebbe se tutto l'alcol fosse assorbito istantaneamente (g/L).
  const totalConcentration = input.grams / (r * input.profile.weightKg);
  const ka = ABSORPTION_RATE_PER_HOUR[input.stomach];
  const absorbedFractionPerStep = 1 - Math.exp(-ka * dtHours);

  const startMs = input.startMs;
  const endMs = Math.max(input.startMs, input.endMs);
  const durationMs = endMs - startMs;
  const intakePerMs = durationMs > 0 ? totalConcentration / durationMs : 0;

  // "gut" = alcol ingerito ma non ancora assorbito, espresso in g/L equivalenti.
  let gut = durationMs > 0 ? 0 : totalConcentration;
  let opt = 0;
  let cen = 0;
  let pes = 0;

  const sim: Simulation = { stepMs, times: [], optimistic: [], central: [], pessimistic: [] };
  const capMs = startMs + MAX_SIMULATION_HOURS * 3_600_000;

  for (let t = startMs; ; t += stepMs) {
    sim.times.push(t);
    sim.optimistic.push(opt);
    sim.central.push(cen);
    sim.pessimistic.push(pes);

    const drinkingDone = t >= endMs;
    const allCleared = opt <= ZERO_EPSILON && cen <= ZERO_EPSILON && pes <= ZERO_EPSILON;
    // Se l'assorbimento residuo è più lento dell'eliminazione, il tasso non può più salire.
    const cannotRise = ka * gut < MIN_ELIMINATION_RATE;
    if ((drinkingDone && allCleared && cannotRise && t >= input.nowMs) || t >= capMs) break;

    if (intakePerMs > 0) {
      const overlap = Math.max(0, Math.min(t + stepMs, endMs) - Math.max(t, startMs));
      gut += overlap * intakePerMs;
    }
    const absorbed = gut * absorbedFractionPerStep;
    gut -= absorbed;

    opt = Math.max(0, opt + absorbed - ELIMINATION_RATE.optimistic * dtHours);
    cen = Math.max(0, cen + absorbed - ELIMINATION_RATE.central * dtHours);
    pes = Math.max(0, pes + absorbed - ELIMINATION_RATE.pessimistic * dtHours);
  }

  return sim;
}

export interface BacRange {
  /** Scenario ottimistico (eliminazione veloce). */
  low: number;
  central: number;
  /** Scenario pessimistico (eliminazione lenta). */
  high: number;
}

export interface Peak extends BacRange {
  /** Orario del picco nello scenario centrale. */
  timeMs: number;
}

export type Crossing =
  | { kind: 'never' }
  | { kind: 'past'; timeMs: number }
  | { kind: 'future'; timeMs: number };

export interface Estimate {
  grams: number;
  alcoholUnits: number;
  now: BacRange;
  peak: Peak;
  /** Discesa sotto la soglia indicata (scenario pessimistico). */
  belowThreshold: Crossing;
  threshold: number;
  /** Smaltimento completo (scenario pessimistico). */
  cleared: Crossing;
  simulation: Simulation;
}

function indexAt(sim: Simulation, ms: number): number {
  const i = Math.round((ms - sim.times[0]!) / sim.stepMs);
  return Math.min(Math.max(i, 0), sim.times.length - 1);
}

function argMax(values: readonly number[]): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i]! > values[best]!) best = i;
  }
  return best;
}

/**
 * Primo istante dopo l'ultimo campione in cui `isAbove` è vero.
 * Restituisce 'never' se la serie non è mai sopra.
 */
function lastExit(
  sim: Simulation,
  values: readonly number[],
  isAbove: (v: number) => boolean,
  nowMs: number,
): Crossing {
  let last = -1;
  for (let i = values.length - 1; i >= 0; i--) {
    if (isAbove(values[i]!)) {
      last = i;
      break;
    }
  }
  if (last === -1) return { kind: 'never' };
  const timeMs = sim.times[Math.min(last + 1, sim.times.length - 1)]!;
  return timeMs <= nowMs ? { kind: 'past', timeMs } : { kind: 'future', timeMs };
}

export function estimate(input: SimulationInput, threshold = 0.5): Estimate {
  const sim = simulate(input);
  const iNow = indexAt(sim, input.nowMs);
  const iPeak = argMax(sim.central);

  return {
    grams: input.grams,
    alcoholUnits: toAlcoholUnits(input.grams),
    now: {
      low: sim.optimistic[iNow]!,
      central: sim.central[iNow]!,
      high: sim.pessimistic[iNow]!,
    },
    peak: {
      timeMs: sim.times[iPeak]!,
      low: Math.max(...sim.optimistic),
      central: sim.central[iPeak]!,
      high: Math.max(...sim.pessimistic),
    },
    threshold,
    belowThreshold: lastExit(sim, sim.pessimistic, (v) => v >= threshold, input.nowMs),
    cleared: lastExit(sim, sim.pessimistic, (v) => v > ZERO_EPSILON, input.nowMs),
    simulation: sim,
  };
}

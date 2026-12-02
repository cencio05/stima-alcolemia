import './style.css';
import { estimate, type Crossing, type Estimate, type Stomach } from './model/bac';
import { alcoholGrams, PRESET_DRINKS, totalAlcoholGrams, type Drink } from './model/drinks';
import {
  legalLimit,
  parseNumber,
  parseProfile,
  type ProfileField,
  type RawProfile,
  type Sex,
} from './model/profile';
import {
  dayOffset,
  defaultTimes,
  formatDuration,
  formatHHMM,
  formatRelativeTime,
  resolveSession,
  type Session,
} from './model/time';
import { createBacChart } from './ui/chart';
import { formatAlcoholUnits, formatBac, formatBacRange, formatGrams } from './ui/format';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento #${id} mancante`);
  return el as T;
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// ---------------------------------------------------------------------------
// Stato (solo in memoria: nulla viene salvato)
// ---------------------------------------------------------------------------

const rawProfile: RawProfile = { sex: null, age: '', height: '', weight: '' };
const touched = new Set<ProfileField>();
let stomach: Stomach = 'fasting';
const drinks: Drink[] = PRESET_DRINKS.map((p) => ({ ...p, count: 0, custom: false }));
let customSequence = 0;

const MAX_COUNT = 99;
const LONG_SESSION_MS = 12 * 3_600_000;

// ---------------------------------------------------------------------------
// Elementi
// ---------------------------------------------------------------------------

const numericFields = ['age', 'height', 'weight'] as const;
const fieldInputs = {
  age: byId<HTMLInputElement>('age'),
  height: byId<HTMLInputElement>('height'),
  weight: byId<HTMLInputElement>('weight'),
};
const fieldErrors = {
  age: byId<HTMLParagraphElement>('age-error'),
  height: byId<HTMLParagraphElement>('height-error'),
  weight: byId<HTMLParagraphElement>('weight-error'),
};
const startInput = byId<HTMLInputElement>('start');
const endInput = byId<HTMLInputElement>('end');
const sessionSummary = byId('session-summary');
const drinkList = byId<HTMLUListElement>('drink-list');
const drinksTotal = byId('drinks-total');
const placeholder = byId('result-placeholder');
const resultContent = byId('result-content');
const resultsCard = byId('results');
const nowRange = byId('now-range');
const nowCentral = byId('now-central');
const peakEl = byId('peak');
const belowEl = byId('below');
const clearedEl = byId('cleared');
const totalEl = byId('total');
const legendLimit = byId('legend-limit');
const chartCanvas = byId<HTMLCanvasElement>('chart');
const stickyBar = byId('sticky-bar');
const stickyValue = byId('sticky-value');

const chart = createBacChart(chartCanvas);

// ---------------------------------------------------------------------------
// Profilo
// ---------------------------------------------------------------------------

for (const field of numericFields) {
  const input = fieldInputs[field];
  input.addEventListener('input', () => {
    rawProfile[field] = input.value;
    recompute();
  });
  input.addEventListener('blur', () => {
    if (input.value.trim() !== '') touched.add(field);
    recompute();
  });
}

for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="sex"]')) {
  radio.addEventListener('change', () => {
    rawProfile.sex = radio.value as Sex;
    touched.add('sex');
    recompute();
  });
}

for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="stomach"]')) {
  radio.addEventListener('change', () => {
    stomach = radio.value as Stomach;
    recompute();
  });
}

function renderFieldErrors(errors: Partial<Record<ProfileField, string>>) {
  for (const field of numericFields) {
    // Mostra l'errore solo dopo che il campo è stato lasciato, oppure se era già visibile.
    const visible = touched.has(field) || !fieldErrors[field].hidden;
    const message = visible ? errors[field] : undefined;
    const input = fieldInputs[field];
    const errorEl = fieldErrors[field];
    if (message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', errorEl.id);
    } else {
      errorEl.hidden = true;
      errorEl.textContent = '';
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
  }
}

// ---------------------------------------------------------------------------
// Orari
// ---------------------------------------------------------------------------

{
  const defaults = defaultTimes(Date.now());
  startInput.value = defaults.start;
  endInput.value = defaults.end;
}
startInput.addEventListener('input', recompute);
endInput.addEventListener('input', recompute);

function dayWord(ms: number, nowMs: number): string {
  const offset = dayOffset(ms, nowMs);
  if (offset === 0) return 'di oggi';
  if (offset === -1) return 'di ieri';
  return 'di due giorni fa';
}

function renderSession(session: Session | null, nowMs: number) {
  sessionSummary.classList.remove('is-warning');
  if (!session) {
    sessionSummary.textContent = 'Inserisci l’orario di inizio e quello di fine.';
    return;
  }
  const { startMs, endMs } = session;
  if (startMs === endMs) {
    sessionSummary.textContent = `Tutto bevuto alle ${formatHHMM(startMs)} ${dayWord(startMs, nowMs)}.`;
    return;
  }
  let text =
    `Dalle ${formatHHMM(startMs)} ${dayWord(startMs, nowMs)} alle ${formatHHMM(endMs)} ` +
    `${dayWord(endMs, nowMs)} · ${formatDuration(endMs - startMs)}`;
  if (endMs - startMs > LONG_SESSION_MS) {
    text += ' — durata insolitamente lunga: controlla gli orari.';
    sessionSummary.classList.add('is-warning');
  }
  sessionSummary.textContent = text;
}

// ---------------------------------------------------------------------------
// Drink
// ---------------------------------------------------------------------------

interface DrinkRow {
  drink: Drink;
  element: HTMLLIElement;
  refresh(): void;
}

const rows = new Map<string, DrinkRow>();

function drinkLabel(d: Drink): string {
  return d.name.trim() || 'drink personalizzato';
}

function numberInput(
  value: number,
  unit: string,
  label: string,
  max: number,
  onValid: (v: number) => void,
): HTMLLabelElement {
  const wrap = make('label', 'mini');
  const input = make('input');
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.value = String(value).replace('.', ',');
  input.setAttribute('aria-label', label);
  input.addEventListener('input', () => {
    const v = parseNumber(input.value);
    const valid = v !== null && !Number.isNaN(v) && v > 0 && v <= max;
    input.toggleAttribute('aria-invalid', !valid);
    onValid(valid ? v : 0);
  });
  wrap.append(input, make('span', 'mini-unit', unit));
  return wrap;
}

function createDrinkRow(d: Drink): DrinkRow {
  const li = make('li', d.custom ? 'drink is-custom' : 'drink');

  const main = make('div', 'drink-main');
  let nameEl: HTMLElement;
  if (d.custom) {
    const input = make('input', 'drink-name-input');
    input.type = 'text';
    input.placeholder = 'Drink personalizzato';
    input.maxLength = 40;
    input.value = d.name;
    input.setAttribute('aria-label', 'Nome del drink personalizzato (facoltativo)');
    input.addEventListener('input', () => {
      d.name = input.value;
      row.refresh();
    });
    nameEl = input;
  } else {
    nameEl = make('span', 'drink-name', d.name);
  }

  const counter = make('div', 'counter');
  const minus = make('button', 'counter-btn', '−');
  minus.type = 'button';
  const count = make('output', 'count');
  count.setAttribute('aria-live', 'polite');
  const plus = make('button', 'counter-btn', '+');
  plus.type = 'button';
  minus.addEventListener('click', () => {
    d.count = Math.max(0, d.count - 1);
    row.refresh();
    recompute();
  });
  plus.addEventListener('click', () => {
    d.count = Math.min(MAX_COUNT, d.count + 1);
    row.refresh();
    recompute();
  });
  counter.append(minus, count, plus);
  main.append(nameEl, counter);

  const details = make('div', 'drink-details');
  const volume = numberInput(d.volumeMl, 'ml', 'Volume in millilitri', 2000, (v) => {
    d.volumeMl = v;
    row.refresh();
    recompute();
  });
  const abv = numberInput(d.abv, '%', 'Gradazione alcolica in percentuale', 100, (v) => {
    d.abv = v;
    row.refresh();
    recompute();
  });
  const grams = make('span', 'drink-grams');
  details.append(volume, abv, grams);

  if (d.custom) {
    const remove = make('button', 'remove-btn', 'Elimina');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      drinks.splice(drinks.indexOf(d), 1);
      rows.delete(d.id);
      li.remove();
      recompute();
    });
    details.append(remove);
  }

  li.append(main, details);

  const row: DrinkRow = {
    drink: d,
    element: li,
    refresh() {
      const name = drinkLabel(d);
      count.value = String(d.count);
      minus.disabled = d.count === 0;
      plus.disabled = d.count >= MAX_COUNT;
      minus.setAttribute('aria-label', `Togli: ${name}`);
      plus.setAttribute('aria-label', `Aggiungi: ${name}`);
      count.setAttribute('aria-label', `Quantità di ${name}`);
      grams.textContent = `≈ ${formatGrams(alcoholGrams(d.volumeMl, d.abv))} di alcol`;
      li.classList.toggle('is-active', d.count > 0);
    },
  };
  row.refresh();
  return row;
}

function addDrinkRow(d: Drink): DrinkRow {
  const row = createDrinkRow(d);
  rows.set(d.id, row);
  drinkList.append(row.element);
  return row;
}

for (const d of drinks) addDrinkRow(d);

byId('add-custom').addEventListener('click', () => {
  customSequence += 1;
  const d: Drink = {
    id: `custom-${customSequence}`,
    name: '',
    volumeMl: 150,
    abv: 10,
    count: 1,
    custom: true,
  };
  drinks.push(d);
  const row = addDrinkRow(d);
  row.element.querySelector<HTMLInputElement>('.drink-name-input')?.focus();
  recompute();
});

function renderDrinksTotal(grams: number) {
  const n = drinks.reduce((sum, d) => sum + d.count, 0);
  drinksTotal.textContent =
    n === 0
      ? 'Nessun drink selezionato.'
      : `${n} ${n === 1 ? 'drink' : 'drink'} · ${formatGrams(grams)} di alcol puro`;
}

// ---------------------------------------------------------------------------
// Risultato
// ---------------------------------------------------------------------------

function describeCrossing(c: Crossing, nowMs: number, never: string): string {
  switch (c.kind) {
    case 'never':
      return never;
    case 'past':
      return `${capitalize(formatRelativeTime(c.timeMs, nowMs))} (già passato)`;
    case 'future':
      return `Circa ${formatRelativeTime(c.timeMs, nowMs)}`;
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function showPlaceholder(message: string) {
  placeholder.textContent = message;
  placeholder.hidden = false;
  resultContent.hidden = true;
  stickyValue.textContent = 'completa i dati';
  stickyBar.classList.add('is-empty');
}

function renderResult(e: Estimate, limit: number, nowMs: number) {
  placeholder.hidden = true;
  resultContent.hidden = false;
  stickyBar.classList.remove('is-empty');

  nowRange.textContent = formatBacRange(e.now.low, e.now.high);
  nowCentral.textContent = `${formatBac(e.now.central)} g/L`;

  peakEl.textContent = '';
  peakEl.append(
    `${formatBac(e.peak.central)} g/L ${formatRelativeTime(e.peak.timeMs, nowMs)}`,
    make('small', undefined, `intervallo ${formatBacRange(e.peak.low, e.peak.high)} g/L`),
  );

  belowEl.textContent = '';
  belowEl.append(describeCrossing(e.belowThreshold, nowMs, 'La stima non supera 0,5 g/L'));
  if (limit === 0) {
    belowEl.append(make('small', 'limit-note', 'Per te il limite legale è 0 g/L.'));
  }

  clearedEl.textContent = describeCrossing(e.cleared, nowMs, 'Il tasso stimato resta a 0 g/L');
  totalEl.textContent = `${formatGrams(e.grams)} · ${formatAlcoholUnits(e.alcoholUnits)}`;

  legendLimit.textContent = limit === 0 ? 'limite per te: 0 g/L' : 'limite 0,5 g/L';
  chart.update(e, limit, nowMs);
  chartCanvas.setAttribute(
    'aria-label',
    `Grafico del tasso stimato: picco ${formatBac(e.peak.central)} g/L ` +
      `${formatRelativeTime(e.peak.timeMs, nowMs)}, adesso ${formatBacRange(e.now.low, e.now.high)} g/L.`,
  );

  stickyValue.textContent = `${formatBacRange(e.now.low, e.now.high)} g/L`;
}

function recompute() {
  const nowMs = Date.now();

  const parsed = parseProfile(rawProfile);
  renderFieldErrors(parsed.errors);

  const session = resolveSession(startInput.value, endInput.value, nowMs);
  renderSession(session, nowMs);

  const grams = totalAlcoholGrams(drinks);
  renderDrinksTotal(grams);

  if (Object.keys(parsed.errors).length > 0) {
    const shown = numericFields.some((f) => parsed.errors[f] && !fieldErrors[f].hidden);
    showPlaceholder(
      shown
        ? 'Controlla i dati evidenziati in «Chi sei»: con questi valori la stima non sarebbe attendibile.'
        : 'Completa i tuoi dati in «Chi sei» per vedere la stima.',
    );
    return;
  }
  if (!parsed.profile) {
    showPlaceholder('Inserisci sesso, età, altezza e peso per vedere la stima.');
    return;
  }
  if (!session) {
    showPlaceholder('Inserisci l’orario di inizio e quello di fine.');
    return;
  }
  if (grams <= 0) {
    showPlaceholder('Aggiungi almeno un drink con il tasto +.');
    return;
  }

  const result = estimate(
    {
      profile: parsed.profile,
      grams,
      startMs: session.startMs,
      endMs: session.endMs,
      stomach,
      nowMs,
    },
    0.5,
  );
  renderResult(result, legalLimit(parsed.profile.ageYears), nowMs);
}

// ---------------------------------------------------------------------------
// Barra fissa su mobile
// ---------------------------------------------------------------------------

byId('sticky-button').addEventListener('click', () => {
  resultsCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

new IntersectionObserver(
  ([entry]) => {
    stickyBar.classList.toggle('is-hidden', Boolean(entry?.isIntersecting));
  },
  { threshold: 0.15 },
).observe(resultsCard);

// "Adesso" avanza: ricalcola ogni 30 secondi e quando la pagina torna visibile.
setInterval(recompute, 30_000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') recompute();
});

recompute();

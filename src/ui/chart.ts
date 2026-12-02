import {
  Chart,
  Filler,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartDataset,
  type ScatterDataPoint,
} from 'chart.js';
import annotationPlugin from 'chartjs-plugin-annotation';
import type { Estimate } from '../model/bac';
import { formatHHMM } from '../model/time';
import { formatAxisBac, formatBac, formatBacRange } from './format';

Chart.register(LineController, LineElement, PointElement, LinearScale, Filler, Tooltip, annotationPlugin);

/** Un punto ogni 5 minuti basta per il grafico. */
const CHART_STEP_MINUTES = 5;

interface Palette {
  text: string;
  muted: string;
  grid: string;
  accent: string;
  band: string;
  limit: string;
  now: string;
  surface: string;
}

function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    text: v('--text'),
    muted: v('--muted'),
    grid: v('--chart-grid'),
    accent: v('--accent'),
    band: v('--band'),
    limit: v('--limit'),
    now: v('--now'),
    surface: v('--surface'),
  };
}

export interface BacChart {
  update(estimate: Estimate, limit: number, nowMs: number): void;
}

type Point = ScatterDataPoint;

export function createBacChart(canvas: HTMLCanvasElement): BacChart {
  let palette = readPalette();
  /** Mezzanotte (locale) del giorno di inizio: l'asse x è in minuti da qui. */
  let baseMs = 0;
  const toLabel = (minutes: number) => formatHHMM(baseMs + minutes * 60_000);

  const datasets: ChartDataset<'line', Point[]>[] = [
    { label: 'Scenario pessimistico', data: [], borderWidth: 0, pointRadius: 0, fill: false },
    { label: 'Scenario ottimistico', data: [], borderWidth: 0, pointRadius: 0, fill: '-1' },
    { label: 'Stima centrale', data: [], borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, fill: false },
  ];

  const chart = new Chart<'line', Point[]>(canvas, {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      parsing: false,
      normalized: true,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 8, right: 4 } },
      scales: {
        x: {
          type: 'linear',
          ticks: { maxRotation: 0, autoSkipPadding: 12, callback: (v) => toLabel(Number(v)) },
          border: { display: false },
        },
        y: {
          type: 'linear',
          min: 0,
          ticks: { callback: (v) => formatAxisBac(Number(v)) },
          title: { display: true, text: 'g/L' },
          border: { display: false },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          filter: (item) => item.datasetIndex === 2,
          displayColors: false,
          callbacks: {
            title: (items) => (items[0] ? `Ore ${toLabel(items[0].parsed.x ?? 0)}` : ''),
            label: (item) => `Stima centrale: ${formatBac(item.parsed.y ?? 0)} g/L`,
            afterLabel: (item) => {
              const high = datasets[0]!.data[item.dataIndex]?.y ?? 0;
              const low = datasets[1]!.data[item.dataIndex]?.y ?? 0;
              return `Intervallo: ${formatBacRange(low, high)} g/L`;
            },
          },
        },
        annotation: { annotations: {} },
      },
    },
  });

  function applyPalette() {
    const o = chart.options;
    datasets[1]!.backgroundColor = palette.band;
    datasets[2]!.borderColor = palette.accent;
    datasets[2]!.pointHoverBackgroundColor = palette.accent;
    for (const axis of ['x', 'y'] as const) {
      const scale = o.scales![axis]!;
      scale.ticks!.color = palette.muted;
      scale.grid = { color: palette.grid };
    }
    o.scales!.y!.title!.color = palette.muted;
  }

  let last: [Estimate, number, number] | null = null;

  function update(estimate: Estimate, limit: number, nowMs: number) {
    last = [estimate, limit, nowMs];
    const sim = estimate.simulation;
    const start = new Date(sim.times[0]!);
    start.setHours(0, 0, 0, 0);
    baseMs = start.getTime();
    const x = (ms: number) => (ms - baseMs) / 60_000;

    const every = Math.max(1, Math.round((CHART_STEP_MINUTES * 60_000) / sim.stepMs));
    const high: Point[] = [];
    const low: Point[] = [];
    const central: Point[] = [];
    for (let i = 0; i < sim.times.length; i += every) push(i);
    if ((sim.times.length - 1) % every !== 0) push(sim.times.length - 1);
    function push(i: number) {
      const t = x(sim.times[i]!);
      high.push({ x: t, y: sim.pessimistic[i]! });
      low.push({ x: t, y: sim.optimistic[i]! });
      central.push({ x: t, y: sim.central[i]! });
    }
    datasets[0]!.data = high;
    datasets[1]!.data = low;
    datasets[2]!.data = central;

    const first = x(sim.times[0]!);
    const lastX = x(sim.times.at(-1)!);
    const span = lastX - first;
    const xScale = chart.options.scales!.x!;
    xScale.min = Math.floor(first / 60) * 60;
    xScale.max = Math.ceil(lastX / 60) * 60;
    (xScale.ticks as { stepSize?: number }).stepSize = span <= 6 * 60 ? 60 : span <= 12 * 60 ? 120 : 180;

    // Scala y "pulita": massimo multiplo del passo, al massimo ~8 tacche.
    const top = Math.max(0.6, estimate.peak.high * 1.15);
    const yStep = top <= 0.8 ? 0.1 : top <= 1.6 ? 0.2 : top <= 4 ? 0.5 : 1;
    const yScale = chart.options.scales!.y!;
    yScale.max = Math.ceil(top / yStep - 1e-9) * yStep;
    (yScale.ticks as { stepSize?: number }).stepSize = yStep;

    const nowX = x(nowMs);
    const labelFont = { size: 11, weight: 'bold' as const };
    chart.options.plugins!.annotation!.annotations = {
      limit: {
        type: 'line',
        yMin: limit,
        yMax: limit,
        borderColor: palette.limit,
        borderWidth: 1.5,
        borderDash: [6, 4],
        label: {
          display: true,
          content: limit === 0 ? 'Limite per te: 0 g/L' : 'Limite 0,5 g/L',
          position: 'end',
          yAdjust: -11,
          backgroundColor: 'transparent',
          color: palette.limit,
          font: labelFont,
          padding: 0,
        },
      },
      now: {
        type: 'line',
        xMin: nowX,
        xMax: nowX,
        borderColor: palette.now,
        borderWidth: 1.5,
        label: {
          display: true,
          content: 'adesso',
          position: 'start',
          backgroundColor: palette.surface,
          color: palette.now,
          font: labelFont,
          padding: { top: 2, bottom: 2, left: 4, right: 4 },
          borderRadius: 4,
        },
      },
    };

    applyPalette();
    chart.update('none');
  }

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    palette = readPalette();
    if (last) update(...last);
  });

  return { update };
}

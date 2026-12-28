import Chart from "chart.js/auto";

/**
 * One-compartment PK with first-order absorption + elimination, multi-dose.
 *
 * Elimination rate:  ke = ln(2) / halfLife
 * Absorption rate ka is chosen so a single dose peaks at user Tmax (peakHours).
 *
 * Contribution of a dose at lag τ ≥ 0 (Bateman / depot model):
 *   A(τ) = dose · ka/(ka−ke) · (e^(−ke·τ) − e^(−ka·τ))
 * When Tmax = 0 (instant absorption): A(τ) = dose · e^(−ke·τ)
 *
 * Timeline length is a global view setting (weeks). Every visible scenario
 * is dosed on its own frequency for the entire window.
 */

const DEFAULTS = {
  dose: 10,
  frequency: 1,
  halfLife: 2,
  peakHours: 0,
  weeks: 4,
};

const STORAGE_KEY = "halflife-presets-v3";
const VIEW_KEY = "halflife-view-v1";
const LN2 = Math.log(2);

/** Palette for current + saved layers (cycles). */
const LAYER_COLORS = [
  "#5eead4", // teal — reserved for Current
  "#60a5fa", // blue
  "#f472b6", // pink
  "#fbbf24", // amber
  "#a78bfa", // violet
  "#34d399", // green
  "#fb7185", // rose
  "#38bdf8", // sky
  "#c084fc", // purple
  "#facc15", // yellow
];

const CURRENT_ID = "__current__";

const form = document.getElementById("params-form");
const insightsEl = document.getElementById("insights");
const legendNoteEl = document.getElementById("legend-note");
const layersEl = document.getElementById("layers");
const weeksInput = document.getElementById("weeks");
const resetBtn = document.getElementById("reset-btn");
const savePresetBtn = document.getElementById("save-preset-btn");
const dialog = document.getElementById("preset-dialog");
const presetNameInput = document.getElementById("preset-name");
const dialogCancel = document.getElementById("dialog-cancel");
const dialogSave = document.getElementById("dialog-save");

let chart = null;

/** @type {{ id: string, name: string, color: string, visible: boolean, params: object }[]} */
let presets = loadPresets();

/** Visibility for the live "Current" draft layer */
let currentVisible = true;

// —— Persistence ——

function loadPresets() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw =
        localStorage.getItem("halflife-presets-v2") ||
        localStorage.getItem("halflife-presets-v1");
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && p.id && p.name && p.params)
      .map((p, i) => {
        const peakHours = Number(p.params.peakHours);
        return {
          id: String(p.id),
          name: String(p.name),
          color: p.color || LAYER_COLORS[(i + 1) % LAYER_COLORS.length],
          visible: p.visible !== false,
          params: {
            dose: Number(p.params.dose),
            frequency: Number(p.params.frequency),
            halfLife: Number(p.params.halfLife),
            peakHours:
              Number.isFinite(peakHours) && peakHours >= 0 ? peakHours : 0,
          },
        };
      })
      .filter((p) => validateParams(p.params).length === 0);
  } catch {
    return [];
  }
}

function savePresetsToStorage() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(
      presets.map(({ id, name, color, visible, params }) => ({
        id,
        name,
        color,
        visible,
        params,
      }))
    )
  );
}

function loadWeeks() {
  try {
    const raw = localStorage.getItem(VIEW_KEY);
    if (!raw) return DEFAULTS.weeks;
    const n = Number(JSON.parse(raw).weeks);
    return n > 0 && Number.isFinite(n) ? n : DEFAULTS.weeks;
  } catch {
    return DEFAULTS.weeks;
  }
}

function saveWeeks(weeks) {
  localStorage.setItem(VIEW_KEY, JSON.stringify({ weeks }));
}

function nextPresetColor() {
  const used = new Set(presets.map((p) => p.color));
  for (let i = 1; i < LAYER_COLORS.length; i++) {
    if (!used.has(LAYER_COLORS[i])) return LAYER_COLORS[i];
  }
  return LAYER_COLORS[(presets.length % (LAYER_COLORS.length - 1)) + 1];
}

function uid() {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// —— Params ——

function readParams() {
  return {
    dose: Number(document.getElementById("dose").value),
    frequency: Number(document.getElementById("frequency").value),
    halfLife: Number(document.getElementById("halfLife").value),
    peakHours: Number(document.getElementById("peakHours").value),
  };
}

function readWeeks() {
  return Number(weeksInput.value);
}

function validateParams(params) {
  const errors = [];
  if (!(params.dose > 0)) errors.push("dose");
  if (!(params.frequency > 0)) errors.push("frequency");
  if (!(params.halfLife > 0)) errors.push("halfLife");
  if (!(params.peakHours >= 0) || !Number.isFinite(params.peakHours)) {
    errors.push("peakHours");
  }
  return errors;
}

function validateWeeks(weeks) {
  return weeks > 0 && Number.isFinite(weeks);
}

function clearFieldErrors() {
  form.querySelectorAll(".field").forEach((el) => el.classList.remove("field-error"));
  weeksInput.closest(".field")?.classList.remove("field-error");
}

function markFieldErrors(ids) {
  clearFieldErrors();
  for (const id of ids) {
    document.getElementById(id)?.closest(".field")?.classList.add("field-error");
  }
}

function applyDefaults() {
  document.getElementById("dose").value = DEFAULTS.dose;
  document.getElementById("frequency").value = DEFAULTS.frequency;
  document.getElementById("halfLife").value = DEFAULTS.halfLife;
  document.getElementById("peakHours").value = DEFAULTS.peakHours;
  weeksInput.value = DEFAULTS.weeks;
  saveWeeks(DEFAULTS.weeks);
}

// —— PK model ——

function eliminationRate(halfLifeDays) {
  return LN2 / halfLifeDays;
}

/**
 * Solve ka from single-dose Tmax and ke.
 * Tmax = ln(ka/ke) / (ka − ke)  ⇒  ln(r)/(r−1) = ke·Tmax  with r = ka/ke
 */
function absorptionRateFromTmax(ke, tmaxDays) {
  if (!(tmaxDays > 0) || !(ke > 0)) return Infinity; // instant absorption
  const c = ke * tmaxDays;
  if (!(c > 0) || !Number.isFinite(c)) return Infinity;
  if (Math.abs(c - 1) < 1e-10) return ke; // ka = ke ⇒ Tmax = 1/ke

  // g(r) = ln(r)/(r−1) − c ; find r > 0, r ≠ 1
  const g = (r) => Math.log(r) / (r - 1) - c;

  let lo;
  let hi;
  if (c < 1) {
    // r > 1: g goes from (1−c)>0 just above 1 down to −c
    lo = 1 + 1e-8;
    hi = 2;
    while (g(hi) > 0 && hi < 1e9) hi *= 2;
  } else {
    // 0 < r < 1 (flip-flop): g goes from +∞ down to (1−c)<0
    lo = 1e-12;
    hi = 1 - 1e-8;
    while (g(lo) < 0 && lo < hi) lo *= 10; // safety
  }

  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (g(mid) > 0) lo = mid;
    else hi = mid;
  }
  return ((lo + hi) / 2) * ke;
}

function ratesForParams(params) {
  const ke = eliminationRate(params.halfLife);
  const tmaxDays = (params.peakHours || 0) / 24;
  const ka = absorptionRateFromTmax(ke, tmaxDays);
  return { ke, ka, tmaxDays };
}

/**
 * Plasma-compartment amount from a single dose at lag τ (days).
 */
function amountFromDose(tau, dose, ke, ka) {
  if (tau < 0 || !(dose > 0)) return 0;
  if (!Number.isFinite(ka) || ka > 1e8 * Math.max(ke, 1e-12)) {
    // Instant absorption limit
    return dose * Math.exp(-ke * tau);
  }
  if (Math.abs(ka - ke) < 1e-10 * Math.max(ka, ke)) {
    // ka ≈ ke: A = dose · ke · τ · e^(−ke·τ)
    return dose * ke * tau * Math.exp(-ke * tau);
  }
  return dose * (ka / (ka - ke)) * (Math.exp(-ke * tau) - Math.exp(-ka * tau));
}

/**
 * Dose times from t=0 through the timeline (inclusive of doses at t ≤ endTime).
 */
function doseTimesFor(frequency, endTime) {
  if (!(frequency > 0) || !(endTime >= 0)) return [];
  const times = [];
  const maxDoses = 50000;
  for (let i = 0; i < maxDoses; i++) {
    const t = i * frequency;
    if (t > endTime + 1e-12) break;
    times.push(t);
  }
  return times;
}

function amountAt(t, dose, ke, ka, doseTimes) {
  let total = 0;
  for (const t0 of doseTimes) {
    if (t >= t0) {
      total += amountFromDose(t - t0, dose, ke, ka);
    }
  }
  return total;
}

/**
 * Steady-state plasma amount at lag τ since last dose (0 ≤ τ < frequency).
 */
function amountSteadyState(tau, dose, frequency, ke, ka) {
  if (!(frequency > 0)) return Infinity;
  if (!Number.isFinite(ka) || ka > 1e8 * Math.max(ke, 1e-12)) {
    const decay = Math.exp(-ke * frequency);
    if (decay >= 1) return Infinity;
    return (dose * Math.exp(-ke * tau)) / (1 - decay);
  }
  if (Math.abs(ka - ke) < 1e-10 * Math.max(ka, ke)) {
    // Sum_n dose·ke·(τ+nT)·e^(−ke(τ+nT))
    // = dose·ke·e^(−keτ) · Σ (τ+nT) e^(−ke n T)
    const a = Math.exp(-ke * frequency);
    if (a >= 1) return Infinity;
    const sumN = a / (1 - a); // Σ n r^n for n=1..∞ = r/(1-r)^2, Σ r^n = r/(1-r)
    // Σ (τ + nT) r^n from n=0..∞ = τ/(1-r) + T·r/(1-r)^2
    const r = a;
    const series = tau / (1 - r) + (frequency * r) / ((1 - r) * (1 - r));
    return dose * ke * Math.exp(-ke * tau) * series;
  }
  const eKeT = Math.exp(-ke * frequency);
  const eKaT = Math.exp(-ka * frequency);
  if (eKeT >= 1 || eKaT >= 1) return Infinity;
  const factor = dose * (ka / (ka - ke));
  return (
    factor *
    (Math.exp(-ke * tau) / (1 - eKeT) - Math.exp(-ka * tau) / (1 - eKaT))
  );
}

function steadyStatePeakTrough(dose, frequency, ke, ka) {
  // Sample one dosing interval densely
  let peak = -Infinity;
  let trough = Infinity;
  const n = 400;
  for (let i = 0; i <= n; i++) {
    const tau = (i / n) * frequency;
    // At exact next-dose instant use pre-dose trough via tau→frequency
    const t = i === n ? frequency * (1 - 1e-12) : tau;
    const a = amountSteadyState(t % frequency, dose, frequency, ke, ka);
    if (!Number.isFinite(a)) return { peak: Infinity, trough: Infinity };
    if (a > peak) peak = a;
    if (a < trough) trough = a;
  }
  // True trough is typically just before next dose
  const preDose = amountSteadyState(frequency * (1 - 1e-12), dose, frequency, ke, ka);
  if (Number.isFinite(preDose) && preDose < trough) trough = preDose;
  return { peak, trough };
}

/**
 * High-resolution series for a scenario across the shared timeline.
 * Dosing continues at `frequency` for the full window.
 * Levels rise after each dose until Tmax, then fall (unless instant).
 */
function buildSeries(params, endTime) {
  const { dose, frequency, halfLife, peakHours = 0 } = params;
  const { ke, ka, tmaxDays } = ratesForParams(params);
  const doseTimes = doseTimesFor(frequency, endTime);
  const numDoses = doseTimes.length;

  const span = Math.max(endTime, 1e-6);
  const charCandidates = [halfLife, frequency];
  if (tmaxDays > 0) charCandidates.push(tmaxDays);
  const characteristic = Math.min(...charCandidates);
  const stepFromDensity = span / 2200;
  const stepFromPk = characteristic / 120;
  const step = Math.max(Math.min(stepFromDensity, stepFromPk), 1e-4);

  const points = [];
  const push = (t, isDose = false) => {
    points.push({
      t,
      amount: amountAt(t, dose, ke, ka, doseTimes),
      isDose,
    });
  };

  // Also sample near each post-dose peak so the curve hits true maxima
  const peakSampleTimes = [];
  if (tmaxDays > 0) {
    for (const t0 of doseTimes) {
      const tp = t0 + tmaxDays;
      if (tp <= endTime + 1e-12) peakSampleTimes.push(tp);
    }
  }

  push(0, false);
  if (numDoses >= 1) push(0, true);

  let t = step;
  let nextDoseIdx = 1;
  let nextPeakIdx = 0;
  // peakSampleTimes sorted already
  while (t < endTime - 1e-12) {
    while (nextDoseIdx < numDoses && doseTimes[nextDoseIdx] <= t + 1e-12) {
      const td = doseTimes[nextDoseIdx];
      if (points[points.length - 1].t < td - 1e-12) {
        push(Math.max(0, td - 1e-9), false);
      }
      push(td, true);
      nextDoseIdx += 1;
    }
    while (
      nextPeakIdx < peakSampleTimes.length &&
      peakSampleTimes[nextPeakIdx] <= t + 1e-12
    ) {
      const tp = peakSampleTimes[nextPeakIdx];
      if (points[points.length - 1].t < tp - 1e-12) push(tp, false);
      nextPeakIdx += 1;
    }
    push(t, false);
    t += step;
  }

  while (nextDoseIdx < numDoses && doseTimes[nextDoseIdx] <= endTime + 1e-12) {
    const td = doseTimes[nextDoseIdx];
    if (points[points.length - 1].t < td - 1e-12) {
      push(Math.max(0, td - 1e-9), false);
    }
    push(td, true);
    nextDoseIdx += 1;
  }
  while (nextPeakIdx < peakSampleTimes.length) {
    const tp = peakSampleTimes[nextPeakIdx];
    if (tp <= endTime + 1e-12 && points[points.length - 1].t < tp - 1e-12) {
      push(tp, false);
    }
    nextPeakIdx += 1;
  }

  if (points[points.length - 1].t < endTime - 1e-9) {
    push(endTime, false);
  }

  // Observed peak in the last dosing interval of the window (proxy for approaching SS)
  let observedPeak = 0;
  if (numDoses >= 1) {
    const lastDose = doseTimes[numDoses - 1];
    const intervalEnd = Math.min(endTime, lastDose + frequency);
    const samples = 80;
    for (let i = 0; i <= samples; i++) {
      const ti = lastDose + ((intervalEnd - lastDose) * i) / samples;
      observedPeak = Math.max(observedPeak, amountAt(ti, dose, ke, ka, doseTimes));
    }
  }

  const maxAmount = points.reduce((m, p) => Math.max(m, p.amount), 0);
  const ss = steadyStatePeakTrough(dose, frequency, ke, ka);

  return {
    points,
    doseTimes,
    endTime,
    afterLast: observedPeak,
    peakAtEnd: amountAt(endTime, dose, ke, ka, doseTimes),
    maxAmount,
    numDoses,
    ssPeak: ss.peak,
    ssTrough: ss.trough,
    ke,
    ka,
    tmaxDays,
    peakHours,
  };
}

// —— Formatting ——

function formatMg(n) {
  if (!Number.isFinite(n)) return "∞";
  if (n >= 100) return n.toFixed(1);
  if (n >= 10) return n.toFixed(2);
  if (n >= 1) return n.toFixed(3);
  return n.toPrecision(3);
}

function formatDays(n) {
  if (n >= 10) return n.toFixed(1);
  if (n >= 1) return n.toFixed(2);
  return n.toPrecision(3);
}

function formatWeeks(n) {
  if (n >= 10) return n.toFixed(1);
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/\.?0+$/, "");
}

function paramsSummary(params) {
  const peak =
    params.peakHours > 0 ? ` · peak ${formatDays(params.peakHours)}h` : " · instant";
  return `${formatMg(params.dose)}mg / ${formatDays(params.frequency)}d · t½ ${formatDays(params.halfLife)}d${peak}`;
}

// —— Layers UI ——

function renderLayers() {
  const chips = [];

  chips.push(
    layerChipHtml({
      id: CURRENT_ID,
      name: "Current",
      color: LAYER_COLORS[0],
      visible: currentVisible,
      meta: "live",
      isCurrent: true,
    })
  );

  if (presets.length === 0) {
    chips.push(
      `<p class="layers-empty">No saved presets yet — dial in inputs, then <strong>Save as preset</strong>.</p>`
    );
  } else {
    for (const p of presets) {
      chips.push(
        layerChipHtml({
          id: p.id,
          name: p.name,
          color: p.color,
          visible: p.visible,
          meta: paramsSummary(p.params),
          isCurrent: false,
        })
      );
    }
  }

  layersEl.innerHTML = chips.join("");

  layersEl.querySelectorAll("[data-layer-toggle]").forEach((input) => {
    input.addEventListener("change", () => {
      const id = input.getAttribute("data-layer-toggle");
      if (id === CURRENT_ID) {
        currentVisible = input.checked;
      } else {
        const preset = presets.find((p) => p.id === id);
        if (preset) {
          preset.visible = input.checked;
          savePresetsToStorage();
        }
      }
      update();
    });
  });

  layersEl.querySelectorAll("[data-layer-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-layer-delete");
      presets = presets.filter((p) => p.id !== id);
      savePresetsToStorage();
      update();
    });
  });

  layersEl.querySelectorAll("[data-layer-load]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-layer-load");
      const preset = presets.find((p) => p.id === id);
      if (!preset) return;
      document.getElementById("dose").value = preset.params.dose;
      document.getElementById("frequency").value = preset.params.frequency;
      document.getElementById("halfLife").value = preset.params.halfLife;
      document.getElementById("peakHours").value = preset.params.peakHours ?? 0;
      update();
    });
  });
}

function layerChipHtml({ id, name, color, visible, meta, isCurrent }) {
  const safeName = escapeHtml(name);
  const safeMeta = escapeHtml(meta);
  return `
    <div class="layer-chip${isCurrent ? " current" : ""}" style="--chip-color: ${color}">
      <label title="${isCurrent ? "Live form values" : "Toggle on chart"}">
        <input type="checkbox" data-layer-toggle="${id}" ${visible ? "checked" : ""} />
        <span class="layer-swatch" aria-hidden="true"></span>
        <span class="layer-name">${safeName}</span>
      </label>
      <span class="layer-meta">${safeMeta}</span>
      ${
        isCurrent
          ? ""
          : `<button type="button" class="btn icon" data-layer-load="${id}" title="Load into form">↵</button>
             <button type="button" class="btn icon" data-layer-delete="${id}" title="Delete preset" aria-label="Delete ${safeName}">×</button>`
      }
    </div>
  `;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// —— Insights ——

function renderInsights(params, series, weeks) {
  const { dose, frequency, halfLife, peakHours = 0 } = params;
  const accumulates = halfLife > frequency;
  const peakSs = series.ssPeak;
  const troughSs = series.ssTrough;
  const ratio = halfLife / frequency;
  const closeness =
    Number.isFinite(peakSs) && peakSs > 0
      ? Math.min(100, (series.afterLast / peakSs) * 100)
      : null;
  const approxSsDays = 5 * halfLife;
  const endDays = weeks * 7;
  const delayed = peakHours > 0;

  let regimeClass = "clear";
  let regimeValue = "Less buildup expected";
  let regimeDetail = `t½ (${formatDays(halfLife)} d) &lt; interval (${formatDays(frequency)} d).`;

  if (accumulates) {
    regimeClass = "accumulate";
    regimeValue = "Levels build over time";
    regimeDetail = `t½ / interval = ${formatDays(ratio)}× — doses stack before clearing.`;
  } else if (Math.abs(halfLife - frequency) < 1e-9 * Math.max(halfLife, frequency)) {
    regimeClass = "stable";
    regimeValue = "Half-life ≈ interval";
    regimeDetail = "About half remains at each next dose; mild accumulation.";
  }

  const absorptionDetail = delayed
    ? `Levels rise after each dose and peak at ${formatDays(peakHours)} h (Tmax), then decline.`
    : "Instant absorption (Tmax = 0): plasma jumps at dose time, then declines.";

  insightsEl.innerHTML = `
    <div class="insight ${regimeClass}">
      <span class="kicker">Current regime</span>
      <div class="value">${regimeValue}</div>
      <div class="detail">${regimeDetail} ${absorptionDetail}</div>
    </div>
    <div class="insight">
      <span class="kicker">Steady-state peak / trough</span>
      <div class="value">${formatMg(peakSs)} / ${formatMg(troughSs)} mg</div>
      <div class="detail">Theoretical limits if dosing continued forever${
        delayed ? " (with absorption lag)" : ""
      }.</div>
    </div>
    <div class="insight">
      <span class="kicker">Over ${formatWeeks(weeks)} week${weeks === 1 ? "" : "s"}</span>
      <div class="value">${formatMg(series.afterLast)} mg peak · ${series.numDoses} doses</div>
      <div class="detail">
        ${
          closeness != null
            ? `≈ ${closeness.toFixed(0)}% of SS peak in last interval · ~${formatDays(approxSsDays)} d to near SS · window ${formatDays(endDays)} d`
            : `Window ${formatDays(endDays)} d · steady state undefined`
        }
      </div>
    </div>
  `;

  const visiblePresets = presets.filter((p) => p.visible).length;
  legendNoteEl.textContent =
    visiblePresets > 0
      ? `All layers are dosed across the full ${formatWeeks(weeks)}-week timeline. Dots mark administration; curves rise toward each post-dose peak when Tmax > 0.`
      : delayed
        ? `After each dose, plasma rises until ~${formatDays(peakHours)} h, then falls with the half-life. Stacking still occurs when t½ is long relative to the dosing interval.`
        : accumulates
          ? "Instant absorption: jump at each dose, exponential decay between. Peaks climb until elimination balances intake."
          : "Instant absorption: jump at each dose, exponential decay between. Faster clearance relative to dosing → less stacking.";
}

// —— Chart ——

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function renderChart(layers, endTime) {
  const datasets = [];

  for (const layer of layers) {
    const { series, name, color, isCurrent } = layer;
    const data = series.points.map((p) => ({ x: p.t, y: p.amount }));
    const dosePoints = series.points
      .filter((p) => p.isDose)
      .map((p) => ({ x: p.t, y: p.amount }));

    datasets.push({
      label: name,
      data,
      borderColor: color,
      backgroundColor: isCurrent ? hexToRgba(color, 0.1) : "transparent",
      borderWidth: isCurrent ? 2.5 : 2,
      pointRadius: 0,
      pointHoverRadius: 3.5,
      fill: isCurrent,
      tension: 0,
      parsing: false,
      order: isCurrent ? 1 : 2,
    });

    // Cap markers so dense daily dosing on long timelines stays readable
    if (dosePoints.length && dosePoints.length <= 200) {
      datasets.push({
        label: `${name} doses`,
        data: dosePoints,
        borderColor: "transparent",
        backgroundColor: color,
        pointRadius: isCurrent ? 3.5 : 2.75,
        pointHoverRadius: 5,
        pointStyle: "circle",
        showLine: false,
        parsing: false,
        order: 0,
      });
    }
  }

  const currentLayer = layers.find((l) => l.isCurrent);
  if (currentLayer) {
    const peakSs = currentLayer.series.ssPeak;
    const maxY = Math.max(...layers.map((l) => l.series.maxAmount), 0);
    if (Number.isFinite(peakSs) && peakSs > 0 && peakSs < maxY * 3.5) {
      datasets.push({
        label: "SS peak (current)",
        data: [
          { x: 0, y: peakSs },
          { x: endTime, y: peakSs },
        ],
        borderColor: "rgba(251, 191, 36, 0.7)",
        borderWidth: 1.5,
        borderDash: [6, 5],
        pointRadius: 0,
        fill: false,
        parsing: false,
        order: 5,
      });
    }
  }

  const config = {
    type: "line",
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 180 },
      interaction: {
        mode: "nearest",
        axis: "x",
        intersect: false,
      },
      plugins: {
        legend: {
          labels: {
            color: "#93a4bb",
            boxWidth: 12,
            boxHeight: 12,
            usePointStyle: true,
            font: { family: "'DM Sans', sans-serif", size: 12 },
            filter(item) {
              return !String(item.text).endsWith(" doses");
            },
          },
        },
        tooltip: {
          backgroundColor: "rgba(12, 17, 24, 0.95)",
          titleColor: "#e8eef7",
          bodyColor: "#93a4bb",
          borderColor: "rgba(148, 163, 184, 0.2)",
          borderWidth: 1,
          padding: 10,
          callbacks: {
            title(items) {
              const x = items[0]?.parsed?.x;
              const weeks = x / 7;
              return `Day ${formatDays(x)} · week ${formatDays(weeks)}`;
            },
            label(ctx) {
              if (ctx.parsed?.y == null) return null;
              if (String(ctx.dataset.label).endsWith(" doses")) {
                return ` ${ctx.dataset.label.replace(/ doses$/, "")} dose at ${formatMg(ctx.parsed.y)} mg plasma`;
              }
              return ` ${ctx.dataset.label}: ${formatMg(ctx.parsed.y)} mg`;
            },
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          title: {
            display: true,
            text: "Time (days)",
            color: "#6b7c93",
            font: { family: "'DM Sans', sans-serif", size: 12, weight: "500" },
          },
          ticks: {
            color: "#6b7c93",
            font: { family: "'JetBrains Mono', monospace", size: 11 },
            maxTicksLimit: 24,
          },
          grid: { color: "rgba(148, 163, 184, 0.08)" },
          border: { color: "rgba(148, 163, 184, 0.15)" },
          min: 0,
          max: endTime,
        },
        y: {
          title: {
            display: true,
            text: "Plasma amount (mg)",
            color: "#6b7c93",
            font: { family: "'DM Sans', sans-serif", size: 12, weight: "500" },
          },
          ticks: {
            color: "#6b7c93",
            font: { family: "'JetBrains Mono', monospace", size: 11 },
            callback: (v) => formatMg(v),
          },
          grid: { color: "rgba(148, 163, 184, 0.08)" },
          border: { color: "rgba(148, 163, 184, 0.15)" },
          beginAtZero: true,
        },
      },
    },
  };

  if (chart) chart.destroy();
  chart = new Chart(document.getElementById("chart"), config);
}

// —— Update pipeline ——

function update() {
  const params = readParams();
  const weeks = readWeeks();
  const paramErrors = validateParams(params);
  const weeksOk = validateWeeks(weeks);

  savePresetBtn.disabled = paramErrors.length > 0;

  if (paramErrors.length || !weeksOk) {
    const ids = [...paramErrors];
    if (!weeksOk) ids.push("weeks");
    markFieldErrors(ids);
    renderLayers();
    return;
  }
  clearFieldErrors();
  saveWeeks(weeks);

  const endTime = weeks * 7;
  const currentSeries = buildSeries(params, endTime);
  const layers = [];

  if (currentVisible) {
    layers.push({
      id: CURRENT_ID,
      name: "Current",
      color: LAYER_COLORS[0],
      isCurrent: true,
      params,
      series: currentSeries,
    });
  }

  for (const p of presets) {
    if (!p.visible) continue;
    layers.push({
      id: p.id,
      name: p.name,
      color: p.color,
      isCurrent: false,
      params: p.params,
      series: buildSeries(p.params, endTime),
    });
  }

  if (layers.length === 0) {
    layers.push({
      id: CURRENT_ID,
      name: "Current",
      color: LAYER_COLORS[0],
      isCurrent: true,
      params,
      series: currentSeries,
    });
  }

  renderLayers();
  renderChart(layers, endTime);
  renderInsights(params, currentSeries, weeks);
}

// —— Preset dialog ——

function openSaveDialog() {
  const params = readParams();
  if (validateParams(params).length) {
    markFieldErrors(validateParams(params));
    return;
  }
  presetNameInput.value = "";
  dialog.hidden = false;
  requestAnimationFrame(() => presetNameInput.focus());
}

function closeSaveDialog() {
  dialog.hidden = true;
}

function commitPreset() {
  const name = presetNameInput.value.trim();
  if (!name) {
    presetNameInput.focus();
    presetNameInput.closest(".field")?.classList.add("field-error");
    return;
  }
  presetNameInput.closest(".field")?.classList.remove("field-error");

  const params = readParams();
  if (validateParams(params).length) return;

  const existing = presets.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
  const color = existing >= 0 ? presets[existing].color : nextPresetColor();
  const id = existing >= 0 ? presets[existing].id : uid();
  const entry = {
    id,
    name,
    color,
    visible: true,
    params: { ...params },
  };

  if (existing >= 0) {
    presets[existing] = entry;
  } else {
    presets.push(entry);
  }

  savePresetsToStorage();
  closeSaveDialog();
  update();
}

// —— Events ——

form.addEventListener("submit", (e) => {
  e.preventDefault();
  update();
});

["dose", "frequency", "halfLife", "peakHours"].forEach((id) => {
  document.getElementById(id).addEventListener("input", () => {
    requestAnimationFrame(update);
  });
});

weeksInput.addEventListener("input", () => {
  requestAnimationFrame(update);
});

resetBtn.addEventListener("click", () => {
  applyDefaults();
  update();
});

savePresetBtn.addEventListener("click", openSaveDialog);
dialogCancel.addEventListener("click", closeSaveDialog);
dialogSave.addEventListener("click", commitPreset);

presetNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    commitPreset();
  } else if (e.key === "Escape") {
    closeSaveDialog();
  }
});

dialog.addEventListener("click", (e) => {
  if (e.target === dialog) closeSaveDialog();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !dialog.hidden) closeSaveDialog();
});

// —— Tabs ——

const TAB_KEY = "halflife-active-tab-v1";
const tabButtons = Array.from(document.querySelectorAll(".tab[data-tab]"));
const panels = {
  halflife: document.getElementById("panel-halflife"),
  vial: document.getElementById("panel-vial"),
};

function setActiveTab(tabId) {
  if (!panels[tabId]) tabId = "halflife";

  for (const btn of tabButtons) {
    const active = btn.dataset.tab === tabId;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
    btn.tabIndex = active ? 0 : -1;
  }

  for (const [id, panel] of Object.entries(panels)) {
    const active = id === tabId;
    panel.classList.toggle("active", active);
    panel.hidden = !active;
  }

  try {
    localStorage.setItem(TAB_KEY, tabId);
  } catch {
    /* ignore */
  }

  // Chart.js needs a resize after becoming visible
  if (tabId === "halflife" && chart) {
    requestAnimationFrame(() => chart.resize());
  }
}

function loadActiveTab() {
  try {
    return localStorage.getItem(TAB_KEY) || "halflife";
  } catch {
    return "halflife";
  }
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
});

// —— Vial dosing calculator ——

const VIAL_DEFAULTS = { mg: 10, ml: 2, target: "" };
const VIAL_VIEW_KEY = "halflife-vial-v2";
const VIAL_STEP_ML = 0.05;
const VIAL_MAX_ML = 1.0;
/** Relative tolerance: dose matches a table row if within this fraction */
const TARGET_MATCH_TOL = 1e-6;

const vialForm = document.getElementById("vial-form");
const vialMgInput = document.getElementById("vial-mg");
const vialMlInput = document.getElementById("vial-ml");
const vialTargetInput = document.getElementById("vial-target");
const vialSummaryEl = document.getElementById("vial-summary");
const vialTableBody = document.getElementById("vial-table-body");
const vialResetBtn = document.getElementById("vial-reset-btn");

function loadVialDefaults() {
  try {
    let raw = localStorage.getItem(VIAL_VIEW_KEY);
    if (!raw) raw = localStorage.getItem("halflife-vial-v1");
    if (!raw) return { ...VIAL_DEFAULTS };
    const parsed = JSON.parse(raw);
    const mg = Number(parsed.mg);
    const ml = Number(parsed.ml);
    const targetRaw = parsed.target;
    const targetNum = Number(targetRaw);
    return {
      mg: mg > 0 && Number.isFinite(mg) ? mg : VIAL_DEFAULTS.mg,
      ml: ml > 0 && Number.isFinite(ml) ? ml : VIAL_DEFAULTS.ml,
      target:
        targetRaw === "" || targetRaw == null || !Number.isFinite(targetNum) || targetNum < 0
          ? ""
          : targetNum,
    };
  } catch {
    return { ...VIAL_DEFAULTS };
  }
}

function saveVialView(mg, ml, target) {
  try {
    localStorage.setItem(VIAL_VIEW_KEY, JSON.stringify({ mg, ml, target }));
  } catch {
    /* ignore */
  }
}

function formatDoseMg(n) {
  if (!Number.isFinite(n)) return "—";
  if (n >= 100) return n.toFixed(1);
  if (n >= 10) return n.toFixed(2);
  if (n >= 1) return n.toFixed(3);
  if (n >= 0.01) return n.toFixed(4);
  return n.toPrecision(3);
}

function formatVolumeMl(n) {
  // Enough precision for off-grid target volumes; trim trailing zeros sensibly
  if (Math.abs(n * 20 - Math.round(n * 20)) < 1e-9) {
    // On 0.05 grid → always two decimals
    return n.toFixed(2);
  }
  const s = n.toFixed(4);
  return s.replace(/\.?0+$/, "") || "0";
}

function formatUnits(n) {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n - Math.round(n)) < 1e-6) return String(Math.round(n));
  return n.toFixed(1);
}

function formatPct(n) {
  if (!Number.isFinite(n)) return "—";
  if (n >= 10) return `${n.toFixed(1)}%`;
  return `${n.toFixed(2)}%`;
}

function formatDosesPerVial(n) {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  if (n >= 10) return n.toFixed(1);
  return n.toFixed(2);
}

function vialRowHtml({ vol, units, dose, dosesPerVial, pctOfVial, exceedsVolume, isTarget, inserted }) {
  const classes = [
    exceedsVolume ? "col-muted" : "",
    isTarget ? "target-row" : "",
    isTarget && inserted ? "target-inserted" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const title = [
    exceedsVolume ? "Draw exceeds reconstituted volume" : "",
    isTarget && inserted ? "Target dose (inserted between standard steps)" : "",
    isTarget && !inserted ? "Target dose" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return `
    <tr class="${classes}" ${title ? `title="${title}"` : ""}>
      <td>${formatVolumeMl(vol)} mL</td>
      <td>${formatUnits(units)}</td>
      <td class="dose-cell">${formatDoseMg(dose)} mg${exceedsVolume ? " *" : ""}${
        isTarget && inserted ? " †" : ""
      }</td>
      <td>${formatDosesPerVial(dosesPerVial)}</td>
      <td class="col-muted">${formatPct(pctOfVial)}</td>
    </tr>
  `;
}

function updateVial() {
  const mg = Number(vialMgInput.value);
  const ml = Number(vialMlInput.value);
  const targetRaw = vialTargetInput.value.trim();
  const target = targetRaw === "" ? null : Number(targetRaw);

  const errors = [];
  if (!(mg > 0)) errors.push("vial-mg");
  if (!(ml > 0)) errors.push("vial-ml");
  if (targetRaw !== "" && (!(target > 0) || !Number.isFinite(target))) {
    errors.push("vial-target");
  }

  vialForm.querySelectorAll(".field").forEach((el) => el.classList.remove("field-error"));
  if (errors.length) {
    for (const id of errors) {
      document.getElementById(id)?.closest(".field")?.classList.add("field-error");
    }
    if (errors.includes("vial-mg") || errors.includes("vial-ml")) {
      vialSummaryEl.innerHTML = `
        <div class="vial-stat">
          <span class="kicker">Concentration</span>
          <div class="value">Enter valid values</div>
          <div class="detail">Vial mg and fluid volume mL must both be greater than zero.</div>
        </div>`;
      vialTableBody.innerHTML = "";
      return;
    }
    // Target-only error: still show table without highlight
  }

  const targetValid = target != null && target > 0 && Number.isFinite(target);
  saveVialView(mg, ml, targetValid ? target : "");

  if (!(mg > 0) || !(ml > 0)) return;

  const concentration = mg / ml; // mg per mL
  const doseAt1mL = concentration * 1;

  // Volume required for target dose
  let targetVol = null;
  let targetMatchedIndex = -1; // index in standard 0.05 grid rows
  let targetInserted = false;
  if (targetValid) {
    targetVol = target / concentration; // mL
    // Does it land on a standard step within 0..1 mL?
    for (let i = 1; i <= 20; i++) {
      const vol = i * VIAL_STEP_ML;
      const dose = concentration * vol;
      if (Math.abs(dose - target) <= Math.max(TARGET_MATCH_TOL * target, 1e-9)) {
        targetMatchedIndex = i;
        break;
      }
    }
    // Also match if volume is within a tiny epsilon of a grid step
    if (targetMatchedIndex < 0 && targetVol > 0 && targetVol <= VIAL_MAX_ML + 1e-9) {
      const steps = targetVol / VIAL_STEP_ML;
      if (Math.abs(steps - Math.round(steps)) < 1e-6) {
        const idx = Math.round(steps);
        if (idx >= 1 && idx <= 20) targetMatchedIndex = idx;
      }
    }
    targetInserted = targetMatchedIndex < 0;
  }

  let targetSummaryHtml = "";
  if (targetValid && targetVol != null) {
    const units = targetVol * 100;
    const exceeds = targetVol > ml + 1e-12;
    const beyondTable = targetVol > VIAL_MAX_ML + 1e-9;
    targetSummaryHtml = `
      <div class="vial-stat highlight">
        <span class="kicker">Target ${formatDoseMg(target)} mg</span>
        <div class="value">${formatVolumeMl(targetVol)} mL · ${formatUnits(units)} units</div>
        <div class="detail">${
          exceeds
            ? "Exceeds reconstituted vial volume"
            : beyondTable
              ? "Beyond the 1.0 mL table — row added at end"
              : targetInserted
                ? "Falls between standard 0.05 mL steps — row inserted"
                : "Matches a standard table row"
        }</div>
      </div>`;
  }

  vialSummaryEl.innerHTML = `
    <div class="vial-stat highlight">
      <span class="kicker">Concentration</span>
      <div class="value">${formatDoseMg(concentration)} mg/mL</div>
      <div class="detail">${formatDoseMg(mg)} mg in ${formatDoseMg(ml)} mL fluid</div>
    </div>
    <div class="vial-stat">
      <span class="kicker">Per unit (0.01 mL)</span>
      <div class="value">${formatDoseMg(concentration * 0.01)} mg</div>
      <div class="detail">U-100 insulin syringe scale · 100 units = 1 mL</div>
    </div>
    <div class="vial-stat">
      <span class="kicker">At 1.0 mL (100 units)</span>
      <div class="value">${formatDoseMg(doseAt1mL)} mg</div>
      <div class="detail">${
        ml < 1
          ? `Only ${formatDoseMg(ml)} mL in vial — draws above that exceed volume`
          : `Total vial would yield ${formatDoseMg(mg)} mg across ${formatDoseMg(ml)} mL`
      }</div>
    </div>
    ${targetSummaryHtml}
  `;

  // Build row list: standard steps + optional inserted target
  /** @type {{ vol: number, isTarget: boolean, inserted: boolean }[]} */
  const entries = [];
  for (let i = 1; i <= 20; i++) {
    entries.push({
      vol: i * VIAL_STEP_ML,
      isTarget: targetMatchedIndex === i,
      inserted: false,
    });
  }

  if (targetValid && targetInserted && targetVol != null && targetVol > 0) {
    // Insert by volume order; if > 1.0 mL, append after table
    let placed = false;
    for (let i = 0; i < entries.length; i++) {
      if (targetVol < entries[i].vol - 1e-12) {
        entries.splice(i, 0, { vol: targetVol, isTarget: true, inserted: true });
        placed = true;
        break;
      }
    }
    if (!placed) {
      entries.push({ vol: targetVol, isTarget: true, inserted: true });
    }
  }

  const rows = entries.map(({ vol, isTarget, inserted }) => {
    // For target-inserted rows use exact target dose so display matches input
    const dose = isTarget && inserted && targetValid ? target : concentration * vol;
    const units = vol * 100;
    const dosesPerVial = dose > 0 ? mg / dose : Infinity;
    const pctOfVial = (dose / mg) * 100;
    const exceedsVolume = vol > ml + 1e-12;
    return vialRowHtml({
      vol,
      units,
      dose,
      dosesPerVial,
      pctOfVial,
      exceedsVolume,
      isTarget,
      inserted,
    });
  });

  vialTableBody.innerHTML = rows.join("");

  // Footer notes
  const notes = [];
  if (ml < 1) {
    notes.push(`* Draws above ${formatDoseMg(ml)} mL exceed the reconstituted volume in the vial.`);
  }
  if (targetValid && targetInserted) {
    notes.push("† Target dose row (not on the standard 0.05 mL grid).");
  }

  let noteEl = document.getElementById("vial-volume-note");
  if (notes.length) {
    if (!noteEl) {
      noteEl = document.createElement("p");
      noteEl.id = "vial-volume-note";
      noteEl.className = "legend-note";
      vialTableBody.closest(".vial-table-panel")?.appendChild(noteEl);
    }
    noteEl.textContent = notes.join(" ");
  } else {
    noteEl?.remove();
  }

  // Scroll highlighted row into view within the table
  if (targetValid) {
    requestAnimationFrame(() => {
      vialTableBody.querySelector("tr.target-row")?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    });
  }
}

vialForm.addEventListener("submit", (e) => {
  e.preventDefault();
  updateVial();
});

["vial-mg", "vial-ml", "vial-target"].forEach((id) => {
  document.getElementById(id).addEventListener("input", () => {
    requestAnimationFrame(updateVial);
  });
});

vialResetBtn.addEventListener("click", () => {
  vialMgInput.value = VIAL_DEFAULTS.mg;
  vialMlInput.value = VIAL_DEFAULTS.ml;
  vialTargetInput.value = "";
  saveVialView(VIAL_DEFAULTS.mg, VIAL_DEFAULTS.ml, "");
  updateVial();
});

// —— Boot ——

const savedVial = loadVialDefaults();
vialMgInput.value = savedVial.mg;
vialMlInput.value = savedVial.ml;
vialTargetInput.value = savedVial.target === "" ? "" : savedVial.target;
updateVial();

weeksInput.value = loadWeeks();
update();
setActiveTab(loadActiveTab());

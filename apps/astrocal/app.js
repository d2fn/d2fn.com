import tzLookup from "@photostructure/tz-lookup";

// Meteor peaks keep the 2026 UTC clock and radiant, then shift onto the chosen year.
// Each eclipse stays on the year of its path.
const METEORS = [
  { month: 1, day: 3, hour: 10, minute: 0, name: "Quadrantids", ra: 230, dec: 49 },
  { month: 4, day: 22, hour: 9, minute: 0, name: "Lyrids", ra: 271, dec: 34 },
  { month: 5, day: 6, hour: 9, minute: 0, name: "Eta Aquariids", ra: 338, dec: -1 },
  { month: 7, day: 30, hour: 8, minute: 0, name: "Delta Aquariids", ra: 340, dec: -16 },
  { month: 8, day: 13, hour: 3, minute: 0, name: "Perseids", ra: 48, dec: 58 },
  { month: 10, day: 9, hour: 6, minute: 0, name: "Draconids", ra: 262, dec: 54 },
  { month: 10, day: 21, hour: 10, minute: 0, name: "Orionids", ra: 95, dec: 16 },
  { month: 11, day: 18, hour: 10, minute: 0, name: "Leonids", ra: 152, dec: 22 },
  { month: 12, day: 14, hour: 8, minute: 0, name: "Geminids", ra: 113, dec: 33 },
  { month: 12, day: 22, hour: 9, minute: 0, name: "Ursids", ra: 217, dec: 76 },
];

const ECLIPSES = [
  // Mid-totality at Van Buren, 1:55:49–1:59:38 PM CDT.
  { utc: "2024-04-08T18:57:44Z", type: "eclipse", kind: "solar", name: "Total solar eclipse" },
  { utc: "2026-02-17T12:12:00Z", type: "eclipse", kind: "solar", name: "Annular solar eclipse" },
  { utc: "2026-03-03T11:33:00Z", type: "eclipse", kind: "lunar", name: "Total lunar eclipse" },
  { utc: "2026-08-12T17:46:00Z", type: "eclipse", kind: "solar", name: "Total solar eclipse" },
  { utc: "2026-08-28T04:13:00Z", type: "eclipse", kind: "lunar", name: "Partial lunar eclipse" },
];

// Meeus, Astronomical Algorithms: lunar phases (ch. 49) and seasons (ch. 27).
// The series is terrestrial time; 69 seconds is ΔT for the mid-2020s.
function eventsForYear(calendarYear) {
  const events = [];
  lunarPhases(calendarYear).forEach((phase) => {
    if (new Date(phase.utc).getFullYear() === calendarYear) events.push(phase);
  });
  seasons(calendarYear).forEach((season) => {
    if (new Date(season.utc).getFullYear() === calendarYear) events.push(season);
  });
  METEORS.forEach((meteor) => {
    events.push({
      utc: new Date(Date.UTC(calendarYear, meteor.month - 1, meteor.day, meteor.hour, meteor.minute)).toISOString(),
      type: "meteor",
      name: meteor.name,
      ra: meteor.ra,
      dec: meteor.dec,
    });
  });
  ECLIPSES.forEach((eclipse) => {
    if (new Date(eclipse.utc).getFullYear() === calendarYear) events.push(eclipse);
  });
  return events;
}

function instantFromJde(jde) {
  return new Date((jde - 2440587.5) * 86400000).toISOString();
}

function lunarPhases(calendarYear) {
  const names = {
    0: ["new", "New moon"],
    0.25: ["first", "First quarter"],
    0.5: ["full", "Full moon"],
    0.75: ["last", "Last quarter"],
  };
  const phases = [];
  const k0 = Math.floor((calendarYear - 2000) * 12.3685) - 2;
  for (let lunation = 0; lunation < 16; lunation += 1) {
    [0, 0.25, 0.5, 0.75].forEach((frac) => {
      const [phase, name] = names[frac];
      phases.push({
        utc: instantFromJde(phaseJde(k0 + lunation + frac)),
        type: "moon",
        phase,
        name,
      });
    });
  }
  return phases;
}

function phaseJde(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T2 * T2;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.000000150 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = toRad(2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3);
  const Mp = toRad(201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4);
  const F = toRad(160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4);
  const Om = toRad(124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3);
  const frac = ((k % 1) + 1) % 1;
  const isQuarter = Math.abs(frac - 0.25) < 1e-6 || Math.abs(frac - 0.75) < 1e-6;
  const isFull = Math.abs(frac - 0.5) < 1e-6;
  let args;
  let coef;
  if (!isQuarter) {
    args = [Mp, M, 2 * Mp, 2 * F, Mp - M, Mp + M, 2 * M, Mp - 2 * F, Mp + 2 * F, 2 * Mp + M, 3 * Mp, M + 2 * F, M - 2 * F, 2 * Mp - M, Om, Mp + 2 * M, 2 * Mp - 2 * F, 3 * M, Mp + M - 2 * F, 2 * Mp + 2 * F, Mp + M + 2 * F, Mp - M + 2 * F, Mp - M - 2 * F, 3 * Mp + M, 4 * Mp];
    coef = isFull
      ? [-0.40614, 0.17302 * E, 0.01614, 0.01043, 0.00734 * E, -0.00515 * E, 0.00209 * E * E, -0.00111, -0.00057, 0.00056 * E, -0.00042, 0.00042 * E, 0.00038 * E, -0.00024 * E, -0.00017, -0.00007, 0.00004, 0.00004, 0.00003, 0.00003, -0.00003, 0.00003, -0.00002, -0.00002, 0.00002]
      : [-0.40720, 0.17241 * E, 0.01608, 0.01039, 0.00739 * E, -0.00514 * E, 0.00208 * E * E, -0.00111, -0.00057, 0.00056 * E, -0.00042, 0.00042 * E, 0.00038 * E, -0.00024 * E, -0.00017, -0.00007, 0.00004, 0.00004, 0.00003, 0.00003, -0.00003, 0.00003, -0.00002, -0.00002, 0.00002];
  } else {
    args = [Mp, M, Mp + M, 2 * Mp, 2 * F, Mp - M, 2 * M, Mp - 2 * F, Mp + 2 * F, 3 * Mp, 2 * Mp - M, M + 2 * F, M - 2 * F, Mp + 2 * M, 2 * Mp + M, Om, Mp - M - 2 * F, 2 * Mp + 2 * F, Mp + M + 2 * F, Mp - 2 * M, Mp + M - 2 * F, 3 * M, 2 * Mp - 2 * F, Mp - M + 2 * F, 3 * Mp + M];
    coef = [-0.62801, 0.17172 * E, -0.01183 * E, 0.00862, 0.00804, 0.00454 * E, 0.00204 * E * E, -0.00180, -0.00070, -0.00040, -0.00034 * E, 0.00032 * E, 0.00032 * E, -0.00028 * E * E, 0.00027 * E, -0.00017, -0.00005, 0.00004, -0.00004, 0.00004, 0.00003, 0.00003, 0.00002, 0.00002, -0.00002];
    const W = 0.00306 - 0.00038 * E * Math.cos(M) + 0.00026 * Math.cos(Mp) - 0.00002 * Math.cos(Mp - M) + 0.00002 * Math.cos(Mp + M) + 0.00002 * Math.cos(2 * F);
    jde += Math.abs(frac - 0.25) < 1e-6 ? W : -W;
  }
  for (let i = 0; i < args.length; i += 1) jde += coef[i] * Math.sin(args[i]);
  const extra = [
    [299.77 + 0.107408 * k - 0.009173 * T2, 325],
    [251.88 + 0.016321 * k, 165],
    [251.83 + 26.651886 * k, 164],
    [349.42 + 36.412478 * k, 126],
    [84.66 + 18.206239 * k, 110],
    [141.74 + 53.303771 * k, 62],
    [207.14 + 2.453732 * k, 60],
    [154.84 + 7.306860 * k, 56],
    [34.52 + 27.261239 * k, 47],
    [207.19 + 0.121824 * k, 42],
    [291.34 + 1.844379 * k, 40],
    [161.72 + 24.198154 * k, 37],
    [239.56 + 25.513099 * k, 35],
    [331.55 + 3.592518 * k, 23],
  ];
  extra.forEach(([angle, micro]) => {
    jde += micro * 1e-6 * Math.sin(toRad(angle));
  });
  return jde - 69 / 86400;
}

const SEASON_TERMS = [
  [485, 324.96, 1934.136],
  [203, 337.23, 32964.467],
  [199, 342.08, 20.186],
  [182, 27.85, 445267.112],
  [156, 73.14, 45036.886],
  [136, 171.52, 22518.443],
  [77, 222.54, 65928.934],
  [74, 296.72, 3034.906],
  [70, 243.58, 9037.513],
  [58, 119.81, 33718.147],
  [52, 297.17, 150.678],
  [50, 21.02, 2281.226],
  [45, 247.54, 29929.562],
  [44, 325.15, 31555.956],
  [29, 60.93, 4443.417],
  [18, 155.12, 67555.328],
  [17, 288.79, 4562.452],
  [16, 198.04, 62894.029],
  [14, 199.76, 31436.921],
  [12, 95.39, 14577.848],
  [12, 287.11, 31931.756],
  [12, 320.81, 34777.259],
  [9, 227.73, 1222.114],
  [8, 15.45, 16859.074],
];

function seasons(calendarYear) {
  return [
    ["equinox", "March equinox"],
    ["solstice", "June solstice"],
    ["equinox", "September equinox"],
    ["solstice", "December solstice"],
  ].map(([season, name], index) => ({
    utc: instantFromJde(seasonJde(calendarYear, index)),
    type: "season",
    season,
    name,
  }));
}

function seasonJde(calendarYear, index) {
  const y = (calendarYear - 2000) / 1000;
  const table = [
    [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
    [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.00030],
    [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
    [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032],
  ][index];
  let jde = table[0];
  let power = 1;
  for (let i = 1; i < table.length; i += 1) {
    power *= y;
    jde += table[i] * power;
  }
  const century = (jde - 2451545) / 36525;
  let correction = 0;
  SEASON_TERMS.forEach(([amplitude, phase, frequency]) => {
    correction += amplitude * Math.cos(toRad(phase + frequency * century));
  });
  return jde + 0.00001 * correction - 69 / 86400;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SVG_NS = "http://www.w3.org/2000/svg";

const longDate = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const monthTitle = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
});

const clockTime = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

const yearEl = document.getElementById("year");
const statusEl = document.getElementById("status");
const whereEl = document.getElementById("where");
const cal = document.getElementById("cal");
const popEl = document.getElementById("day-pop");
let popAnchor = null;
const today = new Date();
const YEAR_KEY = "astrocal-year";
const YEAR_MIN = 1000;
const YEAR_MAX = 3000;
let year = loadYear();
yearEl.textContent = String(year);
document.title = "Astrocal · " + year;

function parseYear(value) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!/^-?\d+$/.test(text)) return null;
  const parsed = Number(text);
  if (parsed < YEAR_MIN || parsed > YEAR_MAX) return null;
  return parsed;
}

function loadYear() {
  const params = new URLSearchParams(location.search);
  if (params.has("year")) {
    const fromQuery = parseYear(params.get("year"));
    if (fromQuery) return fromQuery;
  }
  try {
    const stored = parseYear(localStorage.getItem(YEAR_KEY));
    if (stored) return stored;
  } catch {
    // Private browsing can refuse storage.
  }
  const current = today.getFullYear();
  return current >= YEAR_MIN && current <= YEAR_MAX ? current : YEAR_MIN;
}

let eventsByDay;
let poster = false;

function seenFromHere(event) {
  if (event.type === "meteor") return meteorBestTime(event) !== null;
  if (event.type !== "eclipse") return true;
  if (event.kind === "lunar") return moonAltitude(new Date(event.utc), sky.lat, sky.lon) > 0;
  return solarEclipseSeen(event, sky.lat, sky.lon);
}

// Put each shower on the local night when its radiant is highest while the
// sky is dark. Drop it if the radiant never climbs above 10° from here.
function meteorBestTime(event) {
  const peak = new Date(event.utc);
  let best = null;
  for (let step = -20; step <= 20; step += 0.5) {
    const time = new Date(peak.getTime() + step * 3600000);
    const sun = sunEquatorial(time);
    if (bodyAltitude(time, sun.ra, sun.dec, sky.lat, sky.lon) > -12) continue;
    const height = bodyAltitude(time, event.ra, event.dec, sky.lat, sky.lon);
    if (!best || height > best.height) best = { time, height };
  }
  if (!best || best.height < 10) return null;
  return best.time;
}

function forThisSky(event) {
  if (event.type !== "meteor") return event;
  return { ...event, utc: meteorBestTime(event).toISOString() };
}

// Northern and southern limits of the Moon's umbral shadow, from Fred Espenak's
// NASA path for 2024 Apr 08. Van Buren lies between those limits.
const ECLIPSE_2024_NORTH = [
  [-7.1933, -158.7317], [-5.51, -149.7933], [-4.3417, -145.4933], [-3.3533, -142.46],
  [-2.4517, -140.03], [-1.6033, -137.975], [-0.795, -136.1767], [-0.0167, -134.57],
  [0.74, -133.115], [1.4767, -131.78], [2.1967, -130.545], [2.9033, -129.3933],
  [3.5983, -128.3133], [4.2833, -127.295], [4.9583, -126.3317], [5.625, -125.415],
  [6.285, -124.5417], [6.9383, -123.7067], [7.5833, -122.9033], [8.225, -122.1317],
  [8.86, -121.3867], [9.49, -120.6667], [10.1167, -119.9683], [10.7383, -119.2917],
  [11.3567, -118.6317], [11.9717, -117.99], [12.5817, -117.3617], [13.19, -116.7483],
  [13.7967, -116.1467], [14.3983, -115.5567], [14.9983, -114.975], [15.5967, -114.405],
  [16.1933, -113.84], [16.7867, -113.2833], [17.3783, -112.7333], [17.9683, -112.1883],
  [18.5567, -111.6467], [19.1433, -111.1083], [19.7283, -110.5733], [20.3133, -110.0417],
  [20.8967, -109.51], [21.4783, -108.9783], [22.0583, -108.4467], [22.6383, -107.915],
  [23.2167, -107.38], [23.795, -106.845], [24.3717, -106.305], [24.9483, -105.7617],
  [25.5233, -105.215], [26.0983, -104.6633], [26.6733, -104.105], [27.2467, -103.54],
  [27.82, -102.9667], [28.3933, -102.3867], [28.965, -101.7967], [29.5367, -101.1983],
  [30.1083, -100.5883], [30.68, -99.965], [31.25, -99.3317], [31.8217, -98.6833],
  [32.3917, -98.0217], [32.96, -97.3433], [33.53, -96.6467], [34.0983, -95.9333],
  [34.6667, -95.2017], [35.235, -94.4483], [35.8017, -93.6717], [36.3683, -92.8717],
  [36.9333, -92.0467], [37.4983, -91.1933], [38.0633, -90.3117], [38.625, -89.3983],
  [39.1867, -88.45], [39.7467, -87.465], [40.3033, -86.4417], [40.86, -85.3767],
  [41.4133, -84.265], [41.9633, -83.105], [42.51, -81.89], [43.0533, -80.6167],
  [43.5933, -79.2817], [44.1267, -77.875], [44.655, -76.3933], [45.1767, -74.8267],
  [45.69, -73.1667], [46.1933, -71.4033], [46.685, -69.5217], [47.1633, -67.5067],
  [47.625, -65.34], [48.0667, -62.9983], [48.485, -60.4467], [48.87, -57.6417],
  [49.2167, -54.5267], [49.51, -51.005], [49.725, -46.925], [49.8217, -41.9917],
  [49.6883, -35.45], [48.2283, -19.49],
];
const ECLIPSE_2024_SOUTH = [
  [-8.4533, -158.335], [-6.195, -146.6333], [-5.14, -143.01], [-4.205, -140.26],
  [-3.3367, -137.9917], [-2.5133, -136.0417], [-1.7233, -134.3167], [-0.96, -132.765],
  [-0.2167, -131.3517], [0.51, -130.05], [1.22, -128.8417], [1.9183, -127.7133],
  [2.6067, -126.6517], [3.2833, -125.65], [3.9533, -124.7], [4.6133, -123.7967],
  [5.2667, -122.9333], [5.9133, -122.1067], [6.555, -121.3117], [7.19, -120.5467],
  [7.82, -119.8083], [8.4467, -119.095], [9.0667, -118.4033], [9.685, -117.73],
  [10.2983, -117.0767], [10.9067, -116.4383], [11.5133, -115.8167], [12.1167, -115.2067],
  [12.7167, -114.61], [13.315, -114.0233], [13.91, -113.4467], [14.5017, -112.88],
  [15.0917, -112.32], [15.68, -111.7667], [16.265, -111.2217], [16.85, -110.68],
  [17.4317, -110.1433], [18.0117, -109.61], [18.59, -109.08], [19.1683, -108.5517],
  [19.7433, -108.025], [20.3183, -107.4983], [20.8917, -106.9733], [21.4633, -106.4467],
  [22.0333, -105.9183], [22.6033, -105.3883], [23.1717, -104.8567], [23.74, -104.32],
  [24.3067, -103.78], [24.8717, -103.2367], [25.4383, -102.6867], [26.0017, -102.13],
  [26.565, -101.5667], [27.1283, -100.9967], [27.69, -100.4183], [28.2517, -99.83],
  [28.8133, -99.2317], [29.3733, -98.6233], [29.9333, -98.0017], [30.4933, -97.3683],
  [31.0517, -96.7217], [31.61, -96.06], [32.1667, -95.3833], [32.7233, -94.6883],
  [33.28, -93.975], [33.835, -93.2433], [34.39, -92.4917], [34.9433, -91.7167],
  [35.4967, -90.9167], [36.0483, -90.0933], [36.6, -89.2417], [37.15, -88.36],
  [37.6983, -87.4483], [38.245, -86.5017], [38.79, -85.5183], [39.3317, -84.4967],
  [39.8733, -83.4333], [40.4117, -82.3233], [40.9467, -81.165], [41.4783, -79.9517],
  [42.0067, -78.6817], [42.53, -77.3467], [43.0483, -75.9417], [43.5617, -74.46],
  [44.0667, -72.8917], [44.5633, -71.23], [45.05, -69.4617], [45.5267, -67.5733],
  [45.9883, -65.5467], [46.4333, -63.3633], [46.8583, -60.9933], [47.2567, -58.4],
  [47.6233, -55.535], [47.9483, -52.3233], [48.2117, -48.6467], [48.3883, -44.295],
  [48.4117, -38.8083], [47.0067, -20.0767],
];

// The February 2026 annular eclipse stays in the far south, and the August 2026
// total eclipse's partial shadow reaches the northern United States but not
// southern Missouri.
function solarEclipseSeen(event, lat, lon) {
  if (event.utc.startsWith("2024-04-08")) return insideEclipsePath(lat, lon, ECLIPSE_2024_NORTH, ECLIPSE_2024_SOUTH);
  if (event.utc.startsWith("2026-02-17")) return lat < -35;
  if (event.utc.startsWith("2026-08-12")) return lat > 40.2 && lon < -67 && lon > -125;
  return false;
}

function insideEclipsePath(lat, lon, north, south) {
  const ring = north.concat(south.slice().reverse());
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [latA, lonA] = ring[i];
    const [latB, lonB] = ring[j];
    const crosses = (latA > lat) !== (latB > lat)
      && lon < ((lonB - lonA) * (lat - latA)) / (latB - latA) + lonA;
    if (crosses) inside = !inside;
  }
  return inside;
}

function indexEvents(events) {
  const map = new Map();
  events.forEach((event) => {
    const date = new Date(event.utc);
    const key = dayKey(date);
    const list = map.get(key) || [];
    list.push({ ...event, date });
    map.set(key, list);
  });
  map.forEach((list) => list.sort((a, b) => a.date - b.date));
  return map;
}

const QUARTERS = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [9, 10, 11],
];

function quarterWeeks(calendarYear, quarterMonths) {
  const firstMonth = quarterMonths[0];
  const lastMonth = quarterMonths[quarterMonths.length - 1];
  const first = new Date(calendarYear, firstMonth, 1);
  const last = new Date(calendarYear, lastMonth + 1, 0);
  const cursor = new Date(calendarYear, firstMonth, 1 - first.getDay());
  const weeks = [];
  while (cursor <= last) {
    const week = [];
    for (let day = 0; day < 7; day += 1) {
      week.push(new Date(cursor.getTime()));
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}

function paintYear(calendarYear, root) {
  const target = root || cal;
  if (!root) target.setAttribute("aria-label", calendarYear + " astronomy calendar");
  target.replaceChildren();
  QUARTERS.forEach((quarterMonths) => {
    const section = document.createElement("section");
    section.className = "quarter";
    const heading = document.createElement("h2");
    heading.textContent = MONTHS[quarterMonths[0]] + "–" + MONTHS[quarterMonths[2]];
    const grid = document.createElement("div");
    grid.className = "cal";
    section.append(heading, grid);
    target.appendChild(section);
    paintQuarter(grid, calendarYear, quarterMonths);
  });
}

function paintQuarter(grid, calendarYear, quarterMonths) {
  const corner = document.createElement("div");
  corner.className = "corner";
  corner.style.gridColumn = "1";
  corner.style.gridRow = "1";
  grid.appendChild(corner);

  WEEKDAYS.forEach((name, index) => {
    const cell = document.createElement("div");
    cell.className = index === 0 ? "dow is-sunday" : "dow";
    cell.textContent = name;
    cell.style.gridColumn = String(index + 2);
    cell.style.gridRow = "1";
    grid.appendChild(cell);
  });

  const months = new Set(quarterMonths);
  const weeks = quarterWeeks(calendarYear, quarterMonths);
  quarterMonths.forEach((month) => {
    const weekIndex = weeks.findIndex((week) => week.some((date) => (
      date.getFullYear() === calendarYear && date.getMonth() === month && date.getDate() === 1
    )));
    const label = document.createElement("div");
    label.className = "month";
    if (!poster && month === today.getMonth() && calendarYear === today.getFullYear()) {
      label.classList.add("is-current");
    }
    label.textContent = MONTHS[month];
    label.style.gridColumn = "1";
    label.style.gridRow = String(weekIndex + 2);
    grid.appendChild(label);
  });

  weeks.forEach((week, weekIndex) => {
    week.forEach((date, dayIndex) => {
      grid.appendChild(inQuarter(date, calendarYear, months)
        ? dayButton(date, weeks, weekIndex, dayIndex, calendarYear, months, 2)
        : outsideCell(date, weekIndex, 2));
    });
  });
}

function inQuarter(date, calendarYear, months) {
  return !!date && date.getFullYear() === calendarYear && months.has(date.getMonth());
}

function dayButton(date, weeks, weekIndex, dayIndex, calendarYear, months, rowStart) {
  const events = eventsByDay.get(dayKey(date)) || [];
  const button = document.createElement("button");
  button.type = "button";
  button.className = "day";
  if (!poster && sameDay(date, today)) button.classList.add("is-today");
  monthEdges(date, weeks, weekIndex, dayIndex, calendarYear, months).forEach((edge) => {
    button.classList.add(edge);
  });
  button.dataset.dow = String(date.getDay());
  place(button, date, weekIndex, rowStart);

  const sun = sunTimes(date);
  const moon = moonTimes(date);
  const phase = moonPhase(noonOf(date));
  button.appendChild(dayDial(sun, moon, phase, sky.lat >= 0));

  const num = document.createElement("span");
  num.className = "num";
  num.textContent = String(date.getDate());
  button.appendChild(num);

  button.appendChild(moonMark(phase, sky.lat >= 0));

  const celestial = events.filter((event) => event.type !== "moon");
  if (celestial.length) {
    const marks = document.createElement("span");
    marks.className = "marks";
    celestial.forEach((event) => marks.appendChild(iconFor(event)));
    button.appendChild(marks);
  }

  const marks = events.map(legendKey).filter(Boolean);
  if (marks.length) button.dataset.marks = marks.join(" ");

  const namedMoon = events.some((event) => event.type === "moon");
  const names = events.map((event) => event.name);
  const sunLabel = sunSummary(sun);
  button.setAttribute("aria-label", [
    longDate.format(date),
    namedMoon ? "" : phaseName(phase),
    sunLabel,
    moonLabel(moon),
    ...names,
  ].filter(Boolean).join(", "));
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "day-pop");
  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    button.addEventListener("mouseenter", () => show(date));
  }
  button.addEventListener("focus", () => show(date));
  button.addEventListener("pointerup", (event) => {
    if (event.pointerType === "mouse") return;
    suppressDayClick = true;
    toggleDay(date, button);
  });
  button.addEventListener("click", () => {
    if (suppressDayClick) {
      suppressDayClick = false;
      return;
    }
    toggleDay(date, button);
  });
  return button;
}

// One stroke per boundary. East and south are drawn by the earlier cell.
// North and west are drawn when the neighbor is outside this quarter.
function monthEdges(date, weeks, weekIndex, dayIndex, calendarYear, months) {
  const at = (week, day) => (weeks[week] ? weeks[week][day] : undefined);
  const included = (other) => inQuarter(other, calendarYear, months);
  const edges = [];
  const above = at(weekIndex - 1, dayIndex);
  const left = at(weekIndex, dayIndex - 1);
  const right = at(weekIndex, dayIndex + 1);
  const below = at(weekIndex + 1, dayIndex);
  if (!included(above)) edges.push("edge-n");
  if (!included(left)) edges.push("edge-w");
  if (!included(right) || right.getMonth() !== date.getMonth()) edges.push("edge-e");
  if (!included(below) || below.getMonth() !== date.getMonth()) edges.push("edge-s");
  return edges;
}

function outsideCell(date, weekIndex, rowStart) {
  const cell = document.createElement("div");
  cell.className = "day is-outside";
  cell.dataset.dow = String(date.getDay());
  cell.setAttribute("aria-hidden", "true");
  place(cell, date, weekIndex, rowStart);
  return cell;
}

function place(element, date, weekIndex, rowStart) {
  element.style.gridColumn = String(date.getDay() + 2);
  element.style.gridRow = String(weekIndex + rowStart);
}

function show(date) {
  const events = eventsByDay.get(dayKey(date)) || [];
  const sun = sunTimes(date);
  const moon = moonTimes(date);
  const phase = moonPhase(noonOf(date));
  statusEl.replaceChildren();
  if (sameDay(date, today)) {
    const flag = document.createElement("span");
    flag.className = "today-flag";
    flag.textContent = "Today";
    statusEl.append(flag, " · ");
  }
  statusEl.append(longDate.format(date), " — ");
  let needsSep = false;
  const separate = () => {
    if (needsSep) statusEl.append(" · ");
    needsSep = true;
  };
  if (!events.some((event) => event.type === "moon")) {
    separate();
    const phaseLabel = document.createElement("strong");
    phaseLabel.textContent = phaseName(phase);
    statusEl.append(phaseLabel);
  }
  events.forEach((event) => {
    separate();
    const name = document.createElement("strong");
    name.textContent = event.name;
    statusEl.append(name, " ", formatInstant(event.date));
  });
  separate();
  statusEl.append(sunSummary(sun));
  separate();
  statusEl.append(moonLabel(moon));
}

cal.addEventListener("mouseleave", () => {
  const active = document.activeElement;
  if (active && cal.contains(active) && active.dataset.dow !== undefined && !active.classList.contains("is-outside")) {
    return;
  }
  if (!popEl.hidden) return;
  show(today);
});

let suppressDayClick = false;
let openedAt = 0;

function toggleDay(date, button) {
  if (popAnchor === button && !popEl.hidden) closePopover(false);
  else openPopover(date, button);
}

function openPopover(date, button) {
  if (popAnchor) {
    popAnchor.classList.remove("is-open");
    popAnchor.setAttribute("aria-expanded", "false");
  }
  renderPopover(date);
  popEl.hidden = false;
  popAnchor = button;
  button.classList.add("is-open");
  button.setAttribute("aria-expanded", "true");
  openedAt = Date.now();
  pinPopover();
  if (window.matchMedia("(pointer: fine)").matches) popEl.focus({ preventScroll: true });
}

function closePopover(restoreFocus) {
  if (popEl.hidden) return;
  const anchor = popAnchor;
  if (anchor) {
    anchor.classList.remove("is-open");
    anchor.setAttribute("aria-expanded", "false");
  }
  popEl.hidden = true;
  popAnchor = null;
  if (restoreFocus && anchor) anchor.focus({ preventScroll: true });
}

function pinPopover() {
  if (!popAnchor || popEl.hidden) return;
  const rect = popAnchor.getBoundingClientRect();
  const offscreen = rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth;
  if (offscreen) {
    if (Date.now() - openedAt > 700) closePopover(false);
    return;
  }
  const pad = 8;
  const box = popEl.getBoundingClientRect();
  let left = rect.left;
  let top = rect.bottom + pad;
  if (top + box.height > window.innerHeight - pad && rect.top - pad - box.height > pad) {
    top = rect.top - pad - box.height;
  }
  if (top < pad) top = pad;
  if (top + box.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - box.height - pad);
  if (left + box.width > window.innerWidth - pad) left = window.innerWidth - box.width - pad;
  if (left < pad) left = pad;
  popEl.style.left = left + "px";
  popEl.style.top = top + "px";
}

document.addEventListener("pointerdown", (event) => {
  if (popEl.hidden) return;
  if (popEl.contains(event.target)) return;
  if (event.target.closest(".day:not(.is-outside)")) return;
  closePopover(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !popEl.hidden) {
    event.preventDefault();
    closePopover(true);
  }
});

window.addEventListener("resize", pinPopover);
window.addEventListener("scroll", pinPopover, true);

function renderPopover(date) {
  const events = eventsByDay.get(dayKey(date)) || [];
  const sun = sunTimes(date);
  const moon = moonTimes(date);
  const phase = moonPhase(noonOf(date));
  const moonEvent = events.find((event) => event.type === "moon");
  popEl.replaceChildren();
  popEl.setAttribute("aria-labelledby", "pop-title");

  const head = document.createElement("div");
  head.className = "pop-head";
  const title = document.createElement("h3");
  title.id = "pop-title";
  title.className = "pop-title";
  title.textContent = longDate.format(date);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "pop-close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";
  close.addEventListener("click", () => closePopover(true));
  head.append(title, close);
  popEl.appendChild(head);

  if (sameDay(date, today)) {
    const flag = document.createElement("p");
    flag.className = "today-flag";
    flag.textContent = "Today";
    popEl.appendChild(flag);
  }

  const phaseRow = document.createElement("div");
  phaseRow.className = "pop-phase";
  const disk = document.createElement("span");
  disk.className = "disk";
  disk.appendChild(phaseDisk(phase));
  const phaseText = document.createElement("div");
  const phaseNameEl = document.createElement("p");
  phaseNameEl.textContent = moonEvent ? moonEvent.name : phaseName(phase);
  const phaseMeta = document.createElement("p");
  phaseMeta.className = "lit";
  phaseMeta.textContent = [
    moonEvent ? formatInstant(moonEvent.date) : "",
    litPercent(phase) + "% lit",
  ].filter(Boolean).join(" · ");
  phaseText.append(phaseNameEl, phaseMeta);
  phaseRow.append(disk, phaseText);
  popEl.appendChild(phaseRow);

  const facts = document.createElement("dl");
  facts.className = "pop-rows";
  sunFacts(sun).forEach(([term, value]) => addFact(facts, term, value));
  if (moon.alwaysUp) addFact(facts, "Moon", "up all day");
  else if (moon.alwaysDown) addFact(facts, "Moon", "down all day");
  else {
    moon.events.forEach((crossing) => {
      addFact(facts, crossing.rise ? "Moonrise" : "Moonset", formatHour(crossing.hour));
    });
  }
  popEl.appendChild(facts);

  events.filter((event) => event.type !== "moon").forEach((event) => {
    const block = document.createElement("section");
    block.className = "pop-event";
    const name = document.createElement("h4");
    name.textContent = event.name;
    block.appendChild(name);
    if (event.type === "meteor") {
      const rows = document.createElement("dl");
      rows.className = "pop-rows";
      addFact(rows, "Highest", formatInstant(event.date));
      const spans = peakSpan(meteorVisibleSpans(event, date), event.date);
      if (spans.length) addFact(rows, "Visible", spans.map(formatSpan).join(", "));
      block.appendChild(rows);
    } else {
      const when = document.createElement("p");
      when.className = "pop-when";
      when.textContent = formatInstant(event.date);
      block.appendChild(when);
    }
    popEl.appendChild(block);
  });

  const chartTitle = document.createElement("p");
  chartTitle.className = "pop-chart-title";
  chartTitle.textContent = "Altitude";
  const key = document.createElement("p");
  key.className = "alt-key";
  key.innerHTML = '<span><i class="swatch sun"></i> Sun</span><span><i class="swatch moon"></i> Moon</span>';
  popEl.append(chartTitle, altitudeChart(date), key);
}

function addFact(list, term, value) {
  const dt = document.createElement("dt");
  dt.textContent = term;
  const dd = document.createElement("dd");
  dd.textContent = value;
  list.append(dt, dd);
}

function litPercent(phase) {
  return Math.round((1 - Math.cos(phase * 2 * Math.PI)) / 2 * 100);
}

// Hours when the radiant is at least 10° up and the sun is below −12°.
function meteorVisibleSpans(event, date) {
  const step = 10 * 60 * 1000;
  const dayStart = localInstant(date, 0).getTime();
  const dayEnd = localInstant(date, 24).getTime();
  const spans = [];
  let runStart = null;
  for (let time = dayStart - 18 * 3600000; time <= dayEnd + 18 * 3600000; time += step) {
    const instant = new Date(time);
    const sunPos = sunEquatorial(instant);
    const dark = bodyAltitude(instant, sunPos.ra, sunPos.dec, sky.lat, sky.lon) < -12;
    const high = bodyAltitude(instant, event.ra, event.dec, sky.lat, sky.lon) >= 10;
    if (dark && high) {
      if (runStart === null) runStart = time;
    } else if (runStart !== null) {
      spans.push([runStart, time]);
      runStart = null;
    }
  }
  if (runStart !== null) spans.push([runStart, dayEnd + 18 * 3600000]);
  return spans.filter((span) => span[1] > dayStart && span[0] < dayEnd && span[1] - span[0] >= 20 * 60 * 1000);
}

function formatSpan(span) {
  return formatInstant(new Date(span[0])) + " – " + formatInstant(new Date(span[1]));
}

function peakSpan(spans, peak) {
  if (!spans.length) return [];
  const time = peak.getTime();
  const holding = spans.find((span) => time >= span[0] && time <= span[1]);
  if (holding) return [holding];
  return [spans.reduce((best, span) => {
    const distance = time < span[0] ? span[0] - time : time - span[1];
    const bestDistance = time < best[0] ? best[0] - time : time - best[1];
    return distance < bestDistance ? span : best;
  })];
}

function altitudeChart(date) {
  const samples = [];
  for (let step = 0; step <= 96; step += 1) {
    const hour = step / 4;
    const time = localInstant(date, hour);
    const sunPos = sunEquatorial(time);
    samples.push({
      hour,
      sun: bodyAltitude(time, sunPos.ra, sunPos.dec, sky.lat, sky.lon),
      moon: toDeg(moonAltitude(time, sky.lat, sky.lon)),
    });
  }
  const width = 320;
  const height = 168;
  const plot = { left: 36, right: 8, top: 8, bottom: 22 };
  const plotWidth = width - plot.left - plot.right;
  const plotHeight = height - plot.top - plot.bottom;
  const yMin = -90;
  const yMax = 90;
  const xOf = (hour) => plot.left + (hour / 24) * plotWidth;
  const yOf = (alt) => plot.top + ((yMax - alt) / (yMax - yMin)) * plotHeight;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "alt-chart");
  svg.setAttribute("viewBox", "0 0 " + width + " " + height);
  svg.setAttribute("role", "img");
  const peak = (key) => Math.max(...samples.map((sample) => sample[key]));
  svg.setAttribute("aria-label", "Sun and moon altitude from midnight to midnight. Sun reaches "
    + Math.round(peak("sun")) + " degrees, moon reaches " + Math.round(peak("moon")) + " degrees.");

  const defs = document.createElementNS(SVG_NS, "defs");
  const clip = document.createElementNS(SVG_NS, "clipPath");
  clip.id = "alt-clip";
  const clipRect = document.createElementNS(SVG_NS, "rect");
  clipRect.setAttribute("x", plot.left);
  clipRect.setAttribute("y", plot.top);
  clipRect.setAttribute("width", plotWidth);
  clipRect.setAttribute("height", plotHeight);
  clip.appendChild(clipRect);
  defs.appendChild(clip);
  svg.appendChild(defs);

  [-60, -30, 0, 30, 60].forEach((alt) => {
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", plot.left);
    line.setAttribute("x2", width - plot.right);
    line.setAttribute("y1", yOf(alt));
    line.setAttribute("y2", yOf(alt));
    line.setAttribute("class", alt === 0 ? "horizon" : "grid");
    svg.appendChild(line);
    if (alt % 60 === 0) {
      const label = document.createElementNS(SVG_NS, "text");
      label.setAttribute("x", plot.left - 5);
      label.setAttribute("y", yOf(alt));
      label.setAttribute("text-anchor", "end");
      label.setAttribute("dominant-baseline", "middle");
      label.textContent = (alt < 0 ? "−" + Math.abs(alt) : String(alt)) + "°";
      svg.appendChild(label);
    }
  });

  [0, 6, 12, 18, 24].forEach((hour) => {
    const label = document.createElementNS(SVG_NS, "text");
    label.setAttribute("class", "axis");
    label.setAttribute("x", xOf(hour));
    label.setAttribute("y", height - 6);
    label.setAttribute("text-anchor", hour === 0 ? "start" : hour === 24 ? "end" : "middle");
    label.textContent = axisHour(hour % 24);
    svg.appendChild(label);
  });

  const sunLine = document.createElementNS(SVG_NS, "path");
  sunLine.setAttribute("class", "sun-line");
  sunLine.setAttribute("clip-path", "url(#alt-clip)");
  sunLine.setAttribute("d", wavePath(samples, "sun", xOf, yOf));
  const moonLine = document.createElementNS(SVG_NS, "path");
  moonLine.setAttribute("class", "moon-line");
  moonLine.setAttribute("clip-path", "url(#alt-clip)");
  moonLine.setAttribute("d", wavePath(samples, "moon", xOf, yOf));
  svg.append(sunLine, moonLine);

  if (sameDay(date, today)) {
    const hour = localDecimalHour(new Date());
    const time = localInstant(date, hour);
    const sunPos = sunEquatorial(time);
    const mark = document.createElementNS(SVG_NS, "line");
    mark.setAttribute("class", "now");
    mark.setAttribute("x1", xOf(hour));
    mark.setAttribute("x2", xOf(hour));
    mark.setAttribute("y1", plot.top);
    mark.setAttribute("y2", plot.top + plotHeight);
    svg.appendChild(mark);
    const sunDot = document.createElementNS(SVG_NS, "circle");
    sunDot.setAttribute("class", "now-sun");
    sunDot.setAttribute("cx", xOf(hour));
    sunDot.setAttribute("cy", yOf(bodyAltitude(time, sunPos.ra, sunPos.dec, sky.lat, sky.lon)));
    sunDot.setAttribute("r", 2.6);
    const moonDot = document.createElementNS(SVG_NS, "circle");
    moonDot.setAttribute("class", "now-moon");
    moonDot.setAttribute("cx", xOf(hour));
    moonDot.setAttribute("cy", yOf(toDeg(moonAltitude(time, sky.lat, sky.lon))));
    moonDot.setAttribute("r", 2.6);
    svg.append(sunDot, moonDot);
  }
  return svg;
}

function wavePath(samples, key, xOf, yOf) {
  return samples.map((sample, index) => (
    (index === 0 ? "M" : "L") + round(xOf(sample.hour)) + " " + round(yOf(sample[key]))
  )).join(" ");
}

function axisHour(hour) {
  const clock = new Date(Date.UTC(2000, 0, 1, hour, 0, 0));
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", timeZone: "UTC" }).format(clock);
}

function localDecimalHour(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: sky.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date).map((part) => [part.type, part.value]));
  return (+parts.hour % 24) + (+parts.minute) / 60;
}

function legendKey(event) {
  if (event.type === "moon") return event.phase;
  if (event.type === "season") return event.season;
  if (event.type === "meteor") return "meteor";
  if (event.type === "eclipse") return event.kind;
  return "";
}

const activeMarks = new Set();

function paintLegend() {
  const phases = { new: 0, first: 0.25, full: 0.5, last: 0.75 };
  document.querySelectorAll(".glyph").forEach((slot) => {
    const kind = slot.dataset.glyph;
    const icon = kind === "equinox" || kind === "solstice"
      ? seasonSvg(kind)
      : kind === "meteor"
        ? meteorSvg()
        : kind === "solar" || kind === "lunar"
          ? eclipseSvg(kind)
          : phaseDisk(phases[kind]);
    slot.replaceChildren(icon);
  });
  document.querySelector(".legend").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !button.dataset.mark) return;
    const mark = button.dataset.mark;
    if (activeMarks.has(mark)) activeMarks.delete(mark);
    else activeMarks.add(mark);
    button.setAttribute("aria-pressed", String(activeMarks.has(mark)));
    applyMarkFilter();
  });
}

function applyMarkFilter() {
  const filtering = activeMarks.size > 0;
  cal.classList.toggle("is-filtering", filtering);
  cal.querySelectorAll(".day:not(.is-outside)").forEach((day) => {
    const marks = day.dataset.marks ? day.dataset.marks.split(" ") : [];
    day.classList.toggle("is-hit", filtering && marks.some((mark) => activeMarks.has(mark)));
  });
}

function phaseDisk(phase) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const lit = moonLitPath(phase, 8, 8, 6.2, sky.lat >= 0);
  svg.innerHTML = [
    '<circle cx="8" cy="8" r="6.2" fill="#10141c"/>',
    lit ? '<path fill="#fffaf0" d="' + lit + '"/>' : "",
    '<circle cx="8" cy="8" r="6.2" fill="none" stroke="#1c1915" stroke-width="0.7"/>',
  ].join("");
  return svg;
}

function iconFor(event) {
  if (event.type === "meteor") return meteorSvg();
  if (event.type === "eclipse") return eclipseSvg(event.kind);
  return seasonSvg(event.season);
}

function meteorSvg() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("mark-meteor");
  svg.innerHTML = '<path d="M1.5 12.5 9 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="10.2" cy="5.2" r="1.7" fill="currentColor"/>';
  return svg;
}

function eclipseSvg(kind) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add(kind === "lunar" ? "mark-lunar" : "mark-solar");
  svg.innerHTML = kind === "lunar"
    ? '<circle cx="8" cy="8" r="5.2" fill="#9a4034"/><path fill="#10141c" d="M8 2.8a5.2 5.2 0 0 0 0 10.4 4.1 5.2 0 0 1 0-10.4z"/>'
    : '<circle cx="8" cy="8" r="5.2" fill="#f0a800"/><circle cx="8" cy="8" r="3.5" fill="#10141c"/>';
  return svg;
}

function seasonSvg(season) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("mark-season");
  svg.innerHTML = season === "equinox"
    ? '<circle cx="8" cy="8" r="3.15" fill="none" stroke="currentColor" stroke-width="1.45"/><path d="M8 2.1v3.1M8 10.8v3.1M2.1 8h3.1M10.8 8h3.1" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>'
    : '<path fill="currentColor" d="M8 1.4 9.15 6.85 14.6 8 9.15 9.15 8 14.6 6.85 9.15 1.4 8 6.85 6.85Z"/>';
  return svg;
}

function dayKey(date) {
  return date.getFullYear() + "-" + date.getMonth() + "-" + date.getDate();
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function zoneOffsetHours(date, timeZone) {
  const utcNoon = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0));
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(utcNoon).map((part) => [part.type, part.value]));
  const zonedAsUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return (zonedAsUtc - utcNoon.getTime()) / 3600000;
}

function noonOf(date) {
  const offset = zoneOffsetHours(date, sky.timeZone);
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0) - offset * 3600000);
}

function sunTimes(date) {
  const { lat, lon } = sky;
  const zenith = 90.8333;
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  const day = date.getDate();
  const n1 = Math.floor(275 * month / 9);
  const n2 = Math.floor((month + 9) / 12);
  const n3 = 1 + Math.floor((year - 4 * Math.floor(year / 4) + 2) / 3);
  const n = n1 - n2 * n3 + day - 30;
  const lngHour = lon / 15;
  const localOffset = zoneOffsetHours(date, sky.timeZone);

  function one(isRise) {
    const t = n + ((isRise ? 6 : 18) - lngHour) / 24;
    const anomaly = (0.9856 * t) - 3.289;
    let ecliptic = anomaly
      + (1.916 * Math.sin(toRad(anomaly)))
      + (0.020 * Math.sin(toRad(2 * anomaly)))
      + 282.634;
    ecliptic = norm360(ecliptic);
    let rightAscension = toDeg(Math.atan(0.91764 * Math.tan(toRad(ecliptic))));
    rightAscension = norm360(rightAscension);
    const eclipticQuadrant = Math.floor(ecliptic / 90) * 90;
    const ascensionQuadrant = Math.floor(rightAscension / 90) * 90;
    rightAscension = (rightAscension + (eclipticQuadrant - ascensionQuadrant)) / 15;
    const sinDec = 0.39782 * Math.sin(toRad(ecliptic));
    const cosDec = Math.cos(Math.asin(sinDec));
    const cosHour = (Math.cos(toRad(zenith)) - sinDec * Math.sin(toRad(lat)))
      / (cosDec * Math.cos(toRad(lat)));
    if (cosHour > 1) return { polar: "night" };
    if (cosHour < -1) return { polar: "day" };
    const hourAngle = (isRise ? 360 - toDeg(Math.acos(cosHour)) : toDeg(Math.acos(cosHour))) / 15;
    const universal = norm24(hourAngle + rightAscension - (0.06571 * t) - 6.622 - lngHour);
    return norm24(universal + localOffset);
  }

  const sunrise = one(true);
  const sunset = one(false);
  // Near a pole the rise and set guesses can disagree: one returns a clock
  // time while the other says the sun never crosses the horizon.
  if (isHour(sunrise) && isHour(sunset)) return { sunrise, sunset };
  return sunTimesFromAltitude(date);
}

function isHour(value) {
  return typeof value === "number" && Number.isFinite(value);
}

// Geometric altitude of the sun's center. The rise/set equation treats the
// sun as up once refraction lifts it to −0.833°.
function sunAltitude(date, hour) {
  const time = localInstant(date, hour);
  const sun = sunEquatorial(time);
  return bodyAltitude(time, sun.ra, sun.dec, sky.lat, sky.lon);
}

function sunTimesFromAltitude(date) {
  const horizon = -0.8333;
  const step = 0.25;
  const up = (altitude) => altitude > horizon;
  const samples = [];
  for (let hour = 0; hour <= 24; hour += step) {
    const mark = Math.min(hour, 24);
    samples.push([mark, sunAltitude(date, mark)]);
  }
  const crossings = [];
  for (let i = 1; i < samples.length; i += 1) {
    const [h0, a0] = samples[i - 1];
    const [h1, a1] = samples[i];
    if (up(a0) === up(a1)) continue;
    let lo = h0;
    let hi = h1;
    let alo = a0;
    for (let k = 0; k < 16; k += 1) {
      const mid = (lo + hi) / 2;
      const amid = sunAltitude(date, mid);
      if (up(alo) === up(amid)) {
        lo = mid;
        alo = amid;
      } else {
        hi = mid;
      }
    }
    crossings.push({ hour: (lo + hi) / 2, rise: !up(a0) });
  }
  const sunrise = crossings.find((crossing) => crossing.rise);
  const sunset = crossings.find((crossing) => !crossing.rise);
  if (!sunrise && !sunset) return { polar: up(samples[0][1]) ? "day" : "night" };
  return {
    sunrise: sunrise ? sunrise.hour : undefined,
    sunset: sunset ? sunset.hour : undefined,
  };
}

function sunSummary(sun) {
  if (sun.polar === "day") return "daylight all day";
  if (sun.polar === "night") return "night all day";
  const rise = isHour(sun.sunrise);
  const set = isHour(sun.sunset);
  if (rise && set && sun.sunset < sun.sunrise) {
    return "sunset " + formatHour(sun.sunset) + ", sunrise " + formatHour(sun.sunrise);
  }
  if (rise && set) return "sunrise " + formatHour(sun.sunrise) + ", sunset " + formatHour(sun.sunset);
  if (rise) return "sunrise " + formatHour(sun.sunrise) + ", no sunset";
  if (set) return "no sunrise, sunset " + formatHour(sun.sunset);
  return "night all day";
}

function sunFacts(sun) {
  if (sun.polar === "day") return [["Sun", "up all day"]];
  if (sun.polar === "night") return [["Sun", "down all day"]];
  const rise = ["Sunrise", isHour(sun.sunrise) ? formatHour(sun.sunrise) : "none"];
  const set = ["Sunset", isHour(sun.sunset) ? formatHour(sun.sunset) : "none"];
  if (isHour(sun.sunrise) && isHour(sun.sunset) && sun.sunset < sun.sunrise) return [set, rise];
  return [rise, set];
}

function sunSpans(sun) {
  if (sun.polar === "day") return [[0, 24]];
  if (sun.polar === "night") return [];
  const rise = isHour(sun.sunrise);
  const set = isHour(sun.sunset);
  if (rise && set && sun.sunset < sun.sunrise) return [[0, sun.sunset], [sun.sunrise, 24]];
  if (rise && set) return [[sun.sunrise, sun.sunset]];
  if (rise) return [[sun.sunrise, 24]];
  if (set) return [[0, sun.sunset]];
  return [];
}

function moonPhase(date) {
  const julian = date.getTime() / 86400000 + 2440587.5;
  const centuries = (julian - 2451545.0) / 36525;
  const elongation = 297.8501921
    + 445267.1114034 * centuries
    - 0.0018819 * centuries * centuries
    + (centuries ** 3) / 545868;
  return norm360(elongation) / 360;
}

function phaseName(phase) {
  const names = [
    [0.03, "New moon"],
    [0.22, "Waxing crescent"],
    [0.28, "First quarter"],
    [0.47, "Waxing gibbous"],
    [0.53, "Full moon"],
    [0.72, "Waning gibbous"],
    [0.78, "Last quarter"],
    [0.97, "Waning crescent"],
  ];
  for (const [limit, name] of names) {
    if (phase < limit) return name;
  }
  return "New moon";
}

function moonLabel(moon) {
  if (moon.alwaysUp) return "moon up all day";
  if (moon.alwaysDown) return "moon down all day";
  return moon.events.map((event) => (event.rise ? "moonrise " : "moonset ") + formatHour(event.hour)).join(", ");
}

function moonTimes(date) {
  const lat = sky.lat;
  const lon = sky.lon;
  const at = (hour) => moonAltitude(localInstant(date, hour), lat, lon);
  const step = 0.25;
  const samples = [];
  for (let hour = 0; hour <= 24; hour += step) samples.push([Math.min(hour, 24), at(Math.min(hour, 24))]);
  const crossings = [];
  for (let i = 1; i < samples.length; i += 1) {
    const [h0, a0] = samples[i - 1];
    const [h1, a1] = samples[i];
    if ((a0 < 0 && a1 >= 0) || (a0 >= 0 && a1 < 0)) {
      let lo = h0;
      let hi = h1;
      let alo = a0;
      for (let k = 0; k < 14; k += 1) {
        const mid = (lo + hi) / 2;
        const amid = at(mid);
        if ((alo < 0 && amid < 0) || (alo >= 0 && amid >= 0)) {
          lo = mid;
          alo = amid;
        } else {
          hi = mid;
        }
      }
      crossings.push({ hour: (lo + hi) / 2, rise: a0 < 0 });
    }
  }
  const intervals = [];
  let cursor = samples[0][1] >= 0 ? 0 : null;
  crossings.forEach((crossing) => {
    if (crossing.rise) cursor = crossing.hour;
    else if (cursor !== null) {
      intervals.push([cursor, crossing.hour]);
      cursor = null;
    }
  });
  if (cursor !== null) intervals.push([cursor, 24]);
  return {
    intervals,
    events: crossings,
    alwaysUp: intervals.length === 1 && intervals[0][0] === 0 && intervals[0][1] === 24,
    alwaysDown: intervals.length === 0,
  };
}

function localInstant(date, hour) {
  const offset = zoneOffsetHours(date, sky.timeZone);
  const whole = Math.floor(hour);
  const minute = (hour - whole) * 60;
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), whole, 0, 0) + minute * 60000 - offset * 3600000);
}

function daysSinceJ2000(date) {
  return date.getTime() / 86400000 - 0.5 + 2440588 - 2451545;
}

function sunEquatorial(date) {
  const days = daysSinceJ2000(date);
  const anomaly = toRad((357.529 + 0.98560028 * days) % 360);
  const meanLongitude = toRad((280.459 + 0.98564736 * days) % 360);
  const longitude = meanLongitude + toRad(1.915) * Math.sin(anomaly) + toRad(0.020) * Math.sin(2 * anomaly);
  const tilt = toRad(23.439 - 0.00000036 * days);
  return {
    ra: toDeg(Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude))),
    dec: toDeg(Math.asin(Math.sin(tilt) * Math.sin(longitude))),
  };
}

function bodyAltitude(date, raDeg, decDeg, lat, lon) {
  const hourAngle = siderealTime(daysSinceJ2000(date), toRad(-lon)) - toRad(raDeg);
  const phi = toRad(lat);
  const dec = toRad(decDeg);
  return toDeg(Math.asin(
    Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hourAngle)
  ));
}

function moonAltitude(date, lat, lon) {
  const lw = toRad(-lon);
  const phi = toRad(lat);
  const days = date.getTime() / 86400000 - 0.5 + 2440588 - 2451545;
  const coords = moonCoords(days);
  const hourAngle = siderealTime(days, lw) - coords.ra;
  const height = Math.asin(Math.sin(phi) * Math.sin(coords.dec) + Math.cos(phi) * Math.cos(coords.dec) * Math.cos(hourAngle));
  const parallax = Math.asin(6378.14 / coords.dist);
  return height - (0.7275 * parallax - toRad(0.566));
}

function moonCoords(days) {
  const ecliptic = toRad(218.316 + 13.176396 * days);
  const anomaly = toRad(134.963 + 13.064993 * days);
  const node = toRad(93.272 + 13.229350 * days);
  const longitude = ecliptic + toRad(6.289) * Math.sin(anomaly);
  const latitude = toRad(5.128) * Math.sin(node);
  const obliquity = toRad(23.4397);
  return {
    ra: Math.atan2(Math.sin(longitude) * Math.cos(obliquity) - Math.tan(latitude) * Math.sin(obliquity), Math.cos(longitude)),
    dec: Math.asin(Math.sin(latitude) * Math.cos(obliquity) + Math.cos(latitude) * Math.sin(obliquity) * Math.sin(longitude)),
    dist: 385001 - 20905 * Math.cos(anomaly),
  };
}

function siderealTime(days, westLongitude) {
  return toRad(280.16 + 360.9856235 * days) - westLongitude;
}

function formatHour(hour) {
  if (!isHour(hour)) return "—";
  const minutes = Math.round(hour * 60);
  const clock = new Date(2000, 0, 1, Math.floor(minutes / 60) % 24, ((minutes % 60) + 60) % 60);
  if (Number.isNaN(clock.getTime())) return "—";
  return clockTime.format(clock);
}

function formatInstant(date) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: sky.timeZone,
  }).format(date);
}

function moonMark(phase, northern) {
  const wrap = document.createElement("span");
  wrap.className = "moon-mark";
  wrap.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const lit = moonLitPath(phase, 12, 12, 10, northern);
  svg.innerHTML = [
    '<circle class="moon-dark" cx="12" cy="12" r="10"/>',
    lit ? '<path class="moon-lit" d="' + lit + '"/>' : "",
    '<circle class="moon-rim" cx="12" cy="12" r="10"/>',
  ].join("");
  wrap.appendChild(svg);
  return wrap;
}

function dayDial(sun, moon, phase, northern) {
  const wrap = document.createElement("span");
  wrap.className = "dial";
  wrap.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const lit = moonLitPath(phase, 12, 12, 3.6, northern);
  svg.innerHTML = [
    '<circle class="moon-dark" cx="12" cy="12" r="3.6"/>',
    lit ? '<path class="moon-lit" d="' + lit + '"/>' : "",
    '<circle class="moon-rim" cx="12" cy="12" r="3.6"/>',
  ].join("");
  const bands = document.createElement("span");
  bands.className = "bands";
  sunSpans(sun).forEach((span) => bands.appendChild(bandMark(span, "daylight")));
  moon.intervals.forEach((span) => bands.appendChild(bandMark(span, "moon-arc")));
  wrap.append(svg, bands);
  return wrap;
}

function bandMark(span, className) {
  const mark = document.createElement("span");
  mark.className = "band " + className;
  mark.style.left = (span[0] / 24) * 100 + "%";
  mark.style.width = ((span[1] - span[0]) / 24) * 100 + "%";
  return mark;
}

function moonLitPath(phase, cx, cy, radius, northern) {
  const turn = ((phase % 1) + 1) % 1;
  if (turn < 0.005 || turn > 0.995) return "";
  if (Math.abs(turn - 0.5) < 0.005) {
    return "M " + (cx - radius) + " " + cy
      + " A " + radius + " " + radius + " 0 1 1 " + (cx + radius) + " " + cy
      + " A " + radius + " " + radius + " 0 1 1 " + (cx - radius) + " " + cy;
  }
  const rightLit = northern ? turn < 0.5 : turn >= 0.5;
  const bulge = Math.cos(turn * 2 * Math.PI);
  const rx = Math.max(Math.abs(bulge) * radius, 0.01);
  const outerSweep = rightLit ? 1 : 0;
  const innerSweep = rightLit === (bulge >= 0) ? 0 : 1;
  const top = cx + " " + (cy - radius);
  const bottom = cx + " " + (cy + radius);
  return "M " + top
    + " A " + radius + " " + radius + " 0 0 " + outerSweep + " " + bottom
    + " A " + round(rx) + " " + radius + " 0 0 " + innerSweep + " " + top;
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function toRad(degrees) {
  return degrees * Math.PI / 180;
}

function toDeg(radians) {
  return radians * 180 / Math.PI;
}

function norm360(degrees) {
  return ((degrees % 360) + 360) % 360;
}

function norm24(hours) {
  return ((hours % 24) + 24) % 24;
}

const SKY_KEY = "astrocal-sky";
const autoLocation = new AbortController();
const savedSky = loadSky();
const sky = savedSky ?? {
  name: "Van Buren, MO",
  lat: 37.00361,
  lon: -91.01528,
  timeZone: "America/Chicago",
};
poster = new URLSearchParams(location.search).has("poster");
if (poster) {
  document.documentElement.classList.add("poster");
  yearEl.disabled = true;
  document.getElementById("year-prev").hidden = true;
  document.getElementById("year-next").hidden = true;
}
paintYearControls();
paintWhere();
eventsByDay = indexSkyEvents();
paintLegend();
paintYear(year);
if (!poster) {
  show(today);
  document.getElementById("print").addEventListener("click", () => {
    autoLocation.abort();
    const button = document.getElementById("print");
    const format = document.getElementById("print-format").value;
    const tab = window.open("about:blank", "_blank");
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Preparing";
    const build = format === "months"
      ? buildMonthsPdf()
      : format === "quarters"
        ? buildQuartersPdf()
        : format === "halves"
          ? buildHalvesPdf()
          : buildPosterPdf();
    const suffix = format === "months"
      ? "-months"
      : format === "quarters"
        ? "-quarters"
        : format === "halves"
          ? "-halves"
          : "";
    build.then((blob) => {
      const url = URL.createObjectURL(blob);
      if (tab) tab.location = url;
      else downloadBlob(blob, "astrocal-" + year + suffix + ".pdf");
      button.textContent = label;
    }).catch(() => {
      if (tab) tab.close();
      button.textContent = label;
      show(today);
      statusEl.append(" · couldn’t build the PDF");
    }).finally(() => {
      button.disabled = false;
    });
  });
}

function downloadBlob(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
}

function buildPosterSheet() {
  const sheet = document.createElement("div");
  sheet.className = "poster-sheet";
  sheet.setAttribute("aria-hidden", "true");
  const header = document.createElement("header");
  header.className = "top";
  const brand = document.createElement("div");
  brand.className = "brand";
  const title = document.createElement("h1");
  title.textContent = String(year);
  const place = document.createElement("p");
  place.className = "where";
  place.textContent = sky.name;
  brand.append(title, place);
  header.append(brand, document.querySelector(".legend").cloneNode(true));
  const grid = document.createElement("main");
  grid.className = "year";
  sheet.append(header, grid);
  const previous = poster;
  poster = true;
  try {
    paintYear(year, grid);
  } finally {
    poster = previous;
  }
  return sheet;
}

function buildPosterPdf() {
  return document.fonts.ready.then(async () => {
    const page = await renderSheetToPage(buildPosterSheet(), 18 * 72, 12 * 72);
    return new Blob([jpegsToPdf([page])], { type: "application/pdf" });
  });
}

function buildMonthSheet(month) {
  const sheet = document.createElement("div");
  sheet.className = "month-sheet";
  sheet.setAttribute("aria-hidden", "true");
  const header = document.createElement("header");
  header.className = "top";
  const brand = document.createElement("div");
  brand.className = "brand";
  const title = document.createElement("h1");
  title.textContent = monthTitle.format(new Date(year, month, 1));
  const place = document.createElement("p");
  place.className = "where";
  place.textContent = sky.name;
  brand.append(title, place);
  header.append(brand, document.querySelector(".legend").cloneNode(true));
  const wrap = document.createElement("div");
  wrap.className = "cal-wrap";
  const grid = document.createElement("div");
  grid.className = "cal";
  const weeks = quarterWeeks(year, [month]);
  const dayIn = Math.min(10 / 7, 6.3 / weeks.length);
  grid.style.width = (dayIn * 7) + "in";
  wrap.appendChild(grid);
  sheet.append(header, wrap);
  const previous = poster;
  poster = true;
  try {
    paintQuarter(grid, year, [month]);
  } finally {
    poster = previous;
  }
  return sheet;
}

function buildMonthsPdf() {
  return document.fonts.ready.then(async () => {
    const pages = [];
    const pageWidth = 11 * 72;
    const pageHeight = 8.5 * 72;
    for (let month = 0; month < 12; month += 1) {
      const page = await renderSheetToPage(buildMonthSheet(month), pageWidth, pageHeight);
      pages.push(page);
    }
    return new Blob([jpegsToPdf(pages)], { type: "application/pdf" });
  });
}

function buildQuarterSheet(quarterMonths) {
  const sheet = document.createElement("div");
  sheet.className = "quarter-sheet";
  sheet.setAttribute("aria-hidden", "true");
  const header = document.createElement("header");
  header.className = "top";
  const brand = document.createElement("div");
  brand.className = "brand";
  const title = document.createElement("h1");
  title.textContent = MONTHS[quarterMonths[0]] + "–" + MONTHS[quarterMonths[quarterMonths.length - 1]] + " " + year;
  const place = document.createElement("p");
  place.className = "where";
  place.textContent = sky.name;
  brand.append(title, place);
  header.append(brand, document.querySelector(".legend").cloneNode(true));
  const wrap = document.createElement("div");
  wrap.className = "cal-wrap";
  const grid = document.createElement("div");
  grid.className = "cal";
  const weeks = quarterWeeks(year, quarterMonths);
  const sidebarIn = 0.4;
  const dayIn = Math.min((7.5 - sidebarIn) / 7, 8.8 / weeks.length);
  grid.style.width = (sidebarIn + dayIn * 7) + "in";
  wrap.appendChild(grid);
  sheet.append(header, wrap);
  const previous = poster;
  poster = true;
  try {
    paintQuarter(grid, year, quarterMonths);
  } finally {
    poster = previous;
  }
  return sheet;
}

function buildQuartersPdf() {
  return document.fonts.ready.then(async () => {
    const pages = [];
    const pageWidth = 8.5 * 72;
    const pageHeight = 11 * 72;
    for (const quarterMonths of QUARTERS) {
      const page = await renderSheetToPage(buildQuarterSheet(quarterMonths), pageWidth, pageHeight);
      pages.push(page);
    }
    return new Blob([jpegsToPdf(pages)], { type: "application/pdf" });
  });
}

function buildHalfSheet(quartersPair) {
  const sheet = document.createElement("div");
  sheet.className = "half-sheet";
  sheet.setAttribute("aria-hidden", "true");
  const header = document.createElement("header");
  header.className = "top";
  const brand = document.createElement("div");
  brand.className = "brand";
  const title = document.createElement("h1");
  const first = quartersPair[0][0];
  const last = quartersPair[1][quartersPair[1].length - 1];
  title.textContent = MONTHS[first] + "–" + MONTHS[last] + " " + year;
  const place = document.createElement("p");
  place.className = "where";
  place.textContent = sky.name;
  brand.append(title, place);
  header.append(brand, document.querySelector(".legend").cloneNode(true));
  sheet.appendChild(header);
  const row = document.createElement("div");
  row.className = "half-row";
  const previous = poster;
  poster = true;
  try {
    quartersPair.forEach((quarterMonths) => {
      const wrap = document.createElement("div");
      wrap.className = "cal-wrap";
      const grid = document.createElement("div");
      grid.className = "cal";
      const weeks = quarterWeeks(year, quarterMonths);
      const sidebarIn = 0.28;
      const quarterW = 3.45;
      const availH = 9;
      const dayIn = Math.min((quarterW - sidebarIn) / 7, availH / weeks.length);
      grid.style.width = (sidebarIn + dayIn * 7) + "in";
      wrap.appendChild(grid);
      row.appendChild(wrap);
      paintQuarter(grid, year, quarterMonths);
    });
  } finally {
    poster = previous;
  }
  sheet.appendChild(row);
  return sheet;
}

function buildHalvesPdf() {
  return document.fonts.ready.then(async () => {
    const pages = [];
    const pageWidth = 8.5 * 72;
    const pageHeight = 11 * 72;
    const halves = [[QUARTERS[0], QUARTERS[1]], [QUARTERS[2], QUARTERS[3]]];
    for (const pair of halves) {
      const page = await renderSheetToPage(buildHalfSheet(pair), pageWidth, pageHeight);
      pages.push(page);
    }
    return new Blob([jpegsToPdf(pages)], { type: "application/pdf" });
  });
}

async function renderSheetToPage(sheet, pageWidth, pageHeight) {
  const holder = document.createElement("div");
  holder.className = "sheet-holder";
  holder.appendChild(sheet);
  document.body.appendChild(holder);
  try {
    const background = sheet.classList.contains("poster-sheet") ? "#f4f0e7" : "#ffffff";
    const { default: html2canvas } = await import("html2canvas");
    const canvas = await html2canvas(sheet, {
      scale: 2,
      backgroundColor: background,
      width: sheet.clientWidth,
      height: sheet.clientHeight,
      windowWidth: sheet.clientWidth,
      windowHeight: sheet.clientHeight,
      logging: false,
    });
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("empty"))), "image/jpeg", 0.95);
    });
    const jpeg = new Uint8Array(await blob.arrayBuffer());
    return { jpeg, imageWidth: canvas.width, imageHeight: canvas.height, pageWidth, pageHeight };
  } finally {
    holder.remove();
  }
}

function jpegsToPdf(pages) {
  const enc = new TextEncoder();
  const N = pages.length;
  const pageObj = (i) => 3 + i;
  const contentObj = (i) => 3 + N + i;
  const imageObj = (i) => 3 + 2 * N + i;
  const objects = [];
  objects.push(enc.encode("<< /Type /Catalog /Pages 2 0 R >>"));
  const kids = pages.map((_, i) => pageObj(i) + " 0 R").join(" ");
  objects.push(enc.encode("<< /Type /Pages /Kids [" + kids + "] /Count " + N + " >>"));
  pages.forEach((page, i) => {
    objects.push(enc.encode(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + page.pageWidth + " " + page.pageHeight
      + "] /Contents " + contentObj(i) + " 0 R /Resources << /XObject << /Im0 " + imageObj(i) + " 0 R >> >> >>"
    ));
  });
  pages.forEach((page, i) => {
    const content = enc.encode("q " + page.pageWidth + " 0 0 " + page.pageHeight + " 0 0 cm /Im0 Do Q\n");
    objects.push(concatBytes([
      enc.encode("<< /Length " + content.length + " >>\nstream\n"),
      content,
      enc.encode("endstream"),
    ]));
  });
  pages.forEach((page) => {
    objects.push(concatBytes([
      enc.encode("<< /Type /XObject /Subtype /Image /Width " + page.imageWidth
        + " /Height " + page.imageHeight + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + page.jpeg.length + " >>\nstream\n"),
      page.jpeg,
      enc.encode("\nendstream"),
    ]));
  });
  const chunks = [enc.encode("%PDF-1.4\n")];
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    chunks.push(enc.encode((index + 1) + " 0 obj\n"));
    chunks.push(body);
    chunks.push(enc.encode("\nendobj\n"));
  });
  const xrefAt = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  let xref = "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (let index = 1; index < offsets.length; index += 1) {
    xref += String(offsets[index]).padStart(10, "0") + " 00000 n \n";
  }
  xref += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefAt + "\n%%EOF";
  chunks.push(enc.encode(xref));
  return concatBytes(chunks);
}

function concatBytes(chunks) {
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  chunks.forEach((chunk) => {
    out.set(chunk, offset);
    offset += chunk.length;
  });
  return out;
}

function loadSky() {
  try {
    const saved = JSON.parse(localStorage.getItem(SKY_KEY) || "null");
    if (!saved || typeof saved !== "object") return null;
    const lat = Number(saved.lat);
    const lon = Number(saved.lon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
    const timeZone = usableZone(saved.timeZone);
    if (!timeZone) return null;
    const name = typeof saved.name === "string" && saved.name.trim()
      ? saved.name.trim().slice(0, 80)
      : formatCoords(lat, lon);
    return { name, lat, lon, timeZone };
  } catch {
    return null;
  }
}

function paintWhere() {
  whereEl.textContent = poster ? sky.name : "Daylight for " + sky.name;
  if (!poster) whereEl.setAttribute("aria-label", "Set location. Currently " + sky.name + ".");
}

function applySkyChange() {
  paintWhere();
  eventsByDay = indexSkyEvents();
  closePopover(false);
  paintYear(year);
  if (!poster) show(today);
}

function indexSkyEvents() {
  const events = eventsForYear(year);
  if (today.getFullYear() !== year) events.push(...eventsForYear(today.getFullYear()));
  return indexEvents(events.filter(seenFromHere).map(forThisSky));
}

function paintYearControls() {
  yearEl.textContent = String(year);
  document.title = poster ? year + " · " + sky.name : "Astrocal · " + year;
  if (poster) return;
  yearEl.setAttribute("aria-label", "Set the year. Currently " + year + ".");
  document.getElementById("year-prev").disabled = year <= YEAR_MIN;
  document.getElementById("year-next").disabled = year >= YEAR_MAX;
}

function rememberYear() {
  try {
    localStorage.setItem(YEAR_KEY, String(year));
  } catch {
    // Private browsing can refuse storage. The choice still applies this session.
  }
  const url = new URL(location.href);
  url.searchParams.set("year", String(year));
  history.replaceState(null, "", url);
}

function commitYear(next) {
  const changed = next !== year;
  year = next;
  rememberYear();
  paintYearControls();
  if (!changed) return;
  eventsByDay = indexSkyEvents();
  closePopover(false);
  paintYear(year);
  if (!poster) show(today);
}

function bindYearDialog() {
  const dialog = document.getElementById("year-dialog");
  const input = document.getElementById("year-input");
  const error = document.getElementById("year-error");
  const rangeMessage = "Enter a year from " + YEAR_MIN + " to " + YEAR_MAX + ".";
  yearEl.addEventListener("click", () => {
    closePopover(false);
    input.value = String(year);
    error.textContent = "";
    if (!dialog.open) dialog.showModal();
    input.focus();
    input.select();
  });
  document.getElementById("year-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.getElementById("year-prev").addEventListener("click", () => {
    if (year > YEAR_MIN) commitYear(year - 1);
  });
  document.getElementById("year-next").addEventListener("click", () => {
    if (year < YEAR_MAX) commitYear(year + 1);
  });
  document.getElementById("year-today").addEventListener("click", () => {
    const next = parseYear(today.getFullYear());
    if (!next) {
      error.textContent = rangeMessage;
      return;
    }
    commitYear(next);
    dialog.close();
  });
  document.getElementById("year-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const next = parseYear(input.value);
    if (!next) {
      error.textContent = rangeMessage;
      input.focus();
      return;
    }
    commitYear(next);
    dialog.close();
  });
}

function rememberSky() {
  try {
    localStorage.setItem(SKY_KEY, JSON.stringify({
      name: sky.name,
      lat: sky.lat,
      lon: sky.lon,
      timeZone: sky.timeZone,
    }));
  } catch {
    // Private browsing can refuse storage. The choice still applies this session.
  }
}

function formatCoords(lat, lon) {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  return Math.abs(lat).toFixed(2) + "°" + ns + ", " + Math.abs(lon).toFixed(2) + "°" + ew;
}

function roundCoord(value) {
  return Math.round(value * 1e5) / 1e5;
}

function normalizeLon(lon) {
  if (lon === 180 || lon === -180) return lon;
  const wrapped = ((lon + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

function formatDeg(value) {
  return roundCoord(value).toFixed(5);
}

function usableZone(zone) {
  if (typeof zone !== "string" || !zone) return "";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: zone }).format();
    return zone;
  } catch {
    return "";
  }
}

function placeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function placeSuffix(data) {
  const country = placeText(data.countryCode);
  const code = placeText(data.principalSubdivisionCode).split("-").pop();
  if ((country === "US" || country === "CA" || country === "AU") && /^[A-Z]{2,3}$/.test(code)) return code;
  const countryName = placeText(data.countryName);
  if (countryName && countryName.length <= 22) return countryName;
  const region = placeText(data.principalSubdivision);
  if (region && region.length <= 22) return region;
  return country;
}

function shortPlace(data) {
  if (!data || typeof data !== "object") return "";
  const locality = placeText(data.locality);
  const city = placeText(data.city);
  let place = locality || city;
  if (locality && city && locality !== city) place = locality.length <= city.length ? locality : city;
  if (!place) return "";
  const suffix = placeSuffix(data);
  if (!suffix || suffix.toLowerCase() === place.toLowerCase()) return place;
  return place + ", " + suffix;
}

function fetchJson(url, signal) {
  return fetch(url, { signal }).then((response) => {
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  });
}

let placeDialog;
let placeForm;
let placeMap;
let placeNote;
let placeLat;
let placeLon;
let placeLabel;
let placeZone;
let placeError;
let placeLocate;
let placeClose;
let placeSave;
let map;
let marker;
let mapZoom = 5;
let resolved = null;
let placeSeq = 0;
let placeAbort = null;
let resolveTimer = 0;
let saving = false;

function bindPlaceDialog() {
  placeDialog = document.getElementById("place-dialog");
  placeForm = document.getElementById("place-form");
  placeMap = document.getElementById("place-map");
  placeNote = document.getElementById("place-map-note");
  placeLat = document.getElementById("place-lat");
  placeLon = document.getElementById("place-lon");
  placeLabel = document.getElementById("place-label");
  placeZone = document.getElementById("place-zone");
  placeError = document.getElementById("place-error");
  placeLocate = document.getElementById("place-locate");
  placeClose = document.getElementById("place-close");
  placeSave = placeForm.querySelector(".place-save");
  whereEl.addEventListener("click", openPlaceDialog);
  placeForm.addEventListener("submit", commitPlace);
  placeClose.addEventListener("click", () => placeDialog.close());
  placeLocate.addEventListener("click", useDeviceLocation);
  placeLat.addEventListener("change", onCoordCommit);
  placeLon.addEventListener("change", onCoordCommit);
  placeDialog.addEventListener("click", (event) => {
    if (event.target === placeDialog) placeDialog.close();
  });
  placeDialog.addEventListener("cancel", (event) => {
    if (saving) event.preventDefault();
  });
  placeDialog.addEventListener("close", () => {
    clearTimeout(resolveTimer);
    placeSeq += 1;
    if (placeAbort) placeAbort.abort();
    if (map && Number.isFinite(map.getZoom())) mapZoom = map.getZoom();
    setSaving(false);
  });
}

function openPlaceDialog() {
  // A late automatic result must never replace a manual choice.
  autoLocation.abort();
  closePopover(false);
  placeError.textContent = "";
  writeCoords(sky.lat, sky.lon);
  placeLabel.textContent = sky.name;
  placeZone.textContent = sky.timeZone;
  resolved = { lat: sky.lat, lon: sky.lon, name: sky.name, timeZone: sky.timeZone };
  if (!placeDialog.open) placeDialog.showModal();
  Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]).then(([L]) => {
    if (!placeDialog.open) return;
    placeMap.hidden = false;
    if (!map) placeNote.hidden = true;
    ensureMap(L);
    requestAnimationFrame(() => {
      map.invalidateSize();
      map.setView([sky.lat, sky.lon], mapZoom);
      marker.setLatLng([sky.lat, sky.lon]);
    });
  }).catch(() => {
    placeMap.hidden = true;
    placeNote.hidden = false;
  });
}

function ensureMap(L) {
  if (map) return;
  map = L.map(placeMap, {
    zoomControl: true,
    attributionControl: true,
    worldCopyJump: true,
    minZoom: 2,
    maxZoom: 19,
  });
  map.setView([sky.lat, sky.lon], mapZoom);
  addBaseMap(L);
  marker = L.marker([sky.lat, sky.lon], {
    draggable: true,
    autoPan: true,
    icon: L.divIcon({
      className: "place-pin",
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    }),
  }).addTo(map);
  marker.on("drag", () => adoptPoint(marker.getLatLng().lat, marker.getLatLng().lng, false));
  marker.on("dragend", () => adoptPoint(marker.getLatLng().lat, marker.getLatLng().lng, true));
  map.on("click", (event) => {
    if (saving) return;
    marker.setLatLng(event.latlng);
    adoptPoint(event.latlng.lat, event.latlng.lng, true);
  });
}

function addBaseMap(L) {
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
  let timer;
  let loaded = 0;
  async function showOutlines() {
    const { outlineMap } = await import("./outline-map.js");
    if (loaded || !map.hasLayer(tiles)) return;
    outlineMap(L).addTo(map);
    tiles.remove();
    placeNote.textContent = "Showing borders only. Reload to retry the detailed map.";
    placeNote.hidden = false;
    map.invalidateSize();
  }
  function checkTiles() {
    clearTimeout(timer);
    if (!loaded) showOutlines().catch(() => { placeNote.hidden = false; });
  }
  tiles.on("loading", () => {
    clearTimeout(timer);
    loaded = 0;
    timer = setTimeout(checkTiles, 4500);
  });
  tiles.on("tileload", () => { loaded += 1; });
  tiles.on("load", checkTiles);
  tiles.addTo(map);
}

function writeCoords(lat, lon) {
  placeLat.value = formatDeg(lat);
  placeLon.value = formatDeg(lon);
}

function readInputs() {
  if (!placeLat.value.trim() || !placeLon.value.trim()) return null;
  const lat = Number(String(placeLat.value).trim());
  const lon = Number(String(placeLon.value).trim());
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
  return { lat: roundCoord(lat), lon: roundCoord(normalizeLon(lon)) };
}

function samePoint(a, b) {
  return Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5;
}

function adoptPoint(lat, lon, lookup) {
  const point = { lat: roundCoord(lat), lon: roundCoord(normalizeLon(lon)) };
  writeCoords(point.lat, point.lon);
  if (lookup) scheduleResolve(point.lat, point.lon);
}

function onCoordCommit() {
  const pick = readInputs();
  if (!pick) return;
  writeCoords(pick.lat, pick.lon);
  if (map && marker) {
    marker.setLatLng([pick.lat, pick.lon]);
    map.panTo([pick.lat, pick.lon]);
  }
  scheduleResolve(pick.lat, pick.lon);
}

function scheduleResolve(lat, lon) {
  clearTimeout(resolveTimer);
  placeError.textContent = "";
  if (saving) return;
  if (resolved && samePoint(resolved, { lat, lon }) && resolved.timeZone) {
    placeLabel.textContent = resolved.name;
    placeZone.textContent = resolved.zoneLabel || resolved.timeZone;
    return;
  }
  resolveTimer = setTimeout(() => {
    resolvePlace(lat, lon);
  }, 350);
}

function resolvePlace(lat, lon) {
  const seq = ++placeSeq;
  if (placeAbort) placeAbort.abort();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  placeAbort = controller;
  placeLabel.textContent = "Looking up…";
  placeZone.textContent = "";
  const zoneUrl = "https://timeapi.io/api/TimeZone/coordinate?latitude=" + lat + "&longitude=" + lon;
  const nameUrl = "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=" + lat
    + "&longitude=" + lon + "&localityLanguage=en";
  return Promise.allSettled([
    fetchJson(zoneUrl, controller.signal),
    fetchJson(nameUrl, controller.signal),
  ]).then(([zoneResult, nameResult]) => {
    clearTimeout(timeout);
    if (seq !== placeSeq) return null;
    const onlineZone = zoneResult.status === "fulfilled" ? usableZone(zoneResult.value?.timeZone) : "";
    const timeZone = onlineZone || usableZone(tzLookup(lat, lon));
    const named = nameResult.status === "fulfilled" ? shortPlace(nameResult.value) : "";
    const name = (named || formatCoords(lat, lon)).slice(0, 80);
    const zoneLabel = onlineZone || (timeZone && timeZone + " (estimated)");
    resolved = { lat, lon, name, timeZone, zoneLabel };
    const current = readInputs();
    if (current && samePoint(current, resolved)) {
      placeLabel.textContent = name;
      placeZone.textContent = zoneLabel;
    }
    return resolved;
  });
}

function setSaving(next) {
  saving = next;
  if (!placeSave) return;
  placeSave.disabled = next;
  placeLocate.disabled = next;
  placeClose.disabled = next;
  placeLat.disabled = next;
  placeLon.disabled = next;
  placeSave.textContent = next ? "Setting" : "Use this place";
}

function commitPlace(event) {
  event.preventDefault();
  if (saving) return;
  const pick = readInputs();
  if (!pick) {
    placeError.textContent = "Latitude must be between −90 and 90, and longitude between −180 and 180.";
    return;
  }
  placeError.textContent = "";
  clearTimeout(resolveTimer);
  setSaving(true);
  const pending = resolved && samePoint(resolved, pick) && resolved.timeZone
    ? Promise.resolve(resolved)
    : resolvePlace(pick.lat, pick.lon);
  pending.then((found) => {
    if (!placeDialog.open) return;
    if (!found || !samePoint(found, pick) || !found.timeZone) {
      placeError.textContent = "Couldn’t find the time zone for that point. Check your connection and try again.";
      return;
    }
    sky.name = found.name || formatCoords(pick.lat, pick.lon);
    sky.lat = pick.lat;
    sky.lon = pick.lon;
    sky.timeZone = found.timeZone;
    rememberSky();
    placeDialog.close();
    applySkyChange();
  }).finally(() => {
    if (!saving) return;
    setSaving(false);
  });
}

function deviceCoordinates() {
  if (!navigator.geolocation) return Promise.reject(new Error("Geolocation unavailable"));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(({ coords }) => resolve(coords), reject, {
      enableHighAccuracy: false, timeout: 8000, maximumAge: 60000,
    });
  });
}

async function detectSky() {
  const { signal } = autoLocation;
  let coords = await deviceCoordinates().catch(() => null);
  if (signal.aborted) return;
  const approximate = !coords;
  if (approximate) {
    // Omitting coordinates asks the provider to estimate the city from the IP.
    const timeout = setTimeout(() => autoLocation.abort(), 4000);
    try {
      coords = await fetchJson("https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en", signal);
    } catch {
      return; // The initial calendar remains usable without either service.
    } finally {
      clearTimeout(timeout);
    }
  }
  if (signal.aborted || !coords) return;
  const { latitude, longitude } = coords;
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) return;
  const lat = roundCoord(latitude);
  const lon = roundCoord(longitude);
  const timeZone = usableZone(tzLookup(lat, lon));
  if (!timeZone) return;
  const name = approximate ? (shortPlace(coords) || formatCoords(lat, lon)) + " (approx.)" : formatCoords(lat, lon);
  Object.assign(sky, { lat, lon, timeZone, name });
  applySkyChange();
}

async function useDeviceLocation() {
  placeError.textContent = "";
  placeLocate.disabled = true;
  const label = placeLocate.textContent;
  placeLocate.textContent = "Locating";
  try {
    const coords = await deviceCoordinates();
    if (!placeDialog.open || saving) return;
    const lat = coords.latitude;
    const lon = coords.longitude;
    if (map && marker) {
      marker.setLatLng([lat, lon]);
      map.setView([lat, lon], Math.max(map.getZoom(), 11));
    }
    adoptPoint(lat, lon, true);
  } catch {
    placeError.textContent = "Couldn’t read this device’s location. Click the map instead.";
  } finally {
    placeLocate.disabled = false;
    placeLocate.textContent = label;
  }
}

if (!poster) {
  bindPlaceDialog();
  bindYearDialog();
}
if (!savedSky) {
  if (!poster) {
    whereEl.textContent = "Finding your location…";
    whereEl.setAttribute("aria-label", "Finding your location. Click to choose a place.");
    autoLocation.signal.addEventListener("abort", paintWhere, { once: true });
  }
  detectSky().finally(paintWhere);
}

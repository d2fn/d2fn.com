(() => {
  'use strict';

  // ============ Config ============
  const CFG = {
    ssdExpirySecs: 20,
    hddExpirySecs: 60,
    ssdFileRotateSecs: 4,
    hddFileRotateSecs: 12,
    meterIntervalSecs: 0.6,
    nMeters: 4,
    particleRadius: 4,
    particleSpeedPxPerSec: 320,
    fileRowHeight: 36,
    fileBoxHeight: 28,
    autoQuerySecs: 6,
  };

  // ============ State ============
  const state = {
    playing: false,
    speed: parseFloat(document.getElementById('speed').value),
    demoTime: 0,
    particles: [],
    ssdFiles: [],
    hddFiles: [],
    nextFileId: 1,
    stats: { writesPerSec: 0, expired: 0, queries: 0 },
    recentWrites: [],
    lastSpawnTime: 0,
    autoQuery: false,
    lastAutoQuery: 0,
    chart: { samples: [] },
    rp: { phase: -1, phaseTimer: 0, phaseDuration: 3.5, cells: [] },
  };

  // ============ Read-path grid config ============
  const RP = {
    gridX: 560, gridY: 740,
    cellW: 36, cellH: 50,
    nCols: 18, nRows: 5,
    bucketIds: [0, 100, 200, 300, 400],
    hitRows: [0, 2, 3],         // buckets 0, 200, 300
    hitCols: [7, 8, 9, 10, 11], // 5 major-blocks ≈ 45 min window
    // Visual placement of meter bars within their bucket row.
    meterBars: [
      { row: 0, frac: 0.18, label: '1' },
      { row: 0, frac: 0.32, label: '2' },
      { row: 2, frac: 0.52, label: '226' },
      { row: 3, frac: 0.10, label: '301' },
    ],
    phases: [
      {
        title: 'Step 1: planner computes key set',
        detail: 'major/minor/partition alignment → deterministic block keys, no scan, no estimation',
        count: '3 buckets × 5 major-blocks = 15 keys (limit 60 — accepted)',
      },
      {
        title: 'Step 2: multiget fetches blocks from Riak',
        detail: 'RiakDriver.multiget · parallel gets · results stream through Streamer[T]',
        count: '15 blocks · ~80 KB each · ~1.2 MB fetched',
      },
      {
        title: 'Step 3: in-memory filter to requested meters',
        detail: 'block-decoded tuples kept iff meter ∈ {1, 2, 226, 301}',
        count: '4 meter rows survive across the 5 time-blocks',
      },
      {
        title: 'Step 4: categorize → retain top 10 per minute',
        detail: 'sum(ingress) / sum(egress) / sum(packets) / sum(retransmits) by (minute, ip)',
        count: 'retain top 10 per minute on retransmits/packets · CSV / chart',
      },
    ],
  };

  // ============ Paths (SVG coordinate waypoints) ============
  function meterStart() {
    const choices = [[60, 100], [80, 92], [100, 108], [80, 118]];
    return choices[Math.floor(Math.random() * choices.length)];
  }
  const COMMON_WRITE = [
    [200, 105], [340, 105], [470, 105],
  ];
  const RES_LANES = {
    '1s': { consumerOut: [605,  92], kobaIn: [700, 114], kobaOut: [860, 114], end: [990,  62] },
    '1m': { consumerOut: [605, 105], kobaIn: [700, 130], kobaOut: [860, 130], end: [990, 148] },
    '1h': { consumerOut: [605, 118], kobaIn: [700, 146], kobaOut: [860, 146], end: [990, 148] },
  };
  const RES_COLORS = { '1s': '#58a6ff', '1m': '#79c0ff', '1h': '#a371f7' };
  function writePath(res) {
    const l = RES_LANES[res];
    return [meterStart(), ...COMMON_WRITE, l.consumerOut, l.kobaIn, l.kobaOut, l.end];
  }
  const QUERY_FWD = [[110, 1220], [290, 1220], [470, 1220]];
  const MULTIGET_TO_DASH = [[470, 1220], [970, 1290]];

  // ============ DOM refs ============
  const NS = 'http://www.w3.org/2000/svg';
  const ssdFilesG = document.getElementById('ssd-files');
  const hddFilesG = document.getElementById('hdd-files');
  const particlesG = document.getElementById('particles');
  const playBtn = document.getElementById('playBtn');
  const queryBtn = document.getElementById('queryBtn');
  const resetBtn = document.getElementById('resetBtn');
  const autoQueryEl = document.getElementById('autoQuery');
  const speedEl = document.getElementById('speed');
  const statWrites = document.getElementById('statWrites');
  const statSsd = document.getElementById('statSsd');
  const statHdd = document.getElementById('statHdd');
  const statExpired = document.getElementById('statExpired');
  const statQueries = document.getElementById('statQueries');
  const statClock = document.getElementById('statClock');
  const clockText = document.getElementById('clockText');
  const chartGroup = document.getElementById('chart-svg');
  const CHART_W = 510, CHART_H = 180;

  function el(tag, attrs) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  // ============ Particle ============
  class Particle {
    constructor(type, path, color, onArrive) {
      this.type = type;
      this.path = path;
      this.color = color;
      this.segIndex = 0;
      this.progress = 0;
      this.dead = false;
      this.onArrive = onArrive || (() => {});
      this.elem = el('circle', {
        r: type === 'query' || type === 'result' ? CFG.particleRadius + 1 : CFG.particleRadius,
        fill: color,
        class: 'particle',
        opacity: '0.95',
      });
      const [x, y] = this.path[0];
      this.elem.setAttribute('cx', x);
      this.elem.setAttribute('cy', y);
      particlesG.appendChild(this.elem);
    }
    advance(dt) {
      if (this.dead) return;
      let remain = CFG.particleSpeedPxPerSec * dt;
      while (remain > 0 && this.segIndex < this.path.length - 1) {
        const [x1, y1] = this.path[this.segIndex];
        const [x2, y2] = this.path[this.segIndex + 1];
        const dx = x2 - x1, dy = y2 - y1;
        const segLen = Math.hypot(dx, dy);
        const distRemainSeg = segLen * (1 - this.progress);
        if (remain >= distRemainSeg) {
          remain -= distRemainSeg;
          this.segIndex += 1;
          this.progress = 0;
        } else {
          this.progress += remain / segLen;
          remain = 0;
        }
      }
      if (this.segIndex >= this.path.length - 1) {
        this.dead = true;
        this.onArrive(this);
      }
    }
    render() {
      if (this.dead) return;
      const [x1, y1] = this.path[this.segIndex];
      const [x2, y2] = this.path[Math.min(this.path.length - 1, this.segIndex + 1)];
      const x = x1 + (x2 - x1) * this.progress;
      const y = y1 + (y2 - y1) * this.progress;
      this.elem.setAttribute('cx', x);
      this.elem.setAttribute('cy', y);
    }
    remove() {
      if (this.elem) this.elem.remove();
    }
  }

  // ============ BitcaskFile ============
  class BitcaskFile {
    constructor(cluster, createdAt) {
      this.id = state.nextFileId++;
      this.cluster = cluster;
      this.createdAt = createdAt;
      this.removing = false;
      this.writes = 0;
      this._buildElem();
    }
    _buildElem() {
      const xLeft = this.cluster === 'ssd' ? 220 : 690;
      const w = 340;
      const h = CFG.fileBoxHeight;
      this.elem = el('g', { class: 'bitcask-file', opacity: '0' });
      this.rect = el('rect', {
        x: xLeft, y: 0, width: w, height: h, rx: 4,
        fill: '#0f1620', stroke: 'var(--border)', 'stroke-width': '1',
      });
      this.label = el('text', {
        x: xLeft + 12, y: h / 2 + 4,
        fill: 'var(--fg)', 'font-size': '11',
        'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
      });
      this.right = el('text', {
        x: xLeft + w - 12, y: h / 2 + 4,
        fill: 'var(--muted)', 'font-size': '10', 'text-anchor': 'end',
        'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
      });
      this.label.textContent = `bitcask-${String(this.id).padStart(4, '0')}.data`;
      this.right.textContent = `t=${fmtTime(this.createdAt)}`;
      this.elem.appendChild(this.rect);
      this.elem.appendChild(this.label);
      this.elem.appendChild(this.right);
      const g = this.cluster === 'ssd' ? ssdFilesG : hddFilesG;
      g.appendChild(this.elem);
      requestAnimationFrame(() => this.elem.setAttribute('opacity', '1'));
    }
    age() { return state.demoTime - this.createdAt; }
    expirySecs() { return this.cluster === 'ssd' ? CFG.ssdExpirySecs : CFG.hddExpirySecs; }
    ratio() { return Math.min(1, this.age() / this.expirySecs()); }
    isExpired() { return this.age() >= this.expirySecs(); }
    updateColors() {
      const r = this.ratio();
      let stroke = 'var(--border)';
      let fill = '#0f1620';
      let lbl = 'var(--fg)';
      if (r >= 1) { stroke = 'var(--error)'; fill = '#2a1517'; lbl = 'var(--error)'; }
      else if (r > 0.75) { stroke = 'var(--warn)'; fill = '#1f1a10'; lbl = 'var(--warn)'; }
      this.rect.setAttribute('stroke', stroke);
      this.rect.setAttribute('fill', fill);
      this.label.setAttribute('fill', lbl);
    }
    setRowIndex(idx) {
      const yTop = 308 + idx * CFG.fileRowHeight;
      this.elem.setAttribute('transform', `translate(0, ${yTop})`);
    }
    flashRead() {
      const prevStroke = this.rect.getAttribute('stroke');
      this.rect.setAttribute('stroke', 'var(--query)');
      this.rect.setAttribute('stroke-width', '2');
      setTimeout(() => {
        if (this.rect) {
          this.rect.setAttribute('stroke', prevStroke);
          this.rect.setAttribute('stroke-width', '1');
        }
      }, 320);
    }
    remove() {
      if (this.elem) {
        this.elem.setAttribute('opacity', '0');
        setTimeout(() => this.elem && this.elem.remove(), 600);
      }
    }
  }

  // ============ Spawn logic ============
  function pickResolution() {
    const r = Math.random();
    if (r < 0.55) return '1s';
    if (r < 0.85) return '1m';
    return '1h';
  }
  function spawnWriteParticle() {
    const res = pickResolution();
    const path = writePath(res);
    const cluster = res === '1s' ? 'ssd' : 'hdd';
    const p = new Particle('write_' + res, path, RES_COLORS[res], () => {
      registerWrite(cluster);
    });
    state.particles.push(p);
  }

  function registerWrite(cluster) {
    state.recentWrites.push(state.demoTime);
    const list = cluster === 'ssd' ? state.ssdFiles : state.hddFiles;
    const rotateAfter = cluster === 'ssd' ? CFG.ssdFileRotateSecs : CFG.hddFileRotateSecs;
    const top = list[0];
    if (!top || (state.demoTime - top.createdAt) > rotateAfter) {
      const f = new BitcaskFile(cluster, state.demoTime);
      list.unshift(f);
    } else {
      top.writes += 1;
    }
  }

  function issueQuery() {
    state.stats.queries += 1;
    const q = new Particle('query', [...QUERY_FWD], 'var(--query)', () => {
      // Fan-out reads: flash all visible files
      const visible = [...state.ssdFiles, ...state.hddFiles].filter(f => !f.removing && !f.isExpired());
      visible.forEach((f, i) => setTimeout(() => f.flashRead(), i * 30));
      const delay = Math.min(900, visible.length * 30 + 250);
      setTimeout(() => {
        const r = new Particle('result', [...MULTIGET_TO_DASH], 'var(--result)', () => {
          state.chart.samples.push({ t: state.demoTime, v: seasonal(state.demoTime) });
          if (state.chart.samples.length > 80) state.chart.samples.shift();
        });
        state.particles.push(r);
      }, delay);
    });
    state.particles.push(q);
  }

  // ============ Tick ============
  let lastTs = null;
  function tick(ts) {
    if (lastTs === null) lastTs = ts;
    const dtMs = ts - lastTs;
    lastTs = ts;
    if (state.playing) {
      const dt = (dtMs / 1000) * state.speed;
      state.demoTime += dt;
      // Spawn writes (one per nMeters meters at meterIntervalSecs cadence)
      const spawnEvery = CFG.meterIntervalSecs / CFG.nMeters;
      while (state.demoTime - state.lastSpawnTime >= spawnEvery) {
        state.lastSpawnTime += spawnEvery;
        spawnWriteParticle();
      }
      // Auto query
      if (state.autoQuery && state.demoTime - state.lastAutoQuery >= CFG.autoQuerySecs) {
        state.lastAutoQuery = state.demoTime;
        issueQuery();
      }
      // Advance particles
      for (const p of state.particles) {
        p.advance(dt);
        p.render();
      }
      state.particles = state.particles.filter(p => {
        if (p.dead) { p.remove(); return false; }
        return true;
      });

      // Update files (positions & colors)
      [state.ssdFiles, state.hddFiles].forEach(list => {
        list.forEach((f, idx) => {
          f.setRowIndex(idx);
          f.updateColors();
        });
        // expire any past horizon
        for (let i = list.length - 1; i >= 0; i--) {
          const f = list[i];
          if (f.isExpired() && !f.removing) {
            f.removing = true;
            state.stats.expired += 1;
            f.remove();
            setTimeout(() => {
              const idx = list.indexOf(f);
              if (idx >= 0) list.splice(idx, 1);
            }, 700);
          }
        }
      });

      // Read-path animation (section 4)
      updateReadPath(dt);

      // writes/sec
      state.recentWrites = state.recentWrites.filter(t => state.demoTime - t < 1.0);
      state.stats.writesPerSec = state.recentWrites.length;

      // Stats UI
      statWrites.textContent = state.stats.writesPerSec;
      statSsd.textContent = state.ssdFiles.length;
      statHdd.textContent = state.hddFiles.length;
      statExpired.textContent = state.stats.expired;
      statQueries.textContent = state.stats.queries;
      const c = fmtTime(state.demoTime);
      statClock.textContent = c;
      clockText.textContent = `t = ${c}`;

      drawChart();
    } else {
      lastTs = ts;
    }
    requestAnimationFrame(tick);
  }

  // ============ Chart (native SVG; mobile-Safari-safe) ============
  function drawChart() {
    while (chartGroup.firstChild) chartGroup.removeChild(chartGroup.firstChild);
    const w = CHART_W, h = CHART_H;
    // Grid lines
    for (let i = 1; i < 4; i++) {
      const y = (h - 30) * (i / 4) + 8;
      chartGroup.appendChild(el('line', {
        x1: 8, y1: y, x2: w - 8, y2: y,
        stroke: '#222b36', 'stroke-width': '1',
      }));
    }
    // Bottom axis
    chartGroup.appendChild(el('line', {
      x1: 8, y1: h - 22, x2: w - 8, y2: h - 22,
      stroke: '#30363d', 'stroke-width': '1',
    }));
    const samples = state.chart.samples;
    if (samples.length === 0) {
      const t = el('text', {
        x: 16, y: h / 2, fill: '#7d8590',
        'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
        'font-size': '12',
      });
      t.textContent = 'click "Issue Petrie query" to populate';
      chartGroup.appendChild(t);
      return;
    }
    const tStart = samples[0].t;
    const tEnd = Math.max(samples[samples.length - 1].t, tStart + 1);
    const span = tEnd - tStart;
    const pts = samples.map((s) => {
      const x = ((s.t - tStart) / span) * (w - 16) + 8;
      const y = (h - 30) - s.v * (h - 50);
      return [x, y];
    });
    // Area
    const areaPts = [[8, h - 22], ...pts, [w - 8, h - 22]];
    chartGroup.appendChild(el('polygon', {
      points: areaPts.map(p => `${p[0]},${p[1]}`).join(' '),
      fill: 'rgba(63, 185, 80, 0.15)',
    }));
    // Line
    chartGroup.appendChild(el('polyline', {
      points: pts.map(p => `${p[0]},${p[1]}`).join(' '),
      fill: 'none', stroke: '#3fb950', 'stroke-width': '2',
    }));
    // Dots
    pts.forEach(([x, y]) => {
      chartGroup.appendChild(el('circle', {
        cx: x, cy: y, r: 2.5, fill: '#3fb950',
      }));
    });
    // Range label
    const t0 = samples[0].t;
    const tN = samples[samples.length - 1].t;
    const lbl = el('text', {
      x: 12, y: h - 7, fill: '#7d8590',
      'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
      'font-size': '10',
    });
    lbl.textContent = `range: ${fmtTime(t0)} → ${fmtTime(tN)}`;
    chartGroup.appendChild(lbl);
  }

  // Seasonal value: linear combination of sine waves for an organic-looking series.
  function seasonal(t) {
    const a = 0.20 * Math.sin(2 * Math.PI * t / 47);
    const b = 0.12 * Math.sin(2 * Math.PI * t / 17 + 1.3);
    const c = 0.07 * Math.sin(2 * Math.PI * t / 7.1 + 0.7);
    const d = 0.04 * Math.sin(2 * Math.PI * t / 2.4 + 2.1);
    const noise = (Math.random() - 0.5) * 0.015;
    return Math.max(0.05, Math.min(0.95, 0.5 + a + b + c + d + noise));
  }

  // ============ Read-path grid ============
  function buildGrid() {
    const colLabelG = document.getElementById('col-labels');
    const rowLabelG = document.getElementById('row-labels');
    const cellsG = document.getElementById('grid-cells');

    // Column labels t0..tN
    for (let c = 0; c < RP.nCols; c++) {
      const t = el('text', {
        x: RP.gridX + c * RP.cellW + RP.cellW / 2,
        y: RP.gridY - 7,
        'text-anchor': 'middle',
        'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
        'font-size': '9.5',
        fill: '#7d8590',
      });
      t.textContent = `t${c}`;
      colLabelG.appendChild(t);
    }

    // Row labels (meter bucket id + range)
    RP.bucketIds.forEach((bid, r) => {
      const yCenter = RP.gridY + r * RP.cellH + RP.cellH / 2;
      const big = el('text', {
        x: 548, y: yCenter - 2,
        'text-anchor': 'end',
        'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
        'font-size': '14', 'font-weight': '600',
        fill: '#e6edf3',
      });
      big.textContent = bid;
      rowLabelG.appendChild(big);
      const sub = el('text', {
        x: 548, y: yCenter + 14,
        'text-anchor': 'end',
        'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
        'font-size': '9.5',
        fill: '#7d8590',
      });
      sub.textContent = `(${bid}, ${bid + 99})`;
      rowLabelG.appendChild(sub);
    });

    // Meter Id axis title — sits in the same top header band as "Time →"
    // and the rangeBar, well above the column labels at gridY - 7.
    const axisTitle = el('text', {
      x: 548, y: RP.gridY - 32,
      'text-anchor': 'end',
      'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
      'font-size': '10', 'font-weight': '600',
      fill: '#7d8590',
    });
    axisTitle.textContent = 'Meter Id ↓';
    rowLabelG.appendChild(axisTitle);

    // Grid cells
    state.rp.cells = [];
    for (let r = 0; r < RP.nRows; r++) {
      for (let c = 0; c < RP.nCols; c++) {
        const cell = el('rect', {
          x: RP.gridX + c * RP.cellW + 1,
          y: RP.gridY + r * RP.cellH + 1,
          width: RP.cellW - 2, height: RP.cellH - 2,
          fill: '#1a2230',
          stroke: '#222b36',
          'stroke-width': '0.5',
          rx: 2,
        });
        cell.style.transition = 'fill 0.4s, stroke 0.4s';
        cellsG.appendChild(cell);
        state.rp.cells.push({ r, c, elem: cell });
      }
    }

    // Position the "45 min window" range bar above the query columns —
    // matches the inset used by renderMeterBars so the gray window aligns
    // exactly with the actual data span (not the fetched block range).
    const rangeBar = document.getElementById('rangeBar');
    const rangeBarLabel = document.getElementById('rangeBarLabel');
    const rbLeftInset = RP.cellW * 0.55;
    const rbRightInset = RP.cellW * 0.85;
    const rbX = RP.gridX + RP.hitCols[0] * RP.cellW + rbLeftInset;
    const rbW = RP.hitCols.length * RP.cellW - rbLeftInset - rbRightInset;
    rangeBar.setAttribute('x', rbX);
    rangeBar.setAttribute('width', rbW);
    rangeBarLabel.setAttribute('x', rbX + rbW / 2);

    // Step pills (1..4) — click to jump to that phase and pause
    const pillsG = document.getElementById('stepPills');
    for (let i = 0; i < 4; i++) {
      const px = 1080 + i * 36;
      const py = 1028;
      const g = el('g', { class: 'step-pill' });
      g.addEventListener('click', () => onPillClick(i));
      const pill = el('circle', {
        cx: px, cy: py, r: 12,
        fill: '#0f1620', stroke: 'var(--border)', 'stroke-width': '1',
      });
      pill.id = `stepPill-${i}`;
      g.appendChild(pill);
      const num = el('text', {
        x: px, y: py + 4,
        'text-anchor': 'middle',
        'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
        'font-size': '11', 'font-weight': '600',
        fill: '#7d8590',
      });
      num.textContent = String(i + 1);
      num.id = `stepPillTxt-${i}`;
      g.appendChild(num);
      pillsG.appendChild(g);
    }
  }

  function onPillClick(i) {
    if (state.playing) {
      state.playing = false;
      playBtn.textContent = '▶ Play';
      lastTs = null;
    }
    state.rp.phaseTimer = 0;
    applyPhase(i);
  }

  function seedChart() {
    state.chart.samples = [];
    const COUNT = 50;
    const INTERVAL = 6;
    const t0 = -COUNT * INTERVAL;
    for (let i = 0; i < COUNT; i++) {
      const t = t0 + i * INTERVAL;
      state.chart.samples.push({ t, v: seasonal(t) });
    }
  }

  function isHitCell(r, c) {
    return RP.hitRows.includes(r) && RP.hitCols.includes(c);
  }

  function clearRpOverlays() {
    const overlayG = document.getElementById('grid-overlays');
    const barsG = document.getElementById('meter-bars');
    while (overlayG.firstChild) overlayG.removeChild(overlayG.firstChild);
    while (barsG.firstChild) barsG.removeChild(barsG.firstChild);
  }

  function renderMeterBars(opacity) {
    const barsG = document.getElementById('meter-bars');
    // Inset the bars inside the fetched block range so the overhang at each end
    // reads as "overfetch" — we have to read whole blocks even when the actual
    // query window doesn't align with block boundaries.
    const leftInset = RP.cellW * 0.55;
    const rightInset = RP.cellW * 0.85;
    const xStart = RP.gridX + RP.hitCols[0] * RP.cellW + leftInset;
    const xEnd = RP.gridX + (RP.hitCols[RP.hitCols.length - 1] + 1) * RP.cellW - rightInset;
    RP.meterBars.forEach((mb) => {
      const yBar = RP.gridY + mb.row * RP.cellH + mb.frac * RP.cellH;
      const bar = el('rect', {
        x: xStart, y: yBar - 1.75,
        width: xEnd - xStart, height: 3.5,
        fill: '#ec407a',
        opacity: String(opacity),
      });
      barsG.appendChild(bar);
      const lbl = el('text', {
        x: xStart - 4, y: yBar + 3,
        'text-anchor': 'end',
        'font-family': 'ui-monospace, "SF Mono", Menlo, monospace',
        'font-size': '10', 'font-weight': '600',
        fill: '#ec407a',
        opacity: String(opacity),
      });
      lbl.textContent = mb.label;
      barsG.appendChild(lbl);
    });
  }

  function setCellsForPhase(phase) {
    state.rp.cells.forEach(({ r, c, elem }) => {
      let fill = '#1a2230', stroke = '#222b36';
      if (isHitCell(r, c)) {
        if (phase === 0) { fill = '#2a1a26'; stroke = '#7d3a52'; }      // plan: faint pink
        else if (phase === 1) { fill = '#5e2542'; stroke = '#ec407a'; } // fetch: full pink
        else if (phase === 2) { fill = '#2a1a26'; stroke = '#7d3a52'; } // filter: muted
        else if (phase === 3) { fill = '#1f2430'; stroke = '#3a4452'; } // aggregate: cool
      }
      elem.setAttribute('fill', fill);
      elem.setAttribute('stroke', stroke);
    });
  }

  function setPillsForPhase(phase) {
    for (let i = 0; i < 4; i++) {
      const pill = document.getElementById(`stepPill-${i}`);
      const txt = document.getElementById(`stepPillTxt-${i}`);
      const active = i === phase;
      pill.setAttribute('fill', active ? '#ec407a' : '#0f1620');
      pill.setAttribute('stroke', active ? '#ec407a' : 'var(--border)');
      txt.setAttribute('fill', active ? '#fff' : '#7d8590');
    }
  }

  function applyPhase(phase) {
    clearRpOverlays();
    setCellsForPhase(phase);
    setPillsForPhase(phase);

    const info = RP.phases[phase];
    document.getElementById('stepTitle').textContent = info.title;
    document.getElementById('stepDetail').textContent = info.detail;
    document.getElementById('stepCount').textContent = info.count;

    if (phase === 2 || phase === 3) {
      renderMeterBars(phase === 3 ? 0.55 : 1);
    }
    if (phase === 3) {
      // Result preview to the right of the grid
      const overlayG = document.getElementById('grid-overlays');
      const xR = RP.gridX + (RP.hitCols[RP.hitCols.length - 1] + 1) * RP.cellW + 10;
      const yR = RP.gridY + 1.5 * RP.cellH;
      const box = el('rect', {
        x: xR, y: yR, width: 28, height: 28, rx: 4,
        fill: 'rgba(63,185,80,0.12)', stroke: '#3fb950', 'stroke-width': '1',
      });
      overlayG.appendChild(box);
      const path = el('path', {
        d: `M ${xR + 4} ${yR + 20} L ${xR + 10} ${yR + 10} L ${xR + 16} ${yR + 16} L ${xR + 24} ${yR + 6}`,
        fill: 'none', stroke: '#3fb950', 'stroke-width': '1.5',
      });
      overlayG.appendChild(path);
    }
    state.rp.phase = phase;
  }

  function updateReadPath(dt) {
    if (state.rp.phase < 0) { applyPhase(0); state.rp.phaseTimer = 0; return; }
    state.rp.phaseTimer += dt;
    if (state.rp.phaseTimer >= state.rp.phaseDuration) {
      state.rp.phaseTimer = 0;
      applyPhase((state.rp.phase + 1) % RP.phases.length);
    }
  }

  // ============ Helpers ============
  function fmtTime(secs) {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // ============ Event handlers ============
  playBtn.addEventListener('click', () => {
    state.playing = !state.playing;
    playBtn.textContent = state.playing ? '⏸ Pause' : '▶ Play';
    lastTs = null;
  });
  queryBtn.addEventListener('click', issueQuery);
  speedEl.addEventListener('input', (e) => { state.speed = parseFloat(e.target.value); });
  autoQueryEl.addEventListener('change', (e) => {
    state.autoQuery = e.target.checked;
    state.lastAutoQuery = state.demoTime;
  });
  resetBtn.addEventListener('click', () => {
    state.particles.forEach(p => p.remove());
    state.ssdFiles.forEach(f => f.elem && f.elem.remove());
    state.hddFiles.forEach(f => f.elem && f.elem.remove());
    state.particles = [];
    state.ssdFiles = [];
    state.hddFiles = [];
    state.demoTime = 0;
    state.lastSpawnTime = 0;
    state.recentWrites = [];
    seedChart();
    state.stats = { writesPerSec: 0, expired: 0, queries: 0 };
    state.nextFileId = 1;
    state.lastAutoQuery = 0;
    state.rp.phase = -1;
    state.rp.phaseTimer = 0;
  });

  buildGrid();
  applyPhase(0);
  seedChart();
  requestAnimationFrame(tick);
})();

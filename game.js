(() => {
  'use strict';

  // --- DOM References ---
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const hudPlate = document.getElementById('hud-plate');
  const hudScore = document.getElementById('hud-score');
  const hudTimer = document.getElementById('hud-timer');
  const hudCorrect = document.getElementById('hud-correct');
  const hudIncorrect = document.getElementById('hud-incorrect');
  const hudBattery = document.getElementById('hud-battery');
  const hudBatteryFill = document.getElementById('hud-battery-fill');
  const hudBatteryB = document.getElementById('hud-battery-b');
  const hudBatteryBFill = document.getElementById('hud-battery-b-fill');

  const readoutTarget = document.getElementById('readout-target');
  const readoutCurrent = document.getElementById('readout-current');
  const readoutTol = document.getElementById('readout-tol');

  const overlay = document.getElementById('overlay');
  const overlayMain = document.getElementById('overlay-main');
  const overlayInstructions = document.getElementById('overlay-instructions');
  const overlayKicker = document.getElementById('overlay-kicker');
  const overlayTitle = document.getElementById('overlay-title');
  const overlaySubtitle = document.getElementById('overlay-subtitle');
  const overlayCopy = document.getElementById('overlay-copy');
  const levelList = document.getElementById('level-list');
  const overlayMetrics = document.getElementById('overlay-metrics');
  const finalScoreEl = document.getElementById('final-score');
  const finalAccuracyEl = document.getElementById('final-accuracy');

  const btnPlay = document.getElementById('btn-play');
  const btnPlayFromHelp = document.getElementById('btn-play-from-help');
  const btnInstructions = document.getElementById('btn-instructions');
  const btnBack = document.getElementById('btn-back');
  const btnSound = document.getElementById('btn-sound');
  const btnMenu = document.getElementById('btn-menu');
  const btnRestart = document.getElementById('btn-restart');

  // --- Workshop Plate Definitions ---
  const PLATES = [
    {
      name: 'Sitka Spruce Top',
      woodTop: '#d7a96c',
      woodBottom: '#b88346',
      grainColor: 'rgba(110, 68, 26, 0.16)',
      tolerance: 0.14,
      nodes: [
        { rx: -0.22, ry: -0.18, target: 2.85, tol: 0.16, label: 'Upper Bout' },
        { rx: 0.0, ry: -0.02, target: 3.10, tol: 0.14, label: 'Soundhole Ring' },
        { rx: 0.24, ry: 0.16, target: 2.65, tol: 0.13, label: 'Lower Treble' },
        { rx: -0.18, ry: 0.22, target: 2.75, tol: 0.12, label: 'Lower Bass' },
      ],
    },
    {
      name: 'Flamed Maple Back',
      woodTop: '#c98e52',
      woodBottom: '#9b622d',
      grainColor: 'rgba(92, 48, 16, 0.20)',
      tolerance: 0.10,
      nodes: [
        { rx: -0.24, ry: -0.20, target: 3.42, tol: 0.09, label: 'Neck Block' },
        { rx: 0.22, ry: -0.18, target: 3.12, tol: 0.08, label: 'Upper Bout' },
        { rx: -0.26, ry: -0.01, target: 2.94, tol: 0.08, label: 'Waist Left' },
        { rx: 0.24, ry: 0.01, target: 2.88, tol: 0.07, label: 'Waist Right' },
        { rx: -0.18, ry: 0.22, target: 3.06, tol: 0.06, label: 'Lower Rim' },
        { rx: 0.18, ry: 0.22, target: 3.24, tol: 0.06, label: 'End Block' },
      ],
    },
    {
      name: 'Western Red Cedar',
      woodTop: '#b97b4c',
      woodBottom: '#8c532c',
      grainColor: 'rgba(72, 34, 14, 0.22)',
      tolerance: 0.08,
      nodes: [
        { rx: -0.20, ry: -0.20, target: 2.55, tol: 0.09, label: 'Treble Shoulder' },
        { rx: 0.18, ry: -0.18, target: 2.60, tol: 0.08, label: 'Bass Shoulder' },
        { rx: 0.0, ry: 0.04, target: 2.95, tol: 0.07, label: 'Bridge Patch' },
        { rx: -0.14, ry: 0.24, target: 2.40, tol: 0.06, label: 'Lower Rim' },
        { rx: 0.16, ry: 0.22, target: 2.45, tol: 0.05, label: 'Fan Brace' },
      ],
    },
  ];

  function getNodeTolerance(plate, node) {
    return typeof node.tol === 'number' ? node.tol : plate.tolerance;
  }

  // --- Audio (Web Audio API acoustic plucks) ---
  let audioCtx = null;
  let soundEnabled = true;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playPluck(freq, duration = 0.45, gainPeak = 0.14) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const osc2 = ac.createOscillator();
    const gain = ac.createGain();
    const filter = ac.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 5, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.4, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + duration + 0.02);
    osc2.stop(now + duration + 0.02);
  }

  let lastTickStep = -1;
  let batteryWarned = false;

  function playRatchetTick() {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.018);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.025, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  function playBatteryWarning() {
    playPluck(280, 0.16, 0.07);
    setTimeout(() => playPluck(220, 0.22, 0.07), 160);
  }

  // --- Game State ---
  const state = {
    mode: 'title', // 'title' | 'playing' | 'complete'
    width: 1280,
    height: 720,
    dpr: 1,
    plateIndex: 0,
    nodeIndex: 0,
    score: 0,
    streak: 0,
    bestAccuracy: 0,
    totalAccuracy: 0,
    measurementsCount: 0,
    jawMm: 2.80,
    targetJawMm: 2.80,
    minMm: 2.00,
    maxMm: 4.00,
    pointer: { x: 640, y: 360, active: false },
    caliper: { x: 640, y: 360, pulse: 0 },
    keys: new Set(),
    particles: [],
    floatingTexts: [],
    nodeResults: [], // per node on current plate
    dustMotes: [],
    draggingSlider: false,
    acceptedCount: 0,
    rejectedCount: 0,
    correctCount: 0,
    incorrectCount: 0,
    timeLeft: 90,
    battery: 100,
    batteryB: 100,
    stringHitCooldown: 0,
    stringVibrate: 0,
    binFlash: { accept: 0, reject: 0, acceptColor: '#7ae08c', rejectColor: '#d06253' },
    bgCanvas: document.createElement('canvas'),
    bgDirty: true,
    time: 0,
    lastFrame: 0,
  };

  function initDustMotes() {
    state.dustMotes = [];
    for (let i = 0; i < 28; i++) {
      state.dustMotes.push({
        x: Math.random() * state.width,
        y: Math.random() * state.height,
        r: 1 + Math.random() * 2.2,
        vx: 6 + Math.random() * 10,
        vy: -3 + Math.random() * 6,
        alpha: 0.12 + Math.random() * 0.25,
      });
    }
  }

  // --- Layout Helpers ---
  function getPlateBounds() {
    const cx = state.width * 0.5;
    const cy = state.height * 0.51;
    const h = Math.min(state.height * 0.72, 470);
    const w = Math.min(state.width * 0.62, h * 0.88);
    return { cx, cy, w, h };
  }

  function getNodeScreenPos(node) {
    const b = getPlateBounds();
    return {
      x: b.cx + node.rx * b.w,
      y: b.cy + node.ry * b.h,
    };
  }

  function getBenchCaliperRect() {
    const w = Math.min(state.width - 48, 520);
    const h = 76;
    const x = (state.width - w) * 0.5;
    const y = state.height - h - 18;
    const scaleX = x + 64;
    const scaleW = w - 160;
    return { x, y, w, h, scaleX, scaleW };
  }

  function clampMm(val) {
    return Math.max(state.minMm, Math.min(state.maxMm, val));
  }

  function getVernierReading() {
    const r = getBenchCaliperRect();
    const norm = Math.max(0, Math.min(1, (state.jawMm - state.minMm) / (state.maxMm - state.minMm)));
    const movableJawX = r.scaleX + norm * r.scaleW;
    const jawGapPx = movableJawX - r.scaleX;
    const measuredMm = clampMm(state.minMm + (jawGapPx / r.scaleW) * (state.maxMm - state.minMm));
    const mainMm = Math.floor(measuredMm * 10 + 1e-6) / 10;
    const vernierMm = Math.round((measuredMm - mainMm) * 100) / 100;
    return {
      movableJawX,
      measuredMm,
      mainMm,
      vernierMm,
    };
  }

  function setJawFromBenchPointer(px) {
    const r = getBenchCaliperRect();
    const norm = Math.max(0, Math.min(1, (px - r.scaleX) / r.scaleW));
    state.targetJawMm = clampMm(state.minMm + norm * (state.maxMm - state.minMm));
  }

  function isInsideBenchCaliper(px, py) {
    const r = getBenchCaliperRect();
    return px >= r.x - 8 && px <= r.x + r.w + 8 && py >= r.y - 26 && py <= r.y + r.h + 8;
  }

  function getSortingBins() {
    if (state.width < 640) return null;
    const w = Math.min(168, state.width * 0.21);
    const h = 68;
    const x = state.width - w - 24;
    const baseY = Math.max(96, state.height * 0.32);
    return {
      accept: { x, y: baseY, w, h },
      reject: { x, y: baseY + h + 16, w, h },
    };
  }

  function sortPart(choice) {
    if (state.mode !== 'playing') return;
    const plate = getCurrentPlate();
    const node = getCurrentNode();
    const bins = getSortingBins();
    if (!bins) return;

    const tol = getNodeTolerance(plate, node);
    const { measuredMm } = getVernierReading();
    const diff = Math.abs(measuredMm - node.target);
    const withinTolerance = diff <= tol;
    const bin = choice === 'accept' ? bins.accept : bins.reject;
    const cx = bin.x + bin.w * 0.5;
    const cy = bin.y + bin.h * 0.5;

    const isCorrectSort = (choice === 'accept' && withinTolerance) || (choice === 'reject' && !withinTolerance);

    if (isCorrectSort) {
      state.correctCount += 1;
      state.battery = Math.min(100, state.battery + 6);
      if (choice === 'accept') {
        state.acceptedCount += 1;
        state.score += 120 + state.streak * 15;
        state.correctCount += 1;
    state.battery = Math.min(100, state.battery + 6);
    state.streak += 1;
        state.binFlash.accept = 1;
        state.binFlash.acceptColor = '#7ae08c';
        spawnFloatingText(cx, bin.y - 8, 'CORRECTLY ACCEPTED', '#7ae08c');
        spawnParticles(cx, cy, '#7ae08c', 16);
        playPluck(523.25, 0.45, 0.13);
      } else {
        state.rejectedCount += 1;
        state.score += 80 + state.streak * 10;
        state.correctCount += 1;
    state.battery = Math.min(100, state.battery + 6);
    state.streak += 1;
        state.binFlash.reject = 1;
        state.binFlash.rejectColor = '#f0ca72';
        spawnFloatingText(cx, bin.y - 8, 'CORRECTLY REJECTED', '#f0ca72');
        spawnParticles(cx, cy, '#f0ca72', 14);
        playPluck(392, 0.4, 0.12);
      }

      const pos = getNodeScreenPos(node);
      state.nodeResults.push({ x: pos.x, y: pos.y, color: choice === 'accept' ? '#7ae08c' : '#e2a44c' });
      state.nodeIndex += 1;
      if (state.nodeIndex >= plate.nodes.length) {
        const completedIdx = state.plateIndex;
        state.plateIndex += 1;
        state.nodeIndex = 0;
        state.nodeResults = [];
        syncHUD();
        if (state.plateIndex >= PLATES.length) {
          showCompletion();
        } else {
          showLevelComplete(completedIdx);
        }
        return;
      }
    } else {
      state.incorrectCount += 1;
      state.battery = Math.max(0, state.battery - 5);
      state.streak = 0;
      if (choice === 'accept') {
        state.binFlash.accept = 1;
        state.binFlash.acceptColor = '#d06253';
        spawnFloatingText(cx, bin.y - 8, 'WRONG BIN · OUT OF TOLERANCE', '#d06253');
      } else {
        state.binFlash.reject = 1;
        state.binFlash.rejectColor = '#d06253';
        spawnFloatingText(cx, bin.y - 8, 'WRONG BIN · PART IS VALID', '#d06253');
      }
      spawnParticles(cx, cy, '#d06253', 10);
      playPluck(185, 0.28, 0.11);
    }

    syncHUD();
  }

  function getCurrentPlate() {
    return PLATES[state.plateIndex];
  }

  function getCurrentNode() {
    const plate = getCurrentPlate();
    return plate.nodes[state.nodeIndex];
  }

  // --- Resize ---
  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.width = Math.max(320, Math.floor(rect.width));
    state.height = Math.max(240, Math.floor(rect.height));
    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    state.bgDirty = true;
    initDustMotes();

    if (!state.pointer.active) {
      state.pointer.x = state.width * 0.5;
      state.pointer.y = state.height * 0.5;
      state.caliper.x = state.pointer.x;
      state.caliper.y = state.pointer.y;
    }
  }

  function updateBatteryHUD() {
    const a = Math.max(0, Math.min(100, Math.round(state.battery)));
    hudBattery.textContent = `${a}%`;
    hudBatteryFill.style.width = `${a}%`;
    hudBatteryFill.style.background = a > 50 ? '#69b578' : a > 20 ? '#e2a44c' : '#d06253';

    const b = Math.max(0, Math.min(100, Math.round(state.batteryB)));
    hudBatteryB.textContent = `${b}%`;
    hudBatteryBFill.style.width = `${b}%`;
    hudBatteryBFill.style.background = b > 50 ? '#69b578' : b > 20 ? '#e2a44c' : '#d06253';
  }

  // --- UI Sync ---
  function syncHUD() {
    const plate = getCurrentPlate();
    const node = getCurrentNode();
    hudPlate.textContent = `${state.plateIndex + 1} / ${PLATES.length}`;
    hudScore.textContent = String(state.score);
    const secs = Math.max(0, Math.ceil(state.timeLeft));
    hudTimer.textContent = `${secs}s`;
    hudTimer.classList.toggle('warn', secs <= 15);
    hudCorrect.textContent = String(state.correctCount);
    hudIncorrect.textContent = String(state.incorrectCount);
    updateBatteryHUD();
    readoutTarget.textContent = `${node.target.toFixed(2)} mm`;
    readoutCurrent.textContent = `${state.jawMm.toFixed(2)} mm`;
    readoutTol.textContent = `±${getNodeTolerance(plate, node).toFixed(2)} mm`;
  }

  function getLevelTime(levelIndex) {
    return levelIndex === 1 ? 55 : levelIndex >= 2 ? 45 : 90;
  }

  function startGame(levelIndex = 0) {
    ensureAudio();
    const idx = typeof levelIndex === 'number' ? Math.max(0, Math.min(PLATES.length - 1, levelIndex)) : 0;
    state.mode = 'playing';
    state.plateIndex = idx;
    state.nodeIndex = 0;
    state.score = 0;
    state.streak = 0;
    state.bestAccuracy = 0;
    state.totalAccuracy = 0;
    state.measurementsCount = 0;
    state.nodeResults = [];
    state.particles = [];
    state.floatingTexts = [];
    state.acceptedCount = 0;
    state.rejectedCount = 0;
    state.correctCount = 0;
    state.incorrectCount = 0;
    state.timeLeft = getLevelTime(idx);
    state.battery = 100;
    state.batteryB = 100;
    state.jawMm = 2.80;
    state.targetJawMm = 2.80;
    state.caliper.x = state.width * 0.5;
    state.caliper.y = state.height * 0.5;
    state.pointer.x = state.caliper.x;
    state.pointer.y = state.caliper.y;
    state.caliper.pulse = 0;
    state.draggingSlider = false;
    state.stringHitCooldown = 0;
    state.stringVibrate = 0;
    state.binFlash.accept = 0;
    state.binFlash.reject = 0;
    batteryWarned = false;
    lastTickStep = -1;
    delete btnPlay.dataset.action;

    overlayMain.hidden = false;
    overlayInstructions.hidden = true;
    overlay.classList.add('hidden');
    syncHUD();
    playPluck(330, 0.35, 0.10);
  }

  function showMainMenu() {
    state.mode = 'title';
    state.draggingSlider = false;
    state.keys.clear();
    overlayMain.hidden = false;
    overlayInstructions.hidden = true;
    overlayKicker.textContent = 'Acoustic Workshop';
    overlayTitle.textContent = 'LUTHIER CALIPER';
    overlaySubtitle.textContent = 'Precision Measurement Challenge';
    overlayCopy.textContent =
      'Calibrate three handcrafted acoustic soundboards using your brass dial caliper. Select a level below or press Play Game.';
    levelList.hidden = false;
    overlayMetrics.hidden = true;
    delete btnPlay.dataset.action;
    btnPlay.textContent = 'Play Game';
    overlay.classList.remove('hidden');
  }

  function showLevelComplete(completedIndex) {
    state.mode = 'level_complete';
    const nextNum = completedIndex + 2;
    const completedPlate = PLATES[completedIndex];
    overlayMain.hidden = false;
    overlayInstructions.hidden = true;
    overlayKicker.textContent = `Level ${completedIndex + 1} Complete`;
    overlayTitle.textContent = 'WORKSHOP PASSED';
    overlaySubtitle.textContent = `${completedPlate.name} calibrated!`;
    overlayCopy.textContent = `You correctly sorted all ${completedPlate.nodes.length} parts. Ready for tighter tolerances?`;
    levelList.hidden = true;
    finalScoreEl.textContent = String(state.score);
    finalAccuracyEl.textContent = `${Math.round(state.bestAccuracy)}%`;
    overlayMetrics.hidden = false;
    btnPlay.textContent = `Unlock Level ${nextNum}`;
    btnPlay.dataset.action = 'next-level';
    overlay.classList.remove('hidden');
    playPluck(523.25, 0.5, 0.14);
    setTimeout(() => playPluck(659.25, 0.55, 0.11), 100);
  }

  function startNextLevel() {
    ensureAudio();
    state.mode = 'playing';
    state.battery = 100;
    state.batteryB = 100;
    state.timeLeft = state.plateIndex === 1 ? 55 : state.plateIndex >= 2 ? 45 : 90;
    state.nodeResults = [];
    delete btnPlay.dataset.action;
    overlayMain.hidden = false;
    overlayInstructions.hidden = true;
    overlay.classList.add('hidden');
    syncHUD();
    playPluck(392, 0.4, 0.11);
  }

  function showGameOver(reason) {
    state.mode = 'gameover';
    overlayMain.hidden = false;
    overlayInstructions.hidden = true;
    overlayKicker.textContent = 'Workshop Halted';
    overlayTitle.textContent = reason === 'battery' ? 'BATTERIES DEPLETED' : 'TIME EXPIRED';
    overlaySubtitle.textContent = `Level ${state.plateIndex + 1} · ${getCurrentPlate().name}`;
    overlayCopy.textContent =
      reason === 'battery'
        ? 'Both caliper batteries ran out of charge before all parts were sorted.'
        : 'The workshop timer ran out before calibration was complete.';
    levelList.hidden = true;
    finalScoreEl.textContent = String(state.score);
    finalAccuracyEl.textContent = `${Math.round(state.bestAccuracy)}%`;
    overlayMetrics.hidden = false;
    delete btnPlay.dataset.action;
    btnPlay.textContent = 'Try Again';
    overlay.classList.remove('hidden');
    playPluck(220, 0.4, 0.14);
    setTimeout(() => playPluck(165, 0.55, 0.12), 140);
  }

  function showCompletion() {
    state.mode = 'complete';
    const avg = state.measurementsCount > 0
      ? Math.round(state.totalAccuracy / state.measurementsCount)
      : 0;
    overlayMain.hidden = false;
    overlayInstructions.hidden = true;
    overlayKicker.textContent = 'Workshop Complete';
    overlayTitle.textContent = 'ALL PLATES CALIBRATED';
    overlaySubtitle.textContent = `Average Precision: ${avg}%`;
    overlayCopy.textContent = `You inspected all ${PLATES.length} acoustic soundboards in the workshop.`;
    levelList.hidden = true;
    finalScoreEl.textContent = String(state.score);
    finalAccuracyEl.textContent = `${Math.round(state.bestAccuracy)}%`;
    overlayMetrics.hidden = false;
    btnPlay.textContent = 'Play Again';
    overlay.classList.remove('hidden');
    playPluck(523.25, 0.65, 0.14);
    setTimeout(() => playPluck(659.25, 0.7, 0.11), 110);
  }

  // --- Effects ---
  function spawnParticles(x, y, color, count = 16) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 55 + Math.random() * 140;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        size: 2.2 + Math.random() * 3.2,
        life: 0.45 + Math.random() * 0.35,
        age: 0,
        color,
      });
    }
  }

  function spawnFloatingText(x, y, text, color) {
    state.floatingTexts.push({
      x,
      y,
      text,
      color,
      age: 0,
      life: 1.05,
    });
  }

  // --- Measurement Logic ---
  function attemptMeasurement() {
    if (state.mode !== 'playing') return;

    const plate = getCurrentPlate();
    const node = getCurrentNode();
    const pos = getNodeScreenPos(node);
    const dist = Math.hypot(state.caliper.x - pos.x, state.caliper.y - pos.y);

    state.caliper.pulse = 1;

    if (dist > 46) {
      spawnFloatingText(state.caliper.x, state.caliper.y - 26, 'Align with node', '#e2a44c');
      playPluck(190, 0.18, 0.08);
      return;
    }

    const tol = getNodeTolerance(plate, node);
    const { measuredMm } = getVernierReading();
    const diff = Math.abs(measuredMm - node.target);
    const withinTolerance = diff <= tol;
    const ratio = diff / plate.tolerance;
    const accuracy = Math.max(0, Math.min(100, (1 - diff / (plate.tolerance * 3)) * 100));

    state.measurementsCount += 1;
    state.totalAccuracy += accuracy;
    if (accuracy > state.bestAccuracy) state.bestAccuracy = accuracy;

    if (!withinTolerance) {
      state.incorrectCount += 1;
      state.battery = Math.max(0, state.battery - 5);
      state.streak = 0;
      const errColor = '#d06253';
      playPluck(195, 0.28, 0.11);
      spawnParticles(pos.x, pos.y, errColor, 10);
      spawnFloatingText(
        pos.x,
        pos.y - 24,
        `REJECTED · ±${diff.toFixed(2)} mm`,
        errColor
      );
      syncHUD();
      return;
    }

    let label = 'ACCEPTED';
    let points = 100 + state.streak * 10;
    let color = '#f0ca72';

    if (ratio <= 0.35) {
      label = 'ACCEPTED · PERFECT';
      points = 150 + state.streak * 20;
      color = '#7ae08c';
      playPluck(587.33, 0.55, 0.15);
    } else {
      label = 'ACCEPTED · FINE';
      playPluck(440, 0.45, 0.13);
    }

    state.correctCount += 1;
    state.battery = Math.min(100, state.battery + 6);
    state.streak += 1;
    state.score += points;
    state.nodeResults.push({ x: pos.x, y: pos.y, color });

    spawnParticles(pos.x, pos.y, color, 20);
    spawnFloatingText(pos.x, pos.y - 24, `${label} +${points}`, color);

    // Advance node / plate
    state.nodeIndex += 1;
    if (state.nodeIndex >= plate.nodes.length) {
      const completedIdx = state.plateIndex;
      state.plateIndex += 1;
      state.nodeIndex = 0;
      state.nodeResults = [];
      syncHUD();
      if (state.plateIndex >= PLATES.length) {
        showCompletion();
      } else {
        showLevelComplete(completedIdx);
      }
      return;
    }

    syncHUD();
  }

  // --- Input Handling ---
  function adjustJaw(delta) {
    state.targetJawMm = clampMm(state.targetJawMm + delta);
  }

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.pointer.x = e.clientX - rect.left;
    state.pointer.y = e.clientY - rect.top;
    state.pointer.active = true;
    if (state.draggingSlider) {
      setJawFromBenchPointer(state.pointer.x);
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.pointer.x = e.clientX - rect.left;
    state.pointer.y = e.clientY - rect.top;
    state.caliper.x = state.pointer.x;
    state.caliper.y = state.pointer.y;
    if (state.mode !== 'playing') return;

    if (isInsideBenchCaliper(state.pointer.x, state.pointer.y)) {
      state.draggingSlider = true;
      setJawFromBenchPointer(state.pointer.x);
      return;
    }

    const bins = getSortingBins();
    if (bins) {
      const a = bins.accept;
      if (state.pointer.x >= a.x && state.pointer.x <= a.x + a.w && state.pointer.y >= a.y && state.pointer.y <= a.y + a.h) {
        sortPart('accept');
        return;
      }
      const r = bins.reject;
      if (state.pointer.x >= r.x && state.pointer.x <= r.x + r.w && state.pointer.y >= r.y && state.pointer.y <= r.y + r.h) {
        sortPart('reject');
        return;
      }
    }

    attemptMeasurement();
  });

  window.addEventListener('pointerup', () => {
    state.draggingSlider = false;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.02 : -0.02;
    adjustJaw(step);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    state.keys.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      if (state.mode === 'playing') attemptMeasurement();
      else if (state.mode === 'level_complete') startNextLevel();
      else if (state.mode === 'title' || state.mode === 'complete' || state.mode === 'gameover') startGame();
    } else if (e.code === 'ArrowUp' || e.code === 'KeyE') {
      adjustJaw(0.05);
    } else if (e.code === 'ArrowDown' || e.code === 'KeyQ') {
      adjustJaw(-0.05);
    }
  });

  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.code);
  });

  btnPlay.addEventListener('click', () => {
    if (btnPlay.dataset.action === 'next-level') startNextLevel();
    else startGame(0);
  });
  btnPlayFromHelp.addEventListener('click', () => startGame(0));
  btnInstructions.addEventListener('click', () => {
    overlayMain.hidden = true;
    overlayInstructions.hidden = false;
  });
  btnBack.addEventListener('click', () => {
    overlayInstructions.hidden = true;
    overlayMain.hidden = false;
  });
  btnMenu.addEventListener('click', showMainMenu);
  btnRestart.addEventListener('click', () => startGame(state.plateIndex));
  levelList.querySelectorAll('.level-pill[data-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.level) || 0;
      startGame(idx);
    });
  });
  btnSound.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    btnSound.textContent = soundEnabled ? '🔊' : '🔇';
  });

  window.addEventListener('resize', resize);

  // --- Drawing Helpers ---
  function drawRoundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  function buildWorkshopBackground() {
    const { width, height, dpr } = state;
    const bg = state.bgCanvas;
    bg.width = Math.floor(width * dpr);
    bg.height = Math.floor(height * dpr);
    const c = bg.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Warm Plaster Back Wall
    const wallH = Math.max(90, Math.min(height * 0.28, 175));
    const wallGrad = c.createLinearGradient(0, 0, 0, wallH);
    wallGrad.addColorStop(0, '#2a1f18');
    wallGrad.addColorStop(0.65, '#3b2b20');
    wallGrad.addColorStop(1, '#261b13');
    c.fillStyle = wallGrad;
    c.fillRect(0, 0, width, wallH);

    // Subtle vertical wainscoting planks on back wall
    c.strokeStyle = 'rgba(0, 0, 0, 0.20)';
    c.lineWidth = 1;
    const panelW = Math.max(46, Math.floor(width / 22));
    for (let x = 0; x < width; x += panelW) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, wallH);
      c.stroke();
    }

    // 2. Back Wall Shelves (Left & Right)
    const shelfY = Math.round(wallH * 0.68);
    const drawShelf = (sx, sw) => {
      // Shelf shadow
      c.fillStyle = 'rgba(0, 0, 0, 0.35)';
      c.fillRect(sx + 4, shelfY + 9, sw, 8);
      // Shelf brackets
      c.fillStyle = '#241912';
      c.fillRect(sx + sw * 0.16, shelfY + 8, 8, 18);
      c.fillRect(sx + sw * 0.80, shelfY + 8, 8, 18);
      // Wooden shelf plank
      const sg = c.createLinearGradient(0, shelfY, 0, shelfY + 10);
      sg.addColorStop(0, '#8c5d37');
      sg.addColorStop(1, '#58371f');
      c.fillStyle = sg;
      drawRoundRectPath(c, sx, shelfY, sw, 10, 2);
      c.fill();
      c.strokeStyle = 'rgba(255, 224, 180, 0.22)';
      c.lineWidth = 1;
      c.stroke();
    };

    if (width >= 520) {
      const sideW = Math.min(width * 0.26, 280);
      // Left Shelf: Varnish & Glue Bottles
      drawShelf(26, sideW);
      const bottles = [
        { ox: 0.12, w: 18, h: 36, color: '#a86428', cap: '#3b2413' },
        { ox: 0.24, w: 14, h: 28, color: '#7a9e6c', cap: '#d4a64a' },
        { ox: 0.36, w: 20, h: 42, color: '#b54a35', cap: '#e6d3b3' },
        { ox: 0.56, w: 38, h: 10, color: '#c9935a', cap: null }, // tonewood block
        { ox: 0.56, w: 34, h: 10, color: '#a86f3a', cap: null, stack: 10 },
      ];
      bottles.forEach((b) => {
        const bx = 26 + sideW * b.ox;
        const by = shelfY - b.h - (b.stack || 0);
        c.fillStyle = b.color;
        drawRoundRectPath(c, bx, by, b.w, b.h, 3);
        c.fill();
        if (b.cap) {
          c.fillStyle = b.cap;
          c.fillRect(bx + b.w * 0.28, by - 7, b.w * 0.44, 7);
          // bottle highlight
          c.fillStyle = 'rgba(255, 255, 255, 0.2)';
          c.fillRect(bx + 3, by + 4, 3, b.h - 10);
        }
      });

      // Right Shelf: Coiled binding, oil jar & tiny framed blueprint
      const rx = width - 26 - sideW;
      drawShelf(rx, sideW);
      // Coiled cream purfling
      c.strokeStyle = '#e8d8b9';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(rx + sideW * 0.20, shelfY - 14, 14, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = '#b98b54';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(rx + sideW * 0.20, shelfY - 14, 9, 0, Math.PI * 2);
      c.stroke();

      // Oil jar
      c.fillStyle = '#c88c38';
      drawRoundRectPath(c, rx + sideW * 0.40, shelfY - 30, 18, 30, 4);
      c.fill();
      c.fillStyle = '#3d2817';
      c.fillRect(rx + sideW * 0.40 + 2, shelfY - 36, 14, 6);

      // Framed miniature guitar blueprint
      const fx = rx + sideW * 0.62;
      const fy = shelfY - 46;
      c.fillStyle = '#24476b';
      drawRoundRectPath(c, fx, fy, 42, 46, 2);
      c.fill();
      c.strokeStyle = '#8b5d36';
      c.lineWidth = 3;
      c.stroke();
      c.strokeStyle = 'rgba(244, 235, 217, 0.55)';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(fx + 21, fy + 28, 9, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.arc(fx + 21, fy + 16, 6, 0, Math.PI * 2);
      c.stroke();
    }

    // Center wall hanging rack with chisels & clamps
    const rackW = Math.min(width * 0.34, 300);
    const rackX = (width - rackW) * 0.5;
    const rackY = Math.round(wallH * 0.32);
    c.fillStyle = '#4a311e';
    drawRoundRectPath(c, rackX, rackY, rackW, 9, 2);
    c.fill();
    for (let i = 0; i < 5; i++) {
      const tx = rackX + (rackW / 6) * (i + 1);
      // Wood handle
      c.fillStyle = '#9c6334';
      drawRoundRectPath(c, tx - 4, rackY - 14, 8, 22, 3);
      c.fill();
      // Brass ferrule
      c.fillStyle = '#d4a64a';
      c.fillRect(tx - 3.5, rackY + 8, 7, 4);
      // Steel blade
      c.fillStyle = '#b9c0c4';
      c.fillRect(tx - 2.5, rackY + 12, 5, 20 + (i % 2) * 8);
    }

    // 3. Wooden Workbench Surface
    const benchGrad = c.createLinearGradient(0, wallH, 0, height);
    benchGrad.addColorStop(0, '#5a3d27');
    benchGrad.addColorStop(0.12, '#4c3320');
    benchGrad.addColorStop(0.65, '#3b2618');
    benchGrad.addColorStop(1, '#2a1b10');
    c.fillStyle = benchGrad;
    c.fillRect(0, wallH, width, height - wallH);

    // Front lip bevel along top edge of workbench
    c.fillStyle = 'rgba(244, 210, 160, 0.14)';
    c.fillRect(0, wallH, width, 3);
    c.fillStyle = 'rgba(0, 0, 0, 0.35)';
    c.fillRect(0, wallH - 4, width, 4);

    // Workbench wood planks & subtle grain
    const plankH = 68;
    for (let y = wallH + plankH; y < height; y += plankH) {
      c.strokeStyle = 'rgba(0, 0, 0, 0.25)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(width, y);
      c.stroke();

      c.strokeStyle = 'rgba(255, 220, 175, 0.05)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(0, y + 2);
      c.lineTo(width, y + 2);
      c.stroke();
    }

    // 4. Center Drafting / Cutting Mat under the active soundboard
    const b = getPlateBounds();
    const matW = Math.min(width * 0.72, b.w + 110);
    const matH = Math.min(height - wallH - 36, b.h + 76);
    const matX = b.cx - matW * 0.5;
    const matY = b.cy - matH * 0.5;

    c.save();
    c.fillStyle = 'rgba(26, 36, 32, 0.72)';
    c.shadowColor = 'rgba(0, 0, 0, 0.35)';
    c.shadowBlur = 16;
    drawRoundRectPath(c, matX, matY, matW, matH, 10);
    c.fill();
    c.restore();

    c.save();
    drawRoundRectPath(c, matX, matY, matW, matH, 10);
    c.clip();
    c.strokeStyle = 'rgba(212, 198, 166, 0.09)';
    c.lineWidth = 1;
    const step = 32;
    for (let x = matX; x <= matX + matW; x += step) {
      c.beginPath();
      c.moveTo(x, matY);
      c.lineTo(x, matY + matH);
      c.stroke();
    }
    for (let y = matY; y <= matY + matH; y += step) {
      c.beginPath();
      c.moveTo(matX, y);
      c.lineTo(matX + matW, y);
      c.stroke();
    }
    c.restore();

    c.strokeStyle = 'rgba(212, 166, 74, 0.25)';
    c.lineWidth = 1.5;
    drawRoundRectPath(c, matX, matY, matW, matH, 10);
    c.stroke();

    // 5. Decorative Side Guitar Soundboard & Workshop Tools (when wide enough)
    if (width >= 820) {
      // Left spare spruce soundboard resting on the bench
      c.save();
      c.translate(width * 0.11, wallH + (height - wallH) * 0.55);
      c.rotate(-0.18);
      c.fillStyle = 'rgba(0, 0, 0, 0.28)';
      c.beginPath();
      c.ellipse(6, 10, 62, 82, 0, 0, Math.PI * 2);
      c.fill();
      const sg = c.createLinearGradient(-50, -70, 50, 70);
      sg.addColorStop(0, '#c89b60');
      sg.addColorStop(1, '#9d6d3b');
      c.fillStyle = sg;
      c.beginPath();
      c.ellipse(0, -34, 46, 40, 0, 0, Math.PI * 2);
      c.ellipse(0, 28, 60, 52, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#241810';
      c.beginPath();
      c.arc(0, -24, 18, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#e5c171';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(0, -24, 22, 0, Math.PI * 2);
      c.stroke();
      c.restore();

      // Right bench tools: brass straightedge ruler, pencil & tuning fork
      c.save();
      const toolX = width * 0.87;
      const toolY = wallH + (height - wallH) * 0.24;

      // Wooden/brass straightedge ruler
      c.save();
      c.translate(toolX, toolY + 75);
      c.rotate(0.22);
      c.fillStyle = '#c89e4c';
      c.shadowColor = 'rgba(0,0,0,0.35)';
      c.shadowBlur = 8;
      drawRoundRectPath(c, -10, -90, 20, 180, 2);
      c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = 'rgba(40, 26, 12, 0.55)';
      c.lineWidth = 1;
      for (let ry = -80; ry <= 80; ry += 8) {
        c.beginPath();
        c.moveTo(-10, ry);
        c.lineTo(ry % 16 === 0 ? -1 : -5, ry);
        c.stroke();
      }
      c.restore();

      // Carpenter pencil
      c.save();
      c.translate(toolX + 34, toolY + 120);
      c.rotate(-0.34);
      c.fillStyle = '#d45a44';
      c.fillRect(-3.5, -55, 7, 100);
      c.fillStyle = '#e6c99b';
      c.beginPath();
      c.moveTo(-3.5, 45);
      c.lineTo(3.5, 45);
      c.lineTo(0, 58);
      c.closePath();
      c.fill();
      c.fillStyle = '#222';
      c.beginPath();
      c.moveTo(-1.2, 53);
      c.lineTo(1.2, 53);
      c.lineTo(0, 58);
      c.closePath();
      c.fill();
      c.restore();

      // Tuning fork
      c.save();
      c.translate(toolX - 24, toolY + 185);
      c.rotate(0.5);
      c.strokeStyle = '#c9d1d6';
      c.lineWidth = 3.5;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(0, 22);
      c.lineTo(0, 4);
      c.moveTo(-7, -24);
      c.lineTo(-7, -2);
      c.arc(0, -2, 7, Math.PI, 0, true);
      c.lineTo(7, -24);
      c.stroke();
      c.restore();

      c.restore();
    }

    // 6. Warm Overhead Workshop Lamp Vignette
    const lamp = c.createRadialGradient(
      b.cx, b.cy - 20, Math.min(width, height) * 0.12,
      b.cx, b.cy, Math.max(width, height) * 0.72
    );
    lamp.addColorStop(0, 'rgba(255, 224, 166, 0.14)');
    lamp.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
    lamp.addColorStop(1, 'rgba(10, 6, 3, 0.52)');
    c.fillStyle = lamp;
    c.fillRect(0, 0, width, height);

    state.bgDirty = false;
  }

  function drawWorkbenchBackground() {
    if (state.bgDirty) buildWorkshopBackground();
    ctx.drawImage(state.bgCanvas, 0, 0, state.width, state.height);

    // Animated warm diagonal sunbeam & floating sawdust motes
    ctx.save();
    const beamGrad = ctx.createLinearGradient(0, 0, state.width * 0.65, state.height * 0.75);
    beamGrad.addColorStop(0, 'rgba(255, 226, 168, 0.08)');
    beamGrad.addColorStop(1, 'rgba(255, 226, 168, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(state.width * 0.08, 0);
    ctx.lineTo(state.width * 0.42, 0);
    ctx.lineTo(state.width * 0.78, state.height);
    ctx.lineTo(state.width * 0.32, state.height);
    ctx.closePath();
    ctx.fill();

    for (const m of state.dustMotes) {
      ctx.fillStyle = `rgba(255, 232, 186, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function traceAcousticBody(cx, cy, w, h) {
    // Classic acoustic guitar figure-8 silhouette
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.48);
    // Upper right bout
    ctx.bezierCurveTo(cx + w * 0.34, cy - h * 0.48, cx + w * 0.40, cy - h * 0.16, cx + w * 0.25, cy - h * 0.02);
    // Right waist
    ctx.bezierCurveTo(cx + w * 0.48, cy + h * 0.10, cx + w * 0.50, cy + h * 0.48, cx, cy + h * 0.48);
    // Lower left bout
    ctx.bezierCurveTo(cx - w * 0.50, cy + h * 0.48, cx - w * 0.48, cy + h * 0.10, cx - w * 0.25, cy - h * 0.02);
    // Upper left bout
    ctx.bezierCurveTo(cx - w * 0.40, cy - h * 0.16, cx - w * 0.34, cy - h * 0.48, cx, cy - h * 0.48);
    ctx.closePath();
  }

  function drawSoundboardPlate() {
    const plate = getCurrentPlate();
    const { cx, cy, w, h } = getPlateBounds();

    // Soft drop shadow on bench
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 16;
    traceAcousticBody(cx, cy, w, h);
    const woodGrad = ctx.createLinearGradient(cx - w * 0.4, cy - h * 0.4, cx + w * 0.4, cy + h * 0.4);
    woodGrad.addColorStop(0, plate.woodTop);
    woodGrad.addColorStop(1, plate.woodBottom);
    ctx.fillStyle = woodGrad;
    ctx.fill();
    ctx.restore();

    // Clipped wood grain & rosette details
    ctx.save();
    traceAcousticBody(cx, cy, w, h);
    ctx.clip();

    ctx.strokeStyle = plate.grainColor;
    ctx.lineWidth = 1.4;
    for (let x = cx - w * 0.55; x <= cx + w * 0.55; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, cy - h * 0.52);
      ctx.lineTo(x + Math.sin(x * 0.04) * 3, cy + h * 0.52);
      ctx.stroke();
    }

    // Center bookmatch seam
    ctx.strokeStyle = 'rgba(60, 32, 12, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.5);
    ctx.lineTo(cx, cy + h * 0.5);
    ctx.stroke();

    // Soundhole & rosette
    const holeR = h * 0.115;
    const holeY = cy - h * 0.10;
    ctx.fillStyle = '#1b120b';
    ctx.beginPath();
    ctx.arc(cx, holeY, holeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#f0ca72';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, holeY, holeR + 7, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(42, 24, 12, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, holeY, holeR + 12, 0, Math.PI * 2);
    ctx.stroke();

    // Bridge outline
    ctx.fillStyle = 'rgba(56, 32, 18, 0.72)';
    const bw = w * 0.34;
    const bh = h * 0.06;
    ctx.fillRect(cx - bw * 0.5, cy + h * 0.19 - bh * 0.5, bw, bh);

    ctx.restore();

    // Purfling rim border
    ctx.save();
    traceAcousticBody(cx, cy, w, h);
    ctx.strokeStyle = '#3b2413';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(244, 235, 217, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // Plate name plaque
    ctx.save();
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(244, 235, 217, 0.78)';
    ctx.textAlign = 'center';
    ctx.fillText(plate.name.toUpperCase(), cx, cy + h * 0.56 + 18);
    ctx.restore();
  }

  function drawMeasurementNodes() {
    const plate = getCurrentPlate();
    plate.nodes.forEach((node, idx) => {
      const pos = getNodeScreenPos(node);
      const isCurrent = idx === state.nodeIndex && state.mode === 'playing';
      const isDone = idx < state.nodeIndex;

      if (isDone) {
        const res = state.nodeResults[idx];
        ctx.fillStyle = res ? res.color : '#69b578';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 7, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      if (isCurrent) {
        const pulse = 1 + Math.sin(state.time * 4.5) * 0.16;
        ctx.save();
        ctx.strokeStyle = 'rgba(240, 202, 114, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 24 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(240, 202, 114, 0.22)';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f0ca72';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 5, 0, Math.PI * 2);
        ctx.fill();

        // Blueprint label next to node
        ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#f4ebd9';
        ctx.textAlign = 'center';
        ctx.fillText(`${node.label} · ${node.target.toFixed(2)} mm`, pos.x, pos.y - 30);
        ctx.restore();
      } else {
        ctx.strokeStyle = 'rgba(244, 235, 217, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
  }

  function drawCaliper() {
    const { x, y, pulse } = state.caliper;
    const scale = 1 + pulse * 0.12;
    const norm = (state.jawMm - state.minMm) / (state.maxMm - state.minMm);
    const jawSpread = 10 + norm * 34;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Outer reticle
    ctx.strokeStyle = 'rgba(240, 202, 114, 0.9)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();

    // Brass caliper jaws
    ctx.strokeStyle = '#d4a64a';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    // Upper jaw arm
    ctx.moveTo(-jawSpread * 0.5, -18);
    ctx.lineTo(-jawSpread * 0.5, -4);
    ctx.moveTo(jawSpread * 0.5, -18);
    ctx.lineTo(jawSpread * 0.5, -4);
    // Caliper beam
    ctx.moveTo(-26, -18);
    ctx.lineTo(36, -18);
    ctx.stroke();

    // Center crosshair dot
    ctx.fillStyle = '#f4ebd9';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Compact live dial badge
    const badgeText = `${state.jawMm.toFixed(2)} mm`;
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(badgeText).width + 14;
    ctx.fillStyle = 'rgba(28, 20, 14, 0.9)';
    ctx.strokeStyle = '#d4a64a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-tw * 0.5, 22, tw, 20, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f0ca72';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 0, 32.5);

    ctx.restore();
  }

  function drawEffects() {
    for (const p of state.particles) {
      const alpha = Math.max(0, 1 - p.age / p.life);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const t of state.floatingTexts) {
      const alpha = Math.max(0, 1 - t.age / t.life);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  // --- Main Loop ---
  function update(dt) {
    state.time += dt;

    if (state.mode === 'playing') {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      const isDashing =
        (state.keys.has('ShiftLeft') || state.keys.has('ShiftRight')) &&
        (state.battery + state.batteryB) >= 5;
      const baseDrain = state.plateIndex === 0 ? 0.4 : 0.85;
      const dashDrain = isDashing ? 11.0 : 0;

      // Dual-battery drain: normal wear hits Battery A first, then Battery B;
      // high-speed dashes drain whichever battery is active faster.
      if (state.battery > 0) {
        state.battery = Math.max(0, state.battery - dt * (baseDrain + dashDrain));
      } else {
        state.batteryB = Math.max(0, state.batteryB - dt * (baseDrain + dashDrain));
      }

      // Low battery warning beep (once per crossing below 20% combined)
      const avgBatt = (state.battery + state.batteryB) * 0.5;
      if (avgBatt <= 20 && !batteryWarned) {
        batteryWarned = true;
        playBatteryWarning();
        spawnFloatingText(state.width * 0.5, 78, 'LOW BATTERY!', '#e2a44c');
      } else if (avgBatt > 28) {
        batteryWarned = false;
      }

      if (state.timeLeft <= 0) {
        showGameOver('timer');
        return;
      }
      if (state.battery <= 0 && state.batteryB <= 0) {
        showGameOver('battery');
        return;
      }
      const secs = Math.max(0, Math.ceil(state.timeLeft));
      hudTimer.textContent = `${secs}s`;
      hudTimer.classList.toggle('warn', secs <= 15);
      updateBatteryHUD();
    }

    // Keyboard caliper movement (hold Shift for high-speed dash using battery)
    const dashBoost = (state.keys.has('ShiftLeft') || state.keys.has('ShiftRight')) && (state.battery + state.batteryB) >= 5 ? 1.9 : 1;
    const speed = 320 * dashBoost;
    let movedByKey = false;
    if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) {
      state.pointer.x -= speed * dt;
      movedByKey = true;
    }
    if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) {
      state.pointer.x += speed * dt;
      movedByKey = true;
    }
    if (state.keys.has('KeyW')) {
      state.pointer.y -= speed * dt;
      movedByKey = true;
    }
    if (state.keys.has('KeyS')) {
      state.pointer.y += speed * dt;
      movedByKey = true;
    }
    if (movedByKey) {
      state.pointer.x = Math.max(24, Math.min(state.width - 24, state.pointer.x));
      state.pointer.y = Math.max(24, Math.min(state.height - 24, state.pointer.y));
    }

    // Smooth caliper follow
    const lerp = 1 - Math.exp(-18 * dt);
    state.caliper.x += (state.pointer.x - state.caliper.x) * lerp;
    state.caliper.y += (state.pointer.y - state.caliper.y) * lerp;
    state.caliper.pulse = Math.max(0, state.caliper.pulse - dt * 5);
    state.binFlash.accept = Math.max(0, state.binFlash.accept - dt * 3.5);
    state.binFlash.reject = Math.max(0, state.binFlash.reject - dt * 3.5);
    checkStringCollisions(dt);

    // Continuous smooth jaw slider movement via held keys (strictly clamped)
    const canDash = (state.battery + state.batteryB) >= 5;
    const isJawDashing = (state.keys.has('ShiftLeft') || state.keys.has('ShiftRight')) && canDash;
    const jawSpeed = isJawDashing ? 1.65 : 0.75; // mm per second
    if (state.keys.has('ArrowUp') || state.keys.has('KeyE')) {
      state.targetJawMm = clampMm(state.targetJawMm + jawSpeed * dt);
    }
    if (state.keys.has('ArrowDown') || state.keys.has('KeyQ')) {
      state.targetJawMm = clampMm(state.targetJawMm - jawSpeed * dt);
    }
    const jawLerp = 1 - Math.exp(-16 * dt);
    state.jawMm = clampMm(state.jawMm + (state.targetJawMm - state.jawMm) * jawLerp);
    const curStep = Math.round(state.jawMm * 20); // every 0.05 mm
    if (state.mode === 'playing' && lastTickStep !== -1 && curStep !== lastTickStep) {
      playRatchetTick();
    }
    lastTickStep = curStep;
    readoutCurrent.textContent = `${state.jawMm.toFixed(2)} mm`;

    // Update particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      if (p.age >= p.life) state.particles.splice(i, 1);
    }

    // Update floating texts
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const t = state.floatingTexts[i];
      t.age += dt;
      t.y -= 34 * dt;
      if (t.age >= t.life) state.floatingTexts.splice(i, 1);
    }

    // Drift dust motes in sunbeam
    for (const m of state.dustMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x > state.width + 8) m.x = -8;
      if (m.y < -8) m.y = state.height + 8;
      if (m.y > state.height + 8) m.y = -8;
    }
  }

  function drawBenchCaliper() {
    const r = getBenchCaliperRect();
    const norm = (state.jawMm - state.minMm) / (state.maxMm - state.minMm);
    const sliderX = r.scaleX + norm * r.scaleW;
    const beamY = r.y + 22;
    const beamH = 26;

    ctx.save();

    // Soft cast shadow on workbench
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.roundRect(r.x - 4, beamY + 6, r.w + 8, beamH + 8, 8);
    ctx.fill();

    // Fixed Jaw (Left, solid brushed steel/brass)
    const fixedGrad = ctx.createLinearGradient(r.x + 26, beamY - 26, r.x + 64, beamY + beamH);
    fixedGrad.addColorStop(0, '#f0d28a');
    fixedGrad.addColorStop(0.5, '#c7973c');
    fixedGrad.addColorStop(1, '#8c6520');
    ctx.fillStyle = fixedGrad;
    ctx.beginPath();
    ctx.moveTo(r.scaleX - 30, beamY);
    ctx.lineTo(r.scaleX, beamY);
    ctx.lineTo(r.scaleX, beamY - 24);
    ctx.lineTo(r.scaleX - 10, beamY - 26);
    ctx.lineTo(r.scaleX - 30, beamY - 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 26, 10, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Main Measurement Scale Beam
    const beamGrad = ctx.createLinearGradient(0, beamY, 0, beamY + beamH);
    beamGrad.addColorStop(0, '#e3e6e8');
    beamGrad.addColorStop(0.5, '#bfc6ca');
    beamGrad.addColorStop(1, '#8e969b');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.roundRect(r.scaleX - 34, beamY, r.w - 30, beamH, 4);
    ctx.fill();
    ctx.strokeStyle = '#3c4246';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Etched Millimeter Scale Ticks (2.0 to 4.0 mm)
    ctx.strokeStyle = '#24292c';
    ctx.fillStyle = '#1f2326';
    ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const steps = 40; // 0.05 mm per tick
    for (let i = 0; i <= steps; i++) {
      const tx = r.scaleX + (i / steps) * r.scaleW;
      const isMajor = i % 10 === 0;
      const isMid = i % 5 === 0;
      const tickH = isMajor ? 11 : isMid ? 7 : 4;
      ctx.lineWidth = isMajor ? 1.4 : 0.85;
      ctx.beginPath();
      ctx.moveTo(tx, beamY + 1);
      ctx.lineTo(tx, beamY + 1 + tickH);
      ctx.stroke();
      if (isMajor) {
        const val = (state.minMm + (i / steps) * (state.maxMm - state.minMm)).toFixed(1);
        ctx.fillText(val, tx, beamY + 21);
      }
    }

    // Movable Jaw (Right, slides with measurement)
    const jawGrad = ctx.createLinearGradient(sliderX, beamY - 26, sliderX + 26, beamY + beamH);
    jawGrad.addColorStop(0, '#f3d893');
    jawGrad.addColorStop(0.5, '#c9973b');
    jawGrad.addColorStop(1, '#855f1d');
    ctx.fillStyle = jawGrad;
    ctx.beginPath();
    ctx.moveTo(sliderX, beamY);
    ctx.lineTo(sliderX + 26, beamY);
    ctx.lineTo(sliderX + 26, beamY - 8);
    ctx.lineTo(sliderX + 8, beamY - 26);
    ctx.lineTo(sliderX, beamY - 24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 26, 10, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Knurled Brass Slider Carriage
    const carW = 36;
    const carX = sliderX - 6;
    const carGrad = ctx.createLinearGradient(0, beamY - 4, 0, beamY + beamH + 14);
    carGrad.addColorStop(0, state.draggingSlider ? '#ffe08c' : '#e8be63');
    carGrad.addColorStop(0.6, '#b8832c');
    carGrad.addColorStop(1, '#7a5418');
    ctx.fillStyle = carGrad;
    ctx.beginPath();
    ctx.roundRect(carX, beamY - 3, carW, beamH + 16, 5);
    ctx.fill();
    ctx.strokeStyle = '#3a250b';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Slider indicator hairline
    ctx.strokeStyle = '#d04a38';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(sliderX, beamY - 1);
    ctx.lineTo(sliderX, beamY + 12);
    ctx.stroke();

    // Simplified Vernier Sub-Scale ticks along carriage edge
    const vReading = getVernierReading();
    ctx.strokeStyle = 'rgba(28, 18, 8, 0.72)';
    ctx.lineWidth = 0.9;
    for (let v = 0; v <= 10; v++) {
      const vx = carX + 4 + (v / 10) * (carW - 8);
      const isAligned = v === Math.round(vReading.vernierMm * 100);
      if (isAligned) {
        ctx.strokeStyle = '#d04a38';
        ctx.lineWidth = 1.5;
      } else {
        ctx.strokeStyle = 'rgba(28, 18, 8, 0.6)';
        ctx.lineWidth = 0.85;
      }
      ctx.beginPath();
      ctx.moveTo(vx, beamY + 13);
      ctx.lineTo(vx, beamY + (v % 5 === 0 ? 22 : 19));
      ctx.stroke();
    }

    // Knurled thumbwheel ridges
    ctx.strokeStyle = 'rgba(48, 30, 10, 0.45)';
    ctx.lineWidth = 1;
    for (let k = 6; k <= 26; k += 4) {
      ctx.beginPath();
      ctx.moveTo(carX + k, beamY + beamH + 3);
      ctx.lineTo(carX + k, beamY + beamH + 10);
      ctx.stroke();
    }

    // Measurement Display Housing (Right end of bench caliper)
    const dispX = r.x + r.w - 92;
    const dispY = beamY - 4;
    const dispW = 86;
    const dispH = beamH + 8;
    ctx.fillStyle = '#1b140f';
    ctx.beginPath();
    ctx.roundRect(dispX, dispY, dispW, dispH, 6);
    ctx.fill();
    ctx.strokeStyle = '#d4a64a';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#f0ca72';
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${vReading.measuredMm.toFixed(2)}`, dispX + dispW * 0.5 - 8, dispY + dispH * 0.5);
    ctx.fillStyle = '#c7b59a';
    ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('mm', dispX + dispW - 14, dispY + dispH * 0.5 + 1);

    // Subtle label under beam (showing simplified vernier breakdown)
    ctx.fillStyle = 'rgba(244, 235, 217, 0.62)';
    ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `VERNIER: ${vReading.mainMm.toFixed(1)} + ${vReading.vernierMm.toFixed(2)} = ${vReading.measuredMm.toFixed(2)} mm`,
      r.scaleX - 30,
      beamY + beamH + 22
    );

    ctx.restore();
  }

  function drawIncomingPartCard() {
    const plate = getCurrentPlate();
    const node = getCurrentNode();
    const isFret = state.nodeIndex % 2 === 1;
    const cardW = Math.min(188, state.width * 0.24);
    if (state.width < 640) return; // keep compact viewports uncluttered
    const cardH = 118;
    const x = 24;
    const y = Math.max(96, state.height * 0.34);

    ctx.save();
    // Card background
    ctx.fillStyle = 'rgba(30, 22, 16, 0.88)';
    ctx.strokeStyle = 'rgba(212, 166, 74, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 10);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();

    // Header tag
    const laneTag = state.plateIndex >= 1 ? (state.nodeIndex % 2 === 0 ? ' · LANE A' : ' · LANE B') : '';
    ctx.fillStyle = '#d4a64a';
    ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText((isFret ? 'INCOMING FRET BAR' : 'INCOMING SOUNDBOARD') + laneTag, x + 12, y + 18);

    // Visual part swatch
    const normW = (node.target - state.minMm) / (state.maxMm - state.minMm);
    const swatchW = 54 + normW * 68;
    const swatchH = isFret ? 14 : 26;
    const sx = x + 12;
    const sy = y + 28 + (28 - swatchH) * 0.5;
    if (isFret) {
      const fg = ctx.createLinearGradient(sx, sy, sx, sy + swatchH);
      fg.addColorStop(0, '#f3d893');
      fg.addColorStop(0.5, '#c89b3c');
      fg.addColorStop(1, '#7a5a1b');
      ctx.fillStyle = fg;
    } else {
      const wg = ctx.createLinearGradient(sx, sy, sx, sy + swatchH);
      wg.addColorStop(0, plate.woodTop);
      wg.addColorStop(1, plate.woodBottom);
      ctx.fillStyle = wg;
    }
    ctx.beginPath();
    ctx.roundRect(sx, sy, swatchW, swatchH, isFret ? 4 : 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(244, 235, 217, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Part label
    ctx.fillStyle = '#f4ebd9';
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(node.label, x + 12, y + 74);

    // Prominent target width & tolerance display
    ctx.fillStyle = '#c7b59a';
    ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`TARGET  ·  ±${getNodeTolerance(plate, node).toFixed(2)} mm`, x + 12, y + 92);

    ctx.fillStyle = '#f0ca72';
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${node.target.toFixed(2)} mm`, x + 12, y + 110);

    ctx.restore();
  }

  function drawSortingBins() {
    const bins = getSortingBins();
    if (!bins) return;

    const drawBin = (rect, title, subtitle, count, accent, flash, flashColor) => {
      ctx.save();
      ctx.fillStyle = 'rgba(28, 20, 14, 0.90)';
      ctx.shadowColor = flash > 0 ? flashColor : 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = flash > 0 ? 22 * flash : 12;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = flash > 0 ? flashColor : accent;
      ctx.lineWidth = flash > 0 ? 2.5 : 1.5;
      ctx.stroke();

      // Label
      ctx.fillStyle = accent;
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(title, rect.x + 12, rect.y + 20);

      ctx.fillStyle = '#c7b59a';
      ctx.font = '500 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(subtitle, rect.x + 12, rect.y + 38);

      // Count badge
      ctx.fillStyle = '#f4ebd9';
      ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(String(count), rect.x + rect.w - 14, rect.y + 42);

      ctx.restore();
    };

    drawBin(
      bins.accept,
      'ACCEPTED PARTS',
      'Click to sort valid',
      state.acceptedCount,
      '#69b578',
      state.binFlash.accept,
      state.binFlash.acceptColor
    );

    drawBin(
      bins.reject,
      'REJECTED PARTS',
      'Click to sort invalid',
      state.rejectedCount,
      '#d06253',
      state.binFlash.reject,
      state.binFlash.rejectColor
    );
  }

  function drawLevel1Guide() {
    if (state.plateIndex !== 0 || state.mode !== 'playing') return;
    const steps = [
      {
        title: '1/4 · Adjust the Caliper Jaws',
        detail: 'Drag the brass slider, scroll wheel, or hold ↑/↓ (Q/E) to move the movable jaw.',
      },
      {
        title: '2/4 · Read the Vernier Measurement',
        detail: 'Check the mm display and red aligned tick: main scale (0.1) + vernier (0.01).',
      },
      {
        title: '3/4 · Compare Against Target Width',
        detail: 'Match the Incoming Part card target within ±0.14 mm tolerance.',
      },
      {
        title: '4/4 · Sort the Part Correctly',
        detail: 'Click Accepted Parts if within tolerance, or Rejected Parts if off.',
      },
    ];
    const step = steps[Math.min(state.nodeIndex, steps.length - 1)];

    ctx.save();
    ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
    const w1 = ctx.measureText(step.title).width;
    const w2 = ctx.measureText(step.detail).width;
    const tw = Math.min(state.width - 36, Math.max(w1, w2) + 40);
    const th = 48;
    const x = (state.width - tw) * 0.5;
    const y = 12;

    ctx.fillStyle = 'rgba(28, 20, 14, 0.90)';
    ctx.strokeStyle = 'rgba(240, 202, 114, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x, y, tw, th, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f0ca72';
    ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(step.title, state.width * 0.5, y + 16);

    ctx.fillStyle = '#f4ebd9';
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(step.detail, state.width * 0.5, y + 34);
    ctx.restore();
  }

  function drawLevel2WorkshopOverlay() {
    if (state.plateIndex !== 1 || state.mode !== 'playing') return;
    const b = getPlateBounds();
    ctx.save();

    // Split lane horizontal brass divider bar across the soundboard bench
    const midY = b.cy;
    ctx.strokeStyle = 'rgba(212, 166, 74, 0.38)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(b.cx - b.w * 0.56, midY);
    ctx.lineTo(b.cx + b.w * 0.56, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Lane badges (Upper / Lower) with active highlight
    const activeLane = state.nodeIndex % 2 === 0 ? 'A' : 'B';
    ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = activeLane === 'A' ? '#7ae08c' : 'rgba(240, 202, 114, 0.55)';
    ctx.fillText(
      activeLane === 'A' ? '▸ LANE A · UPPER (ACTIVE)' : 'LANE A · UPPER',
      b.cx - b.w * 0.54,
      b.cy - b.h * 0.34
    );
    ctx.fillStyle = activeLane === 'B' ? '#7ae08c' : 'rgba(240, 202, 114, 0.55)';
    ctx.fillText(
      activeLane === 'B' ? '▸ LANE B · LOWER (ACTIVE)' : 'LANE B · LOWER',
      b.cx - b.w * 0.54,
      b.cy + b.h * 0.34
    );

    // Station markers (Station 1 & Station 2)
    const drawStationBadge = (sx, sy, label) => {
      ctx.fillStyle = 'rgba(28, 20, 14, 0.85)';
      ctx.strokeStyle = 'rgba(212, 166, 74, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(sx - 36, sy - 11, 72, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0ca72';
      ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, sx, sy + 0.5);
    };
    drawStationBadge(b.cx - b.w * 0.25, b.cy - b.h * 0.52, 'STATION 1');
    drawStationBadge(b.cx + b.w * 0.25, b.cy - b.h * 0.52, 'STATION 2');

    // Brass clamp obstacle markers flanking the center waist
    const drawClamp = (cx, cy) => {
      ctx.fillStyle = '#3b2413';
      ctx.strokeStyle = '#d4a64a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - 8, cy - 14, 16, 28, 4);
      ctx.fill();
      ctx.stroke();
    };
    drawClamp(b.cx - b.w * 0.52, midY);
    drawClamp(b.cx + b.w * 0.52, midY);

    ctx.restore();
  }

  function getStringObstacles() {
    if (state.plateIndex === 0) return []; // keep Level 1 calm & obstacle-free
    const b = getPlateBounds();
    const list = [
      {
        y: b.cy + Math.sin(state.time * 1.45) * b.h * 0.28,
        x1: b.cx - b.w * 0.56,
        x2: b.cx + b.w * 0.56,
        color: '#e5c171',
      },
    ];
    if (state.plateIndex >= 2) {
      list.push({
        y: b.cy + Math.cos(state.time * 1.9 + 1.1) * b.h * 0.30,
        x1: b.cx - b.w * 0.56,
        x2: b.cx + b.w * 0.56,
        color: '#c9d1d6',
      });
    }
    return list;
  }

  function checkStringCollisions(dt) {
    state.stringHitCooldown = Math.max(0, state.stringHitCooldown - dt);
    state.stringVibrate = Math.max(0, state.stringVibrate - dt * 2.4);
    if (state.mode !== 'playing' || state.draggingSlider || state.stringHitCooldown > 0) return;

    const obstacles = getStringObstacles();
    for (const s of obstacles) {
      const withinX = state.caliper.x >= s.x1 && state.caliper.x <= s.x2;
      const distY = Math.abs(state.caliper.y - s.y);
      if (withinX && distY < 10) {
        state.stringHitCooldown = 0.75;
        state.stringVibrate = 1;
        state.streak = 0;
        state.battery = Math.max(0, state.battery - 4);
        playPluck(165, 0.35, 0.14);
        spawnParticles(state.caliper.x, s.y, '#f0ca72', 12);
        spawnFloatingText(state.caliper.x, s.y - 18, 'STRING TENSION!', '#d06253');
        updateBatteryHUD();
        break;
      }
    }
  }

  function drawStringObstacles() {
    if (state.mode !== 'playing') return;
    const obstacles = getStringObstacles();
    if (!obstacles.length) return;

    ctx.save();
    for (const s of obstacles) {
      const vib = state.stringVibrate > 0 ? Math.sin(state.time * 55) * 6 * state.stringVibrate : 0;

      // Shadow
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y + 4);
      ctx.quadraticCurveTo((s.x1 + s.x2) * 0.5, s.y + 4 + vib, s.x2, s.y + 4);
      ctx.stroke();

      // Tension guitar string
      ctx.strokeStyle = state.stringVibrate > 0.2 ? '#ff8a6b' : s.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y);
      ctx.quadraticCurveTo((s.x1 + s.x2) * 0.5, s.y + vib, s.x2, s.y);
      ctx.stroke();

      // Brass anchor pegs on both ends
      for (const px of [s.x1, s.x2]) {
        ctx.fillStyle = '#3b2413';
        ctx.strokeStyle = '#d4a64a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, s.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function render() {
    drawWorkbenchBackground();
    drawSoundboardPlate();
    drawLevel2WorkshopOverlay();
    drawMeasurementNodes();
    drawStringObstacles();
    drawEffects();
    if (state.mode === 'playing') {
      drawLevel1Guide();
      drawIncomingPartCard();
      drawSortingBins();
      drawBenchCaliper();
      if (!state.draggingSlider) {
        drawCaliper();
      }
    }
  }

  function frame(now) {
    if (!state.lastFrame) state.lastFrame = now;
    const dt = Math.min(0.05, (now - state.lastFrame) / 1000);
    state.lastFrame = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // --- Init ---
  resize();
  syncHUD();
  requestAnimationFrame(frame);
})();

(() => {
  'use strict';

  // --- DOM References ---
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const hudPlate = document.getElementById('hud-plate');
  const hudScore = document.getElementById('hud-score');
  const hudStreak = document.getElementById('hud-streak');

  const readoutTarget = document.getElementById('readout-target');
  const readoutCurrent = document.getElementById('readout-current');
  const readoutTol = document.getElementById('readout-tol');

  const overlay = document.getElementById('overlay');
  const overlayKicker = document.getElementById('overlay-kicker');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayCopy = document.getElementById('overlay-copy');
  const overlayMetrics = document.getElementById('overlay-metrics');
  const finalScoreEl = document.getElementById('final-score');
  const finalAccuracyEl = document.getElementById('final-accuracy');

  const btnPlay = document.getElementById('btn-play');
  const btnSound = document.getElementById('btn-sound');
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
        { rx: -0.22, ry: -0.18, target: 2.85, label: 'Upper Bout' },
        { rx: 0.0, ry: -0.02, target: 3.10, label: 'Soundhole Ring' },
        { rx: 0.24, ry: 0.16, target: 2.65, label: 'Lower Treble' },
        { rx: -0.18, ry: 0.22, target: 2.75, label: 'Lower Bass' },
      ],
    },
    {
      name: 'Flamed Maple Back',
      woodTop: '#c98e52',
      woodBottom: '#9b622d',
      grainColor: 'rgba(92, 48, 16, 0.20)',
      tolerance: 0.10,
      nodes: [
        { rx: 0.0, ry: -0.24, target: 3.40, label: 'Neck Block' },
        { rx: -0.24, ry: -0.02, target: 2.95, label: 'Waist Left' },
        { rx: 0.22, ry: 0.0, target: 2.90, label: 'Waist Right' },
        { rx: 0.0, ry: 0.24, target: 3.25, label: 'End Block' },
      ],
    },
    {
      name: 'Western Red Cedar',
      woodTop: '#b97b4c',
      woodBottom: '#8c532c',
      grainColor: 'rgba(72, 34, 14, 0.22)',
      tolerance: 0.08,
      nodes: [
        { rx: -0.20, ry: -0.20, target: 2.55, label: 'Treble Shoulder' },
        { rx: 0.18, ry: -0.18, target: 2.60, label: 'Bass Shoulder' },
        { rx: 0.0, ry: 0.04, target: 2.95, label: 'Bridge Patch' },
        { rx: -0.14, ry: 0.24, target: 2.40, label: 'Lower Rim' },
        { rx: 0.16, ry: 0.22, target: 2.45, label: 'Fan Brace' },
      ],
    },
  ];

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
    minMm: 2.00,
    maxMm: 4.00,
    pointer: { x: 640, y: 360, active: false },
    caliper: { x: 640, y: 360, pulse: 0 },
    keys: new Set(),
    particles: [],
    floatingTexts: [],
    nodeResults: [], // per node on current plate
    time: 0,
    lastFrame: 0,
  };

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

    if (!state.pointer.active) {
      state.pointer.x = state.width * 0.5;
      state.pointer.y = state.height * 0.5;
      state.caliper.x = state.pointer.x;
      state.caliper.y = state.pointer.y;
    }
  }

  // --- UI Sync ---
  function syncHUD() {
    const plate = getCurrentPlate();
    const node = getCurrentNode();
    hudPlate.textContent = `${state.plateIndex + 1} / ${PLATES.length}`;
    hudScore.textContent = String(state.score);
    hudStreak.textContent = String(state.streak);
    readoutTarget.textContent = `${node.target.toFixed(2)} mm`;
    readoutCurrent.textContent = `${state.jawMm.toFixed(2)} mm`;
    readoutTol.textContent = `±${plate.tolerance.toFixed(2)} mm`;
  }

  function startGame() {
    ensureAudio();
    state.mode = 'playing';
    state.plateIndex = 0;
    state.nodeIndex = 0;
    state.score = 0;
    state.streak = 0;
    state.bestAccuracy = 0;
    state.totalAccuracy = 0;
    state.measurementsCount = 0;
    state.nodeResults = [];
    state.particles = [];
    state.floatingTexts = [];
    state.jawMm = 2.80;

    overlay.classList.add('hidden');
    syncHUD();
    playPluck(330, 0.35, 0.10);
  }

  function showCompletion() {
    state.mode = 'complete';
    const avg = state.measurementsCount > 0
      ? Math.round(state.totalAccuracy / state.measurementsCount)
      : 0;
    overlayKicker.textContent = 'Workshop Complete';
    overlayTitle.textContent = 'All Plates Calibrated';
    overlayCopy.textContent = `You inspected all ${PLATES.length} acoustic soundboards with an average precision of ${avg}%.`;
    finalScoreEl.textContent = String(state.score);
    finalAccuracyEl.textContent = `${Math.round(state.bestAccuracy)}%`;
    overlayMetrics.hidden = false;
    btnPlay.textContent = 'Inspect Again';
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

    const diff = Math.abs(state.jawMm - node.target);
    const ratio = diff / plate.tolerance;
    const accuracy = Math.max(0, Math.min(100, (1 - diff / (plate.tolerance * 3)) * 100));

    state.measurementsCount += 1;
    state.totalAccuracy += accuracy;
    if (accuracy > state.bestAccuracy) state.bestAccuracy = accuracy;

    let label = 'MISS';
    let points = 0;
    let color = '#d06253';

    if (ratio <= 0.35) {
      label = 'PERFECT';
      points = 150 + state.streak * 20;
      color = '#7ae08c';
      state.streak += 1;
      playPluck(587.33, 0.55, 0.15);
    } else if (ratio <= 1.0) {
      label = 'FINE';
      points = 100 + state.streak * 10;
      color = '#f0ca72';
      state.streak += 1;
      playPluck(440, 0.45, 0.13);
    } else if (ratio <= 1.8) {
      label = 'CLOSE';
      points = 40;
      color = '#e2a44c';
      state.streak = 0;
      playPluck(329.63, 0.35, 0.10);
    } else {
      state.streak = 0;
      playPluck(220, 0.30, 0.10);
    }

    state.score += points;
    state.nodeResults.push({ x: pos.x, y: pos.y, color });

    spawnParticles(pos.x, pos.y, color, points >= 100 ? 20 : 10);
    spawnFloatingText(pos.x, pos.y - 24, `${label} ${points > 0 ? '+' + points : ''}`, color);

    // Advance node / plate
    state.nodeIndex += 1;
    if (state.nodeIndex >= plate.nodes.length) {
      state.plateIndex += 1;
      state.nodeIndex = 0;
      state.nodeResults = [];
      if (state.plateIndex >= PLATES.length) {
        syncHUD();
        showCompletion();
        return;
      }
      // Subtle chord for next plate
      playPluck(392, 0.5, 0.09);
    }

    syncHUD();
  }

  // --- Input Handling ---
  function adjustJaw(delta) {
    state.jawMm = Math.max(state.minMm, Math.min(state.maxMm, state.jawMm + delta));
    readoutCurrent.textContent = `${state.jawMm.toFixed(2)} mm`;
  }

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.pointer.x = e.clientX - rect.left;
    state.pointer.y = e.clientY - rect.top;
    state.pointer.active = true;
  });

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.pointer.x = e.clientX - rect.left;
    state.pointer.y = e.clientY - rect.top;
    state.caliper.x = state.pointer.x;
    state.caliper.y = state.pointer.y;
    if (state.mode === 'playing') attemptMeasurement();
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
      else if (state.mode === 'title' || state.mode === 'complete') startGame();
    } else if (e.code === 'ArrowUp' || e.code === 'KeyE') {
      adjustJaw(0.05);
    } else if (e.code === 'ArrowDown' || e.code === 'KeyQ') {
      adjustJaw(-0.05);
    }
  });

  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.code);
  });

  btnPlay.addEventListener('click', startGame);
  btnRestart.addEventListener('click', startGame);
  btnSound.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    btnSound.textContent = soundEnabled ? '🔊' : '🔇';
  });

  window.addEventListener('resize', resize);

  // --- Drawing Helpers ---
  function drawWorkbenchBackground() {
    const { width, height } = state;
    const grad = ctx.createRadialGradient(
      width * 0.5, height * 0.46, Math.min(width, height) * 0.1,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.72
    );
    grad.addColorStop(0, '#463122');
    grad.addColorStop(0.65, '#2b1e15');
    grad.addColorStop(1, '#1a120c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle workbench plank seams & grain
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.lineWidth = 1.5;
    const plankH = 72;
    for (let y = plankH; y < height; y += plankH) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Subtle drafting mat grid in center
    ctx.strokeStyle = 'rgba(244, 235, 217, 0.045)';
    ctx.lineWidth = 1;
    const grid = 40;
    for (let x = (width % grid) * 0.5; x < width; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = (height % grid) * 0.5; y < height; y += grid) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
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

    // Keyboard caliper movement
    const speed = 320;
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
  }

  function render() {
    drawWorkbenchBackground();
    drawSoundboardPlate();
    drawMeasurementNodes();
    drawEffects();
    if (state.mode === 'playing') {
      drawCaliper();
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

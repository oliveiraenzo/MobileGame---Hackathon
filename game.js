'use strict';

const app = document.getElementById('app');
const c = document.getElementById('c');
let ctx = c.getContext('2d');
const overlay = document.getElementById('overlay');
const panel = document.getElementById('panel');
const stats = document.getElementById('stats');
const hudName = document.getElementById('hud-name');
const hudSetbacks = document.getElementById('hud-setbacks');
const progressFill = document.getElementById('progress-fill');
const gameToast = document.getElementById('game-toast');
const tapHint = document.getElementById('tap-hint');
const jumpBtn = document.getElementById('jump');
const soundBtn = document.getElementById('sound-toggle');

const FINISH = 8600;
const FINALE_X = 8600;
const CHASM_START_X = 7960;
const GAP_START = 8600;
const GAP_END = 8900;
const STRETCH_START = 8100;

const P = {
  pink: '#D94C8A',
  pinkBright: '#EE5D9B',
  rose: '#F58BB4',
  green: '#6FAE5E',
  plum: '#6B1F45',
  plumDeep: '#4A1230',
  cream: '#FFF7F9',
  ink: '#2F2A2D',
};

const chapters = [
  {
    at: 2350,
    label: 'DIGITAL BARRIER',
    title: 'Application incomplete',
    text: 'The role fits your experience. But an unfamiliar online application asks for a document upload you haven’t learned yet.',
  },
  {
    at: 4550,
    label: 'POSTAL CODE BIAS',
    title: 'Application not considered',
    text: 'Your neighborhood is judged before your skills are reviewed.',
  },
  {
    at: 6750,
    label: 'AGE-BIAS',
    title: 'Another rejection',
    text: 'You meet the qualifications. Yet the employer makes assumptions about your adaptability because of your age, without speaking to you.',
  },
];

const profiles = {
  lia: { name: 'Lia', pronoun: 'She' },
  jose: { name: 'José', pronoun: 'He' },
};

const ENTRY_X = -120;
const ENTRY_DELAY = 1.3;
const ENTRY_SPEED = 140;

// Dynamic viewport coordinates (in world units)
let viewW = 900;
let viewH = 600;
let isPortrait = false;
let W = 900;
let H = 600;
let G = 460;
let worldScale = 1;
let finaleZoom = 1;
let dpr = 1;

// Game state
let selected = 'lia';
let entryTime = 0;
let mode = 'intro';
let x = 80;
let y = 0;
let vy = 0;
let cam = 0;
let stage = 0;
let attempts = 0;
let hits = 0;
let inv = 0;
let flash = 0;
let shakeTime = 0;
let clock = 0;
let last = 0;
let obstacles = [];
let doorX = FINALE_X;
let finaleTime = 0;
let finaleDepth = 0;
let finaleFallY = 0;
let finalePebbles = [];
let finaleToastShown = false;
let finaleFallSfxPlayed = false;
let fallTime = 0;
let stretch = 0;
let interviews = 0;
let toastText = '';
let toastTime = 0;
let jumpBuffer = 0;
let wasInAir = false;
let squashX = 1;
let squashY = 1;
let stepDustTimer = 0;

// Ambient world elements
let particles = [];
let petals = [];
let clouds = [];

// Web Audio synthesizer + subtle background music (starts at 1:00)
let audioCtx = null;
let soundEnabled = true;

const BGM_START_TIME = 60;
const BGM_TARGET_VOLUME = 0.06;
const bgm = new Audio('Gold_on_the_Pavement.mp3');
bgm.preload = 'auto';
bgm.volume = 0;
let bgmFadeRaf = 0;

function seekBgmToStart() {
  const applySeek = () => {
    try {
      if (!Number.isNaN(bgm.duration) && bgm.duration > BGM_START_TIME) {
        bgm.currentTime = BGM_START_TIME;
      } else {
        bgm.currentTime = BGM_START_TIME;
      }
    } catch (_) {}
  };
  if (bgm.readyState >= 1) {
    applySeek();
  } else {
    bgm.addEventListener('loadedmetadata', applySeek, { once: true });
  }
}

function fadeBgmTo(targetVol, durationMs = 1400) {
  if (bgmFadeRaf) cancelAnimationFrame(bgmFadeRaf);
  const startVol = bgm.volume;
  const startTime = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - startTime) / durationMs);
    bgm.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * t));
    if (t < 1) bgmFadeRaf = requestAnimationFrame(step);
  };
  bgmFadeRaf = requestAnimationFrame(step);
}

function startBgm(resetToMinuteOne = false) {
  bgm.muted = !soundEnabled;
  if (resetToMinuteOne || bgm.currentTime < BGM_START_TIME) {
    seekBgmToStart();
  }
  if (!soundEnabled) return;
  bgm.volume = 0;
  const playPromise = bgm.play();
  if (playPromise && typeof playPromise.then === 'function') {
    playPromise.then(() => fadeBgmTo(BGM_TARGET_VOLUME, 1400)).catch(() => {});
  } else {
    fadeBgmTo(BGM_TARGET_VOLUME, 1400);
  }
}

function pauseBgm() {
  if (bgmFadeRaf) cancelAnimationFrame(bgmFadeRaf);
  bgm.pause();
}

function stopBgm() {
  pauseBgm();
  bgm.volume = 0;
  seekBgmToStart();
}

bgm.addEventListener('ended', () => {
  seekBgmToStart();
  if (soundEnabled && mode !== 'intro' && mode !== 'paused') {
    bgm.play().catch(() => {});
  }
});

const $ = (id) => document.getElementById(id);

function ensureAudio() {
  if (!soundEnabled) return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freqStart, freqEnd, duration, type = 'sine', gainVal = 0.08) {
  const ac = ensureAudio();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration);
  } catch (_) {}
}

function sfxJump() {
  playTone(280, 560, 0.14, 'triangle', 0.08);
}

function sfxLand() {
  playTone(135, 70, 0.08, 'sine', 0.05);
}

function sfxHit() {
  playTone(190, 75, 0.22, 'sawtooth', 0.06);
}

function sfxGate() {
  playTone(440, 554, 0.14, 'sine', 0.07);
  setTimeout(() => playTone(554, 660, 0.22, 'sine', 0.07), 90);
}

function sfxFall() {
  playTone(320, 110, 0.45, 'triangle', 0.07);
}

function initAmbience() {
  clouds = [];
  for (let i = 0; i < 6; i++) {
    clouds.push({
      x: i * 240 + Math.random() * 120,
      y: 0.14 + Math.random() * 0.24,
      s: 0.75 + Math.random() * 0.65,
      speed: 8 + Math.random() * 10,
    });
  }
  petals = [];
  for (let i = 0; i < 16; i++) {
    petals.push({
      x: Math.random() * 1200,
      y: Math.random() * 600,
      vx: -18 - Math.random() * 24,
      vy: 10 + Math.random() * 16,
      r: 3 + Math.random() * 3.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 3,
      color: i % 3 === 0 ? '#fff2f7' : i % 3 === 1 ? '#f8a5c4' : '#f472a7',
    });
  }
}

function spawnDust(wx, wy, count = 6, color = 'rgba(255, 244, 248, 0.78)') {
  for (let i = 0; i < count; i++) {
    particles.push({
      x: wx + (Math.random() - 0.5) * 20,
      y: wy + Math.random() * 8,
      vx: -45 - Math.random() * 80 + (Math.random() - 0.5) * 60,
      vy: 25 + Math.random() * 70,
      r: 3.5 + Math.random() * 5,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
      color,
    });
  }
}

function spawnImpact(wx, wy) {
  const colors = ['#D94C8A', '#FFF7F9', '#6B1F45', '#F58BB4'];
  for (let i = 0; i < 14; i++) {
    const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
    const speed = 70 + Math.random() * 150;
    particles.push({
      x: wx,
      y: wy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed + 40,
      r: 4 + Math.random() * 4.5,
      life: 0.42 + Math.random() * 0.25,
      maxLife: 0.67,
      color: colors[i % colors.length],
    });
  }
}

function getCamOffset() {
  return Math.min(250, Math.max(92, Math.round(W * 0.24)));
}

function getGapEnd() {
  return isPortrait ? GAP_START + 185 : GAP_END;
}

function applyViewportMetrics() {
  const effScale = worldScale * finaleZoom;
  W = viewW / effScale;
  H = viewH / effScale;
  G = Math.round(H * (isPortrait ? 0.72 : 0.78));
}

function resizeCanvas() {
  const rect = c.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  viewW = rect.width;
  viewH = rect.height;
  isPortrait = viewW < viewH;
  worldScale = isPortrait
    ? Math.max(0.68, Math.min(1.15, viewW / 490))
    : Math.max(0.56, Math.min(1.22, viewH / 580));

  applyViewportMetrics();

  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(viewW * dpr);
  const targetH = Math.round(viewH * dpr);
  if (c.width !== targetW || c.height !== targetH) {
    c.width = targetW;
    c.height = targetH;
  }

  ctx.setTransform(dpr * worldScale * finaleZoom, 0, 0, dpr * worldScale * finaleZoom, 0, 0);
  if (mode !== 'intro') {
    cam = Math.max(0, x - getCamOffset());
    draw();
  }
}

function rr(rx, ry, rw, rh, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(rx, ry, rw, rh, r);
  ctx.fill();
}

function ellipse(ex, ey, rx, ry, fill, angle = 0) {
  ctx.beginPath();
  ctx.ellipse(ex, ey, rx, ry, angle, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function line(points, color, width = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
  ctx.stroke();
}

function text(s, tx, ty, size = 20, color = P.plum, align = 'left', weight = 600, font = 'system-ui') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.fillText(s, tx, ty);
}

function poly(p, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  p.forEach((a, i) => (i ? ctx.lineTo(...a) : ctx.moveTo(...a)));
  ctx.closePath();
  ctx.fill();
}

function flower(fx, fy, r = 10) {
  ctx.save();
  ctx.translate(fx, fy);
  for (let i = 0; i < 9; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 9);
    ellipse(0, -r * 0.6, r * 0.31, r * 0.82, '#ed9b9e');
    ellipse(0, -r * 0.52, r * 0.22, r * 0.7, '#fff7e6');
    ctx.restore();
  }
  ellipse(0, 0, r * 0.27, r * 0.27, '#f1c465');
  ctx.restore();
}

function fruit(fx, fy, s = 1) {
  ctx.save();
  ctx.translate(fx, fy);
  ctx.scale(s, s);
  ellipse(0, 0, 12, 16, P.pink, -0.2);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    ctx.save();
    ctx.rotate(a);
    poly([[-3, -10], [-7, -20], [2, -14], [4, -7]], P.green);
    ctx.restore();
  }
  ellipse(-4, -4, 3, 6, '#f990ba', -0.5);
  ctx.restore();
}

function plant(px, py, s = 1, withFruit = true) {
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(s, s);
  line([[0, 0], [-4, -23], [4, -47], [0, -68]], '#487f49', 8);
  line([[1, -19], [-24, -34], [-29, -53]], P.green, 7);
  line([[2, -28], [24, -43], [30, -61]], P.green, 7);
  line([[1, -48], [16, -61]], '#8bc578', 4);
  for (let j = 0; j < 4; j++) {
    line([[-3, -14 - j * 13], [-10, -19 - j * 13]], '#b7d8a1', 1.4);
  }
  if (withFruit) {
    fruit(-25, -42, 0.65);
    flower(30, -64, 8);
  } else {
    flower(0, -70, 10);
  }
  ctx.restore();
}

function buildWorld() {
  const labels = [
    'Evolving Technical Requirements',
    'Limited Access to Targeted Training',
    'Limited Accessible Transportation',
    'Prejudices Against Neighborhoods',
    'Overlooked Professional Experience',
    'Negative Preconceptions',
  ];
  obstacles = [];
  for (let i = 0; i < 3; i++) {
    const b = i * 2200;
    for (let j = 0; j < 2; j++) {
      const startX = b + (j === 0 ? 1050 : 1780);
      obstacles.push({
        x: startX,
        startX,
        w: j === 0 ? 78 : 84,
        h: j === 0 ? 58 : 66,
        lift: 0,
        hit: false,
        tracking: false,
        label: labels[i * 2 + j],
      });
    }
  }
}

function approach(value, target, step) {
  return value + Math.max(-step, Math.min(step, target - value));
}

function showToast(msg, duration = 1.6) {
  toastText = msg;
  toastTime = duration;
  gameToast.textContent = msg;
  gameToast.classList.add('visible');
}

function hideToast() {
  toastTime = 0;
  gameToast.classList.remove('visible');
}

function updateHUD() {
  hudName.textContent = `${profiles[selected].name}’s Job Search`;
  hudSetbacks.textContent = `Setbacks: ${hits}`;
  const rawPct = mode === 'finale' || mode === 'end'
    ? 92 + Math.min(4, finaleDepth * 4)
    : (Math.max(0, x) / FINALE_X) * 92;
  const pct = Math.max(2, Math.min(96, rawPct));
  progressFill.style.width = `${pct.toFixed(1)}%`;
  for (let i = 0; i < 3; i++) {
    const pip = $(`pip-${i}`);
    if (pip) pip.classList.toggle('passed', stage > i);
  }
  tapHint.classList.toggle('faded', mode !== 'entry' && (x > 420 || mode === 'finale'));
}

function updateStats() {
  stats.textContent = `${attempts} application${attempts === 1 ? '' : 's'} · ${interviews} interview${interviews === 1 ? '' : 's'}`;
}

function updateObstacle(o, dt) {
  if (o.hit) {
    o.lift = approach(o.lift, 0, dt * 320);
    return;
  }
  // The barrier actively follows the character's jump instead of rewarding perfect timing.
  if (y > 8 && x + 185 >= o.startX && x < o.startX + o.w + 120) o.tracking = true;
  if (o.tracking) {
    o.x = approach(o.x, x + 12, dt * 440);
    o.lift = approach(o.lift, Math.max(0, y - 8), dt * 860);
  }
  const intersects = x + 21 > o.x && x - 17 < o.x + o.w && y < o.lift + o.h && y + 105 > o.lift;
  const guaranteed = x >= o.startX + 100;
  if (intersects || guaranteed) {
    if (guaranteed && !intersects) {
      o.x = x + 10;
      o.lift = Math.max(0, y - 8);
    }
    o.hit = true;
    hits++;
    x = Math.max(80, x - 44);
    y = 0;
    vy = 0;
    inv = 0.6;
    flash = 0.28;
    shakeTime = 0.24;
    squashX = 1.18;
    squashY = 0.82;
    spawnImpact(o.x + o.w / 2, o.lift + o.h / 2);
    sfxHit();
    showToast('Setback. Keep going.', 1.5);
    updateHUD();
  }
}

function obstacleLabel(o, dx, top) {
  const fontSize = W < 620 ? 18 : 21;
  const lineHeight = fontSize + 5;
  ctx.font = `800 ${fontSize}px system-ui`;
  const maxLineWidth = Math.min(240, W - 44);
  const words = o.label.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && ctx.measureText(next).width > maxLineWidth) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);

  const lw = Math.max(136, ...lines.map((t) => ctx.measureText(t).width + 28));
  const lh = lines.length * lineHeight + 14;
  const center = dx + o.w / 2;
  const lx = Math.max(lw / 2 + 12, Math.min(W - lw / 2 - 12, center));
  const minTop = Math.max(110, H * 0.18);
  const ly = Math.max(minTop, top - lh - 18);

  ctx.save();
  ctx.shadowColor = 'rgba(74, 18, 48, 0.26)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  rr(lx - lw / 2, ly, lw, lh, 12, o.tracking ? '#8c1d52' : P.plum);
  ctx.restore();

  if (ly + lh < top) {
    poly([[lx - 7, ly + lh - 1], [lx + 7, ly + lh - 1], [center, top - 4]], o.tracking ? '#8c1d52' : P.plum);
  }
  lines.forEach((t, i) => text(t, lx, ly + fontSize + 4 + i * lineHeight, fontSize, P.cream, 'center', 800));
}

function resetState() {
  entryTime = 0;
  x = 80;
  y = 0;
  vy = 0;
  cam = 0;
  stage = 0;
  attempts = 0;
  hits = 0;
  inv = 0;
  flash = 0;
  shakeTime = 0;
  doorX = FINALE_X;
  finaleTime = 0;
  finaleDepth = 0;
  finaleFallY = 0;
  finalePebbles = [];
  finaleToastShown = false;
  finaleFallSfxPlayed = false;
  fallTime = 0;
  stretch = 0;
  interviews = 0;
  jumpBuffer = 0;
  wasInAir = false;
  squashX = 1;
  squashY = 1;
  finaleZoom = 1;
  applyViewportMetrics();
  particles = [];
  hideToast();
  buildWorld();
  updateStats();
  updateHUD();
}

function show(html, buttons) {
  panel.innerHTML = html + (buttons.length ? '<div class="actions"></div>' : '');
  for (const [label, fn, secondary] of buttons) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = fn;
    if (secondary) b.className = 'secondary';
    panel.querySelector('.actions').append(b);
  }
  overlay.hidden = false;
  panel.querySelector('button')?.focus({ preventScroll: true });
}

function intro() {
  mode = 'intro';
  stopBgm();
  document.body.classList.remove('is-playing');
  app.classList.remove('playing');
  stats.classList.remove('attention');
  resetState();
  $('selection').hidden = false;
  $('game-stage').hidden = true;
  overlay.hidden = true;
  drawPortraits();
  window.scrollTo(0, 0);
}

function start(id) {
  selected = id;
  ensureAudio();
  startBgm(true);
  resetState();
  document.body.classList.add('is-playing');
  app.classList.add('playing');
  $('selection').hidden = true;
  $('game-stage').hidden = false;
  c.setAttribute(
    'aria-label',
    `${profiles[selected].name}’s journey toward an interview. Tap anywhere or press Space to jump.`
  );
  x = ENTRY_X;
  mode = 'entry';
  overlay.hidden = true;
  window.scrollTo(0, 0);
  resizeCanvas();
  requestAnimationFrame(resizeCanvas);
  updateHUD();
  stats.classList.remove('attention');
  void stats.offsetWidth;
  stats.classList.add('attention');
}

function performJump() {
  vy = 700;
  y = 1;
  jumpBuffer = 0;
  wasInAir = true;
  squashX = 0.88;
  squashY = 1.15;
  spawnDust(x, 0, 7);
  sfxJump();
}

function requestJump() {
  if (mode !== 'run') return;
  if (y <= 2) {
    performJump();
  } else {
    // Buffer jump input for 130ms so early taps feel ultra-responsive on landing
    jumpBuffer = 0.13;
  }
}

function gate() {
  mode = 'gate';
  attempts++;
  updateStats();
  updateHUD();
  sfxGate();
  const ch = chapters[stage];
  show(
    `<div class="eyebrow">Application ${attempts} of 3 · ${ch.label}</div><h2>${ch.title}</h2><p>${ch.text}</p>`,
    [
      [
        stage === 2 ? 'Approach the interview →' : 'Keep going →',
        () => {
          stage++;
          x += 100;
          cam = Math.max(0, x - getCamOffset());
          mode = 'run';
          overlay.hidden = true;
          updateHUD();
        },
      ],
    ]
  );
}

function failure() {
  mode = 'end';
  hideToast();
  show(
    `<div class="eyebrow">3 applications · 0 interviews</div><h2>You never even got the interview.</h2><p>${profiles[selected].name} kept trying. ${profiles[selected].pronoun} brought experience, determination and a willingness to learn. Yet the door stayed out of reach.</p><p><b>Imagine fearing the loss of your job because you may never be given another chance.</b></p>`,
    [
      ['Play again', () => start(selected)],
      ['Switch character', intro, true],
    ]
  );
}

function pause() {
  if (mode === 'run' || mode === 'entry' || mode === 'finale') {
    const resumeMode = mode;
    mode = 'paused';
    pauseBgm();
    show('<div class="eyebrow">Take your time</div><h2>Journey paused.</h2><p>Continue when you’re ready, or choose another character.</p>', [
      [
        'Continue',
        () => {
          mode = resumeMode;
          overlay.hidden = true;
          startBgm(false);
        },
      ],
      ['Choose character', intro, true],
    ]);
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy -= 260 * dt;
  }

  for (const pt of petals) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt + Math.sin(clock * 2.2 + pt.rot) * 8 * dt;
    pt.rot += pt.vrot * dt;
    if (pt.x < -30) pt.x = W + 30;
    if (pt.y > G + 20) {
      pt.y = -15;
      pt.x = Math.random() * (W + 120);
    }
  }

  for (const cl of clouds) {
    cl.x -= cl.speed * dt;
    if (cl.x < -220) cl.x = W + 220;
  }
}

function update(dt) {
  clock += dt;
  updateParticles(dt);

  // Spring squash & stretch smoothly back to 1
  squashX = approach(squashX, 1, dt * 2.6);
  squashY = approach(squashY, 1, dt * 2.6);
  shakeTime = Math.max(0, shakeTime - dt);

  if (toastTime > 0) {
    toastTime -= dt;
    if (toastTime <= 0) hideToast();
  }

  // No abrupt zoom needed: the perspective depth scene fits naturally on both portrait and landscape
  if (finaleZoom !== 1) {
    finaleZoom = approach(finaleZoom, 1, dt * 0.5);
    applyViewportMetrics();
  }

  if (mode === 'entry') {
    entryTime += dt;
    x = Math.min(80, ENTRY_X + Math.max(0, entryTime - ENTRY_DELAY) * ENTRY_SPEED);
    updateHUD();
    if (x >= 80) mode = 'run';
    return;
  }

  if (mode === 'finale') {
    finaleTime += dt;
    // Smoothly center the camera on the perspective path & Interview Door in the background
    const targetCam = Math.max(0, FINALE_X - W * 0.5);
    cam = approach(cam, targetCam, dt * 360);

    // Update tumbling cliff pebbles inside the chasm
    for (let i = finalePebbles.length - 1; i >= 0; i--) {
      const pb = finalePebbles[i];
      pb.life -= dt;
      pb.vy += 380 * dt;
      pb.x += pb.vx * dt;
      pb.y += pb.vy * dt;
      if (pb.life <= 0) finalePebbles.splice(i, 1);
    }

    // Phase 1 (0 - 2.35s): Character turns left and walks away into the screen toward the chasm edge
    if (finaleTime < 2.35) {
      finaleDepth = Math.min(1, finaleTime / 2.35);
      finaleFallY = 0;
    }
    // Phase 2 (2.35 - 3.05s): Reaches the crumbling chasm edge, realizes it's insurmountable
    else if (finaleTime < 3.05) {
      finaleDepth = 1;
      if (!finaleToastShown) {
        finaleToastShown = true;
        showToast('So close. Still out of reach.', 2.2);
        // Spawn crumbling rocks falling off the near edge into the abyss
        for (let i = 0; i < 9; i++) {
          finalePebbles.push({
            x: (Math.random() - 0.5) * 90,
            y: 0,
            vx: (Math.random() - 0.5) * 35,
            vy: 20 + Math.random() * 40,
            r: 2.5 + Math.random() * 3.5,
            life: 1.1 + Math.random() * 0.5,
          });
        }
      }
    }
    // Phase 3 (3.05 - 4.75s): Attempts to reach across the chasm and falls into the abyss
    else {
      const ft = finaleTime - 3.05;
      if (!finaleFallSfxPlayed) {
        finaleFallSfxPlayed = true;
        sfxFall();
      }
      finaleDepth = Math.min(1.26, 1 + ft * 0.19);
      // Small hopeful hop forward, then plunge into the chasm
      finaleFallY = ft < 0.26
        ? -Math.sin((ft / 0.26) * Math.PI) * 34
        : Math.pow(ft - 0.26, 2) * 360;
      if (finaleTime >= 4.75) {
        failure();
        return;
      }
    }

    updateHUD();
    return;
  }

  if (mode !== 'run') return;

  inv = Math.max(0, inv - dt);
  flash = Math.max(0, flash - dt);
  jumpBuffer = Math.max(0, jumpBuffer - dt);

  x += dt * 228;
  y += vy * dt;
  vy -= 1480 * dt;

  if (y <= 0) {
    y = 0;
    vy = 0;
    if (wasInAir) {
      wasInAir = false;
      squashX = 1.13;
      squashY = 0.88;
      spawnDust(x, 0, 5);
      sfxLand();
    }
    if (jumpBuffer > 0) {
      performJump();
    } else {
      stepDustTimer -= dt;
      if (stepDustTimer <= 0) {
        stepDustTimer = 0.24;
        spawnDust(x - 10, 0, 2, 'rgba(255, 240, 245, 0.45)');
      }
    }
  } else {
    wasInAir = true;
  }

  for (const o of obstacles) updateObstacle(o, dt);

  cam = Math.max(0, x - getCamOffset());
  updateHUD();

  if (stage < 3 && x >= chapters[stage].at) {
    gate();
    return;
  }

  if (stage === 3 && x >= FINALE_X) {
    x = FINALE_X;
    y = 0;
    vy = 0;
    mode = 'finale';
    finaleTime = 0;
    finaleDepth = 0;
    finaleFallY = 0;
    finaleToastShown = false;
    finaleFallSfxPlayed = false;
    return;
  }
}

function drawCloud(cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.fillStyle = 'rgba(255, 247, 249, 0.56)';
  ellipse(0, 0, 44, 18, 'rgba(255, 247, 249, 0.52)');
  ellipse(-24, 4, 28, 13, 'rgba(255, 247, 249, 0.48)');
  ellipse(26, 4, 30, 14, 'rgba(255, 247, 249, 0.48)');
  ellipse(-4, -10, 24, 14, 'rgba(255, 250, 252, 0.62)');
  ctx.restore();
}

function citySky() {
  // Multi-stop sunset sky filling the entire screen height down to G
  const grad = ctx.createLinearGradient(0, 0, 0, G);
  grad.addColorStop(0, '#eaa2c5');
  grad.addColorStop(0.38, '#f8c8da');
  grad.addColorStop(0.74, '#fde3d7');
  grad.addColorStop(1, '#f7c9b6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Glowing sun with soft atmospheric halo
  const sunX = W * 0.78;
  const sunY = Math.max(125, G * 0.34);
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 20, sunX, sunY, 155);
  sunHalo.addColorStop(0, 'rgba(255, 245, 204, 0.92)');
  sunHalo.addColorStop(0.42, 'rgba(255, 232, 185, 0.38)');
  sunHalo.addColorStop(1, 'rgba(255, 232, 185, 0)');
  ctx.fillStyle = sunHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 155, 0, Math.PI * 2);
  ctx.fill();
  ellipse(sunX, sunY, 54, 54, '#fff4cf');

  // Drifting clouds
  for (const cl of clouds) {
    drawCloud(cl.x, G * cl.y + 42, cl.s);
  }

  // Distant São Paulo rolling hills silhouette
  ctx.fillStyle = 'rgba(196, 140, 168, 0.42)';
  ctx.beginPath();
  ctx.moveTo(0, G);
  for (let hx = 0; hx <= W + 60; hx += 60) {
    const wx = hx + cam * 0.04;
    const hy = G - 185 - Math.sin(wx * 0.004) * 34 - Math.cos(wx * 0.009) * 18;
    ctx.lineTo(hx, hy);
  }
  ctx.lineTo(W + 60, G);
  ctx.closePath();
  ctx.fill();
}

function cityNeighborhood() {
  // 3 parallax layers of Perus / São Paulo neighborhood buildings.
  // Each layer has a fixed permanent world-space maxIdx so the neighborhood ends naturally
  // on the left of the overlook without buildings popping out or being sliced.
  const baseLine = G - 75;
  const layerConfigs = [
    { parallax: 0.15, width: 150, maxIdx: 6, yOff: -15, palette: ['#d6a3b9', '#e3b3c6', '#cfa4b4'] },
    { parallax: 0.21, width: 112, maxIdx: 12, yOff: 8, palette: ['#b99fa2', '#c8a3a7', '#bdada2'] },
    { parallax: 0.30, width: 94, maxIdx: 21, yOff: 20, palette: ['#a9868e', '#b39d8d', '#c5929b'] },
  ];

  for (let layer = 0; layer < 3; layer++) {
    const cfg = layerConfigs[layer];
    const shift = cam * cfg.parallax;
    const firstIdx = Math.floor(shift / cfg.width) - 2;
    const lastIdx = Math.min(cfg.maxIdx, firstIdx + Math.ceil(W / cfg.width) + 4);

    for (let idx = firstIdx; idx <= lastIdx; idx++) {
      const bx = idx * cfg.width - shift;
      const bh = 74 + (((idx * 37) % 108) + 108) % 108 + layer * 12;
      const top = baseLine - bh + cfg.yOff;
      rr(bx, top, cfg.width - 5, G - top, 3, cfg.palette[Math.abs(idx) % 3]);

      if (layer > 0) {
        poly(
          [[bx - 2, top], [bx + cfg.width * 0.48, top - 15], [bx + cfg.width - 2, top]],
          layer === 2 ? '#8f6977' : '#ab8d99'
        );
        for (let j = 0; j < 2; j++) {
          const lit = (Math.abs(idx * 7 + j) % 5) === 0;
          const winColor = lit ? '#fff0c4' : layer === 2 ? '#ebd8c8' : '#edd0d6';
          rr(bx + 15 + j * 34, top + 20, 17, 22, 2.5, winColor);
          line([[bx + 23.5 + j * 34, top + 21], [bx + 23.5 + j * 34, top + 41]], '#a6858a', 1);
        }
        if (layer === 2) {
          rr(bx + cfg.width * 0.4, top + 58, 22, 42, 2, '#997c84');
        }
      }
    }
  }
}

function cityForegroundBluff() {
  // One single unbroken sidewalk / bluff plane from y = G - 68 to G across the entire world.
  // Near the finale, this exact plane forms the near cliff rim overlooking the chasm (zero seam).
  ctx.fillStyle = '#e7c3bd';
  ctx.fillRect(0, G - 68, W, 68);
  ctx.fillStyle = '#f3d7d1';
  ctx.fillRect(0, G - 68, W, 4);

  // Streetlamps stop naturally before the open stretch (completely off-screen by cam = 7000)
  const lampSpacing = 280;
  const maxLampIdx = 16;
  const firstLamp = Math.floor((cam * 0.65) / lampSpacing) - 1;
  const lastLamp = Math.min(maxLampIdx, firstLamp + Math.ceil(W / lampSpacing) + 2);
  for (let idx = firstLamp; idx <= lastLamp; idx++) {
    const lx = idx * lampSpacing - cam * 0.65;
    line([[lx, G - 6], [lx, G - 148], [lx + 16, G - 154]], '#7c4c63', 3.5);
    const glow = ctx.createRadialGradient(lx + 16, G - 150, 2, lx + 16, G - 150, 32);
    glow.addColorStop(0, 'rgba(255, 241, 196, 0.75)');
    glow.addColorStop(1, 'rgba(255, 241, 196, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx + 16, G - 150, 32, 0, Math.PI * 2);
    ctx.fill();
    ellipse(lx + 16, G - 152, 5, 3, '#fff5cc');
  }

  // Midground sidewalk lines & plants stop naturally before the open stretch (off-screen by cam = 7000)
  const roadSpacing = 122;
  const maxRoadIdx = 39;
  const firstRoad = Math.floor((cam * 0.7) / roadSpacing) - 1;
  const lastRoad = Math.min(maxRoadIdx, firstRoad + Math.ceil(W / roadSpacing) + 2);
  for (let idx = firstRoad; idx <= lastRoad; idx++) {
    const bx = idx * roadSpacing - cam * 0.7;
    line([[bx, G - 28], [bx + 76, G - 28]], '#c8a3aa', 2);
    if (idx % 2 === 0) plant(bx + 32, G - 4, 0.62, false);
  }
}

function ground() {
  const dashCols = Math.ceil(W / 78) + 3;
  ctx.fillStyle = '#f0c4ca';
  ctx.fillRect(0, G, W, 9);
  ctx.fillStyle = '#bd8099';
  ctx.fillRect(0, G + 9, W, 28);
  const roadGrad = ctx.createLinearGradient(0, G + 37, 0, H);
  roadGrad.addColorStop(0, '#8d4968');
  roadGrad.addColorStop(1, '#5d2241');
  ctx.fillStyle = roadGrad;
  ctx.fillRect(0, G + 37, W, H - G - 37);

  for (let i = -2; i < dashCols; i++) {
    const bx = i * 78 - (cam % 78);
    if (bx >= -42 && bx <= W) {
      line([[bx, G + 68], [bx + 42, G + 68]], 'rgba(245, 196, 214, 0.45)', 3);
    }
  }

  const finaleScreenX = FINALE_X - cam;
  const plantCols = Math.ceil(W / 88) + 2;
  for (let i = -1; i < plantCols; i++) {
    const bx = i * 88 - (cam % 88);
    // Keep the entrance to the perspective path clear of foreground plants
    if (stage >= 3 && Math.abs(bx - finaleScreenX) < 115) continue;
    if (i % 3 === 0) {
      plant(bx, G + 3, 0.48, true);
    } else if (i % 3 === 1) {
      ellipse(bx, G + 6, 12, 5, '#729b64');
      flower(bx, G - 1, 5.5);
    }
  }
}

function drawInterviewDoor(dx, baseY, scale = 1) {
  const pulse = 1 + Math.sin(clock * 3.8) * 0.08;
  const by = -224;

  ctx.save();
  ctx.translate(dx, baseY);
  ctx.scale(scale, scale);

  // Prominent golden beacon aura behind the Interview Door
  const outerGlow = ctx.createRadialGradient(0, -130, 14, 0, -130, 255 * pulse);
  outerGlow.addColorStop(0, 'rgba(255, 246, 188, 0.96)');
  outerGlow.addColorStop(0.38, 'rgba(255, 224, 130, 0.48)');
  outerGlow.addColorStop(0.72, 'rgba(245, 139, 180, 0.16)');
  outerGlow.addColorStop(1, 'rgba(255, 243, 182, 0)');
  ctx.fillStyle = outerGlow;
  ctx.beginPath();
  ctx.arc(0, -130, 255 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Soft rotating golden light rays
  ctx.save();
  ctx.translate(0, -130);
  ctx.rotate(clock * 0.18);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(255, 244, 194, 0.2)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-18, -210);
    ctx.lineTo(18, -210);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Elevated golden-lit threshold step
  rr(-70, -10, 140, 14, 5, '#7e2551');
  rr(-64, -12, 128, 6, 3, '#f7d58b');

  // Grand outer arch with golden rim
  ctx.fillStyle = '#5a1639';
  ctx.beginPath();
  ctx.moveTo(-62, 0);
  ctx.lineTo(-62, by + 62);
  ctx.arc(0, by + 62, 62, Math.PI, 0);
  ctx.lineTo(62, 0);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#f7d58b';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-58, -2);
  ctx.lineTo(-58, by + 62);
  ctx.arc(0, by + 62, 58, Math.PI, 0);
  ctx.lineTo(58, -2);
  ctx.stroke();

  // Warm illuminated door panels
  const doorGrad = ctx.createLinearGradient(0, by, 0, 0);
  doorGrad.addColorStop(0, '#ffe8f0');
  doorGrad.addColorStop(0.5, '#f6bdd2');
  doorGrad.addColorStop(1, '#e69ab8');
  ctx.fillStyle = doorGrad;
  ctx.beginPath();
  ctx.moveTo(-49, 0);
  ctx.lineTo(-49, by + 60);
  ctx.arc(0, by + 60, 49, Math.PI, 0);
  ctx.lineTo(49, 0);
  ctx.closePath();
  ctx.fill();

  // Door seam, handles & highlighted padlock
  line([[0, by + 12], [0, 0]], '#a8577a', 2.4);
  ellipse(25, -98, 5, 5, '#d49a47');
  ellipse(-25, -98, 5, 5, '#d49a47');

  ctx.save();
  ctx.shadowColor = 'rgba(255, 224, 130, 0.78)';
  ctx.shadowBlur = 12;
  rr(-16, -114, 32, 26, 5, P.plum);
  ctx.strokeStyle = '#f7d58b';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, -114, 10, Math.PI, 0);
  ctx.stroke();
  ellipse(0, -102, 3.2, 3.2, '#f7d58b');
  ctx.restore();

  // Flanking pitaya plants & blossoms
  plant(-78, 0, 0.94, true);
  plant(78, 0, 0.94, true);
  flower(-54, by + 24, 14);
  flower(54, by + 24, 14);

  // Floating golden sparkles around the door
  for (let i = 0; i < 6; i++) {
    const phase = clock * 1.6 + i * 1.1;
    const sx = Math.sin(phase * 1.3 + i) * 76;
    const sy = -40 - ((phase * 38) % 195);
    const sr = 2.2 + Math.sin(phase * 3) * 1.2;
    ellipse(sx, sy, Math.max(1, sr), Math.max(1, sr), 'rgba(255, 248, 200, 0.9)');
  }

  // High-contrast "THE INTERVIEW" sign
  const signW = 204;
  const signH = 40;
  const signY = by - 48;

  ctx.save();
  ctx.shadowColor = 'rgba(74, 18, 48, 0.38)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;
  rr(-signW / 2, signY, signW, signH, 12, P.plum);
  ctx.restore();

  ctx.strokeStyle = '#f7d58b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-signW / 2 + 1.5, signY + 1.5, signW - 3, signH - 3, 11);
  ctx.stroke();
  text('★ THE INTERVIEW ★', 0, signY + 26, 17, '#fff8e1', 'center', 850);

  ctx.restore();
}

function liaBack(px, py, scale = 1, walking = true, falling = false) {
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(scale, scale);

  const t = walking ? clock * 10 : 0;
  const leftLift = walking ? Math.max(0, Math.sin(t)) * 8 : 0;
  const rightLift = walking ? Math.max(0, -Math.sin(t)) * 8 : 0;
  const bob = walking ? Math.abs(Math.cos(t)) * 3 : 0;

  if (!falling) {
    ellipse(0, 5, 26, 6.5, 'rgba(74, 18, 48, 0.28)');
  }
  ctx.translate(0, -bob);

  // Legs & shoes seen from behind
  line([[-11, -42], [-11, -18 - leftLift], [-11, -5 - leftLift]], '#50354b', 13);
  line([[11, -42], [11, -18 - rightLift], [11, -5 - rightLift]], '#644257', 13);
  rr(-21, -10 - leftLift, 20, 9, 4, '#6B1F45');
  rr(1, -10 - rightLift, 20, 9, 4, '#6B1F45');

  // Arms & handbag on right side
  const armSway = walking ? Math.sin(t) * 4 : 0;
  if (falling) {
    line([[-20, -82], [-34, -104]], '#589052', 11);
    ellipse(-35, -106, 6, 7, '#b97858');
    line([[20, -82], [34, -104]], '#71a76b', 11);
    ellipse(35, -106, 6, 7, '#b97858');
  } else {
    line([[-20, -80], [-27, -58 + armSway], [-24, -46 + armSway]], '#589052', 11);
    ellipse(-24, -45 + armSway, 5.5, 6.5, '#b97858');
    line([[20, -80], [27, -58 - armSway], [25, -46 - armSway]], '#71a76b', 11);
    ellipse(25, -45 - armSway, 5.5, 6.5, '#b97858');
    // Purse
    ctx.strokeStyle = '#6b1f45';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(28, -44 - armSway, 9, Math.PI, 0);
    ctx.stroke();
    rr(17, -42 - armSway, 24, 24, 5, '#9b4269');
    rr(19, -40 - armSway, 20, 7, 2, '#bf6386');
  }

  // Green cardigan back
  rr(-23, -92, 46, 55, 13, '#5e995b');
  line([[0, -88], [0, -40]], '#4d824b', 2);
  line([[-14, -84], [-15, -44]], '#77b073', 1.8);
  line([[14, -84], [15, -44]], '#4b7e49', 1.8);

  // Neck & back of silver curly hair
  rr(-7, -101, 14, 14, 5, '#b97858');
  ellipse(0, -118, 24, 24, '#b0b0b4');
  for (const [hx, hy, r] of [
    [-16, -128, 12],
    [0, -135, 14],
    [16, -128, 12],
    [-19, -114, 11],
    [19, -114, 11],
    [-8, -118, 13],
    [9, -118, 13],
    [0, -107, 12],
  ]) {
    ellipse(hx, hy, r, r, '#bcbcc0');
    ellipse(hx - 2, hy - 3, r * 0.62, r * 0.45, '#dedde1');
  }

  // Signature pitaya blossom on the back-left of her curls
  flower(-16, -129, 12);
  ctx.restore();
}

function joseBack(px, py, scale = 1, walking = true, falling = false) {
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(scale, scale);

  const t = walking ? clock * 10 : 0;
  const leftLift = walking ? Math.max(0, Math.sin(t)) * 8 : 0;
  const rightLift = walking ? Math.max(0, -Math.sin(t)) * 8 : 0;
  const bob = walking ? Math.abs(Math.cos(t)) * 3 : 0;

  if (!falling) {
    ellipse(0, 5, 27, 6.5, 'rgba(74, 18, 48, 0.28)');
  }
  ctx.translate(0, -bob);

  // Trousers & shoes from behind
  line([[-12, -44], [-12, -19 - leftLift], [-12, -5 - leftLift]], '#4f3d4c', 15);
  line([[12, -44], [12, -19 - rightLift], [12, -5 - rightLift]], '#68495a', 15);
  rr(-23, -10 - leftLift, 22, 9, 4, '#48313e');
  rr(1, -10 - rightLift, 22, 9, 4, '#48313e');

  // Arms
  const armSway = walking ? Math.sin(t) * 4.5 : 0;
  if (falling) {
    line([[-23, -84], [-37, -108]], '#619b59', 12);
    ellipse(-38, -110, 6, 7, '#996443');
    line([[23, -84], [37, -108]], '#7bb46c', 12);
    ellipse(38, -110, 6, 7, '#996443');
  } else {
    line([[-23, -82], [-30, -61 + armSway], [-27, -47 + armSway]], '#619b59', 12);
    ellipse(-27, -46 + armSway, 6, 7, '#996443');
    line([[23, -82], [30, -61 - armSway], [27, -47 - armSway]], '#7bb46c', 12);
    ellipse(27, -46 - armSway, 6, 7, '#996443');
  }

  // Collared green shirt back & belt
  rr(-26, -95, 52, 54, 12, '#6FAE5E');
  rr(-16, -96, 32, 10, 4, '#487f49');
  line([[-22, -78], [22, -78]], '#5b9956', 2);
  rr(-26, -46, 52, 6, 2, '#6B1F45');

  // Neck, ears & salt-and-pepper hair from behind
  rr(-8, -105, 16, 14, 5, '#996443');
  ellipse(-23, -116, 4.5, 6.5, '#a97654');
  ellipse(23, -116, 4.5, 6.5, '#a97654');
  ellipse(0, -118, 23, 24, '#996443');
  ellipse(0, -124, 24, 19, '#a6a4a6');
  poly([[-22, -122], [-18, -105], [0, -103], [18, -105], [22, -122]], '#9d9b9d');
  for (const [a, b] of [[-14, -132], [-4, -136], [6, -134], [14, -128], [-8, -122], [8, -122]]) {
    line([[a, b], [a + 5, b - 3]], '#e1dfe0', 2);
  }
  ctx.restore();
}

function getFinaleMetrics() {
  // Align the near cliff edge directly with the continuous sidewalk top (G - 68)
  // so the terrain is one unbroken surface with zero vertical step or seam.
  const nearEdgeY = G - 68;
  const chasmDepth = Math.min(185, Math.max(108, Math.round(G * (isPortrait ? 0.25 : 0.23))));
  const farY = nearEdgeY - chasmDepth;
  const doorScale = Math.min(0.86, Math.max(0.52, (farY - 120) / 275));
  return { nearEdgeY, chasmDepth, farY, doorScale };
}

function drawFinaleChasmAndDoor() {
  const cx = FINALE_X - cam;
  const slopeStart = cx - 720;
  const rightEdge = Math.max(W + 240, cx + Math.max(W * 0.85, 680));
  if (slopeStart > W + 120 || rightEdge < -120) return;

  const { nearEdgeY, chasmDepth, farY, doorScale } = getFinaleMetrics();
  // Natural sloped canyon entrance on the left (tucked behind the last neighborhood houses)
  // so the ravine emerges organically from the hillside instead of a sharp vertical cutout.
  const ridgeLeftBase = cx - 640;
  const ridgeLeftTop = cx - 440;

  // 1. Far sunlit plateau rising organically from the left valley into a level ridge
  ctx.fillStyle = '#cf96aa';
  ctx.beginPath();
  ctx.moveTo(ridgeLeftBase, nearEdgeY + 8);
  ctx.quadraticCurveTo(ridgeLeftTop - 70, farY + 42, ridgeLeftTop, farY);
  ctx.lineTo(rightEdge, farY);
  ctx.lineTo(rightEdge, nearEdgeY + 8);
  ctx.closePath();
  ctx.fill();

  // Warm sunlit top rim along the far ridge
  ctx.fillStyle = '#f2c7ce';
  ctx.beginPath();
  ctx.moveTo(ridgeLeftBase + 16, nearEdgeY + 4);
  ctx.quadraticCurveTo(ridgeLeftTop - 68, farY + 34, ridgeLeftTop, farY - 5);
  ctx.lineTo(rightEdge, farY - 5);
  ctx.lineTo(rightEdge, farY + 9);
  ctx.lineTo(ridgeLeftTop + 6, farY + 9);
  ctx.quadraticCurveTo(ridgeLeftTop - 60, farY + 46, ridgeLeftBase + 30, nearEdgeY + 8);
  ctx.closePath();
  ctx.fill();

  // 2. Deep insurmountable chasm carved organically below the far ridge down to nearEdgeY
  const abyssGrad = ctx.createLinearGradient(0, farY + 10, 0, nearEdgeY + 12);
  abyssGrad.addColorStop(0, '#6a1f45');
  abyssGrad.addColorStop(0.28, '#3d0c28');
  abyssGrad.addColorStop(0.68, '#1e0413');
  abyssGrad.addColorStop(1, '#12020b');
  ctx.fillStyle = abyssGrad;
  ctx.beginPath();
  ctx.moveTo(ridgeLeftBase + 40, nearEdgeY + 10);
  ctx.quadraticCurveTo(ridgeLeftTop - 35, farY + 48, ridgeLeftTop + 14, farY + 12);
  ctx.lineTo(rightEdge, farY + 12);
  ctx.lineTo(rightEdge, nearEdgeY + 10);
  ctx.closePath();
  ctx.fill();

  // Fixed world-space rock overhang along the far cliff rim (zero jitter on camera move)
  const farPattern = [11, 17, 9, 21, 13, 18, 10, 15];
  const farStep = 40;
  const farStartI = Math.ceil((ridgeLeftTop + 14 - cx) / farStep);
  const farEndI = Math.ceil((rightEdge - cx) / farStep);
  ctx.fillStyle = '#8b3e61';
  ctx.beginPath();
  ctx.moveTo(cx + farStartI * farStep, farY + 12);
  for (let i = farStartI; i <= farEndI; i++) {
    const jag = farPattern[((i % farPattern.length) + farPattern.length) % farPattern.length];
    ctx.lineTo(cx + i * farStep, farY + 12 + jag);
  }
  ctx.lineTo(cx + farEndI * farStep, farY + 12);
  ctx.closePath();
  ctx.fill();

  // Subtle vertical canyon rock striations fixed in world space
  const striationStep = 48;
  const strStartI = Math.ceil((ridgeLeftTop + 28 - cx) / striationStep);
  const strEndI = Math.ceil((rightEdge - cx) / striationStep);
  for (let i = strStartI; i <= strEndI; i++) {
    const sx = cx + i * striationStep;
    line([[sx, farY + 26], [sx + 6, nearEdgeY - 4]], 'rgba(245, 175, 200, 0.08)', 2);
  }

  // Rising atmospheric canyon mist inside the abyss
  const mistGrad = ctx.createLinearGradient(0, farY + chasmDepth * 0.35, 0, nearEdgeY + 4);
  mistGrad.addColorStop(0, 'rgba(245, 139, 180, 0)');
  mistGrad.addColorStop(0.55, 'rgba(130, 38, 84, 0.22)');
  mistGrad.addColorStop(1, 'rgba(26, 4, 16, 0.62)');
  ctx.fillStyle = mistGrad;
  ctx.beginPath();
  ctx.moveTo(ridgeLeftBase + 40, nearEdgeY + 6);
  ctx.quadraticCurveTo(ridgeLeftTop - 35, farY + 48, ridgeLeftTop + 14, farY + chasmDepth * 0.35);
  ctx.lineTo(rightEdge, farY + chasmDepth * 0.35);
  ctx.lineTo(rightEdge, nearEdgeY + 6);
  ctx.closePath();
  ctx.fill();

  // 3. The radiant Interview Door standing permanently on the far plateau
  drawInterviewDoor(cx, farY, doorScale);

  // 4. Tumbling cliff pebbles falling into the abyss
  for (const pb of finalePebbles) {
    ellipse(cx + pb.x, nearEdgeY + 4 + pb.y, pb.r, pb.r * 0.85, '#c9889e');
  }

  // 5. Falling character inside the chasm (behind the foreground bluff so they visibly drop INTO the canyon!)
  if (mode === 'finale' && finaleTime >= 3.05) {
    const ft = finaleTime - 3.05;
    const fallScale = Math.max(0.42, 0.68 - ft * 0.14);
    const charY = nearEdgeY - 4 + finaleFallY;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, nearEdgeY + 12);
    ctx.clip();
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, ft - 0.85) * 1.25);
    (selected === 'lia' ? liaBack : joseBack)(cx, charY, fallScale, false, true);
    ctx.restore();
  }
}

function drawFinaleOverlookAndWalker() {
  const cx = FINALE_X - cam;
  const rightEdge = Math.max(W + 240, cx + Math.max(W * 0.85, 680));
  if (cx - 640 > W + 120 || rightEdge < -120) return;

  const { nearEdgeY } = getFinaleMetrics();
  const rimStartX = cx - 440;

  // Weathered rocky cliff rim along the top of the continuous sidewalk overlooking the chasm
  const nearPattern = [-2, 3, -1, 4, 0, 2, -2, 3];
  const nearStep = 34;
  const nearStartI = Math.ceil((rimStartX - cx) / nearStep);
  const nearEndI = Math.ceil((rightEdge - cx) / nearStep);
  ctx.fillStyle = '#d395a9';
  ctx.beginPath();
  ctx.moveTo(cx + nearStartI * nearStep, nearEdgeY + 10);
  for (let i = nearStartI; i <= nearEndI; i++) {
    const jag = nearPattern[((i % nearPattern.length) + nearPattern.length) % nearPattern.length];
    ctx.lineTo(cx + i * nearStep, nearEdgeY - 2 + jag);
  }
  ctx.lineTo(cx + nearEndI * nearStep, nearEdgeY + 10);
  ctx.closePath();
  ctx.fill();

  // Perspective paved overlook walkway turning left (into the screen) from road (G) to cliff edge (nearEdgeY)
  const bottomHalfW = 92;
  const topHalfW = 54;
  poly(
    [
      [cx - bottomHalfW, G + 10],
      [cx - topHalfW, nearEdgeY + 1],
      [cx + topHalfW, nearEdgeY + 1],
      [cx + bottomHalfW, G + 10],
    ],
    '#c88ea4'
  );
  poly(
    [
      [cx - bottomHalfW + 14, G + 10],
      [cx - topHalfW + 8, nearEdgeY + 1],
      [cx + topHalfW - 8, nearEdgeY + 1],
      [cx + bottomHalfW - 14, G + 10],
    ],
    '#a3607e'
  );
  line([[cx - bottomHalfW, G + 10], [cx - topHalfW, nearEdgeY + 1]], '#f2cad1', 3.5);
  line([[cx + bottomHalfW, G + 10], [cx + topHalfW, nearEdgeY + 1]], '#f2cad1', 3.5);

  // Perspective center dashes guiding the eye straight toward the Interview Door
  for (let i = 0; i < 4; i++) {
    const t0 = i / 4.2 + 0.06;
    const t1 = t0 + 0.13;
    const y0 = G - t0 * (G - nearEdgeY);
    const y1 = G - t1 * (G - nearEdgeY);
    line([[cx, y0], [cx, y1]], 'rgba(255, 244, 248, 0.55)', 3 - i * 0.4);
  }

  // Cracks right at the broken end of the walkway
  line([[cx - 26, nearEdgeY + 4], [cx - 12, nearEdgeY + 15], [cx - 18, nearEdgeY + 23]], '#5a1639', 2);
  line([[cx + 18, nearEdgeY + 3], [cx + 8, nearEdgeY + 14]], '#5a1639', 2);

  // Character walking away from us into the screen along the perspective path
  if (mode === 'finale' && finaleTime < 3.05) {
    const walkY = G - finaleDepth * (G - (nearEdgeY + 5));
    const walkScale = 1 - finaleDepth * 0.32;
    const isWalking = finaleTime < 2.35;
    (selected === 'lia' ? liaBack : joseBack)(cx, walkY, walkScale, isWalking, false);
  }
}

function checkpoint(ch) {
  const dx = ch.at - cam;
  if (dx < -140 || dx > W + 140) return;
  rr(dx - 3.5, G - 156, 7, 156, 3.5, '#95617b');
  ctx.save();
  ctx.shadowColor = 'rgba(74, 18, 48, 0.18)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  rr(dx - 122, G - 182, 244, 46, 12, '#fff7f9');
  ctx.restore();
  text(ch.label, dx, G - 152, 19, P.plum, 'center', 850);
  flower(dx, G - 190, 12);
}

function drawObstacle(o) {
  const dx = o.x - cam;
  if (dx < -120 || dx > W + 220) return;
  const top = G - o.h - o.lift;

  // Ground shadow scales with lift height
  const shadowScale = Math.max(0.4, 1 - o.lift / 280);
  ellipse(dx + o.w / 2, G + 5, o.w * 0.48 * shadowScale, 6 * shadowScale, 'rgba(74, 18, 48, 0.25)');

  // Subtle warning glow when actively tracking the player's jump
  if (o.tracking && !o.hit) {
    ctx.save();
    ctx.shadowColor = 'rgba(217, 76, 138, 0.65)';
    ctx.shadowBlur = 18;
    rr(dx - 2, top - 2, o.w + 4, o.h + 4, 10, 'rgba(217, 76, 138, 0.35)');
    ctx.restore();
  }

  rr(dx, top, o.w, o.h, 9, o.hit ? '#cfa4b3' : '#7d2852');
  rr(dx + 4, top + 4, o.w - 8, o.h - 8, 6, o.hit ? '#e6c2ce' : '#b85c87');

  // Subtle top highlight stripe
  rr(dx + 6, top + 6, o.w - 12, 6, 3, o.hit ? 'rgba(255,255,255,0.2)' : 'rgba(255, 247, 249, 0.26)');
  text('!', dx + o.w / 2, top + o.h / 2 + 11, 30, o.hit ? '#8b5c72' : '#fff7f9', 'center', 900);

  if (!o.hit) obstacleLabel(o, dx, top);
}

function lia(px = x - cam, py = G - y, portrait = false) {
  ctx.save();
  if (!portrait && inv > 0 && Math.floor(inv * 18) % 2) ctx.globalAlpha = 0.55;
  if (!portrait && mode !== 'fall') {
    const sh = Math.max(0.45, 1 - y / 260);
    ellipse(px, G + 6, 31 * sh, 7.5 * sh, 'rgba(74, 18, 48, 0.26)');
  }
  ctx.translate(px, py);
  if (!portrait) {
    ctx.scale(squashX, squashY);
    if (mode === 'fall') ctx.rotate(Math.min(0.48, fallTime * 0.38));
  }

  const running = !portrait && (mode === 'run' || (mode === 'entry' && entryTime > ENTRY_DELAY));
  const t = running ? clock * (mode === 'entry' ? 8 : 14) : 0;
  let step = Math.sin(t) * 10;
  const bob = running && y <= 1 ? Math.abs(Math.cos(t)) * 3.5 : 0;
  if (!portrait && y > 2 && mode !== 'fall') step = 7;

  ctx.translate(0, -bob);

  line([[-9, -42], [-13 + step, -18], [-14 + step, -4]], '#50354b', 13);
  line([[9, -42], [13 - step, -18], [13 - step, -4]], '#644257', 13);
  rr(-23 + step, -9, 23, 9, 4, '#6B1F45');
  rr(7 - step, -9, 23, 9, 4, '#6B1F45');
  rr(-22, -91, 44, 54, 12, '#5e995b');
  poly([[-8, -90], [8, -90], [12, -44], [-11, -44]], '#f5bbce');
  line([[-12, -84], [-17, -45]], '#82b876', 2);
  line([[12, -84], [17, -45]], '#487a49', 2);
  rr(-7, -100, 14, 15, 5, '#b97858');

  const armSwing = running ? Math.sin(t) * 4 : 0;
  line([[-19, -81], [-27 - armSwing, -58], [-17 - armSwing, -46]], '#589052', 11);
  ellipse(-16 - armSwing, -46, 6, 7, '#b97858');
  line([[19, -81], [25 + armSwing * 0.6, -60], [25 + armSwing * 0.6, -49]], '#71a76b', 11);
  ellipse(25 + armSwing * 0.6, -48, 6, 7, '#b97858');

  ctx.strokeStyle = '#6b1f45';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(24 + armSwing * 0.6, -45, 11, Math.PI, 0);
  ctx.stroke();
  rr(11 + armSwing * 0.6, -43, 32, 26, 5, '#9b4269');
  rr(14 + armSwing * 0.6, -41, 26, 8, 2, '#bf6386');
  ellipse(28 + armSwing * 0.6, -34, 2, 2, '#f5cb9f');

  ellipse(-13, -124, 18, 18, '#b0b0b4');
  ellipse(-19, -131, 13, 13, '#c5c4c8');
  ellipse(-5, -113, 23, 24, '#b97858');
  ellipse(13, -114, 4, 5, '#c88b69');
  ellipse(11, -109, 4, 4, '#b97858');

  for (const [hx, hy, r] of [
    [-22, -129, 10],
    [-12, -137, 12],
    [0, -137, 12],
    [10, -132, 10],
    [-23, -118, 9],
    [-15, -124, 11],
  ]) {
    ellipse(hx, hy, r, r, '#bcbcc0');
    ellipse(hx - 2, hy - 3, r * 0.65, r * 0.48, '#dedde1');
  }

  line([[-20, -135], [-15, -139], [-8, -138]], '#f1eef0', 2);
  line([[2, -132], [8, -130]], '#e9e7e9', 2);
  line([[2, -119], [9, -120]], '#674b50', 2);
  ellipse(7, -115, 2.2, 2.8, '#382e35');
  line([[5, -111], [8, -109]], '#9a634e', 1);
  line([[4, -103], [9, -102], [12, -104]], '#7d4947', 1.7);
  line([[-6, -114], [-8, -111]], '#a16c59', 1.2);
  ellipse(-17, -106, 3, 3, '#f4d090');
  flower(-18, -132, 12);
  ctx.restore();
}

function jose(px = x - cam, py = G - y, portrait = false) {
  ctx.save();
  if (!portrait && inv > 0 && Math.floor(inv * 18) % 2) ctx.globalAlpha = 0.55;
  if (!portrait && mode !== 'fall') {
    const sh = Math.max(0.45, 1 - y / 260);
    ellipse(px, G + 6, 31 * sh, 7.5 * sh, 'rgba(74, 18, 48, 0.26)');
  }
  ctx.translate(px, py);
  if (!portrait) {
    ctx.scale(squashX, squashY);
    if (mode === 'fall') ctx.rotate(Math.min(0.48, fallTime * 0.38));
  }

  const running = !portrait && (mode === 'run' || (mode === 'entry' && entryTime > ENTRY_DELAY));
  const t = running ? clock * (mode === 'entry' ? 8 : 14) : 0;
  let step = Math.sin(t) * 10;
  const bob = running && y <= 1 ? Math.abs(Math.cos(t)) * 3.5 : 0;
  if (!portrait && y > 2 && mode !== 'fall') step = 7;

  ctx.translate(0, -bob);

  line([[-10, -44], [-14 + step, -19], [-15 + step, -4]], '#4f3d4c', 15);
  line([[10, -44], [14 - step, -19], [14 - step, -4]], '#68495a', 15);
  rr(-25 + step, -9, 25, 9, 4, '#48313e');
  rr(5 - step, -9, 25, 9, 4, '#48313e');
  rr(-25, -94, 50, 53, 12, '#6FAE5E');
  poly([[-11, -93], [0, -81], [11, -93], [7, -67], [-6, -67]], '#e5efda');
  poly([[-11, -94], [-16, -83], [-2, -78], [0, -88]], '#487f49');
  poly([[11, -94], [16, -83], [2, -78], [0, -88]], '#487f49');
  line([[0, -78], [0, -46]], '#487f49', 2);
  ellipse(1, -69, 1.4, 1.4, '#fff7f9');
  ellipse(1, -57, 1.4, 1.4, '#fff7f9');
  rr(9, -75, 12, 11, 2, '#5b9956');
  rr(-25, -46, 50, 6, 2, '#6B1F45');
  rr(-4, -47, 8, 7, 1, '#c9ae78');
  rr(-7, -104, 15, 15, 5, '#996443');

  const armSwing = running ? Math.sin(t) * 4.5 : 0;
  line([[-21, -82], [-28 - armSwing, -63], [-20 - armSwing, -48]], '#619b59', 12);
  ellipse(-19 - armSwing, -47, 6, 8, '#996443');
  line([[21, -82], [29 + armSwing, -62], [27 + armSwing, -48]], '#7bb46c', 12);
  ellipse(27 + armSwing, -48, 6, 8, '#996443');

  ellipse(-4, -116, 24, 26, '#996443');
  ellipse(-22, -113, 5, 7, '#a97654');
  ellipse(-7, -129, 23, 15, '#9d9b9d');
  poly(
    [
      [-29, -128],
      [-24, -112],
      [-18, -116],
      [-17, -128],
      [-4, -133],
      [15, -129],
      [18, -120],
      [20, -132],
      [8, -142],
      [-13, -142],
    ],
    '#a6a4a6'
  );
  for (const [a, b] of [
    [-21, -132],
    [-12, -137],
    [-3, -138],
    [7, -136],
    [14, -131],
  ]) {
    line([[a, b], [a + 5, b - 3]], '#e1dfe0', 2);
  }
  poly(
    [
      [-15, -106],
      [-10, -98],
      [0, -92],
      [11, -98],
      [17, -107],
      [8, -103],
      [0, -105],
      [-7, -103],
    ],
    '#bcbabb'
  );
  line([[4, -102], [11, -103]], '#6c4038', 1.7);
  line([[2, -121], [10, -121]], '#60463e', 2);
  ellipse(8, -116, 2.4, 2.7, '#30262b');
  line([[10, -114], [14, -110], [10, -109]], '#805039', 1.4);
  line([[-11, -112], [-12, -108]], '#805039', 1.3);

  ctx.strokeStyle = '#49333e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-13, -121, 12, 10, 3);
  ctx.roundRect(2, -121, 13, 10, 3);
  ctx.stroke();
  line([[-1, -117], [2, -117]], '#49333e', 2);
  line([[-13, -118], [-22, -121]], '#49333e', 2);
  ctx.restore();
}

function character() {
  (selected === 'lia' ? lia : jose)();
}

function drawParticles() {
  for (const pt of petals) {
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rot);
    ctx.globalAlpha = 0.65;
    ellipse(0, 0, pt.r, pt.r * 0.55, pt.color);
    ctx.restore();
  }

  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ellipse(p.x - cam, G - p.y, p.r * alpha + 1, p.r * alpha + 1, p.color);
    ctx.restore();
  }
}

function drawPortraits() {
  const previous = ctx;
  for (const [id, fn] of [
    ['portrait-lia', lia],
    ['portrait-jose', jose],
  ]) {
    const canvas = $(id);
    ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(210, 190);
    ctx.scale(1.16, 1.16);
    ellipse(0, -72, 68, 74, '#fff7f9bb');
    fn(0, 0, true);
    ctx.restore();
  }
  ctx = previous;
}

function draw() {
  const effScale = dpr * worldScale * finaleZoom;
  ctx.setTransform(effScale, 0, 0, effScale, 0, 0);

  ctx.save();
  if (shakeTime > 0) {
    const mag = (shakeTime / 0.24) * 7;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }

  // True back-to-front depth layering so the chasm is physically embedded in the landscape:
  // 1. Sunset sky & distant hills -> 2. Far plateau, chasm & Interview Door (always part of the world)
  // -> 3. Neighborhood buildings ending naturally on the left -> 4. Continuous foreground bluff/sidewalk
  // -> 5. Foreground road -> 6. Overlook walkway & walking character -> 7. Checkpoints, obstacles & runner
  citySky();
  drawFinaleChasmAndDoor();
  cityNeighborhood();
  cityForegroundBluff();
  ground();
  drawFinaleOverlookAndWalker();
  for (const ch of chapters) checkpoint(ch);
  for (const o of obstacles) drawObstacle(o);
  if (mode !== 'finale' && mode !== 'end') character();
  drawParticles();

  ctx.restore();

  if (flash > 0) {
    ctx.fillStyle = `rgba(217, 76, 138, ${(flash / 0.28) * 0.24})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function loop(t) {
  const dt = Math.min((t - last) / 1000 || 0, 0.04);
  last = t;
  update(dt);
  if (mode !== 'intro') draw();
  requestAnimationFrame(loop);
}

// Keyboard controls
document.addEventListener('keydown', (e) => {
  if ((e.code === 'Space' || e.code === 'ArrowUp') && mode === 'run') {
    e.preventDefault();
    if (!e.repeat) requestJump();
  } else if (e.code === 'Escape') {
    pause();
  }
});

// Tap anywhere on the canvas to jump (instant response)
c.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  ensureAudio();
  requestJump();
});

// Ergonomic thumb Jump button
jumpBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  ensureAudio();
  jumpBtn.classList.add('pressed');
  requestJump();
});
const releaseJumpBtn = () => jumpBtn.classList.remove('pressed');
jumpBtn.addEventListener('pointerup', releaseJumpBtn);
jumpBtn.addEventListener('pointercancel', releaseJumpBtn);
jumpBtn.addEventListener('pointerleave', releaseJumpBtn);
jumpBtn.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    requestJump();
  }
});

// Top HUD buttons
soundBtn.onclick = () => {
  soundEnabled = !soundEnabled;
  soundBtn.textContent = soundEnabled ? '🔊' : '🔇';
  soundBtn.setAttribute('aria-label', soundEnabled ? 'Mute sound' : 'Unmute sound');
  bgm.muted = !soundEnabled;
  if (soundEnabled) {
    ensureAudio();
    if (mode !== 'intro' && mode !== 'paused') {
      if (bgm.paused) startBgm(false);
      else fadeBgmTo(BGM_TARGET_VOLUME, 400);
    }
  } else {
    pauseBgm();
  }
};
$('pause').onclick = pause;
$('reset').onclick = intro;
$('choose-lia').onclick = () => start('lia');
$('choose-jose').onclick = () => start('jose');

window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 120));

initAmbience();
intro();
requestAnimationFrame(loop);

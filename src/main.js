/**
 * 浏览器主入口 (Browser Entry & Controller)
 * 连接 GameSimulation、GameRenderer、SoundEngine 与触控/鼠标/键盘输入及 UI 面板。
 */

import { GAME_CONFIG } from './config.js?v=5.1.1';
import { ResumeClock } from './resumeClock.js?v=5.1.1';
import { freshSeed } from './menuSeed.js?v=5.1.1';
import { getCourse } from './courseBank.js?v=5.1.1';
import { normalizeSeed } from './rng.js?v=5.1.1';
import { GameSimulation } from './simulation.js?v=5.1.1';
import { GameRenderer } from './renderer.js?v=5.1.1';
import { SoundEngine } from './audio.js?v=5.1.1';
import { MusicEngine } from './music.js?v=5.1.1';
import { getBiomeState } from './biomes.js?v=5.1.1';
import { APP_VERSION } from './version.js?v=5.1.1';
import { resolveKeyboardSteer, createWheelSteerController } from './inputControls.js?v=5.1.1';

import { updateMathHUD, renderMathResult } from './mathHud.js?v=5.1.1';
import { mathClockRate } from './mathRun.js?v=5.1.1';
import { setupMenus } from './menus.js?v=5.1.1';

const canvas = document.getElementById('game-canvas');
const stageShell = document.getElementById('stage-shell');
const touchHintBar = document.getElementById('touch-hint');
const btnLaneLeft = document.getElementById('btn-lane-left');
const btnLaneRight = document.getElementById('btn-lane-right');

// HUD DOM
const hudArmy = document.getElementById('hud-army');
const hudHpText = document.getElementById('hud-hp-text');
const hudHpFill = document.getElementById('hud-hp-fill');
const hudModeTag = document.getElementById('hud-mode-tag');
const hudBiomeTag = document.getElementById('hud-biome-tag');
const hudProgressFill = document.getElementById('hud-progress-fill');
const hudDistance = document.getElementById('hud-distance');
const hudBoss = document.getElementById('hud-boss');
const hudBossName = document.getElementById('hud-boss-name');
const hudBossPhase = document.getElementById('hud-boss-phase');
const hudBossHpText = document.getElementById('hud-boss-hp-text');
const hudBossFill = document.getElementById('hud-boss-fill');
const hudBuffs = document.getElementById('hud-buffs');

// 顶部按钮
const btnPause = document.getElementById('btn-pause');
const btnRestartTop = document.getElementById('btn-restart-top');

// 弹窗 DOM
const overlayStart = document.getElementById('overlay-start');
const overlayPause = document.getElementById('overlay-pause');
const overlayResult = document.getElementById('overlay-result');

const modeButtons = document.querySelectorAll('.mode-btn');
const startMathTip = document.getElementById('start-math-tip');
const pauseMath = document.getElementById('pause-math');
const inputSeed = document.getElementById('input-seed');
const btnRandomSeed = document.getElementById('btn-random-seed');
const btnStart = document.getElementById('btn-start');
const hud = document.getElementById('hud-top');

const pauseSeed = document.getElementById('pause-seed');
const pauseArmy = document.getElementById('pause-army');
const resume = new ResumeClock();
const resumeCount = document.getElementById('resume-count');
const resumeNumber = document.getElementById('resume-number');
const resumeLane = document.getElementById('resume-lane');
const btnResume = document.getElementById('btn-resume');
const btnRestartPause = document.getElementById('btn-restart-pause');
const btnBackMenu = document.getElementById('btn-back-menu');

const resultBadge = document.getElementById('result-badge');
const resultTitle = document.getElementById('result-title');
const resultSubtitle = document.getElementById('result-subtitle');
const resArmy = document.getElementById('res-army');
const resKills = document.getElementById('res-kills');
const resDist = document.getElementById('res-dist');
const resTime = document.getElementById('res-time');
const resBestGate = document.getElementById('res-best-gate');
const resScore = document.getElementById('res-score');
const resSeed = document.getElementById('res-seed');
const resCrates = document.getElementById('res-crates');
const btnReplaySame = document.getElementById('btn-replay-same');
const btnReplayNew = document.getElementById('btn-replay-new');
const btnResultMenu = document.getElementById('btn-result-menu');

let selectedMode = 'normal';
const keysDown = new Set();
const wheelController = createWheelSteerController();
let pointer = null;
const inputStats = {
  lastSource: null,
  lastLane: 0,
  counts: { keyboard: 0, wheel: 0, button: 0, pointer: 0 },
};
const pulseTimers = [0, 0];

const sound = new SoundEngine();
const music = new MusicEngine(sound);
const renderer = new GameRenderer(canvas);
inputSeed.value = freshSeed(inputSeed.value);
const sim = new GameSimulation({
  seed: inputSeed.value,
  mode: selectedMode,
  onEvent: handleSimEvent,
});

const menus = setupMenus(sound, renderer, handleResize, music);
let selectedGrade = menus.lastGrade();
let previousArmy = -1;
let previousBuffs = '';
let redraw = true;
let lastTs = performance.now();
let accumulator = 0;
let hudTick = 0;

function handleSimEvent(name, payload = {}) {
  sound.handleEvent(name, payload);
  renderer.notify(name, payload, sim);
  if (name === 'victory' || name === 'defeat') {
    // 胜败事件发生在一个逻辑步中间。等这一步完成（含巨像得分）再读取同一份最终统计。
    queueMicrotask(() => {
      if (sim.state !== name || !overlayResult.classList.contains('hidden')) return;
      const final = sim.getSummary();
      menus.registerRun(final);
      showResultModal(name === 'victory', final);
      updateHUD();
    });
  } else if (name === 'state_change') {
    syncOverlays();
  }
}

function formatDuration(sec) {
  const total = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function syncMusic() {
  const scene = sim.state === 'ready' ? 'menu' : sim.state === 'playing' ? (sim.boss?.active && sim.boss.alive ? 'boss' : 'run') : null;
  music.setScene(scene);
}

function paintDigit() {
  resumeNumber.textContent = String(resume.digit);
  // 沿用护盾提示的短促单音。只通知音效引擎，不派发任何游戏事件。
  sound.handleEvent('shield_block');
}

function beginResume() {
  if (sim.state !== 'paused' || document.hidden || !resume.begin(performance.now())) return;
  syncOverlays();
  paintDigit();
}

function togglePause() {
  if (resume.active) {
    resume.cancel();
    syncOverlays();
  } else if (sim.state === 'playing') sim.pause();
  else beginResume();
}

function tickResume(now) {
  if (document.hidden || sim.state !== 'paused') {
    resume.cancel();
    syncOverlays();
    return;
  }
  if (!resume.tick(now)) return;
  if (resume.active) {
    paintDigit();
    return;
  }
  // 预选只在倒数结束时提交。即便只剩一帧就穿门，也先落实玩家的明确选择。
  // 没有输入时保留暂停瞬间的位置、转向目标与尚未完成的换道。
  const lane = resume.lane;
  resume.cancel();
  if (lane !== null) {
    sim.setTargetLane(lane);
    sim.player.x = sim.player.targetX;
    sim.player.lane = lane;
  }
  sim.start();
}

function syncOverlays() {
  syncMusic();
  if (sim.state !== 'paused') resume.cancel();
  document.body.dataset.state = resume.active ? 'countdown' : sim.state;
  resumeCount.hidden = resumeLane.hidden = !resume.active;
  document.body.dataset.mode = sim.mode;
  hud.classList.toggle('hidden', sim.state === 'ready');
  hud.inert = sim.state !== 'playing' && !resume.active;
  stageShell.inert = sim.state !== 'playing';
  redraw = true;
  if (touchHintBar) touchHintBar.classList.toggle('hidden', sim.state !== 'playing' && !resume.active);
  overlayStart.classList.toggle('hidden', sim.state !== 'ready');
  overlayPause.classList.toggle('hidden', sim.state !== 'paused' || resume.active);
  overlayResult.classList.toggle('hidden', sim.state !== 'victory' && sim.state !== 'defeat');

  if (sim.state === 'paused' && !resume.active) {
    pauseMath.hidden = !sim.math;
    if (sim.math) {
      const q = sim.math.activeAt(sim.time);
      const label = getCourse(sim.math.grade).label;
      pauseMath.textContent = q ? (q.grade ? `${label} · ${getCourse(q.grade).stages[q.tier-1]}\n${q.number}/20 · ${q.topic}\n${q.text}`
        : q.text + (q.equation ? '　求 x' : ' = ?')) : `${label}进阶 · 已答对 ${sim.math.correct} 题`;
    }
    pauseSeed.textContent = sim.seed;
    pauseArmy.textContent = String(sim.player.army);
    overlayPause.scrollTop = 0;
    btnResume.focus({preventScroll:true});
  }
  btnPause.setAttribute('aria-label', resume.active ? '取消倒计时并暂停' : '暂停');
  btnPause.querySelector('use').setAttribute('href', sim.state === 'paused' && !resume.active ? '#i-play' : '#i-pause');
  if (sim.state === 'playing') {
    lastTs = performance.now();
    accumulator = 0;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
  if (sim.state !== 'playing') {
    keysDown.clear();
    wheelController.reset();
    cancelPointer();
  }
  syncLaneButtonState();
}

function showResultModal(isVictory, stats) {
  resultBadge.textContent = isVictory ? '胜利通关' : stats.mode === 'endless' ? '无尽征程结束' : '防线失守';
  overlayResult.classList.toggle('victory', isVictory);
  overlayResult.classList.toggle('defeat', !isVictory);
  menus.celebrate(isVictory);
  overlayResult.scrollTop = 0;
  overlayResult.querySelector('.modal-card').setAttribute('tabindex', '-1');
  resultTitle.textContent = isVictory
    ? '星核魔导巨像已被击破！'
    : stats.mode === 'endless'
      ? `推进 ${stats.distance}m · 击败 ${stats.bossesDefeated} 位巨像`
      : '英雄生命耗尽';
  resultSubtitle.textContent = isVictory
    ? '航线恢复畅通，星火小队全员归航！'
    : '先选加法扩编，再用乘法壮大队伍。';

  renderMathResult(stats.math);
  if (stats.math) {
    const title = stats.math.grade ? getCourse(stats.math.grade).label+'进阶' : '数学进阶';
    resultTitle.textContent = title + (isVictory ? ' · 巨像已击破！' : ' · 英雄生命耗尽');
    resultSubtitle.textContent = `答题增援 +${stats.math.armyGain} 兵 · 答题得分 +${stats.math.points}`;
  }
  resArmy.textContent = `${stats.finalArmy} / ${stats.peakArmy}`;
  resKills.textContent = String(stats.enemiesDefeated);
  resDist.textContent = `${stats.distance}m`;
  resTime.textContent = formatDuration(stats.elapsedTime);
  resBestGate.textContent = stats.bestGateLabel;
  resScore.textContent = String(stats.score);
  resSeed.textContent = stats.seed;
  resCrates.textContent = String(stats.cratesBroken);
  syncOverlays();
  overlayResult.querySelector('.modal-card').focus({preventScroll:true});
}

function startRun({ seed, mode, grade = selectedGrade }) {
  resume.cancel();
  if (mode==='math') { getCourse(grade); selectedGrade=grade; }
  cancelPointer();
  music.unlock();
  const cleanSeed = String(seed ?? '').trim() ? normalizeSeed(seed) : freshSeed(sim.seed);
  inputSeed.value = cleanSeed;
  inputSeed.blur();
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  selectMode(mode);
  keysDown.clear();
  wheelController.reset();
  renderer.reset();
  previousArmy = -1;
  sim.reset(cleanSeed, mode, grade);
  sim.start();
  syncOverlays();
  updateHUD();
}

function put(el, value) {
  if (el.textContent !== value) el.textContent = value;
}

function updateHUD() {
  const { army, hp, maxHp } = sim.player;
  if (army !== previousArmy) {
    put(hudArmy, String(army));
    hudArmy.classList.toggle('many', army >= 10000);
    if (!renderer.options.motion && previousArmy >= 0 && army > previousArmy) {
      hudArmy.classList.add('gain');
    }
    previousArmy = army;
  }
  put(hudHpText, Math.ceil(hp) + '/' + maxHp);
  const hpPct = Math.max(0, Math.min(100, hp / maxHp * 100));
  hudHpFill.style.width = hpPct.toFixed(1) + '%';
  hudHpFill.classList.toggle('low', hpPct <= 35);
  put(hudModeTag, sim.math ? (sim.math.grade==='classic' ? '进阶' : getCourse(sim.math.grade).label) + ' ' + sim.currentPhaseId : sim.mode === 'endless' ? '无尽 ' + sim.endlessChunkIndex : '普通');
  updateMathHUD(sim, menus.relaxed(), resume.lane);
  put(hudBiomeTag, getBiomeState(sim.distance, sim.mode).displayBiome.name);
  hudProgressFill.style.width = (sim.getProgressRatio()*100).toFixed(1) + '%';
  put(hudDistance, Math.floor(sim.distance) + ' m');
  const boss = sim.boss;
  const visible = !!(boss && boss.alive && boss.active);
  hudBoss.classList.toggle('hidden', !visible);
  if (visible) {
    put(hudBossName, boss.name);
    put(hudBossPhase, boss.phase === 2 ? '阶段 2 · 过载' : '阶段 1');
    put(hudBossHpText, Math.ceil(boss.hp) + ' / ' + boss.maxHp);
    hudBossFill.style.width = Math.max(0,boss.hp/boss.maxHp*100).toFixed(1) + '%';
  }
  const warning = visible && boss.telegraph ? boss.telegraph.lane : -1;
  if (touchHintBar.dataset.warning !== String(warning)) {
    touchHintBar.dataset.warning = String(warning);
    btnLaneLeft.classList.toggle('danger', warning === 0);
    btnLaneRight.classList.toggle('danger', warning === 1);
    btnLaneLeft.classList.toggle('safe', warning === 1);
    btnLaneRight.classList.toggle('safe', warning === 0);
  }
  const buffs = sim.getActiveBuffList();
  const key = buffs.map(b => b.key).join(',');
  if (key !== previousBuffs) {
    previousBuffs = key;
    hudBuffs.replaceChildren(...buffs.map(b => {
      const node = document.createElement('span');
      node.className = 'buff-chip';
      node.style.setProperty('--buff', b.color);
      node.append(b.label, document.createElement('b'));
      return node;
    }));
  }
  buffs.forEach((b,i) => put(hudBuffs.children[i].lastChild, b.charges !== null ? '×' + b.charges + ' · ' + Math.ceil(b.remaining) + 's' : b.remaining.toFixed(1) + 's'));
  syncLaneButtonState();
}
hudArmy.onanimationend = () => hudArmy.classList.remove('gain');

// ---------- 统一转向入口与版本一致性自检 ----------
function syncLaneButtonState() {
  if (!btnLaneLeft || !btnLaneRight) return;
  const activeLane = resume.lane ?? (sim.player.targetX < 0 ? 0 : 1);
  if (resume.active) put(resumeLane, resume.lane === null ? '可预选车道' : resume.lane === 0 ? '已预选左道' : '已预选右道');
  if (btnLaneLeft.getAttribute('aria-pressed') === String(activeLane === 0)) return;
  btnLaneLeft.classList.toggle('is-active', activeLane === 0);
  btnLaneRight.classList.toggle('is-active', activeLane === 1);
  btnLaneLeft.setAttribute('aria-pressed', String(activeLane === 0));
  btnLaneRight.setAttribute('aria-pressed', String(activeLane === 1));
}

function pulseLaneButton(lane) {
  const btn = lane === 0 ? btnLaneLeft : btnLaneRight;
  if (!btn) return;
  btn.classList.add('is-pulse');
  clearTimeout(pulseTimers[lane]);
  pulseTimers[lane] = setTimeout(() => btn.classList.remove('is-pulse'), 140);
}

function steerToLane(lane, source = 'keyboard') {
  if (resume.active) {
    resume.choose(lane);
    syncLaneButtonState();
    if (sim.math) updateMathHUD(sim, menus.relaxed(), resume.lane);
    pulseLaneButton(lane);
    return true;
  }
  if (sim.state !== 'playing') return false;
  if (source !== 'pointer') cancelPointer();
  const clamped = lane <= 0 ? 0 : 1;
  sim.setTargetLane(clamped);
  inputStats.lastSource = source;
  inputStats.lastLane = clamped;
  if (source in inputStats.counts) inputStats.counts[source]++;
  syncLaneButtonState();
  pulseLaneButton(clamped);
  return true;
}

function readVersionInfo() {
  const htmlVer = document.documentElement.getAttribute('data-app-version') || '';
  const rawCssVer = getComputedStyle(document.documentElement).getPropertyValue('--app-version') || '';
  const cssVer = rawCssVer.trim().replace(/^["']|["']$/g, '');
  const jsVer = APP_VERSION;
  return {
    html: htmlVer,
    css: cssVer,
    js: jsVer,
    matched: Boolean(htmlVer && htmlVer === cssVer && cssVer === jsVer),
  };
}

// -------- 菜单模式与重开 --------
function selectMode(mode) {
  selectedMode = mode;
  for (const option of modeButtons) {
    const selected = option.dataset.mode === mode;
    option.classList.toggle('active', selected);
    option.setAttribute('aria-pressed', String(selected));
  }
  const math = mode === 'math';
  startMathTip.hidden = !math;
  btnStart.classList.toggle('math-launch', math);
  if (!btnStart.disabled) btnStart.querySelector('span').textContent = math ? getCourse(selectedGrade).label+'挑战' : '开始游戏';
  menus.selectRecord(mode, selectedGrade);
}
function chooseGrade() {
  if (sim.state !== 'ready') return;
  menus.pickGrade(grade => {
    selectedGrade=grade;
    selectMode('math');
    btnStart.focus({preventScroll:true});
  });
}
document.getElementById('btn-grade-switch').onclick = chooseGrade;
document.getElementById('settings-grade').onclick = chooseGrade;
for (const button of modeButtons) button.onclick = () => {
  if (sim.state !== 'ready') return;
  if (button.dataset.mode === 'math') chooseGrade();
  else selectMode(button.dataset.mode);
};
btnRandomSeed.onclick = () => {
  inputSeed.value = freshSeed(inputSeed.value);
  btnRandomSeed.classList.toggle('spin');
};
btnStart.onclick = () => startRun({seed: inputSeed.value, mode: selectedMode});
inputSeed.onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing) inputSeed.blur();
};
btnPause.addEventListener('click', () => {
  togglePause();
  btnPause.blur();
});

btnRestartTop.addEventListener('click', () => {
  if (sim.state !== 'ready') {
    startRun({ seed: sim.seed, mode: sim.mode });
  }
  btnRestartTop.blur();
});

btnResume.addEventListener('click', beginResume);
btnRestartPause.addEventListener('click', () => startRun({ seed: sim.seed, mode: sim.mode }));
function backToMenu() {
  resume.cancel();
  inputSeed.value = freshSeed(sim.seed);
  sim.reset(inputSeed.value, sim.mode, selectedGrade);
  syncOverlays();
  updateHUD();
}
btnBackMenu.addEventListener('click', backToMenu);

btnReplaySame.addEventListener('click', () => startRun({ seed: sim.seed, mode: sim.mode }));
btnReplayNew.addEventListener('click', () => startRun({ seed: freshSeed(sim.seed), mode: sim.mode }));
btnResultMenu.addEventListener('click', backToMenu);

// ---------- 触控 / 鼠标单手交互 ----------
// 手势保留连续位移，仿真只收到最近的车道中心。只接受发起手势的那根手指。
stageShell.addEventListener('pointerdown', (e) => {
  if (sim.state !== 'playing' || pointer || !e.isPrimary || e.button !== 0) return;
  sound.unlock();
  const rect = canvas.getBoundingClientRect();
  pointer = {
    id: e.pointerId, start: e.clientX, last: e.clientX, dragged: false,
    intent: sim.player.targetX,
    scale: GAME_CONFIG.PLAYER.DRAG_SENSITIVITY / Math.max(200, Math.min(rect.width, rect.height * 9 / 16)),
  };
  // 部分浏览器会在页面切换时提前释放指针。窗口上的结束事件也能收尾。
  try { stageShell.setPointerCapture?.(e.pointerId); } catch { cancelPointer(); }
});

function trackPointer(e) {
  if (!pointer || pointer.id !== e.pointerId || sim.state !== 'playing') return;
  if (!pointer.dragged && Math.abs(e.clientX - pointer.start) <= 10) return;
  pointer.dragged = true;
  const { LEFT_LANE_X, RIGHT_LANE_X } = GAME_CONFIG.ROAD;
  pointer.intent = Math.max(LEFT_LANE_X, Math.min(RIGHT_LANE_X,
    pointer.intent + (e.clientX - pointer.last) * pointer.scale));
  pointer.last = e.clientX;
  sim.setTargetX(pointer.intent);
  syncLaneButtonState();
}

function endPointer(e, cancelled) {
  if (!pointer || (e && pointer.id !== e.pointerId)) return;
  // 手势结束前可能没有收到最后一个 move。取消事件的坐标则可能是假的 (0,0)。
  if (!cancelled) trackPointer(e);
  const drag = pointer;
  pointer = null;
  if (stageShell.hasPointerCapture?.(drag.id)) stageShell.releasePointerCapture(drag.id);
  if (sim.state !== 'playing' || (cancelled && !drag.dragged)) return;
  if (drag.dragged) {
    sim.setTargetX(drag.intent);
  } else {
    // 点击按整个可操作区域划分。横屏画布居中时，左右自动边距会有亚像素舍入差。
    const rect = stageShell.getBoundingClientRect();
    sim.setTargetX((e.clientX - rect.left) / rect.width - .5);
  }
  steerToLane(sim.player.targetX < 0 ? 0 : 1, 'pointer');
}

function cancelPointer(e) { endPointer(e, true); }

stageShell.addEventListener('pointermove', trackPointer);
window.addEventListener('pointerup', e => endPointer(e, false));
window.addEventListener('pointercancel', cancelPointer);
stageShell.addEventListener('lostpointercapture', e => {
  if (e.target === stageShell) cancelPointer(e);
});
stageShell.addEventListener('pointerleave', e => {
  if (!stageShell.hasPointerCapture?.(e.pointerId)) cancelPointer(e);
});

// ---------- 底部屏幕方向按钮（pointerdown 即时响应 + click 兼容，防画布穿透与焦点粘连） ----------
function bindLaneButton(btn, lane) {
  if (!btn) return;
  let lastPointerDownTs = -Infinity;
  btn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    sound.unlock();
    lastPointerDownTs = performance.now();
    steerToLane(lane, 'button');
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.unlock();
    if (performance.now() - lastPointerDownTs > 120) {
      steerToLane(lane, 'button');
    }
    btn.blur();
  });
}
bindLaneButton(btnLaneLeft, 0);
bindLaneButton(btnLaneRight, 1);
bindLaneButton(document.getElementById('answer-left'), 0);
bindLaneButton(document.getElementById('answer-right'), 1);

// 快速滑动后，部分移动浏览器发送了完整 touch 序列却抑制了合成 click。
// 在工具栏只接管可取消的单指轻点，并取消浏览器随后生成的兼容点击。
// 滑出、长距离移动、取消和多指都不触发。键盘、鼠标仍走原生 click。
function bindTouchTool(button) {
  let origin=null, moved=false;
  const tooFar=t=>Math.hypot(t.clientX-origin.clientX,t.clientY-origin.clientY)>12;
  button.addEventListener('touchstart',e=>{
    origin=e.touches.length===1 ? e.touches[0] : null;
    moved=false;
  },{passive:true});
  button.addEventListener('touchmove',e=>{
    if (origin && (e.touches.length!==1 || tooFar(e.touches[0]))) moved=true;
  },{passive:true});
  button.addEventListener('touchcancel',()=>{origin=null;},{passive:true});
  button.addEventListener('touchend',e=>{
    if (!origin || !e.cancelable) { origin=null; return; }
    e.preventDefault();
    const p=e.changedTouches[0];
    const tap=!moved && !e.touches.length && p?.identifier===origin.identifier &&
      !tooFar(p) && button.contains(document.elementFromPoint(p.clientX,p.clientY));
    origin=null;
    if (tap && (sim.state==='playing' || resume.active)) button.click();
  },{passive:false});
}
[document.getElementById('btn-mute'),btnPause,btnRestartTop].forEach(bindTouchTool);

// ---------- 鼠标滚轮 / 触控板转向（向前/上滚 -> 右移，向后/下滚 -> 左移） ----------
window.addEventListener('wheel', (e) => {
  if (sim.state !== 'playing' && !resume.active) return;
  const res = wheelController.handleWheel(e, performance.now());
  if (res.consumed) {
    e.preventDefault();
  }
  if (res.lane !== null) {
    sound.unlock();
    steerToLane(res.lane, 'wheel');
  }
}, { passive: false, capture: true });

// ---------- 键盘交互（支持方向键 ← →、A/D、小键盘 4/6，防焦点拦截与失焦粘连） ----------
window.addEventListener('keydown', (e) => {
  if (menus.dialog.open || menus.gradeDialog.open) return;
  if (document.activeElement === inputSeed && sim.state === 'ready') return;
  const code = e.code;
  if (e.repeat && ['Space','KeyP','Escape','KeyR','KeyM'].includes(code)) return;
  const steerLane = resolveKeyboardSteer(e);

  if (steerLane !== null) {
    if (sim.state === 'playing' || resume.active) {
      e.preventDefault();
      sound.unlock();
      if (!resume.active) keysDown.add(steerLane === 0 ? 'left' : 'right');
      steerToLane(steerLane, 'keyboard');
    }
  } else if (code === 'Space' || code === 'KeyP' || code === 'Escape') {
    if (sim.state === 'playing' || sim.state === 'paused') {
      e.preventDefault();
      togglePause();
    }
  } else if (code === 'KeyR') {
    if (sim.state !== 'ready') {
      e.preventDefault();
      startRun({ seed: sim.seed, mode: sim.mode });
    }
  } else if (code === 'KeyM') {
    e.preventDefault();
    menus.toggleSound();
  }
});

window.addEventListener('keyup', (e) => {
  const steerLane = resolveKeyboardSteer(e);
  if (steerLane === 0) keysDown.delete('left');
  if (steerLane === 1) keysDown.delete('right');
});

window.addEventListener('blur', () => {
  keysDown.clear();
  wheelController.reset();
  cancelPointer();
});

// 后台不继续游戏，也不消耗缓冲时间。前台恢复必须由玩家重新确认。
function suspendForPage() {
  music.setHidden(true);
  if (resume.active) {
    resume.cancel();
    syncOverlays();
  } else if (sim.state === 'playing') sim.pause();
  keysDown.clear();
  wheelController.reset();
  cancelPointer();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspendForPage();
  else music.setHidden(false);
});
window.addEventListener('pagehide', suspendForPage);
window.addEventListener('pageshow', () => music.setHidden(document.hidden));

// WebAudio only starts after an authentic pointer/keyboard gesture. Click fallback is important on phones.
for (const eventName of ['pointerup','click','keydown']) {
  document.addEventListener(eventName, () => music.unlock(), {capture:true, passive:true});
}
// -------- 物理仍使用固定步长。菜单和冻结画面不循环重画画布。 --------
function handleResize() {
  const rect = canvas.getBoundingClientRect();
  renderer.resize(rect.width, rect.height);
  redraw = true;
}
window.addEventListener('resize', handleResize);
new ResizeObserver(handleResize).observe(stageShell);

function frame(now) {
  const elapsed = Math.max(0, now - lastTs);
  const rawDt = Math.min(GAME_CONFIG.MAX_FRAME_DT, elapsed / 1000);
  lastTs = now;
  // 先快照运行状态，恢复这一帧只重画，不把倒数末帧耗时补入物理步。
  const running = sim.state === 'playing';
  if (resume.active) tickResume(now);
  if (running) {
    if (keysDown.has('left') && !keysDown.has('right')) sim.setTargetLane(0);
    else if (keysDown.has('right') && !keysDown.has('left')) sim.setTargetLane(1);
    accumulator += sim.math ? rawDt * mathClockRate(sim, menus.relaxed()) : rawDt;
    const stepDt = GAME_CONFIG.FIXED_DT;
    let guard = 0;
    while (accumulator >= stepDt && guard++ < 5 && sim.state === 'playing') {
      sim.step(stepDt);
      accumulator -= stepDt;
    }
    renderer.watchFrame(elapsed);
  } else accumulator = 0;

  if ((running || redraw) && sim.state !== 'ready') {
    renderer.render(sim);
    if (redraw || ++hudTick % 3 === 0 || sim.player.army !== previousArmy) updateHUD();
    else if (sim.math) updateMathHUD(sim, menus.relaxed(), resume.lane);
  }
  syncMusic();
  redraw = false;
  requestAnimationFrame(frame);
}

async function boot() {
  if (!readVersionInfo().matched) throw new Error('版本不一致');
  await Promise.all([...document.images].map(async img => {
    // 浏览器若在解码时切换竖横屏，会取消旧的 picture 候选，重试当前候选即可。
    if (img.decode) {
      try { await img.decode(); }
      catch (error) {
        if (!img.closest('picture')) throw error;
        await new Promise(resolve=>requestAnimationFrame(resolve));
        await img.decode();
      }
    } else if (!img.complete) await new Promise((resolve,reject) => { img.onload=resolve; img.onerror=reject; });
    if (!img.naturalWidth) throw new Error('资源不可用 ' + img.id);
  }));
  renderer.prepare();
  handleResize();
  syncOverlays();
  updateHUD();
  btnStart.disabled = false;
  selectMode(selectedMode);
  window.__GAME__ = {
    sim, renderer, sound, music, startRun, inputStats,
    getVersionInfo: readVersionInfo,
    getSummary: () => sim.getSummary(),
  };
  requestAnimationFrame(frame);
}
boot().catch(error => {
  document.getElementById('load-error').hidden = false;
  console.error(error);
});

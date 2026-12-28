import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG } from '../src/config.js?v=5.1.1';
import { SeededRNG } from '../src/rng.js?v=5.1.1';
import {
  evaluateMathGate,
  applyDamageToShootableGate,
  settleGateOnce,
  formatGateLabel,
} from '../src/mathGate.js?v=5.1.1';
import { createGate, createCrate, createEnemy } from '../src/entities.js?v=5.1.1';
import { GameSimulation } from '../src/simulation.js?v=5.1.1';
import {
  resolveKeyboardSteer,
  normalizeWheelDelta,
  createWheelSteerController,
} from '../src/inputControls.js?v=5.1.1';
import { APP_VERSION } from '../src/version.js?v=5.1.1';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------- 1. 数学光幕结算与显示一致性测试 ----------
test('Math gate evaluation covers all operations with integer floor >= 0', () => {
  assert.equal(evaluateMathGate(10, { op: 'add', value: 8 }).nextArmy, 18);
  assert.equal(evaluateMathGate(10, { op: 'add', value: -15 }).nextArmy, 0);
  assert.equal(evaluateMathGate(10, { op: 'sub', value: 5 }).nextArmy, 5);
  assert.equal(evaluateMathGate(3, { op: 'sub', value: 20 }).nextArmy, 0);
  assert.equal(evaluateMathGate(12, { op: 'mul', value: 3 }).nextArmy, 36);
  assert.equal(evaluateMathGate(15, { op: 'div', value: 2 }).nextArmy, 7);
  assert.equal(evaluateMathGate(1, { op: 'div', value: 3 }).nextArmy, 0);
  assert.equal(evaluateMathGate(20, { op: 'pct', value: 30 }).nextArmy, 26);
  assert.equal(evaluateMathGate(20, { op: 'pct', value: -20 }).nextArmy, 16);
  assert.equal(evaluateMathGate(10, { op: 'mul_add', value: 2, value2: 5 }).nextArmy, 25);
  assert.equal(evaluateMathGate(10, { op: 'add_mul', value: 8, value2: 2 }).nextArmy, 36);
  assert.equal(evaluateMathGate(10, { op: 'buff', buffType: 'RAPID_FIRE', bonusArmy: 4 }).nextArmy, 14);

  // 标签显示与真实算式严格一致
  assert.equal(formatGateLabel({ op: 'mul_add', value: 2, value2: 5 }), '×2+5');
  assert.equal(formatGateLabel({ op: 'add_mul', value: 8, value2: 2 }), '(+8)×2');
  assert.equal(formatGateLabel({ op: 'pct', value: -20 }), '-20%');
});

// ---------- 2. 单门单次触发 & 跨中线防双重结算 ----------
test('Gate pair triggers strictly once and locks sibling gate across center line', () => {
  const gLeft = createGate({ z: 50, lane: 0, pairId: 99, op: 'mul', value: 3 });
  const gRight = createGate({ z: 50, lane: 1, pairId: 99, op: 'add', value: 20 });
  const all = [gLeft, gRight];

  const first = settleGateOnce(gLeft, all, 10);
  assert.equal(first.nextArmy, 30);
  assert.equal(gLeft.triggered, true);
  assert.equal(gLeft.pairLocked, true);
  assert.equal(gRight.pairLocked, true);

  // 试图再次触发同一门或同组另一扇门必须返回 null
  assert.equal(settleGateOnce(gLeft, all, 30), null);
  assert.equal(settleGateOnce(gRight, all, 30), null);

  // 仿真中在中线附近快速来回横跳穿过门对，也绝不双重触发
  const sim = new GameSimulation({ seed: 'CENTER-TEST', mode: 'normal' });
  sim.start();
  sim.gates = [
    createGate({ z: 10, lane: 0, pairId: 7, op: 'mul', value: 2 }),
    createGate({ z: 10, lane: 1, pairId: 7, op: 'add', value: 50 }),
  ];
  sim.enemies = [];
  sim.crates = [];
  sim.obstacles = [];
  sim.player.army = 10;
  sim.player.x = -0.02;
  sim.player.targetX = 0.02;

  for (let i = 0; i < 60; i++) {
    // 故意在穿过门时高速切换目标车道
    sim.setTargetX(i % 2 === 0 ? -0.05 : 0.05);
    sim.step(1 / 60);
  }
  assert.equal(sim.stats.gatesPassed, 1);
  assert.ok(sim.player.army === 20 || sim.player.army === 60, `Expected 20 or 60, got ${sim.player.army}`);
});

// ---------- 3. 可射击充能门反转机制 ----------
test('Shootable negative gate upgrades into positive gate under fire', () => {
  const gate = createGate({
    z: 60,
    lane: 0,
    pairId: 1,
    op: 'add',
    value: -10,
    shootable: true,
    maxValue: 12,
    stepHp: 15,
    stepValue: 3,
  });

  // 造成 90 点伤害 -> 升级 6 档 -> -10 + 18 = +8
  const res = applyDamageToShootableGate(gate, 90);
  assert.equal(res.upgraded, true);
  assert.equal(res.flippedPositive, true);
  assert.equal(gate.value, 8);
  assert.equal(formatGateLabel(gate), '+8');
});

// ---------- 4. 种子确定性测试 ----------
test('Same seed produces identical track generation and simulation state', () => {
  const simA = new GameSimulation({ seed: 'DETERMINISTIC-42', mode: 'normal' });
  const simB = new GameSimulation({ seed: 'DETERMINISTIC-42', mode: 'normal' });

  assert.equal(simA.gates.length, simB.gates.length);
  assert.equal(simA.enemies.length, simB.enemies.length);
  assert.equal(simA.crates.length, simB.crates.length);
  assert.deepEqual(
    simA.gates.map((g) => [g.z, g.lane, g.op, g.value, g.value2, g.shootable]),
    simB.gates.map((g) => [g.z, g.lane, g.op, g.value, g.value2, g.shootable])
  );

  // 执行相同操作序列 600 帧，结果必须完全一致
  simA.start();
  simB.start();
  for (let i = 0; i < 600; i++) {
    const lane = Math.floor(i / 90) % 2;
    simA.setTargetLane(lane);
    simB.setTargetLane(lane);
    simA.step(1 / 60);
    simB.step(1 / 60);
  }
  assert.deepEqual(simA.getSummary(), simB.getSummary());
});

// ---------- 5. 碰撞边界与补给箱错过不补发规则 ----------
test('Player clamps inside lane bounds and missed crates grant zero reward', () => {
  const sim = new GameSimulation({ seed: 'BOUND-TEST', mode: 'normal' });
  sim.start();
  sim.gates = [];
  sim.enemies = [];
  sim.obstacles = [];
  sim.crates = [
    createCrate({ type: 'recruit', z: 14, lane: 1, hpScale: 1, rewardValue: 25 }),
  ];
  sim.player.army = 5;
  // 玩家始终待在左车道，不射击也不破坏右车道补给箱
  sim.setTargetX(-99);
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60);
  }
  assert.ok(sim.player.x >= GAME_CONFIG.ROAD.MIN_PLAYER_X - 0.01);
  assert.ok(sim.player.x <= GAME_CONFIG.ROAD.MAX_PLAYER_X + 0.01);
  assert.equal(sim.player.army, 5, 'Missed crate must NOT grant army reward');
  assert.equal(sim.stats.cratesBroken, 0);
  assert.equal(sim.stats.cratesMissed, 1);
});

// ---------- 6. 多怪物机制验证（盾卫破盾、唤灵师召唤、疾风速度） ----------
test('Enemy archetypes behave distinctly (shield absorption, summoner spawning, rusher speed)', () => {
  const sim = new GameSimulation({ seed: 'ENEMY-MECH', mode: 'normal' });
  sim.start();
  sim.gates = [];
  sim.crates = [];
  sim.obstacles = [];
  sim.boss = null;

  const shieldBrute = createEnemy({ type: 'shield', z: 40, lane: 0, hpScale: 1 });
  const summoner = createEnemy({ type: 'summoner', z: 82, lane: 1, hpScale: 1 });
  const rusher = createEnemy({ type: 'rusher', z: 60, lane: 1, hpScale: 1 });
  sim.enemies = [shieldBrute, summoner, rusher];

  assert.ok(shieldBrute.shieldHp > 0, 'Shield brute starts with shieldHp');
  assert.ok(rusher.speed > shieldBrute.speed * 3, 'Rusher is much faster than shield brute');

  const initHp = shieldBrute.hp;
  sim._damageEnemy(shieldBrute, 20);
  assert.equal(shieldBrute.hp, initHp, 'Shield absorbs damage before HP');
  assert.ok(shieldBrute.shieldHp < shieldBrute.maxShield);

  // 让唤灵师在视野内运行约 2.2 秒，检查其是否成功召唤出小怪
  sim.setTargetLane(0); // 玩家在左车道，右车道唤灵师存活并召唤
  let sawSummoned = false;
  for (let i = 0; i < 140; i++) {
    sim.step(1 / 60);
    if (sim.enemies.some((e) => e.isSummoned)) {
      sawSummoned = true;
      break;
    }
  }
  assert.equal(sawSummoned, true, 'Summoner should spawn minions');
});

// ---------- 7. 关卡结构公平性 & 20个随机种子智能试玩通关联测 ----------
function createGreedySmartPolicy(sim) {
  // 模拟人类玩家决策：
  // 1) Boss预警时立即躲避到安全车道
  // 2) 遇到前方障碍物避开障碍所在车道
  // 3) 遇到数学光幕对，选择能使当前兵力结果最大的车道（含对可射击门的偏好）
  // 4) 空闲时瞄准前方补给箱或怪物
  if (sim.boss && sim.boss.alive && sim.boss.active && sim.boss.telegraph) {
    return 1 - sim.boss.telegraph.lane;
  }

  const upcomingObs = sim.obstacles
    .filter((o) => !o.hit && o.z > sim.distance + 1 && o.z - sim.distance < 26)
    .sort((a, b) => a.z - b.z)[0];
  if (upcomingObs) {
    return 1 - upcomingObs.lane;
  }

  const upcomingGates = sim.gates
    .filter((g) => !g.triggered && !g.pairLocked && g.z > sim.distance + 0.5 && g.z - sim.distance < 52)
    .sort((a, b) => a.z - b.z);

  if (upcomingGates.length > 0) {
    const pairId = upcomingGates[0].pairId;
    const pair = upcomingGates.filter((g) => g.pairId === pairId);
    if (pair.length === 2) {
      const scoreGate = (g) => {
        if (g.op === 'buff') return sim.player.army + 14;
        if (g.shootable) {
          // 如果有足够火力预估可提升
          const estGain = Math.min(g.maxValue, g.value + Math.floor(Math.max(4, sim.player.army * 0.45)));
          return sim.player.army + estGain;
        }
        return evaluateMathGate(sim.player.army, g).nextArmy;
      };
      return scoreGate(pair[0]) >= scoreGate(pair[1]) ? pair[0].lane : pair[1].lane;
    }
    return pair[0].lane;
  }

  const upcomingCrate = sim.crates
    .filter((c) => !c.broken && !c.missed && c.z > sim.distance + 4 && c.z - sim.distance < 48)
    .sort((a, b) => a.z - b.z)[0];
  if (upcomingCrate) return upcomingCrate.lane;

  return sim.getActiveLane();
}

test('Level fairness & balance across 20 seeds: no impossible gate pairs, smart bot wins reliably', () => {
  const rng = new SeededRNG('FAIRNESS-SUITE');
  let wins = 0;
  let totalPeakArmy = 0;
  let totalTime = 0;

  for (let s = 0; s < 20; s++) {
    const seed = `TEST-${rng.int(1000, 9999)}`;
    const sim = new GameSimulation({ seed, mode: 'normal' });

    // 结构校验1：每对门至少有一扇是非纯负收益或可射击反转的
    const byPair = new Map();
    for (const g of sim.gates) {
      if (!byPair.has(g.pairId)) byPair.set(g.pairId, []);
      byPair.get(g.pairId).push(g);
    }
    for (const [pid, pair] of byPair.entries()) {
      assert.equal(pair.length, 2, `Pair ${pid} should have 2 gates`);
      const hasViable = pair.some(
        (g) => g.shootable || g.op === 'buff' || evaluateMathGate(20, g).nextArmy >= 20
      );
      assert.ok(hasViable, `Seed ${seed} pair ${pid} has no viable positive/shootable gate`);
    }

    // 结构校验2：同一 z 附近绝不同时存在左右两个障碍封死道路，且不在玩家起跑脚下生成障碍
    for (const obs of sim.obstacles) {
      assert.ok(obs.z >= 55, `Obstacle spawned too close to start: z=${obs.z}`);
      const twin = sim.obstacles.find((o) => o.id !== obs.id && Math.abs(o.z - obs.z) < 12 && o.lane !== obs.lane);
      assert.equal(twin, undefined, `Seed ${seed} has unavoidable dual-lane obstacle wall at z=${obs.z}`);
    }

    // 智能决策跑完整局（含Boss战）
    sim.start();
    let ticks = 0;
    while (sim.state === 'playing' && ticks < 60 * 320) {
      sim.setTargetLane(createGreedySmartPolicy(sim));
      sim.step(1 / 60);
      ticks++;
    }
    if (sim.state === 'victory') {
      wins++;
      totalPeakArmy += sim.stats.peakArmy;
      totalTime += sim.time;
    }
  }

  assert.ok(wins >= 17, `Expected smart player to win >= 17/20 seeds, won ${wins}/20`);
  const avgTime = totalTime / Math.max(1, wins);
  const avgPeak = totalPeakArmy / Math.max(1, wins);
  assert.ok(avgTime >= 90 && avgTime <= 240, `Average normal run duration should be ~2-4 min, got ${avgTime.toFixed(1)}s`);
  assert.ok(avgPeak >= 60, `Expected satisfying army growth (peak >= 60), got avg ${avgPeak.toFixed(1)}`);
});

// ---------- 8. 英雄生命耗尽失败 & 0兵可重新发展 & 无尽模式 Boss 周期循环 ----------
test('Defeat condition, 0-army recovery, and Endless mode boss cycling', () => {
  // 测试小兵归0时仍可通过加法门重新发展
  const sim = new GameSimulation({ seed: 'RECOVER-0', mode: 'normal' });
  sim.start();
  sim.player.army = 0;
  sim.gates = [createGate({ z: 8, lane: 0, pairId: 1, op: 'add', value: 12 })];
  sim.enemies = [];
  sim.crates = [];
  sim.obstacles = [];
  sim.setTargetLane(0);
  for (let i = 0; i < 60; i++) sim.step(1 / 60);
  assert.equal(sim.state, 'playing');
  assert.equal(sim.player.army, 12, '0-army hero should be able to rebuild army');

  // 测试英雄生命归0触发 defeat
  sim.player.army = 0;
  sim.player.shieldCharges = 0;
  sim.player.invulnTimer = 0;
  sim._damageHero(200, 'test');
  assert.equal(sim.state, 'defeat');

  // 测试无尽模式击败首位Boss后继续无缝推进并生成新Boss
  const endless = new GameSimulation({ seed: 'ENDLESS-99', mode: 'endless' });
  endless.start();
  let ticks = 0;
  while (endless.state === 'playing' && endless.bossesDefeated < 1 && ticks < 60 * 200) {
    endless.setTargetLane(createGreedySmartPolicy(endless));
    endless.step(1 / 60);
    ticks++;
  }
  assert.equal(endless.bossesDefeated, 1, 'Endless mode should defeat first periodic boss');
  assert.equal(endless.state, 'playing', 'Endless mode should continue after defeating boss');
  assert.ok(endless.boss && endless.boss.tier === 2, 'Endless mode should spawn Mk.2 boss');
});

// ---------- 9. 大兵团计数准确性与仿真性能压测 ----------
test('Large army (500+ soldiers) preserves exact integer count and runs fast', () => {
  const sim = new GameSimulation({ seed: 'PERF-500', mode: 'normal' });
  sim.start();
  sim.player.army = 520;
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) {
    sim.step(1 / 60);
  }
  const elapsedMs = performance.now() - t0;
  assert.equal(Number.isInteger(sim.player.army), true);
  assert.ok(sim.projectiles.length <= GAME_CONFIG.PLAYER.MAX_ACTIVE_PROJECTILES);
  assert.ok(elapsedMs < 800, `600 ticks with 500+ army should be fast (<800ms), took ${elapsedMs.toFixed(1)}ms`);
});

// ---------- 10. V3.2 输入控制（方向键 / A-D / 滚轮上右-下左 / 连续滚轮与微位移累积） ----------
test('V3.2 input controls: arrow keys, A/D, wheel up=right / down=left, continuous & micro wheel', () => {
  // 键盘解析：左右方向键、A/D、小键盘 4/6 及非转向键
  assert.equal(resolveKeyboardSteer({ code: 'ArrowLeft', key: 'ArrowLeft' }), 0);
  assert.equal(resolveKeyboardSteer({ code: 'ArrowRight', key: 'ArrowRight' }), 1);
  assert.equal(resolveKeyboardSteer({ code: 'KeyA', key: 'a' }), 0);
  assert.equal(resolveKeyboardSteer({ code: 'KeyD', key: 'D' }), 1);
  assert.equal(resolveKeyboardSteer({ code: 'Numpad4', key: 'ArrowLeft' }), 0);
  assert.equal(resolveKeyboardSteer({ code: 'Numpad6', key: 'ArrowRight' }), 1);
  assert.equal(resolveKeyboardSteer({ code: '', key: 'Left' }), 0);
  assert.equal(resolveKeyboardSteer({ code: '', key: 'Right' }), 1);
  assert.equal(resolveKeyboardSteer({ code: 'Space', key: ' ' }), null);

  // deltaMode 归一化
  assert.equal(normalizeWheelDelta(-100, 0), -100);
  assert.equal(normalizeWheelDelta(-3, 1), -96);
  assert.equal(normalizeWheelDelta(1, 2), 320);

  // 滚轮转向：向前/上滚 (deltaY < 0) -> 右移 (1)；向后/下滚 (deltaY > 0) -> 左移 (0)
  const wheel = createWheelSteerController();
  assert.deepEqual(wheel.handleWheel({ deltaY: -120, deltaX: 0 }, 100), { lane: 1, consumed: true, axisDelta: 120 });
  assert.deepEqual(wheel.handleWheel({ deltaY: 120, deltaX: 0 }, 150), { lane: 0, consumed: true, axisDelta: -120 });

  // 连续同向滚轮与快速反向滚轮
  assert.equal(wheel.handleWheel({ deltaY: -100, deltaX: 0 }, 200).lane, 1);
  assert.equal(wheel.handleWheel({ deltaY: -100, deltaX: 0 }, 230).lane, 1);
  assert.equal(wheel.handleWheel({ deltaY: 100, deltaX: 0 }, 260).lane, 0);

  // 触控板微小位移累积触发 + 反向立即清零无滞后
  assert.equal(wheel.handleWheel({ deltaY: -2, deltaX: 0 }, 400).lane, null);
  assert.equal(wheel.handleWheel({ deltaY: -2, deltaX: 0 }, 420).lane, null);
  assert.equal(wheel.handleWheel({ deltaY: -3, deltaX: 0 }, 440).lane, 1);
  // 未达阈值突然反向：不应被旧正累积抵消
  assert.equal(wheel.handleWheel({ deltaY: -4, deltaX: 0 }, 500).lane, null);
  assert.equal(wheel.handleWheel({ deltaY: 8, deltaX: 0 }, 520).lane, 0);

  // Ctrl+滚轮（浏览器缩放）必须忽略，不劫持缩放
  assert.deepEqual(wheel.handleWheel({ deltaY: -120, ctrlKey: true }, 600), { lane: null, consumed: false, axisDelta: 0 });
});

// ---------- 11. V3.2 HTML / CSS / JS 资源版本号与 Cache-Busting 锁步一致性 ----------
test('V3.2 HTML, CSS, and JS assets declare matching cache-busted version strings', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(rootDir, 'css/style.css'), 'utf8');
  const mainJs = fs.readFileSync(path.join(rootDir, 'src/main.js'), 'utf8');

  assert.ok(html.includes(`data-app-version="${APP_VERSION}"`), 'index.html must declare data-app-version');
  assert.ok(html.includes(`./css/style.css?v=${APP_VERSION}`), 'index.html must cache-bust style.css');
  assert.ok(html.includes(`./src/main.js?v=${APP_VERSION}`), 'index.html must cache-bust main.js');
  assert.ok(css.includes(`--app-version: "${APP_VERSION}"`), 'style.css must declare --app-version');
  assert.ok(mainJs.includes(`./inputControls.js?v=${APP_VERSION}`), 'main.js must cache-bust inputControls.js');
});

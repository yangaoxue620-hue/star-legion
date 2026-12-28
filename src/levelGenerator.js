/**
 * 带种子的程序化关卡生成器 (Seeded Procedural Level Generator)
 *
 * 设计原则：
 * 1. 同种子完全复现（仅消费传入的 SeededRNG）
 * 2. 阶段预算与节奏变化：每 5-8 组事件切换节奏（开局加法+箱 -> 积累与射击反转门 -> 指数乘法/组合+盾卫护航 -> 精英高压决战 -> Boss）
 * 3. 有意义的组合：如「先大加法，再乘法门，再精英压力波」或「高收益通道有强怪把守，安全通道低收益」
 * 4. 公平性保证：任何一对门至少有一条非致命/正成长或可射击反转路径；障碍绝不同时封死双车道，也不在开局紧贴玩家脚下生成。
 */

import { GAME_CONFIG } from './config.js?v=5.1.1';
import { createGate, createEnemy, createCrate, createObstacle, createBoss } from './entities.js?v=5.1.1';

export function getPhaseForDistance(z, totalLength) {
  const ratio = Math.min(1, Math.max(0, z / totalLength));
  for (const p of GAME_CONFIG.PHASES) {
    if (ratio <= p.ratioEnd) return p;
  }
  return GAME_CONFIG.PHASES[GAME_CONFIG.PHASES.length - 1];
}

/**
 * 生成一段赛道（既用于普通模式完整赛道，也用于无尽模式动态续段）
 */
export function generateTrackSegment({
  rng,
  startZ,
  endZ,
  totalLength = GAME_CONFIG.ROAD.NORMAL_LENGTH,
  difficultyOffset = 0,
  startPairId = 1,
  includeBossAtEnd = true,
  bossTier = 1,
}) {
  const gates = [];
  const enemies = [];
  const crates = [];
  const obstacles = [];

  let z = startZ;
  let pairId = startPairId;
  let eventIndex = 0;

  // 节奏模式：每 5~7 组事件切换一次主题节奏
  const rhythmPatterns = ['growth_burst', 'risk_guard', 'crate_frenzy', 'combo_sprint'];
  let rhythmIndex = 0;
  let rhythmRemaining = rng.int(5, 7);

  // 每阶段乘法与百分比扩张预算（制造「攒兵 -> 乘倍爆发」的经典爽感，同时避免膨胀到数万导致Boss秒死）
  const mulBudget = {
    1: 0,
    2: 1,
    3: 1,
    4: 1,
  };
  const pctBudget = {
    1: 0,
    2: 1,
    3: 1,
    4: 1,
  };

  // 开局预留充足观察距离，绝不在玩家脚下直接刷怪或路障
  if (z < 65) {
    z = 68;
  }

  while (z < endZ - 95) {
    const phase = getPhaseForDistance(z, totalLength);
    const diff = phase.difficulty + difficultyOffset;
    const rhythm = rhythmPatterns[rhythmIndex % rhythmPatterns.length];

    rhythmRemaining--;
    if (rhythmRemaining <= 0) {
      rhythmIndex++;
      rhythmRemaining = rng.int(5, 7);
    }

    // 决定本组事件类型（门对 + 伴随战斗/箱子/障碍的有机编排）
    const roll = rng.next();

    if (eventIndex === 0 && startZ < 100) {
      // 第一组：清晰的开局加法双门 + 前方少量史莱姆，立即建立数学决策爽感
      const leftVal = rng.int(4, 7);
      const rightVal = rng.int(8, 12);
      const swap = rng.chance(0.5);
      gates.push(
        createGate({ z, lane: 0, pairId, op: 'add', value: swap ? rightVal : leftVal }),
        createGate({ z, lane: 1, pairId, op: 'add', value: swap ? leftVal : rightVal })
      );
      const highLane = (swap ? rightVal : leftVal) >= (swap ? leftVal : rightVal) ? 0 : 1;
      spawnEnemyCluster(enemies, 'grunt', z - 16, highLane, 3, diff * 0.75, rng);
      pairId++;
      z += 64;
      eventIndex++;
      continue;
    }

    // 组合事件A：先大加法 -> 紧跟乘法光幕 -> 精英/盾卫挑战波（极具爽感的经典连招，受乘法预算控制）
    if (
      phase.id >= 2 &&
      mulBudget[phase.id] > 0 &&
      rhythm === 'combo_sprint' &&
      roll < 0.48 &&
      z + 175 < endZ - 95
    ) {
      mulBudget[phase.id]--;
      // 第1步：大额加法 vs 可射击充能门
      const addVal = phase.id === 2 ? rng.int(10, 16) : rng.int(16, 26);
      const shootStart = -rng.int(4, 8);
      const shootMax = addVal + rng.int(6, 10);
      const leftIsAdd = rng.chance(0.5);
      gates.push(
        createGate({
          z,
          lane: leftIsAdd ? 0 : 1,
          pairId,
          op: 'add',
          value: addVal,
        }),
        createGate({
          z,
          lane: leftIsAdd ? 1 : 0,
          pairId,
          op: 'add',
          value: shootStart,
          shootable: true,
          maxValue: shootMax,
          stepHp: 16 + phase.id * 7,
          stepValue: 3,
        })
      );
      pairId++;

      // 中间点缀补给箱
      crates.push(
        createCrate({
          type: rng.chance(0.5) ? 'buff_rapid' : 'recruit',
          z: z + 30,
          lane: rng.chance(0.5) ? 0 : 1,
          hpScale: diff * 0.9,
          rewardValue: rng.int(5, 10),
        })
      );

      // 第2步：指数乘法光幕（左×2/×3 vs 右能力门或百分比），高倍那条路有盾卫把守
      const z2 = z + 64;
      const mulVal = phase.id >= 4 && rng.chance(0.45) ? 3 : 2;
      const mulLane = rng.chance(0.5) ? 0 : 1;
      const altLane = 1 - mulLane;

      gates.push(
        createGate({ z: z2, lane: mulLane, pairId, op: 'mul', value: mulVal }),
        createGate({
          z: z2,
          lane: altLane,
          pairId,
          op: rng.chance(0.5) ? 'pct' : 'buff',
          value: rng.pick([25, 35]),
          buffType: rng.pick(['RAPID_FIRE', 'NOVA_WAVE', 'POWER_SHOT']),
          bonusArmy: 6,
        })
      );
      // 盾卫或快攻怪守在乘法门前
      spawnEnemyCluster(enemies, phase.id >= 3 ? 'shield' : 'rusher', z2 - 14, mulLane, phase.id >= 3 ? 1 : 3, diff, rng);
      pairId++;

      // 第3步：增兵完毕后的爽快收割波次（精英/怪群）
      const z3 = z2 + 48;
      if (phase.id >= 3) {
        enemies.push(createEnemy({ type: 'elite', z: z3, lane: mulLane, hpScale: diff * 0.95 }));
        spawnEnemyCluster(enemies, 'grunt', z3 - 6, altLane, rng.int(5, 8), diff, rng);
      } else {
        spawnEnemyCluster(enemies, 'grunt', z3, 0, 5, diff, rng);
        spawnEnemyCluster(enemies, 'grunt', z3 + 4, 1, 5, diff, rng);
      }

      z = z3 + 60;
      eventIndex += 2;
      continue;
    }

    // 常规节奏事件：前哨战斗/箱子/障碍 + 数学光幕对
    const preZ = z - 24;
    if (preZ > startZ + 32) {
      if (rhythm === 'crate_frenzy' || rng.chance(0.38)) {
        // 补给箱 / 招募箱 / 宝箱（单车道或错位双车道，击破才给奖励）
        const crateLane = rng.chance(0.5) ? 0 : 1;
        const crateType = rng.weightedPick([
          { weight: 38, value: 'recruit' },
          { weight: 22, value: 'buff_rapid' },
          { weight: 16, value: 'buff_nova' },
          { weight: 14, value: 'buff_shield' },
          { weight: 10, value: 'heal' },
        ]);
        crates.push(
          createCrate({
            type: crateType,
            z: preZ,
            lane: crateLane,
            hpScale: diff * 0.85,
            rewardValue: crateType === 'recruit' ? rng.int(4, 5 + phase.id * 3) : 1,
          })
        );
        // 另一车道可能刷小怪群或安全通道
        if (rng.chance(0.65)) {
          spawnEnemyCluster(enemies, pickEnemyTypeForPhase(phase.id, rng), preZ + 4, 1 - crateLane, rng.int(2, 5), diff, rng);
        }
      } else if (phase.id >= 2 && rng.chance(0.24)) {
        // 单个可见障碍（严格保证另一条车道完全畅通！）
        const obsLane = rng.chance(0.5) ? 0 : 1;
        obstacles.push(createObstacle({ z: preZ, lane: obsLane }));
        // 安全车道给一小波可收割小怪或招募箱
        if (rng.chance(0.5)) {
          crates.push(
            createCrate({
              type: 'recruit',
              z: preZ + 6,
              lane: 1 - obsLane,
              hpScale: diff * 0.8,
              rewardValue: rng.int(4, 9),
            })
          );
        } else {
          spawnEnemyCluster(enemies, 'grunt', preZ + 2, 1 - obsLane, rng.int(3, 5), diff, rng);
        }
      } else {
        // 常规怪物遭遇战
        const waveLane = rng.chance(0.5) ? 0 : 1;
        const eType = pickEnemyTypeForPhase(phase.id, rng);
        const count = eType === 'shield' || eType === 'summoner' ? rng.int(1, 2) : eType === 'elite' ? 1 : rng.int(3, 6);
        spawnEnemyCluster(enemies, eType, preZ, waveLane, count, diff, rng);
        if (phase.id >= 3 && rng.chance(0.45)) {
          spawnEnemyCluster(enemies, 'grunt', preZ + 6, 1 - waveLane, rng.int(3, 5), diff, rng);
        }
      }
    }

    // 生成一对数学光幕（带公平性校验与乘法/百分比预算控制）
    const allowMul = mulBudget[phase.id] > 0;
    const allowPct = pctBudget[phase.id] > 0;
    const pairSpec = buildFairGatePair(phase.id, diff, rhythm, rng, allowMul, allowPct);
    if (pairSpec.usedMul && mulBudget[phase.id] > 0) {
      mulBudget[phase.id]--;
    }
    if (pairSpec.usedPct && pctBudget[phase.id] > 0) {
      pctBudget[phase.id]--;
    }
    const swapLanes = rng.chance(0.5);
    const leftSpec = swapLanes ? pairSpec.right : pairSpec.left;
    const rightSpec = swapLanes ? pairSpec.left : pairSpec.right;

    gates.push(
      createGate({ z, lane: 0, pairId, ...leftSpec }),
      createGate({ z, lane: 1, pairId, ...rightSpec })
    );

    // 若其中一侧是高倍率（×3 / ×4 / 组合），在其前方放守护怪，制造「选大数字就要扛压力」的战术博弈
    const highRiskLane = pairSpec.highValueSide === 'left'
      ? (swapLanes ? 1 : 0)
      : pairSpec.highValueSide === 'right'
        ? (swapLanes ? 0 : 1)
        : -1;

    if (highRiskLane !== -1 && (rhythm === 'risk_guard' || rng.chance(0.6))) {
      const guardType = phase.id >= 3 ? rng.pick(['shield', 'summoner', 'rusher']) : rng.pick(['grunt', 'rusher']);
      const guardCount = guardType === 'grunt' || guardType === 'rusher' ? rng.int(3, 5) : 1;
      spawnEnemyCluster(enemies, guardType, z - 11, highRiskLane, guardCount, diff * 0.92, rng);
    }

    pairId++;
    const spacing = phase.id === 1 ? rng.int(64, 74) : phase.id === 2 ? rng.int(60, 70) : rng.int(58, 68);
    z += spacing;
    eventIndex++;
  }

  // 终点前精英波次 + 整备补给门 + Boss
  let boss = null;
  if (includeBossAtEnd) {
    const preBossZ = endZ - 85;
    // Boss前最后一道关键整备门（保证有正收益/强化）
    gates.push(
      createGate({ z: preBossZ, lane: 0, pairId, op: 'add', value: 25 }),
      createGate({ z: preBossZ, lane: 1, pairId, op: 'buff', buffType: 'RAPID_FIRE', bonusArmy: 12 })
    );
    pairId++;

    // Boss本尊
    boss = createBoss({
      z: endZ,
      tier: bossTier,
      hpScale: 1 + difficultyOffset * 0.45,
    });
  }

  return {
    gates,
    enemies,
    crates,
    obstacles,
    boss,
    nextPairId: pairId,
  };
}

function pickEnemyTypeForPhase(phaseId, rng) {
  if (phaseId === 1) {
    return rng.weightedPick([
      { weight: 75, value: 'grunt' },
      { weight: 25, value: 'rusher' },
    ]);
  }
  if (phaseId === 2) {
    return rng.weightedPick([
      { weight: 46, value: 'grunt' },
      { weight: 28, value: 'rusher' },
      { weight: 18, value: 'shield' },
      { weight: 8, value: 'summoner' },
    ]);
  }
  if (phaseId === 3) {
    return rng.weightedPick([
      { weight: 32, value: 'grunt' },
      { weight: 24, value: 'rusher' },
      { weight: 22, value: 'shield' },
      { weight: 16, value: 'summoner' },
      { weight: 6, value: 'elite' },
    ]);
  }
  return rng.weightedPick([
    { weight: 24, value: 'grunt' },
    { weight: 22, value: 'rusher' },
    { weight: 22, value: 'shield' },
    { weight: 18, value: 'summoner' },
    { weight: 14, value: 'elite' },
  ]);
}

function spawnEnemyCluster(enemies, type, baseZ, lane, count, hpScale, rng) {
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const xOff = count === 1 ? 0 : (col === 0 ? -0.15 : 0.15) + rng.range(-0.04, 0.04);
    const zOff = row * 3.4 + rng.range(-0.6, 0.6);
    enemies.push(
      createEnemy({
        type,
        z: baseZ + zOff,
        lane,
        xOffset: xOff,
        hpScale,
      })
    );
  }
}

/**
 * 构建一对满足公平性约束的数学光幕：
 * - 永远不会出现两扇都是不可逆纯负收益门（如 ÷2 配 -20）
 * - 早期侧重加法与可射击翻转门，中后期引入 ×2/×3/×4、百分比、组合门与能力门
 */
function buildFairGatePair(phaseId, diff, rhythm, rng, allowMul = false, allowPct = false) {
  const stepHp = Math.round(16 + diff * 8);

  if (phaseId === 1) {
    const pattern = rng.weightedPick([
      { weight: 42, value: 'add_vs_add' },
      { weight: 30, value: 'shoot_vs_add' },
      { weight: 16, value: 'buff_vs_add' },
      { weight: 12, value: 'add_vs_sub' },
    ]);
    if (pattern === 'add_vs_add') {
      const a = rng.int(3, 6);
      const b = a + rng.int(3, 6);
      return {
        left: { op: 'add', value: a },
        right: { op: 'add', value: b },
        highValueSide: 'right',
      };
    }
    if (pattern === 'shoot_vs_add') {
      return {
        left: { op: 'add', value: -rng.int(4, 8), shootable: true, maxValue: rng.int(9, 14), stepHp, stepValue: 2 },
        right: { op: 'add', value: rng.int(4, 8) },
        highValueSide: 'left',
      };
    }
    if (pattern === 'add_vs_sub') {
      return {
        left: { op: 'add', value: rng.int(5, 9) },
        right: { op: 'sub', value: rng.int(4, 7) },
        highValueSide: 'left',
      };
    }
    return {
      left: { op: 'buff', buffType: rng.pick(['RAPID_FIRE', 'SHIELD']), bonusArmy: 3 },
      right: { op: 'add', value: rng.int(5, 9) },
      highValueSide: 'none',
    };
  }

  if (phaseId === 2) {
    const pattern = rng.weightedPick([
      { weight: allowMul ? 30 : 0, value: 'mul_vs_add' },
      { weight: allowPct ? 24 : 0, value: 'pct_vs_add' },
      { weight: 28, value: 'shoot_vs_add' },
      { weight: 24, value: 'add_vs_buff' },
      { weight: 18, value: 'add_vs_sub' },
    ]);
    if (pattern === 'mul_vs_add') {
      return {
        left: { op: 'mul', value: 2 },
        right: { op: 'add', value: rng.int(10, 16) },
        highValueSide: 'left',
        usedMul: true,
      };
    }
    if (pattern === 'shoot_vs_add') {
      return {
        left: { op: 'add', value: -rng.int(6, 12), shootable: true, maxValue: rng.int(14, 22), stepHp, stepValue: 3 },
        right: { op: 'add', value: rng.int(6, 12) },
        highValueSide: 'left',
      };
    }
    if (pattern === 'pct_vs_add') {
      return {
        left: { op: 'pct', value: rng.pick([20, 25, 30]) },
        right: { op: 'add', value: rng.int(8, 14) },
        highValueSide: 'left',
        usedPct: true,
      };
    }
    if (pattern === 'add_vs_buff') {
      return {
        left: { op: 'add', value: rng.int(10, 16) },
        right: { op: 'buff', buffType: rng.pick(['RAPID_FIRE', 'NOVA_WAVE', 'POWER_SHOT', 'SHIELD']), bonusArmy: 4 },
        highValueSide: 'left',
      };
    }
    return {
      left: { op: 'add', value: rng.int(9, 15) },
      right: { op: 'sub', value: rng.int(6, 14) },
      highValueSide: 'left',
    };
  }

  // Phase 3 & 4：预算控制的乘法高潮（×2/×3/×4/组合）+ 百分比/大加法/可射击反转/高风险减除陷阱
  const pattern = rng.weightedPick([
    { weight: allowMul ? 28 : 0, value: 'mul_vs_pct' },
    { weight: allowMul ? 22 : 0, value: 'combo_vs_buff' },
    { weight: allowMul ? 20 : 0, value: 'mul_vs_div' },
    { weight: allowPct ? 22 : 0, value: 'pct_pos_vs_pct_neg' },
    { weight: 28, value: 'shoot_high_vs_buff' },
    { weight: 26, value: 'add_big_vs_sub_or_div' },
  ]);

  if (pattern === 'mul_vs_pct') {
    const mult = phaseId >= 4 && rng.chance(0.35) ? 3 : 2;
    return {
      left: { op: 'mul', value: mult },
      right: { op: 'pct', value: rng.pick([25, 35]) },
      highValueSide: 'left',
      usedMul: true,
    };
  }
  if (pattern === 'combo_vs_buff') {
    const useAddMul = rng.chance(0.5);
    return {
      left: useAddMul
        ? { op: 'add_mul', value: rng.pick([5, 8]), value2: 2 }
        : { op: 'mul_add', value: 2, value2: rng.pick([5, 10]) },
      right: { op: 'buff', buffType: rng.pick(['RAPID_FIRE', 'NOVA_WAVE', 'POWER_SHOT']), bonusArmy: 8 },
      highValueSide: 'left',
      usedMul: true,
    };
  }
  if (pattern === 'mul_vs_div') {
    return {
      left: { op: 'mul', value: phaseId >= 4 && rng.chance(0.3) ? 3 : 2 },
      right: { op: 'div', value: rng.pick([2, 3]) },
      highValueSide: 'left',
      usedMul: true,
    };
  }
  if (pattern === 'shoot_high_vs_buff') {
    return {
      left: { op: 'add', value: -rng.int(10, 18), shootable: true, maxValue: rng.int(18, 28), stepHp: stepHp + 10, stepValue: 3 },
      right: { op: 'buff', buffType: rng.pick(['RAPID_FIRE', 'POWER_SHOT', 'NOVA_WAVE', 'SHIELD']), bonusArmy: 6 },
      highValueSide: 'left',
    };
  }
  if (pattern === 'add_big_vs_sub_or_div') {
    const trapDiv = rng.chance(0.45);
    return {
      left: { op: 'add', value: rng.int(14, 24) },
      right: trapDiv ? { op: 'div', value: 2 } : { op: 'sub', value: rng.int(12, 22) },
      highValueSide: 'left',
    };
  }
  return {
    left: { op: 'pct', value: rng.pick([20, 30]) },
    right: { op: 'pct', value: -rng.pick([20, 30]) },
    highValueSide: 'left',
    usedPct: true,
  };
}

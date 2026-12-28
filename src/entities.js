/**
 * 游戏实体工厂 (Entity Factories)
 */

import { GAME_CONFIG } from './config.js?v=5.1.1';

let nextEntityId = 1;

export function resetEntityIdCounter() {
  nextEntityId = 1;
}

export function createGate({
  z,
  lane,
  pairId,
  op,
  value = 0,
  value2 = 0,
  buffType = null,
  bonusArmy = 0,
  shootable = false,
  maxValue = 20,
  stepHp = GAME_CONFIG.GATES.UPGRADE_STEP_HP,
  stepValue = GAME_CONFIG.GATES.UPGRADE_STEP_VALUE,
}) {
  return {
    id: nextEntityId++,
    kind: 'gate',
    z,
    lane, // 0 = 左车道, 1 = 右车道
    x: lane === 0 ? GAME_CONFIG.ROAD.LEFT_LANE_X : GAME_CONFIG.ROAD.RIGHT_LANE_X,
    pairId,
    op,
    value,
    value2,
    buffType,
    bonusArmy,
    shootable,
    maxValue,
    stepHp,
    stepValue,
    chargeDamage: 0,
    upgradeSteps: 0,
    triggered: false,
    pairLocked: false,
    hitFlash: 0,
    popAnim: 0,
    shatterAnim: 0,
  };
}

export function createEnemy({
  type,
  z,
  lane,
  xOffset = 0,
  hpScale = 1.0,
  isSummoned = false,
}) {
  const spec = GAME_CONFIG.ENEMIES[type] || GAME_CONFIG.ENEMIES.grunt;
  const maxHp = Math.max(8, Math.round(spec.hp * hpScale));
  const maxShield = spec.shieldHp ? Math.round(spec.shieldHp * hpScale) : 0;
  const laneCenter = lane === 0 ? GAME_CONFIG.ROAD.LEFT_LANE_X : GAME_CONFIG.ROAD.RIGHT_LANE_X;

  return {
    id: nextEntityId++,
    kind: 'enemy',
    type,
    name: spec.name,
    z,
    lane,
    x: Math.max(-0.88, Math.min(0.88, laneCenter + xOffset)),
    hp: maxHp,
    maxHp,
    shieldHp: maxShield,
    maxShield,
    speed: spec.speed,
    radius: spec.radius,
    soldierDamage: spec.soldierDamage,
    heroDamage: spec.heroDamage,
    rewardArmy: spec.rewardArmy || 0,
    score: spec.score,
    color: spec.color,
    accent: spec.accent,
    summonTimer: spec.summonInterval ? spec.summonInterval * 0.5 : 0,
    summonInterval: spec.summonInterval || 0,
    summonCount: spec.summonCount || 0,
    isSummoned,
    alive: true,
    hitFlash: 0,
    wobblePhase: (nextEntityId * 1.37) % (Math.PI * 2),
  };
}

export function createCrate({
  type,
  z,
  lane,
  hpScale = 1.0,
  rewardValue = 5,
}) {
  const spec = GAME_CONFIG.CRATES[type] || GAME_CONFIG.CRATES.recruit;
  const maxHp = Math.max(12, Math.round(spec.baseHp * hpScale));
  return {
    id: nextEntityId++,
    kind: 'crate',
    type,
    name: spec.name,
    icon: spec.icon,
    color: spec.color,
    z,
    lane,
    x: lane === 0 ? GAME_CONFIG.ROAD.LEFT_LANE_X : GAME_CONFIG.ROAD.RIGHT_LANE_X,
    hp: maxHp,
    maxHp,
    radius: spec.radius,
    rewardValue,
    broken: false,
    missed: false,
    hitFlash: 0,
    bobPhase: (nextEntityId * 0.91) % (Math.PI * 2),
  };
}

export function createObstacle({ z, lane }) {
  const spec = GAME_CONFIG.OBSTACLES.barrier;
  return {
    id: nextEntityId++,
    kind: 'obstacle',
    name: spec.name,
    z,
    lane,
    x: lane === 0 ? GAME_CONFIG.ROAD.LEFT_LANE_X : GAME_CONFIG.ROAD.RIGHT_LANE_X,
    radius: spec.radius,
    soldierLoss: spec.soldierLoss,
    heroDamage: spec.heroDamage,
    color: spec.color,
    hit: false,
  };
}

export function createBoss({ z, tier = 1, hpScale = 1.0 }) {
  const B = GAME_CONFIG.BOSS;
  const maxHp = Math.round(B.BASE_HP * hpScale * (1 + (tier - 1) * 0.75));
  return {
    id: nextEntityId++,
    kind: 'boss',
    tier,
    name: tier > 1 ? `${B.NAME} Mk.${tier}` : B.NAME,
    z,
    x: 0,
    targetX: 0,
    hp: maxHp,
    maxHp,
    radius: B.RADIUS,
    phase: 1,
    alive: true,
    active: false,
    hitFlash: 0,
    attackTimer: 0.85,
    summonTimer: B.SUMMON_INTERVAL_P1,
    orbTimer: 4.5,
    // 当前正在预警/释放的赛道范围攻击
    telegraph: null, // { lanes: [0] | [1], timer, duration, executed, label }
    enrageAnim: 0,
    bobPhase: 0,
  };
}

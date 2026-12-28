/**
 * 数学光幕核心逻辑 (Math Gate Core Logic)
 * 负责所有数学运算符结算、可射击充能升级、显示文本格式化、颜色归类与单次结算保护。
 */

import { GAME_CONFIG } from './config.js?v=5.1.1';

/**
 * 支持的门操作类型：
 * - add:      +N  (也可通过可射击门从负数变成正数)
 * - sub:      -N
 * - mul:      ×N
 * - div:      ÷N
 * - pct:      +N% 或 -N%
 * - mul_add:  ×A + B
 * - add_mul:  (+A) × B
 * - buff:     能力强化门 (RAPID_FIRE / POWER_SHOT / NOVA_WAVE / SHIELD)
 */

export function formatGateLabel(gate) {
  switch (gate.op) {
    case 'add':
      return gate.value >= 0 ? `+${gate.value}` : `${gate.value}`;
    case 'sub':
      return `-${Math.abs(gate.value)}`;
    case 'mul':
      return `×${gate.value}`;
    case 'div':
      return `÷${gate.value}`;
    case 'pct':
      return gate.value >= 0 ? `+${gate.value}%` : `${gate.value}%`;
    case 'mul_add': {
      const bStr = gate.value2 >= 0 ? `+${gate.value2}` : `${gate.value2}`;
      return `×${gate.value}${bStr}`;
    }
    case 'add_mul': {
      const aStr = gate.value >= 0 ? `+${gate.value}` : `${gate.value}`;
      return `(${aStr})×${gate.value2}`;
    }
    case 'buff': {
      const info = GAME_CONFIG.BUFFS[gate.buffType];
      return info ? info.label : '强化';
    }
    default:
      return `${gate.value}`;
  }
}

export function getGateSubLabel(gate) {
  if (gate.shootable) {
    return gate.value < 0 ? '射击反转!' : '射击充能↑';
  }
  switch (gate.op) {
    case 'mul':
    case 'mul_add':
    case 'add_mul':
      return '指数增兵';
    case 'pct':
      return gate.value >= 0 ? '比例扩编' : '比例裁员';
    case 'buff': {
      const info = GAME_CONFIG.BUFFS[gate.buffType];
      if (!info) return '特殊能力';
      if (gate.buffType === 'SHIELD') return `护盾 +${info.charges}`;
      return `${info.duration}秒生效`;
    }
    case 'sub':
    case 'div':
      return '危险减员';
    default:
      return gate.value >= 0 ? '兵力增援' : '危险减员';
  }
}

export function getGateSentiment(gate) {
  if (gate.op === 'buff') return 'special';
  if (gate.op === 'mul' || gate.op === 'mul_add' || gate.op === 'add_mul') {
    return 'multiply';
  }
  if (gate.op === 'add') {
    return gate.value >= 0 ? 'positive' : 'negative';
  }
  if (gate.op === 'pct') {
    return gate.value >= 0 ? 'positive' : 'negative';
  }
  if (gate.op === 'sub' || gate.op === 'div') {
    return 'negative';
  }
  return 'positive';
}

export function getGatePalette(gate) {
  const sentiment = getGateSentiment(gate);
  const C = GAME_CONFIG.GATES.COLORS;
  if (sentiment === 'special') return C.SPECIAL;
  if (sentiment === 'multiply') return C.MULTIPLY;
  if (sentiment === 'negative') return C.NEGATIVE;
  if (gate.shootable && gate.upgradeSteps > 0) return C.UPGRADE_READY;
  return C.POSITIVE;
}

/**
 * 计算通过该门后的精确兵力结果（纯函数，保证下限为0、整数结算）
 * @param {number} currentArmy 当前真实兵力（非负整数）
 * @param {object} gate 门对象
 * @returns {{ nextArmy: number, delta: number, buffType?: string }}
 */
export function evaluateMathGate(currentArmy, gate) {
  const base = Math.max(0, Math.floor(currentArmy));
  let raw = base;

  switch (gate.op) {
    case 'add':
      raw = base + gate.value;
      break;
    case 'sub':
      raw = base - Math.abs(gate.value);
      break;
    case 'mul':
      raw = base * gate.value;
      break;
    case 'div':
      raw = gate.value > 0 ? Math.floor(base / gate.value) : 0;
      break;
    case 'pct':
      raw = Math.round(base * (1 + gate.value / 100));
      break;
    case 'mul_add':
      raw = base * gate.value + (gate.value2 || 0);
      break;
    case 'add_mul':
      raw = Math.max(0, base + gate.value) * (gate.value2 || 1);
      break;
    case 'buff':
      // 能力门额外附赠少量基础增援（若设置了 bonusArmy）
      raw = base + (gate.bonusArmy || 0);
      break;
    default:
      raw = base;
  }

  const nextArmy = Math.max(0, Math.floor(raw));
  return {
    nextArmy,
    delta: nextArmy - base,
    buffType: gate.op === 'buff' ? gate.buffType : undefined,
  };
}

/**
 * 可破坏/可充能特殊门受到射击时的数值升级逻辑
 * 例如 -10 每次充能 +2 -> -8 -> -6 -> ... -> +6 -> +12（达到上限为止）
 * @returns {{ upgraded: boolean, oldValue: number, newValue: number, flippedPositive: boolean }}
 */
export function applyDamageToShootableGate(gate, damage) {
  if (!gate.shootable || gate.triggered || gate.value >= gate.maxValue) {
    return { upgraded: false, oldValue: gate.value, newValue: gate.value, flippedPositive: false };
  }

  gate.hitFlash = 1.0;
  gate.chargeDamage += damage;
  const stepHp = gate.stepHp || GAME_CONFIG.GATES.UPGRADE_STEP_HP;
  const stepVal = gate.stepValue || GAME_CONFIG.GATES.UPGRADE_STEP_VALUE;

  let upgraded = false;
  const oldValue = gate.value;

  while (gate.chargeDamage >= stepHp && gate.value < gate.maxValue) {
    gate.chargeDamage -= stepHp;
    gate.value = Math.min(gate.maxValue, gate.value + stepVal);
    gate.upgradeSteps = (gate.upgradeSteps || 0) + 1;
    gate.popAnim = 1.0;
    upgraded = true;
  }

  const flippedPositive = oldValue < 0 && gate.value >= 0;
  return {
    upgraded,
    oldValue,
    newValue: gate.value,
    flippedPositive,
  };
}

/**
 * 对一对门进行严格单次触发结算（防止跨中线双重触发，也防止同一门重复结算）
 * @param {object} gate 被玩家所在车道穿过的门
 * @param {object[]} allGates 当前关卡所有门（用于锁定同 pairId 的另一扇门）
 * @param {number} currentArmy 当前真实兵力
 */
export function settleGateOnce(gate, allGates, currentArmy) {
  if (!gate || gate.triggered || gate.pairLocked) {
    return null;
  }

  gate.triggered = true;
  gate.pairLocked = true;

  // 锁定同一对（相同 pairId）的另一扇门，确保玩家即使在中线附近也不可能同时触发两扇门
  if (gate.pairId !== undefined && gate.pairId !== null) {
    for (const other of allGates) {
      if (other.pairId === gate.pairId) {
        other.pairLocked = true;
      }
    }
  }

  return evaluateMathGate(currentArmy, gate);
}

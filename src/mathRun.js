/**
 * 数学进阶专属编排。题目、选项位置和战斗使用不同的种子流。
 * 与 V4 共用实体和双门互斥；不调用旧路线生成器，也不改动通用配置。
 */
import { SeededRNG } from './rng.js?v=5.1.1';
import { GAME_CONFIG } from './config.js?v=5.1.1';
import { createGate, createEnemy, createCrate, createObstacle, createBoss } from './entities.js?v=5.1.1';
import { makeQuestions, getCourse } from './courseBank.js?v=5.1.1';
import { QUESTION_COUNT } from './mathQuestions.js?v=5.1.1';

export const FEEDBACK_SECONDS = 1.4;
export const RELAXED_RATE = 0.7;
const RECRUITS = [12, 16, 20, 24];
const SPACING = [108, 112, 116, 120];
const FIRST_Z = 105;
const ARMY_LIMIT = 999;

export function rewardFor(tier, streak) {
  if (!Number.isInteger(tier) || tier < 1 || tier > 4 ||
      !Number.isInteger(streak) || streak < 0 || streak >= QUESTION_COUNT) {
    throw new RangeError('关段或当前连对数越界');
  }
  const double = (streak + 1) % 3 === 0;
  const factor = double ? 2 : 1;
  return { double, army: RECRUITS[tier - 1] * factor, points: (tier + 1) * 20 * factor };
}

export function starCount(correct) {
  if (!Number.isInteger(correct) || correct < 0 || correct > QUESTION_COUNT) {
    throw new RangeError('答对数越界');
  }
  return Number(correct >= 12) + Number(correct >= 16) + Number(correct === QUESTION_COUNT);
}

export function generateMathTrack(seed, totalLength = GAME_CONFIG.ROAD.NORMAL_LENGTH, grade = 'classic') {
  const rng = new SeededRNG('math/track/' + seed);
  const gates = [], enemies = [], crates = [], obstacles = [];
  let z = 0;
  const questions = makeQuestions(seed, grade).map(q => {
    const {number, tier, options} = q;
    const previous = z;
    z += number === 1 ? FIRST_Z : SPACING[tier - 1];
    for (let lane = 0; lane < 2; lane++) {
      gates.push(createGate({z, lane, pairId: number, op: 'answer', value: options[lane]}));
    }

    // 前两对只练换道。其后路障、补给和怪物在门之间出现。
    // 即使忽略所有目标，两侧决策区都不放固定障碍，也不在正确门前设置额外守卫。
    if (number >= 3) {
      const lane = rng.int(0,1);
      const difficulty = [0.85,1.3,1.9,2.6][tier - 1];
      if (number % 4 === 0) {
        obstacles.push(createObstacle({z: previous + 52, lane}));
      } else {
        const wave = tier === 1 ? 'grunt' : tier === 2 ? rng.pick(['grunt','rusher','shield'])
          : tier === 3 ? rng.pick(['grunt','shield','summoner']) : rng.pick(['rusher','shield','elite']);
        const count = wave === 'grunt' || wave === 'rusher' ? 3 : 1;
        for (let i = 0; i < count; i++) {
          enemies.push(createEnemy({
            type: wave, lane, z: previous + 59 + i * 3.5, hpScale: difficulty,
            xOffset: count === 1 ? 0 : (i - 1) * .13,
          }));
        }
      }
      if (number % 2 === 0 || number === 3) {
        const type = number === 3 ? 'recruit' : rng.pick(['buff_rapid','buff_nova','buff_shield','heal','recruit']);
        crates.push(createCrate({z: previous + 55, lane: 1 - lane, type, hpScale: difficulty, rewardValue: 6}));
      } else if (tier >= 2) {
        for (let i = 0; i < tier; i++) {
          enemies.push(createEnemy({type:'grunt', lane:1 - lane, z:previous + 50 + i * 3, hpScale:difficulty}));
        }
      }
    }
    const from = previous === 0 ? 0 : previous - GAME_CONFIG.GATES.TRIGGER_Z_TOLERANCE
      + FEEDBACK_SECONDS * GAME_CONFIG.ROAD.BASE_SPEED;
    return Object.freeze({...q, z, from});
  });
  const boss = createBoss({z: totalLength, hpScale: 0.5});
  return {questions: Object.freeze(questions), gates, enemies, crates, obstacles, boss, nextPairId: questions.length + 1};
}

// 仅在新学段出题时按距离换算读题秒数。保持原来的固定步长、战斗和掉落顺序。
export function mathClockRate(sim, relaxed=false) {
  if (!sim.math || sim.boss?.active) return 1;
  const q=sim.math.activeAt(sim.time);
  let rate=1;
  if (q?.grade) {
    const seconds=getCourse(q.grade).seconds[q.tier-1];
    const distance=q.z - GAME_CONFIG.GATES.TRIGGER_Z_TOLERANCE - q.from;
    rate=Math.min(1,distance / (GAME_CONFIG.ROAD.BASE_SPEED * seconds));
  }
  return relaxed ? rate*RELAXED_RATE : rate;
}

export class MathRun {
  constructor(questions) {
    this.questions = questions;
    this.history = [];
    this.correct = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.points = 0;
    this.armyGain = 0;
    this.feedbackUntil = 0;
  }

  get grade() { return this.questions[0]?.grade ?? 'classic'; }
  get next() { return this.questions[this.history.length]; }

  activeAt(time) {
    return time < this.feedbackUntil ? null : this.next;
  }

  // 只有同一对门中第一次穿过的那扇能到达这里，顺序也必须匹配。
  settle(gate, army, time) {
    const q = this.next;
    if (!q || q.number !== gate.pairId || gate.op !== 'answer' ||
        (gate.lane !== 0 && gate.lane !== 1) || gate.value !== q.options[gate.lane]) {
      throw new Error('答题门与预告不一致');
    }
    if (!Number.isSafeInteger(army) || army < 0 || army > ARMY_LIMIT || !Number.isFinite(time) || time < 0) {
      throw new RangeError('进阶兵力或计时越界');
    }
    const correct = gate.value === q.answer;
    const reward = rewardFor(q.tier, this.streak);
    const delta = correct ? Math.min(reward.army, ARMY_LIMIT - army) : 0;
    const points = correct ? reward.points : 0;
    this.correct += Number(correct);
    this.streak = correct ? this.streak + 1 : 0;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.points += points;
    this.armyGain += delta;
    this.feedbackUntil = time + FEEDBACK_SECONDS;
    const result = Object.freeze({
      number:q.number, chosen:gate.value, correct, double:correct && reward.double,
      streak:this.streak, points, delta, nextArmy:army + delta,
    });
    this.history.push(result);
    return result;
  }

  summary() {
    return {
      ...(this.grade==='classic' ? {} : {grade:this.grade}),
      total:this.questions.length, answered:this.history.length, correct:this.correct,
      bestStreak:this.bestStreak, points:this.points, armyGain:this.armyGain, stars:starCount(this.correct),
      mistakes:this.history.filter(a => !a.correct).map(({number, chosen}) => {
        const {text, answer, hint} = this.questions[number - 1];
        return {number, text, chosen, answer, hint};
      }),
    };
  }
}

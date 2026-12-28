/**
 * 数学进阶的题目与核验。输入只有题型和有界非负整数，不解析显示字符串。
 * 每种题型一起定义题面、精确解和复盘提示，供游戏、无界面仿真和测试共用。
 */
import { SeededRNG } from './rng.js?v=5.1.1';

export const LESSONS = Object.freeze([
  { name: '四则', types: ['add', 'subtract', 'multiply', 'divide', 'priority'] },
  { name: '乘方与根', types: ['brackets', 'square', 'root', 'timesRoot', 'timesPower'] },
  { name: '方程', types: ['shift', 'scale', 'cube', 'linear', 'grouped'] },
  { name: '综合', types: ['log', 'rootPlus', 'linearMinus', 'logPlus', 'powerRoot'] },
].map(({name, types}) => Object.freeze({name, types: Object.freeze(types)})));
export const QUESTION_COUNT = LESSONS.reduce((sum, lesson) => sum + lesson.types.length, 0);

function integer(n, low = 0, high = 99) {
  if (!Number.isSafeInteger(n) || n < low || n > high) {
    throw new RangeError('需要范围内的整数');
  }
  return n;
}

function quotient(n, d) {
  integer(d, 1);
  if (n % d !== 0) throw new RangeError('只允许整除');
  return n / d;
}

function root(n) {
  const r = integer(Math.sqrt(n), 1, 9);
  if (r * r !== n) throw new RangeError('需要完全平方数');
  return r;
}

// 不使用浮点对数或四舍五入。只有真数恰为底数的正整数次幂时才通过。
function exactLog(base, value) {
  integer(base, 2, 3);
  integer(value, 2);
  let power = 1, exponent = 0;
  while (power < value) {
    power *= base;
    exponent++;
  }
  if (power !== value) throw new RangeError('对数的结果必须是整数');
  return exponent;
}

const upper = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const lower = '₀₁₂₃';

export function solveProblem(problem) {
  if (!problem || typeof problem !== 'object') throw new TypeError('缺少题目');
  const { type, a, b = 0, c = 0 } = problem;
  integer(a, 1);
  integer(b);
  integer(c);
  // 题面最大两个运算层次。所有结果都是 1～99 的整数。
  const solved = (text, answer, hint = '', equation = false) => {
    integer(answer, 1);
    const solution = equation ? `x = ${answer}` : `${text} = ${answer}`;
    return { text, answer, solution, hint: hint || solution, equation };
  };
  switch (type) {
    case 'add':
      return solved(`${a} + ${b}`, a + b);
    case 'subtract':
      return solved(`${a} − ${b}`, a - b);
    case 'multiply':
      return solved(`${a} × ${b}`, a * b);
    case 'divide':
      return solved(`${a} ÷ ${b}`, quotient(a, b), `${b} × ${quotient(a, b)} = ${a}`);
    case 'priority':
      return solved(`${a} + ${b} × ${c}`, a + b * c, `先乘，${b} × ${c} = ${b*c}`);
    case 'brackets':
      return solved(`(${a} + ${b}) × ${c}`, (a + b) * c, `先算括号，${a} + ${b} = ${a+b}`);
    case 'square':
      return solved(`${a}²`, a * a, `${a} × ${a} = ${a*a}`);
    case 'root':
      return solved(`√${a}`, root(a), `${root(a)} × ${root(a)} = ${a}`);
    case 'timesRoot':
      return solved(`${a} × √${b}`, a * root(b), `先开方，√${b} = ${root(b)}`);
    case 'timesPower':
      return solved(`${a} × (${b}² − ${c})`, a * (b * b - c), `先算括号，${b}² − ${c} = ${b*b-c}`);
    case 'shift':
      return solved(`x + ${a} = ${b}`, b - a, `两边都减 ${a}`, true);
    case 'scale':
      integer(a, 2, 9);
      return solved(`${a}x = ${b}`, quotient(b, a), `两边都除以 ${a}`, true);
    case 'cube':
      return solved(`${a}³`, a ** 3, `${a} × ${a} × ${a} = ${a ** 3}`);
    case 'linear':
      integer(a, 2, 9);
      return solved(`${a}x + ${b} = ${c}`, quotient(c - b, a), `先减 ${b}，再除以 ${a}`, true);
    case 'grouped':
      integer(a, 2, 9);
      return solved(`${a}(x + ${b}) = ${c}`, quotient(c, a) - b, `先除以 ${a}，再减 ${b}`, true);
    case 'log':
    case 'logPlus': {
      const exp = exactLog(a, b);
      const extra = type === 'log' ? 0 : integer(c, 1, 9);
      return solved(`log${lower[a]}(${b})` + (extra ? ` + ${extra}` : ''), exp + extra, `${a}${upper[exp]} = ${b}，指数为 ${exp}`);
    }
    case 'rootPlus':
      return solved(`√${a} + ${b}²`, root(a) + b * b, `√${a} = ${root(a)}，${b}² = ${b*b}`);
    case 'linearMinus':
      integer(a, 2, 9);
      return solved(`${a}x − ${b} = ${c}`, quotient(c + b, a), `先加 ${b}，再除以 ${a}`, true);
    case 'powerRoot':
      return solved(`${a} × (${b}² − √${c})`, a * (b * b - root(c)), `括号内为 ${b*b} − ${root(c)} = ${b*b-root(c)}`);
    default:
      throw new TypeError('未知题型');
  }
}

// 方程将候选值代回原式，对数用乘方逆验，其他题按算式重新求值。
function satisfies({type, a, b, c}, value, answer) {
  switch (type) {
    case 'shift': return value + a === b;
    case 'scale': return a * value === b;
    case 'linear': return a * value + b === c;
    case 'grouped': return a * (value + b) === c;
    case 'linearMinus': return a * value - b === c;
    case 'log':
    case 'logPlus': {
      const exp = value - (type === 'log' ? 0 : c);
      return exp >= 1 && exp <= 6 && a ** exp === b;
    }
    default: return value === answer;
  }
}

export function verifyQuestion(question) {
  try {
    const { problem, options } = question;
    if (!Array.isArray(options) || options.length !== 2) return false;
    const left = integer(options[0], 1), right = integer(options[1], 1);
    const proof = solveProblem(problem);
    if (left === right || !Object.keys(proof).every(k => proof[k] === question[k])) return false;
    const matches = options.filter(n => satisfies(problem, n, proof.answer));
    return matches.length === 1 && matches[0] === proof.answer;
  } catch {
    return false;
  }
}

function sample(type, rng) {
  const n = (lo, hi) => rng.int(lo, hi);
  const p = (a,b = 0,c = 0) => Object.freeze({type, a, b, c});
  switch (type) {
    case 'add': return p(n(4,12), n(2,9));
    case 'subtract': return p(n(14,21), n(3,10));
    case 'multiply': return p(n(2,7), n(3,9));
    case 'divide': {
      const divisor = n(2,8);
      return p(n(3,9) * divisor, divisor);
    }
    case 'priority': return p(n(2,8), n(2,5), n(2,5));
    case 'brackets': return p(n(2,7), n(2,6), n(2,4));
    case 'square': return p(n(3,9));
    case 'root': return p(n(4,9) ** 2);
    case 'timesRoot': return p(n(2,5), n(4,9) ** 2);
    case 'timesPower': return p(n(2,4), n(3,5), n(2,5));
    case 'shift': return p(n(3,9), n(13,20));
    case 'scale': {
      const a = n(2,7);
      return p(a, a * n(3,9));
    }
    case 'cube': return p(n(2,4));
    case 'linear':
    case 'linearMinus':
    case 'grouped': {
      const a = n(2,5), b = n(2,6), x = n(4,10);
      if (type === 'grouped') return p(a, b, a * (x + b));
      return p(a, b, a * x + (type === 'linear' ? b : -b));
    }
    case 'rootPlus': return p(n(3,9) ** 2, n(2,6));
    case 'log': return p(2, 2 ** n(3,6));
    case 'logPlus': return p(3, 3 ** n(2,4), n(2,7));
    case 'powerRoot': return p(n(2,4), n(3,5), n(2,7) ** 2);
    default: throw new TypeError('缺少出题器');
  }
}

function alternative(answer, rng) {
  const gaps = answer < 12 ? [1,2] : [1,2,3,4,5];
  const candidates = gaps.flatMap(g => [answer - g, answer + g]).filter(n => n >= 1 && n <= 99);
  return rng.pick(candidates);
}

export function generateQuestions(seed) {
  const rng = new SeededRNG('math/questions/' + seed);
  const lanes = new SeededRNG('math/lanes/' + seed);
  let prior = -1, run = 0;
  const sequence = [];
  LESSONS.forEach(({types}, i) => {
    for (const type of types) {
      const problem = sample(type, rng);
      const proof = solveProblem(problem);
      const other = alternative(proof.answer, rng);
      const lane = run >= 3 ? 1 - prior : lanes.int(0, 1);
      run = lane === prior ? run + 1 : 1;
      prior = lane;
      const options = Object.freeze(lane === 0 ? [proof.answer, other] : [other, proof.answer]);
      const question = Object.freeze({
        number: sequence.length + 1, tier: i + 1, problem, ...proof, options,
      });
      if (!verifyQuestion(question)) throw new Error('题面或候选答案未通过校验');
      sequence.push(question);
    }
  });
  return Object.freeze(sequence);
}

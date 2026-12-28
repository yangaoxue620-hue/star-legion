// 只读仿真。门上的数字、远距预告和错题回顾都取自同一个问题。
import { GAME_CONFIG } from './config.js?v=5.1.1';
import { rewardFor, mathClockRate } from './mathRun.js?v=5.1.1';

const el = id => document.getElementById(id);
const panel = el('math-hud');
const answers = [el('answer-left'), el('answer-right')];
const title = el('math-index'), streak = el('math-chain'), reward = el('math-prize');
const expression = el('math-expression'), track = el('math-remaining');
const topics = {
  priority:'先乘后加', brackets:'先算括号', square:'平方', root:'平方根',
  timesRoot:'平方根', timesPower:'平方', cube:'立方', log:'对数', logPlus:'对数',
  rootPlus:'综合', powerRoot:'综合',
};
const timer=el('math-seconds');
let lastCard = null;
// 只在换题、旋转或改变窗口时测量题面。字号按实际字形收缩，不能遮住左右答案。
function fitExpression() {
  expression.style.fontSize='';
  if (panel.hidden || !expression.clientWidth) return;
  const width=expression.clientWidth;
  if (expression.scrollWidth>width) {
    const size=parseFloat(getComputedStyle(expression).fontSize);
    expression.style.fontSize=(Math.floor(size*(width-2)/expression.scrollWidth*10)/10)+'px';
  }
}
window.addEventListener('resize',fitExpression);

export function updateMathHUD(sim, relaxed=false, previewLane=null) {
  const run = sim.math;
  const q = run?.activeAt(sim.time);
  const feedback = run && sim.time < run.feedbackUntil ? run.history.at(-1) : null;
  const card = q || feedback;
  if (!card) {
    if (!panel.hidden) panel.hidden = true;
    lastCard = null;
    return;
  }
  panel.hidden = false;
  // 仅题目和结算切换时替换文字，避免持续触发屏幕阅读器。
  if (lastCard !== card) {
    lastCard = card;
    if (run.grade!=='classic') panel.dataset.course=run.grade;
    else delete panel.dataset.course;
    timer.hidden=!q?.grade;
    if (q) {
      const prize = rewardFor(q.tier, run.streak);
      panel.dataset.phase = 'question';
      panel.classList.toggle('double-prize', prize.double);
      title.textContent = `${q.number}/${run.questions.length} · ${q.topic || (q.number === 1 ? '换道选答案' : q.equation ? '求 x' : topics[q.problem.type] || '四则')}`;
      streak.textContent = `连对 ${run.streak}`;
      reward.textContent = (prize.double ? '双倍' : '答对') + ` +${prize.army} 兵`;
      expression.textContent = q.text + (!q.grade && !q.equation && q.text.length <= 9 ? ' = ?' : '');
      expression.classList.toggle('long', expression.textContent.length > 10);
      answers.forEach((node, i) => { node.querySelector('b').textContent = q.options[i]; });
    } else {
      const {correct, number, chosen, double, delta, points} = feedback;
      const past = run.questions[number - 1];
      panel.dataset.phase = correct ? 'correct' : 'wrong';
      panel.classList.toggle('double-prize', double);
      title.textContent = correct ? (double ? '答对 · 双倍' : '答对了') : `答错 · 你选了 ${chosen}`;
      streak.textContent = correct ? `连对 ${run.streak}` : run.history.at(-2)?.correct ? '连对归零' : '不扣兵';
      reward.textContent = correct ? `+${delta} 兵  +${points} 分` : `正解 ${past.answer}`;
      expression.textContent = past.equation ? `${past.text}  →  ${past.solution}` : past.solution;
      expression.classList.toggle('long', expression.textContent.length > 15);
    }
    fitExpression();
  }
  if (q) {
    const lane = previewLane ?? sim.getActiveLane();
    if (panel.dataset.lane !== String(lane)) panel.dataset.lane = lane;
    const target = q.z - GAME_CONFIG.GATES.TRIGGER_Z_TOLERANCE;
    const left = Math.min(1, Math.max(0, (target - sim.distance) / (target - q.from)));
    if (q.grade) {
      const remaining=(target-sim.distance)/(GAME_CONFIG.ROAD.BASE_SPEED*mathClockRate(sim,relaxed));
      const seconds=`${Math.max(1,Math.ceil(remaining-0.001))} 秒`;
      if (timer.textContent!==seconds) timer.textContent=seconds;
    }
    track.style.transform = `scaleX(${left.toFixed(4)})`;
  }
}

export function renderMathResult(stats) {
  el('math-result').hidden = !stats;
  const review = el('math-review');
  review.open = false;
  const list = el('review-list');
  list.replaceChildren();
  if (!stats) return;
  el('math-stars').textContent = '★'.repeat(stats.stars) + '☆'.repeat(3 - stats.stars);
  el('math-stars').setAttribute('aria-label', `${stats.stars} 星`);
  el('math-total').textContent = `答对 ${stats.correct}/${stats.answered}`;
  el('math-best').textContent = `最高连对 ${stats.bestStreak}`;
  review.hidden = !stats.mistakes.length;
  el('review-title').textContent = `错题回顾（${stats.mistakes.length}）`;
  for (const {number, text, chosen, answer, hint} of stats.mistakes) {
    const row = document.createElement('li');
    row.value = number;
    const prompt = document.createElement('b');
    const explain = document.createElement('p');
    prompt.textContent = text;
    explain.textContent = `选了 ${chosen}，正解 ${answer}。${hint}`;
    row.append(prompt, explain);
    list.append(row);
  }
  list.scrollTop = 0;
}

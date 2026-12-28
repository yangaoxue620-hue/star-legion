// 难度校准与浏览器快进统一使用的换道策略。没有改写数值的测试捷径。
// 先躲近处障碍，在剩余 2 秒时选答案，巨像预警给玩家保留 0.5 秒反应时间。
export function playMath(s, missed = [], dodge = true) {
  if (s.boss?.active) {
    const t = s.boss.telegraph;
    return dodge && t && t.duration - t.timer > .5 ? 1 - t.lane : s.getActiveLane();
  }
  const obstacle = s.obstacles.find(o => !o.hit && o.z - s.distance > 1 && o.z - s.distance < 29);
  if (obstacle) return 1 - obstacle.lane;
  const q = s.math.next;
  if (q && q.z - s.distance < 36) {
    const lane = q.options.indexOf(q.answer);
    return missed.includes(q.number) ? 1 - lane : lane;
  }
  return s.getActiveLane();
}

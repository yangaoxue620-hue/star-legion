// 恢复倒数只看前台动画帧，和关卡时钟、种子、碰撞及读题节奏完全独立。
// 每次最多跨过一个数字，卡顿不会令 3 直接跳到 1。取消时无待执行的定时回调。
export class ResumeClock {
  constructor() { this.cancel(); }
  get active() { return this.digit > 0; }
  begin(now) {
    if (this.active || !Number.isFinite(now)) return false;
    this.digit = 3;
    this.since = now;
    return true;
  }
  choose(lane) {
    if (this.active && (lane === 0 || lane === 1)) this.lane = lane;
  }
  tick(now) {
    if (!this.active || !Number.isFinite(now) || now - this.since < 1000) return false;
    this.since = now;
    this.digit--;
    return true;
  }
  cancel() {
    this.digit = 0;
    this.lane = null;
    this.since = 0;
  }
}

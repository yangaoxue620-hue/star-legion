/**
 * 轻量程序化游戏提示音引擎 (Procedural Web Audio SFX)
 * 无外部音频文件依赖，支持静音开关与自动防爆音节流。
 */

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastPlayed = new Map();
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _canPlay(key, minIntervalMs) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    const now = performance.now();
    const prev = this.lastPlayed.get(key) || 0;
    if (now - prev < minIntervalMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  _tone(freqStart, freqEnd, duration, type = 'sine', volume = 0.08, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  handleEvent(eventName, payload = {}) {
    switch (eventName) {
      case 'shoot_hero':
        if (this._canPlay('shoot', 120)) {
          this._tone(680, 420, 0.055, 'triangle', 0.032);
        }
        break;
      case 'enemy_kill':
        if (this._canPlay('kill', 65)) {
          this._tone(340, 560, 0.075, 'sine', 0.05);
        }
        break;
      case 'shield_break':
        if (this._canPlay('sbreak', 120)) {
          this._tone(740, 1180, 0.11, 'triangle', 0.07);
        }
        break;
      case 'gate_upgrade':
        if (this._canPlay('gup', 85)) {
          if (payload.flippedPositive) {
            this._tone(523, 784, 0.12, 'triangle', 0.09, 0);
            this._tone(784, 1046, 0.14, 'triangle', 0.09, 0.07);
          } else {
            this._tone(460, 620, 0.06, 'sine', 0.05);
          }
        }
        break;
      case 'gate_positive':
        if (this._canPlay('gpos', 120)) {
          this._tone(523, 659, 0.09, 'triangle', 0.09, 0);
          this._tone(659, 784, 0.09, 'triangle', 0.09, 0.055);
          this._tone(784, 1046, 0.14, 'sine', 0.1, 0.11);
        }
        break;
      case 'gate_negative':
        if (this._canPlay('gneg', 140)) {
          this._tone(240, 130, 0.18, 'sawtooth', 0.07);
        }
        break;
      case 'crate_break':
        if (this._canPlay('crate', 100)) {
          this._tone(587, 880, 0.11, 'triangle', 0.08, 0);
          this._tone(880, 1174, 0.12, 'sine', 0.08, 0.06);
        }
        break;
      case 'shield_block':
        if (this._canPlay('sblock', 120)) {
          this._tone(480, 760, 0.12, 'sine', 0.08);
        }
        break;
      case 'soldier_loss':
        if (this._canPlay('sloss', 130)) {
          this._tone(210, 140, 0.09, 'triangle', 0.06);
        }
        break;
      case 'hero_hit':
        if (this._canPlay('hhit', 180)) {
          this._tone(180, 85, 0.22, 'sawtooth', 0.09);
        }
        break;
      case 'boss_telegraph':
        if (this._canPlay('bwarn', 300)) {
          this._tone(440, 660, 0.14, 'sawtooth', 0.06, 0);
          this._tone(440, 660, 0.14, 'sawtooth', 0.06, 0.18);
        }
        break;
      case 'boss_blast':
        if (this._canPlay('bblast', 200)) {
          this._tone(220, 70, 0.26, 'sawtooth', 0.1);
        }
        break;
      case 'boss_phase2':
        if (this._canPlay('bp2', 400)) {
          this._tone(330, 220, 0.18, 'sawtooth', 0.09, 0);
          this._tone(440, 880, 0.28, 'triangle', 0.09, 0.18);
        }
        break;
      case 'victory':
        if (this._canPlay('win', 500)) {
          this._tone(523, 523, 0.13, 'triangle', 0.1, 0);
          this._tone(659, 659, 0.13, 'triangle', 0.1, 0.11);
          this._tone(784, 784, 0.14, 'triangle', 0.1, 0.22);
          this._tone(1046, 1046, 0.36, 'sine', 0.12, 0.34);
        }
        break;
      case 'defeat':
        if (this._canPlay('lose', 500)) {
          this._tone(392, 349, 0.18, 'triangle', 0.09, 0);
          this._tone(349, 293, 0.2, 'triangle', 0.09, 0.18);
          this._tone(293, 196, 0.38, 'sawtooth', 0.08, 0.38);
        }
        break;
    }
  }
}

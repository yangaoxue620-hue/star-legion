/**
 * 独立游戏核心仿真引擎 (Decoupled Deterministic Game Simulation)
 *
 * 与 DOM / Canvas 完全解耦，支持：
 * - 浏览器 60FPS 实时游玩
 * - Node.js 自动化测试与大规模多局公平性/平衡性模拟
 */

import { MathRun, generateMathTrack } from './mathRun.js?v=5.1.1';
import { GAME_CONFIG } from './config.js?v=5.1.1';
import { SeededRNG, normalizeSeed } from './rng.js?v=5.1.1';
import {
  formatGateLabel,
  getGateSentiment,
  applyDamageToShootableGate,
  settleGateOnce,
} from './mathGate.js?v=5.1.1';
import { resetEntityIdCounter, createEnemy, createCrate } from './entities.js?v=5.1.1';
import { generateTrackSegment, getPhaseForDistance } from './levelGenerator.js?v=5.1.1';

export class GameSimulation {
  constructor(options = {}) {
    this.onEvent = options.onEvent || (() => {});
    this.mode = options.mode || 'normal'; // 'normal' | 'endless' | 'math'
    this.seed = normalizeSeed(options.seed || 'STAR-2026');
    this.reset(this.seed, this.mode, options.grade);
  }

  reset(seedInput = this.seed, mode = this.mode, grade = this.math?.grade ?? 'classic') {
    resetEntityIdCounter();
    this.seed = normalizeSeed(seedInput);
    this.mode = mode === 'math' || mode === 'endless' ? mode : 'normal';
    this.math = null;
    this.rng = new SeededRNG(this.seed);

    this.state = 'ready'; // 'ready' | 'playing' | 'paused' | 'victory' | 'defeat'
    this.time = 0;
    this.distance = 0;
    this.speed = GAME_CONFIG.ROAD.BASE_SPEED;
    this.totalLength = GAME_CONFIG.ROAD.NORMAL_LENGTH;

    // 玩家与兵团状态（army 为严格精确的整数兵力）
    this.player = {
      x: GAME_CONFIG.ROAD.LEFT_LANE_X,
      targetX: GAME_CONFIG.ROAD.LEFT_LANE_X,
      lane: 0,
      hp: GAME_CONFIG.PLAYER.HERO_MAX_HP,
      maxHp: GAME_CONFIG.PLAYER.HERO_MAX_HP,
      army: GAME_CONFIG.PLAYER.INITIAL_ARMY,
      invulnTimer: 0,
      shieldCharges: 0,
      fireCooldownHero: 0,
      fireCooldownSquad: 0,
      soldierLossCooldown: 0,
      hitFlash: 0,
      muzzleFlash: 0,
      squadBounce: 0,
    };

    // 临时强化状态
    this.buffs = {
      RAPID_FIRE: 0,
      POWER_SHOT: 0,
      NOVA_WAVE: 0,
      SHIELD: 0,
    };

    // 实体集合
    this.gates = [];
    this.enemies = [];
    this.crates = [];
    this.obstacles = [];
    this.projectiles = [];
    this.particles = [];
    this.floatingTexts = [];
    this.boss = null;
    this.bossesDefeated = 0;

    // 视觉反馈状态
    this.screenShake = 0;
    this.hitStopTimer = 0;
    this.phaseBanner = { text: '', subtext: '', timer: 0 };
    this.currentPhaseId = 1;

    // 无尽模式生成游标
    this.generatedUntilZ = 0;
    this.nextPairId = 1;
    this.endlessChunkIndex = 0;

    // 战绩统计
    this.stats = {
      peakArmy: this.player.army,
      enemiesDefeated: 0,
      cratesBroken: 0,
      cratesMissed: 0,
      gatesPassed: 0,
      bestGateGain: 0,
      bestGateLabel: '—',
      score: 0,
      bossesDefeated: 0,
    };

    // 生成初始赛道
    this._generateInitialTrack(grade);
  }

  _generateInitialTrack(grade) {
    if (this.mode !== 'endless') {
      const seg = this.mode === 'math' ? generateMathTrack(this.seed, this.totalLength, grade) : generateTrackSegment({
        rng: this.rng,
        startZ: 0,
        endZ: this.totalLength,
        totalLength: this.totalLength,
        difficultyOffset: 0,
        startPairId: 1,
        includeBossAtEnd: true,
        bossTier: 1,
      });
      if (this.mode === 'math') this.math = new MathRun(seg.questions);
      this.gates.push(...seg.gates);
      this.enemies.push(...seg.enemies);
      this.crates.push(...seg.crates);
      this.obstacles.push(...seg.obstacles);
      this.boss = seg.boss;
      this.nextPairId = seg.nextPairId;
      this.generatedUntilZ = this.totalLength;
    } else {
      this._appendEndlessChunk();
    }
  }

  _appendEndlessChunk() {
    const chunkLen = GAME_CONFIG.ROAD.ENDLESS_BOSS_INTERVAL;
    const startZ = this.generatedUntilZ;
    const endZ = startZ + chunkLen;
    const tier = this.endlessChunkIndex + 1;
    const seg = generateTrackSegment({
      rng: this.rng,
      startZ: startZ === 0 ? 0 : startZ + 75,
      endZ,
      totalLength: endZ,
      difficultyOffset: this.endlessChunkIndex * 0.75,
      startPairId: this.nextPairId,
      includeBossAtEnd: true,
      bossTier: tier,
    });
    this.gates.push(...seg.gates);
    this.enemies.push(...seg.enemies);
    this.crates.push(...seg.crates);
    this.obstacles.push(...seg.obstacles);
    this.boss = seg.boss;
    this.nextPairId = seg.nextPairId;
    this.generatedUntilZ = endZ;
    this.endlessChunkIndex++;
  }

  start() {
    if (this.state === 'ready' || this.state === 'paused') {
      this.state = 'playing';
      if (this.time === 0 && !this.math) {
        this._showBanner('阶段 1 · 星途启程', '左右切换车道，选择最优数学光幕！');
      }
      this.onEvent('state_change', { state: this.state });
    }
  }

  pause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.onEvent('state_change', { state: this.state });
    }
  }

  togglePause() {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused') this.start();
  }

  setTargetLane(lane) {
    const clamped = lane <= 0 ? 0 : 1;
    this.player.targetX = clamped === 0 ? GAME_CONFIG.ROAD.LEFT_LANE_X : GAME_CONFIG.ROAD.RIGHT_LANE_X;
  }

  setTargetX(x) {
    // 连续的横向意图只能选中一条车道。正中或无效读数保留上次选择。
    const { LEFT_LANE_X, RIGHT_LANE_X } = GAME_CONFIG.ROAD;
    const mid = (LEFT_LANE_X + RIGHT_LANE_X) / 2;
    const previous = this.player.targetX;
    const lane = Number.isFinite(x) && Math.abs(x - mid) > 1e-9 ? Number(x > mid)
      : previous === RIGHT_LANE_X ? 1 : previous === LEFT_LANE_X ? 0 : this.player.lane;
    this.setTargetLane(lane);
  }

  nudgeTargetX(dx) {
    this.setTargetX(this.player.targetX + dx);
  }

  getActiveLane() {
    // 只看队长实际所在的一侧。恰在中线上时以本次已选的车道打破平局。
    const { x, targetX, lane } = this.player;
    if (x !== 0) return x < 0 ? 0 : 1;
    return targetX === 0 ? lane : Number(targetX > 0);
  }

  /**
   * 单步推进仿真（固定 dt，单位秒）
   */
  step(dt = GAME_CONFIG.FIXED_DT) {
    if (this.state !== 'playing') return;

    // 兼容旧状态留下的任意目标值，包含正好停在中线的情况。
    const target = this.player.targetX;
    if (target !== GAME_CONFIG.ROAD.LEFT_LANE_X && target !== GAME_CONFIG.ROAD.RIGHT_LANE_X) {
      this.setTargetX(target);
    }

    // 轻微顿帧（不阻塞核心状态更新太久）
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this._updateParticlesAndTexts(dt * 0.4);
      return;
    }

    this.time += dt;

    // 衰减计时器
    if (this.player.invulnTimer > 0) this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
    if (this.player.soldierLossCooldown > 0) this.player.soldierLossCooldown = Math.max(0, this.player.soldierLossCooldown - dt);
    if (this.player.hitFlash > 0) this.player.hitFlash = Math.max(0, this.player.hitFlash - dt * 4);
    if (this.player.muzzleFlash > 0) this.player.muzzleFlash = Math.max(0, this.player.muzzleFlash - dt * 10);
    if (this.player.squadBounce > 0) this.player.squadBounce = Math.max(0, this.player.squadBounce - dt * 3.2);
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 2.8);
    if (this.phaseBanner.timer > 0) this.phaseBanner.timer = Math.max(0, this.phaseBanner.timer - dt);

    for (const key of Object.keys(this.buffs)) {
      if (this.buffs[key] > 0) {
        this.buffs[key] = Math.max(0, this.buffs[key] - dt);
        if (key === 'SHIELD' && this.buffs[key] === 0) {
          this.player.shieldCharges = 0;
        }
      }
    }

    // 1. 横向平滑移动（带微小弹性，绝不瞬移穿模）
    const moveLerp = 1 - Math.exp(-GAME_CONFIG.PLAYER.MOVE_STIFFNESS * dt);
    this.player.x += (this.player.targetX - this.player.x) * moveLerp;
    this.player.lane = this.getActiveLane();

    // 2. 前进速度与Boss遭遇判断
    const bossActive = this.boss && this.boss.alive && this.boss.active;
    if (this.boss && this.boss.alive) {
      const distToBoss = this.boss.z - this.distance;
      if (!this.boss.active && distToBoss <= GAME_CONFIG.BOSS.STANDOFF_Z) {
        this.boss.active = true;
        this._showBanner(`BOSS 降临 · ${this.boss.name}`, '躲避红色预警车道，全力集火核心！');
        this.onEvent('boss_start', { boss: this.boss });
      }
    }

    if (bossActive) {
      // Boss战期间赛道继续轻微滚动营造压迫感，Boss保持在玩家前方固定距离
      this.speed = GAME_CONFIG.ROAD.BOSS_APPROACH_SPEED;
      this.distance += this.speed * dt;
      this.boss.z = this.distance + GAME_CONFIG.BOSS.STANDOFF_Z;
    } else {
      const speedBoost = this.mode === 'endless' ? Math.min(6, this.endlessChunkIndex * 1.1) : 0;
      this.speed = GAME_CONFIG.ROAD.BASE_SPEED + speedBoost;
      this.distance += this.speed * dt;
    }

    // 阶段横幅提醒（普通模式）
    if (this.mode === 'normal' && !bossActive) {
      const p = getPhaseForDistance(this.distance, this.totalLength);
      if (p.id !== this.currentPhaseId) {
        this.currentPhaseId = p.id;
        this._showBanner(`阶段 ${p.id} · ${p.name}`, this._getPhaseTip(p.id));
      }
    }

    // 3. 自动开火系统（英雄 + 全体小兵）
    this._updateAutoFire(dt);

    // 4. 投射物移动与命中检测（怪物 / 补给箱 / 可射击光幕 / Boss）
    this._updateProjectiles(dt);

    // 5. 数学光幕通过检测（严格单次触发 + 同 pairId 互斥）
    this._updateGates(dt);

    // 6. 怪物AI（推进、召唤、碰撞）
    this._updateEnemies(dt);

    // 7. 补给箱与障碍物碰撞检测（错过补给箱不补发）
    this._updateCratesAndObstacles(dt);

    // 8. Boss AI 与阶段变化 / 预警范围攻击
    if (this.boss && this.boss.alive && this.boss.active) {
      this._updateBoss(dt);
    }

    // 9. 清理身后过期实体 & 粒子动画
    this._cleanupBehindEntities();
    this._updateParticlesAndTexts(dt);

    // 10. 更新统计
    if (this.player.army > this.stats.peakArmy) {
      this.stats.peakArmy = this.player.army;
    }
    this.stats.score = Math.max(
      this.stats.score,
      Math.floor(this.distance * 0.5) +
        this.stats.enemiesDefeated * 15 +
        this.stats.cratesBroken * 25 +
        this.stats.bossesDefeated * 1000 + (this.math?.points ?? 0)
    );
  }

  _getPhaseTip(phaseId) {
    switch (phaseId) {
      case 2: return '注意射击红色可充能光幕，把它反转为正收益！';
      case 3: return '乘法光幕收益爆发，小心盾卫守卫的高收益车道！';
      case 4: return '精英波次逼近，为终点 Boss 积蓄最强兵团！';
      default: return '左右移动，打造星际军团！';
    }
  }

  _showBanner(text, subtext = '') {
    this.phaseBanner = { text, subtext, timer: 3.1 };
  }

  _updateAutoFire(dt) {
    const rapidMult = this.buffs.RAPID_FIRE > 0 ? GAME_CONFIG.BUFFS.RAPID_FIRE.fireRateMult : 1.0;
    const dmgMult = this.buffs.POWER_SHOT > 0 ? GAME_CONFIG.BUFFS.POWER_SHOT.damageMult : 1.0;
    const hasNova = this.buffs.NOVA_WAVE > 0;

    // 英雄持续自动发射主炮弹
    this.player.fireCooldownHero -= dt;
    if (this.player.fireCooldownHero <= 0) {
      this.player.fireCooldownHero = 1 / (GAME_CONFIG.PLAYER.HERO_FIRE_RATE * rapidMult);
      this.player.muzzleFlash = 1.0;
      this._spawnProjectile({
        x: this.player.x,
        z: this.distance + 1.4,
        damage: GAME_CONFIG.PLAYER.HERO_DAMAGE * dmgMult,
        isHero: true,
        nova: hasNova,
        vx: 0,
      });
      this.onEvent('shoot_hero');
    }

    // 小兵火力：真实兵力驱动精确总DPS，但通过合批弹丸控制同屏投射物数量，确保大军团不卡顿且伤害不衰减！
    const army = this.player.army;
    if (army > 0) {
      this.player.fireCooldownSquad -= dt;
      // 目标发射频次随兵力提升，封顶每秒26次齐射，超出兵力合并到单发威力中（100%保留真实兵力DPS）
      const totalDps = army * GAME_CONFIG.PLAYER.SOLDIER_FIRE_RATE * GAME_CONFIG.PLAYER.SOLDIER_DAMAGE * rapidMult * dmgMult;
      const volleysPerSec = Math.min(24, 3.5 + Math.sqrt(army) * 1.8) * (rapidMult > 1 ? 1.2 : 1.0);
      if (this.player.fireCooldownSquad <= 0) {
        this.player.fireCooldownSquad = 1 / volleysPerSec;
        const shotsInVolley = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(army) * 0.45)));
        const dmgPerShot = totalDps / (volleysPerSec * shotsInVolley);

        const spreadWidth = Math.min(0.36, 0.08 + Math.sqrt(army) * 0.025);
        for (let i = 0; i < shotsInVolley; i++) {
          const t = shotsInVolley === 1 ? 0 : (i / (shotsInVolley - 1)) * 2 - 1;
          const sx = Math.max(-0.92, Math.min(0.92, this.player.x + t * spreadWidth));
          this._spawnProjectile({
            x: sx,
            z: this.distance + 0.6 - Math.abs(t) * 0.8,
            damage: dmgPerShot,
            isHero: false,
            nova: hasNova,
            vx: -t * 0.12, // 轻微向车道中心汇聚
            tier: army >= 80 ? 3 : army >= 25 ? 2 : 1,
          });
        }
      }
    }
  }

  _spawnProjectile(p) {
    if (this.projectiles.length >= GAME_CONFIG.PLAYER.MAX_ACTIVE_PROJECTILES) {
      // 若达到同屏弹丸上限，将伤害合批到最近一发同类型弹丸上，保证真实兵力DPS绝不丢失
      const existing = this.projectiles[this.projectiles.length - 1];
      if (existing) {
        existing.damage += p.damage;
        existing.boosted = true;
      }
      return;
    }
    this.projectiles.push({
      x: p.x,
      z: p.z,
      startZ: p.z,
      vx: p.vx || 0,
      speed: GAME_CONFIG.PLAYER.PROJECTILE_SPEED,
      damage: p.damage,
      isHero: p.isHero,
      nova: p.nova,
      tier: p.tier || 1,
      alive: true,
    });
  }

  _updateProjectiles(dt) {
    const maxRange = GAME_CONFIG.PLAYER.PROJECTILE_RANGE;
    const activeLane = this.player.lane;

    for (const proj of this.projectiles) {
      if (!proj.alive) continue;
      proj.z += proj.speed * dt;
      proj.x += proj.vx * dt;

      if (proj.z - proj.startZ > maxRange) {
        proj.alive = false;
        continue;
      }

      const projLane = proj.x < 0 ? 0 : 1;

      // 1. 检测命中可射击充能数学门（仅在玩家前方一定距离内可射击，提前反馈爽感）
      let hitSomething = false;
      for (const gate of this.gates) {
        if (!gate.shootable || gate.triggered || gate.pairLocked) continue;
        if (gate.lane !== projLane) continue;
        if (Math.abs(proj.z - gate.z) <= 1.7 && gate.z > this.distance + 1.5 && gate.z - this.distance < 68) {
          const res = applyDamageToShootableGate(gate, proj.damage);
          proj.alive = false;
          hitSomething = true;
          this._spawnParticles(proj.x, gate.z, res.flippedPositive ? '#34d399' : '#fbbf24', res.upgraded ? 6 : 2);
          if (res.upgraded) {
            this.onEvent('gate_upgrade', { gate, flippedPositive: res.flippedPositive });
            if (res.flippedPositive) {
              this._addFloatingText(gate.x, gate.z + 2, '反转成功!', '#34d399', 1.25);
            }
          }
          break;
        }
      }
      if (hitSomething) continue;

      // 2. 检测命中补给箱
      for (const crate of this.crates) {
        if (crate.broken || crate.missed) continue;
        if (Math.abs(proj.z - crate.z) <= 1.8 && Math.abs(proj.x - crate.x) <= crate.radius + 0.16) {
          crate.hp -= proj.damage;
          crate.hitFlash = 1.0;
          proj.alive = false;
          hitSomething = true;
          this._spawnParticles(crate.x, crate.z, crate.color, 3);
          if (crate.hp <= 0) {
            this._breakCrate(crate);
          }
          break;
        }
      }
      if (hitSomething) continue;

      // 3. 检测命中怪物
      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        if (Math.abs(proj.z - enemy.z) <= 1.8 && Math.abs(proj.x - enemy.x) <= enemy.radius + 0.14) {
          this._damageEnemy(enemy, proj.damage);
          if (proj.nova) {
            this._applyNovaSplash(enemy.x, enemy.z, proj.damage * GAME_CONFIG.BUFFS.NOVA_WAVE.splashRatio, enemy.id);
          }
          proj.alive = false;
          hitSomething = true;
          break;
        }
      }
      if (hitSomething) continue;

      // 4. 检测命中 Boss（Boss位于赛道中央，两条车道均可攻击到，除非正在移动偏移）
      if (this.boss && this.boss.alive && this.boss.active) {
        if (Math.abs(proj.z - this.boss.z) <= 3.0 && Math.abs(proj.x - this.boss.x) <= this.boss.radius + 0.55) {
          this._damageBoss(proj.damage);
          proj.alive = false;
          this._spawnParticles(proj.x, this.boss.z - 1.5, proj.isHero ? '#38bdf8' : '#f472b6', 2);
          continue;
        }
      }
    }

    // 清理死亡弹丸
    if (this.projectiles.length > 0) {
      this.projectiles = this.projectiles.filter((p) => p.alive);
    }
    void activeLane;
  }

  _damageEnemy(enemy, damage) {
    enemy.hitFlash = 1.0;
    let remaining = damage;
    if (enemy.shieldHp > 0) {
      const absorbed = Math.min(enemy.shieldHp, remaining);
      enemy.shieldHp -= absorbed;
      remaining -= absorbed;
      if (enemy.shieldHp <= 0) {
        this._spawnParticles(enemy.x, enemy.z, '#818cf8', 10);
        this._addFloatingText(enemy.x, enemy.z + 2, '破盾!', '#a5b4fc', 1.1);
        this.onEvent('shield_break');
      }
    }
    if (remaining > 0) {
      enemy.hp -= remaining;
    }

    if (enemy.hp <= 0 && enemy.alive) {
      enemy.alive = false;
      this.stats.enemiesDefeated++;
      this.stats.score += enemy.score;
      this._spawnParticles(enemy.x, enemy.z, enemy.color, enemy.type === 'elite' ? 22 : 9);
      this.onEvent('enemy_kill', { enemy });

      if (enemy.rewardArmy > 0) {
        this.player.army += enemy.rewardArmy;
        this.player.squadBounce = 1.0;
        this._addFloatingText(enemy.x, enemy.z + 2, `精英击破 +${enemy.rewardArmy}兵`, '#fbbf24', 1.3);
      }
    }
  }

  _applyNovaSplash(cx, cz, splashDamage, excludeId) {
    const r = GAME_CONFIG.BUFFS.NOVA_WAVE.splashRadius;
    this._spawnParticles(cx, cz, '#c084fc', 5);
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.id === excludeId) continue;
      if (Math.abs(enemy.z - cz) <= 5.5 && Math.abs(enemy.x - cx) <= r) {
        this._damageEnemy(enemy, splashDamage);
      }
    }
  }

  _breakCrate(crate) {
    if (crate.broken) return;
    crate.broken = true;
    this.stats.cratesBroken++;
    this._spawnParticles(crate.x, crate.z, crate.color, 16);
    this.onEvent('crate_break', { crate });

    switch (crate.type) {
      case 'recruit': {
        this.player.army += crate.rewardValue;
        this.player.squadBounce = 1.0;
        this._addFloatingText(crate.x, crate.z + 2, `招募 +${crate.rewardValue}`, '#4ade80', 1.25);
        break;
      }
      case 'buff_rapid': {
        this.buffs.RAPID_FIRE = GAME_CONFIG.BUFFS.RAPID_FIRE.duration;
        this._addFloatingText(crate.x, crate.z + 2, '极速连射!', '#fbbf24', 1.25);
        break;
      }
      case 'buff_nova': {
        this.buffs.NOVA_WAVE = GAME_CONFIG.BUFFS.NOVA_WAVE.duration;
        this._addFloatingText(crate.x, crate.z + 2, '星爆溅射!', '#c084fc', 1.25);
        break;
      }
      case 'buff_shield': {
        this.buffs.SHIELD = GAME_CONFIG.BUFFS.SHIELD.duration;
        this.player.shieldCharges = Math.min(5, this.player.shieldCharges + GAME_CONFIG.BUFFS.SHIELD.charges);
        this._addFloatingText(crate.x, crate.z + 2, `护盾 +${GAME_CONFIG.BUFFS.SHIELD.charges}`, '#38bdf8', 1.25);
        break;
      }
      case 'heal': {
        const healAmt = 25;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
        this._addFloatingText(crate.x, crate.z + 2, `生命 +${healAmt}`, '#f472b6', 1.25);
        break;
      }
    }
  }

  _updateGates(dt) {
    const tol = GAME_CONFIG.GATES.TRIGGER_Z_TOLERANCE;
    const playerLane = this.getActiveLane();

    for (const gate of this.gates) {
      if (gate.hitFlash > 0) gate.hitFlash = Math.max(0, gate.hitFlash - dt * 5);
      if (gate.popAnim > 0) gate.popAnim = Math.max(0, gate.popAnim - dt * 4);
      if (gate.shatterAnim > 0) gate.shatterAnim = Math.max(0, gate.shatterAnim - dt * 3);

      if (gate.triggered || gate.pairLocked) continue;

      // 当玩家穿过该门的 z 平面，仅触发与玩家当前中心车道匹配的门，同时锁定同 pairId 另一扇门
      if (this.distance >= gate.z - tol && this.distance <= gate.z + tol + 1.5) {
        if (gate.lane === playerLane) {
          // 旧结算器负责两扇门互斥。答题门不把门牌数字直接加进队伍。
          let result = settleGateOnce(gate, this.gates, this.player.army);
          if (result && this.math) result = this.math.settle(gate, this.player.army, this.time);
          if (result) {
            gate.shatterAnim = 1.0;
            this.player.army = result.nextArmy;
            this.stats.gatesPassed++;

            if (this.math) {
              this.currentPhaseId = this.math.next?.tier ?? 4;
              const { correct, double, delta } = result;
              if (delta > this.stats.bestGateGain) {
                this.stats.bestGateGain = delta;
                this.stats.bestGateLabel = `第 ${gate.pairId} 题 (+${delta})`;
              }
              if (correct) {
                this.player.squadBounce = 1;
                this._addFloatingText(this.player.x, this.distance + 4,
                  (double ? '双倍 ' : '') + `+${delta} 兵`, double ? '#ffe65d' : '#64ffca', 1.25);
              }
              this._spawnParticles(this.player.x, gate.z, correct ? (double ? '#ffce28' : '#34d399') : '#fb7185', correct ? 18 : 8);
              this.onEvent(correct ? 'gate_positive' : 'gate_negative', { gate, result });
              continue;
            }

            const label = formatGateLabel(gate);
            if (result.delta > this.stats.bestGateGain) {
              this.stats.bestGateGain = result.delta;
              this.stats.bestGateLabel = `${label} (+${result.delta})`;
            }

            if (result.buffType) {
              this._activateBuff(result.buffType);
            }

            const sentiment = getGateSentiment(gate);
            const isGood = result.delta >= 0 || result.buffType;
            if (isGood) {
              this.player.squadBounce = 1.0;
              if (result.delta >= 12 || sentiment === 'multiply') {
                this.hitStopTimer = 0.032; // 短促爽快顿帧
                this.screenShake = Math.max(this.screenShake, 0.28);
              }
              const deltaText = result.buffType
                ? `${label}${result.delta > 0 ? ` +${result.delta}` : ''}`
                : `${label} (+${result.delta})`;
              this._addFloatingText(this.player.x, this.distance + 4, deltaText, sentiment === 'special' ? '#d8b4fe' : '#34d399', 1.35);
              this._spawnParticles(this.player.x, gate.z, sentiment === 'multiply' ? '#38bdf8' : '#34d399', 18);
              this.onEvent('gate_positive', { gate, result });
            } else {
              this.screenShake = Math.max(this.screenShake, 0.42);
              this._addFloatingText(this.player.x, this.distance + 4, `${label} (${result.delta})`, '#f87171', 1.3);
              this._spawnParticles(this.player.x, gate.z, '#ef4444', 16);
              this.onEvent('gate_negative', { gate, result });
            }
          }
        }
      }
    }
  }

  _activateBuff(buffType) {
    const spec = GAME_CONFIG.BUFFS[buffType];
    if (!spec) return;
    this.buffs[buffType] = spec.duration;
    if (buffType === 'SHIELD') {
      this.player.shieldCharges = Math.min(5, this.player.shieldCharges + spec.charges);
    }
  }

  _updateEnemies(dt) {
    const heroR = GAME_CONFIG.PLAYER.HERO_RADIUS;
    const newlySpawned = [];

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 5);
      enemy.wobblePhase += dt * 7;

      const relZ = enemy.z - this.distance;
      // 进入视野后怪物朝玩家方向推进
      if (relZ < GAME_CONFIG.ROAD.VISIBLE_DEPTH) {
        enemy.z -= enemy.speed * dt;

        // 唤灵师机制：周期在同车道前方召唤星尘小怪
        if (enemy.type === 'summoner' && relZ > 10 && relZ < 76) {
          enemy.summonTimer -= dt;
          if (enemy.summonTimer <= 0) {
            enemy.summonTimer = enemy.summonInterval;
            for (let i = 0; i < enemy.summonCount; i++) {
              newlySpawned.push(
                createEnemy({
                  type: 'grunt',
                  z: enemy.z - 2.5 - i * 2.0,
                  lane: enemy.lane,
                  xOffset: i === 0 ? -0.14 : 0.14,
                  hpScale: 0.7,
                  isSummoned: true,
                })
              );
            }
            this._spawnParticles(enemy.x, enemy.z, '#c084fc', 8);
          }
        }
      }

      // 碰撞检测（与队伍或英雄相撞）
      const zDist = Math.abs(enemy.z - this.distance);
      const xDist = Math.abs(enemy.x - this.player.x);
      const effectiveRadius = enemy.radius + heroR + (this.player.army > 0 ? Math.min(0.22, Math.sqrt(this.player.army) * 0.024) : 0);

      if (zDist <= 2.2 && xDist <= effectiveRadius) {
        enemy.alive = false;
        this._spawnParticles(enemy.x, enemy.z, enemy.color, 10);
        this._applyPlayerImpact(enemy.soldierDamage, enemy.heroDamage, enemy.name);
      }
    }

    if (newlySpawned.length > 0) {
      this.enemies.push(...newlySpawned);
    }
  }

  _updateCratesAndObstacles(dt) {
    const heroR = GAME_CONFIG.PLAYER.HERO_RADIUS;

    for (const crate of this.crates) {
      if (crate.hitFlash > 0) crate.hitFlash = Math.max(0, crate.hitFlash - dt * 5);
      crate.bobPhase += dt * 4;
      if (crate.broken || crate.missed) continue;

      // 玩家经过补给箱仍未击破 -> 标记错过，绝不补发奖励！
      if (crate.z < this.distance - 1.5) {
        crate.missed = true;
        this.stats.cratesMissed++;
        continue;
      }

      // 如果玩家直接撞上尚未击破的箱子，轻微阻挡/跳过但不给奖励
      if (Math.abs(crate.z - this.distance) <= 1.6 && Math.abs(crate.x - this.player.x) <= crate.radius + heroR) {
        crate.missed = true;
        this.stats.cratesMissed++;
        this._addFloatingText(crate.x, crate.z + 2, '未击破!', '#94a3b8', 0.95);
      }
    }

    for (const obs of this.obstacles) {
      if (obs.hit) continue;
      if (Math.abs(obs.z - this.distance) <= 1.65 && Math.abs(obs.x - this.player.x) <= obs.radius + heroR) {
        obs.hit = true;
        this._spawnParticles(obs.x, obs.z, obs.color, 14);
        this._applyPlayerImpact(obs.soldierLoss, obs.heroDamage, obs.name);
      }
    }
  }

  /**
   * 玩家受到怪物、障碍或Boss范围打击的统一结算
   * 规则：有护盾先抵消；其次由小兵分摊损失；若小兵为0或剩余伤害溢出则扣除英雄生命；英雄生命归0则失败。
   */
  _applyPlayerImpact(soldierLoss, heroDamage, sourceLabel = '') {
    // 护盾优先格挡
    if (this.player.shieldCharges > 0) {
      this.player.shieldCharges--;
      if (this.player.shieldCharges <= 0) this.buffs.SHIELD = 0;
      this._spawnParticles(this.player.x, this.distance + 1, '#38bdf8', 12);
      this._addFloatingText(this.player.x, this.distance + 3.5, '护盾格挡!', '#38bdf8', 1.15);
      this.onEvent('shield_block');
      return;
    }

    if (this.player.army > 0) {
      const actualLoss = Math.min(this.player.army, Math.max(1, Math.round(soldierLoss)));
      this.player.army = Math.max(0, this.player.army - actualLoss);
      this.screenShake = Math.max(this.screenShake, 0.25);
      this._addFloatingText(this.player.x, this.distance + 3.5, `-${actualLoss}兵`, '#fb7185', 1.1);
      this.onEvent('soldier_loss', { loss: actualLoss });
      // 如果冲击瞬间清空小兵且是Boss/高危伤害，额外对英雄造成少量溅射伤害
      if (this.player.army === 0 && soldierLoss > actualLoss && this.player.invulnTimer <= 0) {
        this._damageHero(Math.round(heroDamage * 0.5), sourceLabel);
      }
    } else if (this.player.invulnTimer <= 0) {
      this._damageHero(heroDamage, sourceLabel);
    }
  }

  _damageHero(amount, sourceLabel = '') {
    const dmg = Math.max(1, Math.round(amount));
    this.player.hp = Math.max(0, this.player.hp - dmg);
    this.player.invulnTimer = GAME_CONFIG.PLAYER.INVULN_DURATION;
    this.player.hitFlash = 1.0;
    this.screenShake = Math.max(this.screenShake, 0.55);
    this._addFloatingText(this.player.x, this.distance + 4, `英雄 -${dmg}HP`, '#ef4444', 1.3);
    this.onEvent('hero_hit', { damage: dmg, source: sourceLabel });

    if (this.player.hp <= 0) {
      this.state = 'defeat';
      this.onEvent('defeat', { stats: this.getSummary() });
    }
  }

  _updateBoss(dt) {
    const boss = this.boss;
    const B = GAME_CONFIG.BOSS;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt * 6);
    if (boss.enrageAnim > 0) boss.enrageAnim = Math.max(0, boss.enrageAnim - dt * 1.5);
    boss.bobPhase += dt * 3.2;

    // 检查二阶段变身（HP <= 50%）
    if (boss.phase === 1 && boss.hp <= boss.maxHp * B.PHASE2_HP_RATIO) {
      boss.phase = 2;
      boss.enrageAnim = 1.0;
      this.screenShake = 0.7;
      this._showBanner('BOSS 进入二阶段 · 星核过载!', '攻击速度加快，注意高频激光预警！');
      this._spawnParticles(boss.x, boss.z, '#f43f5e', 30);
      this.onEvent('boss_phase2', { boss });
    }

    // Boss 缓慢横向漂移增加视觉压迫感
    boss.x = Math.sin(boss.bobPhase * 0.45) * 0.22;

    // 1. 范围预警技能状态机（玩家始终有一条安全车道可躲避！）
    if (boss.telegraph) {
      boss.telegraph.timer -= dt;
      if (boss.telegraph.timer <= 0 && !boss.telegraph.executed) {
        boss.telegraph.executed = true;
        const hitLane = boss.telegraph.lane;
        this.screenShake = 0.5;
        this._spawnParticles(
          hitLane === 0 ? GAME_CONFIG.ROAD.LEFT_LANE_X : GAME_CONFIG.ROAD.RIGHT_LANE_X,
          this.distance + 6,
          '#f43f5e',
          24
        );
        this.onEvent('boss_blast', { lane: hitLane });

        if (this.getActiveLane() === hitLane) {
          const loss = Math.max(
            B.AOE_SOLDIER_LOSS_MIN,
            Math.round(this.player.army * B.AOE_SOLDIER_LOSS_RATIO)
          );
          this._applyPlayerImpact(loss, B.AOE_HERO_DAMAGE, '星核激光');
        } else {
          this._addFloatingText(this.player.x, this.distance + 4, '完美闪避!', '#38bdf8', 1.15);
        }
        boss.telegraph = null;
      }
    } else {
      boss.attackTimer -= dt;
      if (boss.attackTimer <= 0) {
        const isP2 = boss.phase === 2;
        boss.attackTimer = isP2 ? B.ATTACK_INTERVAL_P2 : B.ATTACK_INTERVAL_P1;
        // 倾向于瞄准玩家当前所在车道（迫使玩家主动切换车道！）
        const targetLane = this.rng.chance(0.75) ? this.getActiveLane() : 1 - this.getActiveLane();
        const dur = isP2 ? B.TELEGRAPH_TIME_P2 : B.TELEGRAPH_TIME_P1;
        boss.telegraph = {
          lane: targetLane,
          timer: dur,
          duration: dur,
          executed: false,
          label: isP2 ? '过载轨道炮' : '星核光束',
        };
        this.onEvent('boss_telegraph', { lane: targetLane });
      }
    }

    // 2. Boss 周期性释放侧翼小怪
    boss.summonTimer -= dt;
    if (boss.summonTimer <= 0) {
      boss.summonTimer = boss.phase === 2 ? B.SUMMON_INTERVAL_P2 : B.SUMMON_INTERVAL_P1;
      const lane = this.rng.chance(0.5) ? 0 : 1;
      const count = boss.phase === 2 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        this.enemies.push(
          createEnemy({
            type: i === 0 && boss.phase === 2 ? 'rusher' : 'grunt',
            z: boss.z - 4 - i * 2.5,
            lane,
            xOffset: (i - 0.5) * 0.14,
            hpScale: 0.9 + (boss.tier - 1) * 0.35,
            isSummoned: true,
          })
        );
      }
    }

    // 3. Boss 战中周期投下可击破增援补给箱（即使小兵意外归0也有翻盘机会！）
    boss.orbTimer -= dt;
    if (boss.orbTimer <= 0) {
      boss.orbTimer = B.ORB_INTERVAL;
      const lane = this.rng.chance(0.5) ? 0 : 1;
      const cType = this.player.army < 10 ? 'recruit' : this.rng.pick(['recruit', 'buff_rapid', 'buff_shield']);
      this.crates.push(
        createCrate({
          type: cType,
          z: boss.z - 5,
          lane,
          hpScale: 0.85 + (boss.tier - 1) * 0.25,
          rewardValue: 6 + boss.tier * 2,
        })
      );
    }
  }

  _damageBoss(damage) {
    const boss = this.boss;
    if (!boss || !boss.alive) return;
    boss.hp = Math.max(0, boss.hp - damage);
    boss.hitFlash = 1.0;

    if (boss.hp <= 0) {
      boss.alive = false;
      boss.telegraph = null;
      this.bossesDefeated++;
      this.stats.bossesDefeated = this.bossesDefeated;
      this.screenShake = 0.95;
      this._spawnParticles(boss.x, boss.z, '#fbbf24', 45);
      this._spawnParticles(boss.x, boss.z, '#38bdf8', 35);
      this.onEvent('boss_defeated', { boss });

      if (this.mode !== 'endless') {
        this.state = 'victory';
        this.onEvent('victory', { stats: this.getSummary() });
      } else {
        // 无尽模式：击败Boss获得生命恢复与增援，并无缝续接下一轮更强赛道！
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 30);
        this.player.army += 10;
        this._showBanner(`击败 ${boss.name}！`, '无尽征程继续：生命 +30，增援 +10，难度提升！');
        this._appendEndlessChunk();
      }
    }
  }

  _cleanupBehindEntities() {
    const minZ = this.distance + GAME_CONFIG.ROAD.DESPAWN_BEHIND;
    this.gates = this.gates.filter((g) => g.z >= minZ || g.shatterAnim > 0);
    this.enemies = this.enemies.filter((e) => e.alive && e.z >= minZ);
    this.crates = this.crates.filter((c) => !c.broken && c.z >= minZ);
    this.obstacles = this.obstacles.filter((o) => !o.hit && o.z >= minZ);
  }

  _spawnParticles(x, z, color, count) {
    const maxP = GAME_CONFIG.RENDER.MAX_PARTICLES;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= maxP) break;
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + (this.time * 7.3) % 6.28;
      const spd = 1.2 + (i % 4) * 0.7;
      this.particles.push({
        x,
        z,
        y: 0.5 + (i % 3) * 0.25,
        vx: Math.cos(angle) * spd * 0.35,
        vz: Math.sin(angle) * spd * 1.4,
        vy: 1.8 + (i % 3) * 0.9,
        life: 0.42 + (i % 3) * 0.14,
        maxLife: 0.65,
        size: 3 + (i % 4),
        color,
      });
    }
  }

  _addFloatingText(x, z, text, color = '#ffffff', scale = 1.0) {
    if (this.floatingTexts.length >= GAME_CONFIG.RENDER.MAX_FLOATING_TEXTS) {
      this.floatingTexts.shift();
    }
    this.floatingTexts.push({
      x,
      z,
      text,
      color,
      scale,
      life: 1.05,
      maxLife: 1.05,
      vy: 1.8,
      yOffset: 0,
    });
  }

  _updateParticlesAndTexts(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt;
      p.vy -= 5.8 * dt;
      if (p.y < 0) p.y = 0;
      p.life -= dt;
    }
    if (this.particles.length > 0) {
      this.particles = this.particles.filter((p) => p.life > 0);
    }

    for (const ft of this.floatingTexts) {
      ft.yOffset += ft.vy * dt * 28;
      ft.life -= dt;
    }
    if (this.floatingTexts.length > 0) {
      this.floatingTexts = this.floatingTexts.filter((f) => f.life > 0);
    }
  }

  getProgressRatio() {
    if (this.mode === 'endless') {
      const chunkLen = GAME_CONFIG.ROAD.ENDLESS_BOSS_INTERVAL;
      return Math.min(1, (this.distance % chunkLen) / chunkLen);
    }
    return Math.min(1, Math.max(0, this.distance / this.totalLength));
  }

  getActiveBuffList() {
    const out = [];
    for (const [key, remaining] of Object.entries(this.buffs)) {
      if (remaining > 0) {
        const spec = GAME_CONFIG.BUFFS[key];
        out.push({
          key,
          label: spec.label,
          color: spec.color,
          remaining,
          duration: spec.duration,
          charges: key === 'SHIELD' ? this.player.shieldCharges : null,
        });
      }
    }
    return out;
  }

  getSummary() {
    return {
      state: this.state,
      mode: this.mode,
      seed: this.seed,
      distance: Math.floor(this.distance),
      elapsedTime: this.time,
      finalArmy: this.player.army,
      peakArmy: this.stats.peakArmy,
      heroHp: this.player.hp,
      heroMaxHp: this.player.maxHp,
      enemiesDefeated: this.stats.enemiesDefeated,
      cratesBroken: this.stats.cratesBroken,
      cratesMissed: this.stats.cratesMissed,
      gatesPassed: this.stats.gatesPassed,
      bestGateGain: this.stats.bestGateGain,
      bestGateLabel: this.stats.bestGateLabel,
      bossesDefeated: this.stats.bossesDefeated,
      score: this.stats.score,
      ...(this.math ? { math:this.math.summary() } : {}),
    };
  }
}

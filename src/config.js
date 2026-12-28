/**
 * 集中式游戏参数配置 (Centralized Game Configuration)
 * 所有数值、赛道几何、门类型、怪物、补给箱、Boss与渲染性能上限集中于此，便于迭代调优。
 */

export const GAME_CONFIG = {
  // 逻辑仿真步长
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,

  // 赛道与双车道几何 (逻辑坐标：x ∈ [-1, 1]，左车道中心 -0.5，右车道中心 +0.5)
  ROAD: {
    LEFT_LANE_X: -0.5,
    RIGHT_LANE_X: 0.5,
    LANE_WIDTH: 1.0,
    HALF_WIDTH: 1.0,
    MIN_PLAYER_X: -0.78,
    MAX_PLAYER_X: 0.78,
    VISIBLE_DEPTH: 118,       // 玩家前方可见距离（米）
    DESPAWN_BEHIND: -14,      // 超过玩家身后多少米移除实体
    BASE_SPEED: 17.5,         // 基础推进速度（米/秒）
    BOSS_APPROACH_SPEED: 8.0, // 进入Boss战时的减速过渡
    NORMAL_LENGTH: 2350,      // 普通模式总距离（约 2.2 ~ 2.8 分钟含Boss战）
    ENDLESS_BOSS_INTERVAL: 1200, // 无尽模式每多少米刷新一位Boss
  },

  // 玩家英雄与初始小兵
  PLAYER: {
    INITIAL_ARMY: 5,
    HERO_MAX_HP: 100,
    MOVE_STIFFNESS: 18,       // 横向平滑切换弹性系数
    DRAG_SENSITIVITY: 2.3,    // 触屏/鼠标拖动灵敏度
    HERO_RADIUS: 0.17,
    INVULN_DURATION: 0.55,    // 英雄受伤后的短暂无敌帧
    SHIELD_DECAY_ON_HIT: 1,
    HERO_FIRE_RATE: 4.4,      // 英雄每秒基础射击次数
    HERO_DAMAGE: 10,          // 英雄单发伤害
    SOLDIER_FIRE_RATE: 1.65,  // 小兵基础等效射速
    SOLDIER_DAMAGE: 2.6,      // 小兵单发伤害
    PROJECTILE_SPEED: 82,     // 投射物速度（米/秒）
    PROJECTILE_RANGE: 96,     // 投射物最大射程
    MAX_ACTIVE_PROJECTILES: 180,
    SOLDIER_COLLISION_LOSS_COOLDOWN: 0.16,
  },

  // 临时强化持续时间与倍率
  BUFFS: {
    RAPID_FIRE: { duration: 10, fireRateMult: 1.65, label: '极速连射', color: '#fbbf24' },
    POWER_SHOT: { duration: 10, damageMult: 1.6, label: '高能增伤', color: '#f97316' },
    NOVA_WAVE:  { duration: 9,  splashRadius: 0.42, splashRatio: 0.55, label: '星爆溅射', color: '#c084fc' },
    SHIELD:     { duration: 14, charges: 3, label: '星能护盾', color: '#38bdf8' },
  },

  // 数学光幕配置
  GATES: {
    TRIGGER_Z_TOLERANCE: 1.35, // 门触发厚度
    UPGRADE_STEP_HP: 18,       // 可充能门每受到多少伤害提升一档
    UPGRADE_STEP_VALUE: 2,     // 每档数值增量
    COLORS: {
      POSITIVE: { fill: 'rgba(16, 185, 129, 0.32)', border: '#34d399', glow: '#10b981', text: '#ecfdf5' },
      MULTIPLY: { fill: 'rgba(14, 165, 233, 0.34)', border: '#38bdf8', glow: '#0ea5e9', text: '#f0f9ff' },
      NEGATIVE: { fill: 'rgba(239, 68, 68, 0.34)',  border: '#f87171', glow: '#ef4444', text: '#fef2f2' },
      SPECIAL:  { fill: 'rgba(168, 85, 247, 0.34)', border: '#c084fc', glow: '#a855f7', text: '#faf5ff' },
      UPGRADE_READY: { fill: 'rgba(245, 158, 11, 0.34)', border: '#fbbf24', glow: '#f59e0b', text: '#fffbeb' },
    },
  },

  // 怪物原型（5种不同机制）
  ENEMIES: {
    grunt: {
      name: '星尘史莱姆',
      hp: 28,
      speed: 3.4,
      radius: 0.13,
      soldierDamage: 2,    // 碰撞消耗多少小兵
      heroDamage: 12,      // 无小兵时对英雄伤害
      score: 10,
      color: '#fb7185',
      accent: '#ffe4e6',
    },
    rusher: {
      name: '疾风尖刺怪',
      hp: 22,
      speed: 11.2,         // 快速突进
      radius: 0.12,
      soldierDamage: 3,
      heroDamage: 15,
      score: 18,
      color: '#f97316',
      accent: '#ffedd5',
    },
    shield: {
      name: '晶甲盾卫',
      hp: 95,
      shieldHp: 85,        // 独立护盾层，需击破护盾
      speed: 2.1,
      radius: 0.19,
      soldierDamage: 6,
      heroDamage: 22,
      score: 35,
      color: '#6366f1',
      accent: '#c7d2fe',
    },
    summoner: {
      name: '虚空唤灵师',
      hp: 110,
      speed: 1.6,
      radius: 0.17,
      summonInterval: 2.5, // 周期在同车道召唤小怪
      summonCount: 2,
      soldierDamage: 4,
      heroDamage: 18,
      score: 45,
      color: '#a855f7',
      accent: '#f3e8ff',
    },
    elite: {
      name: '猩红重装精英',
      hp: 420,
      shieldHp: 140,
      speed: 2.5,
      radius: 0.24,
      soldierDamage: 12,
      heroDamage: 30,
      rewardArmy: 8,       // 击败精英奖励增援
      score: 120,
      color: '#e11d48',
      accent: '#fecdd3',
    },
  },

  // 补给箱 / 招募箱 / 宝箱 / 障碍
  CRATES: {
    recruit: {
      name: '招募箱',
      baseHp: 34,
      radius: 0.19,
      color: '#22c55e',
      icon: '+兵',
    },
    buff_rapid: {
      name: '极速补给箱',
      baseHp: 42,
      radius: 0.19,
      color: '#f59e0b',
      icon: '射速',
    },
    buff_nova: {
      name: '星爆宝箱',
      baseHp: 52,
      radius: 0.2,
      color: '#a855f7',
      icon: '溅射',
    },
    buff_shield: {
      name: '护盾箱',
      baseHp: 40,
      radius: 0.19,
      color: '#0ea5e9',
      icon: '护盾',
    },
    heal: {
      name: '生命晶箱',
      baseHp: 32,
      radius: 0.18,
      color: '#ec4899',
      icon: '+HP',
    },
  },

  OBSTACLES: {
    barrier: {
      name: '脉冲路障',
      radius: 0.22,
      soldierLoss: 5,
      heroDamage: 18,
      color: '#ef4444',
    },
  },

  // Boss配置
  BOSS: {
    NAME: '星核魔导巨像',
    BASE_HP: 68000,
    STANDOFF_Z: 34,        // Boss停留在玩家前方的距离
    RADIUS: 0.56,
    PHASE2_HP_RATIO: 0.5,  // 低于50%进入二阶段狂暴
    ATTACK_INTERVAL_P1: 2.8,
    ATTACK_INTERVAL_P2: 2.0,
    TELEGRAPH_TIME_P1: 1.45, // 充足的预警反应时间
    TELEGRAPH_TIME_P2: 1.15,
    AOE_SOLDIER_LOSS_RATIO: 0.25,
    AOE_SOLDIER_LOSS_MIN: 8,
    AOE_HERO_DAMAGE: 28,
    SUMMON_INTERVAL_P1: 4.5,
    SUMMON_INTERVAL_P2: 3.2,
    ORB_INTERVAL: 6.2,     // Boss战期间周期刷出可击破增援球，保持交互爽感
  },

  // 渲染与性能代理上限（绝不影响真实兵力计数）
  RENDER: {
    MAX_INDIVIDUAL_SOLDIERS: 42,   // 清爽层次阵型，避免密集图标堆叠
    MAX_CHAMPION_PROXIES: 10,      // 超出部分用星辉重装机甲队长代理表示
    MAX_PARTICLES: 220,
    MAX_FLOATING_TEXTS: 45,
    CAMERA_HEIGHT: 26,
    CAMERA_FOV: 520,
  },

  // 阶段划分（按普通模式进度百分比）
  PHASES: [
    { id: 1, name: '星途启程', ratioEnd: 0.18, difficulty: 1.0 },
    { id: 2, name: '兵团集结', ratioEnd: 0.42, difficulty: 1.85 },
    { id: 3, name: '指数跃迁', ratioEnd: 0.72, difficulty: 3.2 },
    { id: 4, name: '精英突围', ratioEnd: 1.00, difficulty: 5.0 },
  ],
};

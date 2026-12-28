/**
 * 场景与统一光照系统 (Biomes & Unified Lighting Configuration)
 *
 * 三大截然不同的主题场景随里程平滑过渡，全部采用统一光照方向（右上方 35° 主光 + 天空环境漫反射 + 接触阴影 + 远景空气透视雾）：
 * 0. 晨曦翡翠峡谷 (Emerald Canyon Highway): 0m ~ 780m
 * 1. 暮光高架都市 (Sunset Skybridge City): 780m ~ 1560m
 * 2. 极光冰晶要塞 (Aurora Glacial Citadel): 1560m+
 */

export const BIOME_SEGMENT_LEN = 780;
export const BIOME_TRANSITION_SPAN = 140;

export const BIOMES = [
  {
    id: 'canyon',
    name: '晨曦翡翠峡谷',
    subtitle: '阳光高原公路 · 启程集结',
    skyTop: [46, 134, 212],
    skyMid: [128, 198, 242],
    skyHorizon: [252, 230, 178],
    fogColor: [236, 224, 194],
    ambientTint: [255, 246, 220],
    shadowTint: 'rgba(26, 46, 36, 0.42)',
    curbTopA: '#f1f5f9',
    curbTopB: '#ea580c',
    curbSideA: '#94a3b8',
    curbSideB: '#9a3412',
    wallColor: '#5c4b3f',
    wallHighlight: '#8d7462',
    ambientParticle: 'leaf',
  },
  {
    id: 'city',
    name: '暮光高架都市',
    subtitle: '云端天桥公路 · 指数跃迁',
    skyTop: [34, 20, 68],
    skyMid: [148, 56, 110],
    skyHorizon: [252, 154, 86],
    fogColor: [218, 118, 112],
    ambientTint: [255, 204, 168],
    shadowTint: 'rgba(18, 12, 36, 0.5)',
    curbTopA: '#64748b',
    curbTopB: '#f59e0b',
    curbSideA: '#334155',
    curbSideB: '#b45309',
    wallColor: '#252640',
    wallHighlight: '#474c73',
    ambientParticle: 'ember',
  },
  {
    id: 'glacial',
    name: '极光冰晶要塞',
    subtitle: '寒霜浮桥防线 · 终极决战',
    skyTop: [12, 26, 62],
    skyMid: [26, 66, 118],
    skyHorizon: [106, 182, 212],
    fogColor: [118, 186, 214],
    ambientTint: [204, 238, 255],
    shadowTint: 'rgba(12, 28, 54, 0.48)',
    curbTopA: '#e0f2fe',
    curbTopB: '#38bdf8',
    curbSideA: '#64748b',
    curbSideB: '#0369a1',
    wallColor: '#1e3554',
    wallHighlight: '#3b648f',
    ambientParticle: 'snow',
  },
];

export function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

export function lerpRGB(c1, c2, t) {
  const r = Math.round(lerpNum(c1[0], c2[0], t));
  const g = Math.round(lerpNum(c1[1], c2[1], t));
  const b = Math.round(lerpNum(c1[2], c2[2], t));
  return `rgb(${r},${g},${b})`;
}

export function lerpRGBA(c1, c2, t, a) {
  const r = Math.round(lerpNum(c1[0], c2[0], t));
  const g = Math.round(lerpNum(c1[1], c2[1], t));
  const b = Math.round(lerpNum(c1[2], c2[2], t));
  return `rgba(${r},${g},${b},${a})`;
}

export function getBiomeState(distance, mode = 'normal') {
  const d = Math.max(0, distance);
  const segLen = mode === 'endless' ? 800 : BIOME_SEGMENT_LEN;
  const rawIdx = Math.floor(d / segLen);
  const localD = d - rawIdx * segLen;

  let curIdx;
  let nextIdx;
  if (mode === 'endless') {
    curIdx = rawIdx % BIOMES.length;
    nextIdx = (rawIdx + 1) % BIOMES.length;
  } else {
    curIdx = Math.min(BIOMES.length - 1, rawIdx);
    nextIdx = Math.min(BIOMES.length - 1, curIdx + 1);
  }

  let blend = 0;
  if (curIdx !== nextIdx && localD > segLen - BIOME_TRANSITION_SPAN) {
    const rawT = (localD - (segLen - BIOME_TRANSITION_SPAN)) / BIOME_TRANSITION_SPAN;
    blend = rawT * rawT * (3 - 2 * rawT);
  }

  return {
    curIndex: curIdx,
    nextIndex: nextIdx,
    cur: BIOMES[curIdx],
    next: BIOMES[nextIdx],
    blend,
    biomeId: blend > 0.5 ? BIOMES[nextIdx].id : BIOMES[curIdx].id,
    displayBiome: blend > 0.5 ? BIOMES[nextIdx] : BIOMES[curIdx],
  };
}

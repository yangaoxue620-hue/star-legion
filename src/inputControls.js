/**
 * 输入控制解析器 (Unified Input Control Resolver - V3.2)
 *
 * 独立纯逻辑模块，供浏览器主循环与 Node 单元测试共同使用：
 * - 键盘：左右方向键 (ArrowLeft / ArrowRight)、A / D、小键盘 4 / 6
 * - 鼠标滚轮 / 触控板：向前（上滚 deltaY < 0）右移 (lane 1)，向后（下滚 deltaY > 0）左移 (lane 0)
 *   兼容像素/行/页 deltaMode、连续快速滚轮与高精度触控板微位移累积
 */

const LEFT_CODES = new Set(['ArrowLeft', 'KeyA', 'Numpad4']);
const RIGHT_CODES = new Set(['ArrowRight', 'KeyD', 'Numpad6']);
const LEFT_KEYS = new Set(['ArrowLeft', 'Left', 'a', 'A']);
const RIGHT_KEYS = new Set(['ArrowRight', 'Right', 'd', 'D']);

/**
 * 解析键盘事件对应的转向目标车道
 * @param {{ code?: string, key?: string }} eventLike
 * @returns {0 | 1 | null} 0=左车道, 1=右车道, null=非转向键
 */
export function resolveKeyboardSteer(eventLike) {
  if (!eventLike) return null;
  const code = eventLike.code || '';
  const key = eventLike.key || '';

  if (LEFT_CODES.has(code) || LEFT_KEYS.has(key)) return 0;
  if (RIGHT_CODES.has(code) || RIGHT_KEYS.has(key)) return 1;
  return null;
}

/**
 * 将不同浏览器的 wheel deltaMode 统一归一化为像素量级
 * - deltaMode 0 (DOM_DELTA_PIXEL): 原值
 * - deltaMode 1 (DOM_DELTA_LINE):  * 32
 * - deltaMode 2 (DOM_DELTA_PAGE):  * 320
 */
export function normalizeWheelDelta(delta, deltaMode = 0) {
  if (!delta) return 0;
  if (deltaMode === 1) return delta * 32;
  if (deltaMode === 2) return delta * 320;
  return delta;
}

/**
 * 创建滚轮转向控制器：
 * - 垂直滚轮为主时：往前/上滚 (deltaY < 0) -> 右移 (1)；往后/下滚 (deltaY > 0) -> 左移 (0)
 * - 水平滚轮为主时：右滚 (deltaX > 0) -> 右移 (1)；左滚 (deltaX < 0) -> 左移 (0)
 * - 普通鼠标滚轮单格 (通常 ±100~±120px) 立即触发；高精度触控板微小位移累积达阈值触发，反向立即重置无滞后。
 */
export function createWheelSteerController(options = {}) {
  const thresholdPx = options.thresholdPx ?? 6;
  const resetAfterMs = options.resetAfterMs ?? 240;

  let accum = 0;
  let lastTime = -Infinity;

  return {
    reset() {
      accum = 0;
      lastTime = -Infinity;
    },

    /**
     * 处理一次 wheel 事件
     * @param {{ deltaX?: number, deltaY?: number, deltaMode?: number, ctrlKey?: boolean, metaKey?: boolean }} evt
     * @param {number} nowMs 当前时间戳（毫秒）
     * @returns {{ lane: 0 | 1 | null, consumed: boolean, axisDelta: number }}
     */
    handleWheel(evt, nowMs = 0) {
      if (!evt || evt.ctrlKey || evt.metaKey) {
        return { lane: null, consumed: false, axisDelta: 0 };
      }

      const mode = evt.deltaMode || 0;
      const dx = normalizeWheelDelta(evt.deltaX || 0, mode);
      const dy = normalizeWheelDelta(evt.deltaY || 0, mode);

      if (dx === 0 && dy === 0) {
        return { lane: null, consumed: false, axisDelta: 0 };
      }

      // 主轴判定：垂直滚动（上滚 deltaY < 0 -> +正值 -> 右移；下滚 deltaY > 0 -> -负值 -> 左移）
      const useVertical = Math.abs(dy) >= Math.abs(dx);
      const axisDelta = useVertical ? -dy : dx;

      if (nowMs - lastTime > resetAfterMs || (accum !== 0 && Math.sign(axisDelta) !== Math.sign(accum))) {
        accum = 0;
      }
      lastTime = nowMs;
      accum += axisDelta;

      if (Math.abs(accum) >= thresholdPx) {
        const lane = accum > 0 ? 1 : 0;
        accum = 0;
        return { lane, consumed: true, axisDelta };
      }

      // 虽未达阈值，但已消费微小滚动避免页面误滚动
      return { lane: null, consumed: true, axisDelta };
    },
  };
}

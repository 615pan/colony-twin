'use client';

/**
 * COLONY TWIN · 移动端手势适配（角色D独占）
 * 归属：src/hooks/useMobileGestures.ts
 *
 * 手势映射：
 *   单指拖拽   → 旋转视角（OrbitControls 原生，本 hook 只做灵敏度优化，不抢事件）
 *   双指捏合   → 缩放（OrbitControls 原生 touch zoom）
 *   单指双击   → drillIn（等价桌面端点击）
 *   右边缘左滑 → drillOut（返回上一级）
 *   长按       → 对象信息 tooltip
 *
 * 所有监听均为 passive，不 preventDefault、不 stopPropagation，绝不干扰 A 的 OrbitControls / R3F 事件。
 */

import { useEffect, useRef } from 'react';
import { useDrillStore } from '@/store/useDrillStore';
import { interactRaycaster } from '@/utils/raycaster';

export interface INTERACT_LongPressInfo {
  nodeId: string;
  clientX: number;
  clientY: number;
}

export interface INTERACT_GestureOptions {
  enabled?: boolean;
  /** 长按命中可交互对象时回调；未命中回调 null（用于收起 tooltip） */
  onLongPress?: (info: INTERACT_LongPressInfo | null) => void;
  /** 手势触发了下钻 / 回退，用于给 UI 层反馈 */
  onDrill?: (kind: 'in' | 'out') => void;
}

const INTERACT_LONG_PRESS_MS = 520;
const INTERACT_TAP_SLOP = 12;
const INTERACT_DOUBLE_TAP_MS = 300;
const INTERACT_DOUBLE_TAP_SLOP = 44;
/** 右边缘触发区宽度 */
const INTERACT_EDGE_ZONE = 46;
/** 边缘左滑的最小水平位移 */
const INTERACT_EDGE_SWIPE_MIN = 56;

/**
 * 落点是否属于「UI 区域」：按钮 / 面包屑 / 数据面板等交互元素上不做手势，
 * 其余位置（3D 画布及其包裹层）一律交给手势处理。
 */
function isGestureBlocked(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  return Boolean(
    target.closest('button, a, input, textarea, nav, section, [data-testid="INTERACT_TOOLTIP"]'),
  );
}

export function useMobileGestures(options: INTERACT_GestureOptions = {}): void {
  const { enabled = true, onLongPress, onDrill } = options;

  // 回调放进 ref，避免依赖变化导致反复解绑事件
  const longPressRef = useRef(onLongPress);
  const drillRef = useRef(onDrill);
  longPressRef.current = onLongPress;
  drillRef.current = onDrill;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    let startX = 0;
    let startY = 0;
    let startAt = 0;
    let multiTouch = false;
    let levelAtStart: number = useDrillStore.getState().currentLevel;
    let pressTimer: ReturnType<typeof setTimeout> | null = null;
    let lastTapAt = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    let edgeSwipeArmed = false;
    /** 最后一次已知触点位置：部分环境（自动化 / 老浏览器）touchend 的 changedTouches 可能为空 */
    let lastX = 0;
    let lastY = 0;

    const clearPress = () => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (isGestureBlocked(event.target)) return;
      multiTouch = event.touches.length > 1;
      if (multiTouch) {
        clearPress();
        return;
      }

      const touch = event.touches[0];
      if (!touch) return;
      startX = touch.clientX;
      startY = touch.clientY;
      lastX = startX;
      lastY = startY;
      startAt = Date.now();
      levelAtStart = useDrillStore.getState().currentLevel;
      edgeSwipeArmed = startX > window.innerWidth - INTERACT_EDGE_ZONE;

      clearPress();
      if (longPressRef.current) {
        pressTimer = setTimeout(() => {
          pressTimer = null;
          const hit = interactRaycaster.pick(startX, startY);
          if (!hit) {
            longPressRef.current?.(null);
            return;
          }
          longPressRef.current?.({
            nodeId: hit.nodeId,
            clientX: startX,
            clientY: startY,
          });
        }, INTERACT_LONG_PRESS_MS);
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        multiTouch = true;
        clearPress();
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      lastX = touch.clientX;
      lastY = touch.clientY;
      const moved =
        Math.abs(touch.clientX - startX) > INTERACT_TAP_SLOP ||
        Math.abs(touch.clientY - startY) > INTERACT_TAP_SLOP;
      if (moved) clearPress();
    };

    const onTouchEnd = (event: TouchEvent) => {
      clearPress();
      if (multiTouch) {
        multiTouch = false;
        return;
      }
      if (isGestureBlocked(event.target)) return;

      const touch = event.changedTouches[0];
      const endX = touch ? touch.clientX : lastX;
      const endY = touch ? touch.clientY : lastY;
      const dx = endX - startX;
      const dy = endY - startY;
      const elapsed = Date.now() - startAt;
      const moved = Math.abs(dx) > INTERACT_TAP_SLOP || Math.abs(dy) > INTERACT_TAP_SLOP;

      // ① 右边缘左滑 → 返回上一级
      if (edgeSwipeArmed && dx < -INTERACT_EDGE_SWIPE_MIN && Math.abs(dy) < 80) {
        edgeSwipeArmed = false;
        lastTapAt = 0;
        const store = useDrillStore.getState();
        if (store.currentLevel > 0) {
          store.drillOut();
          drillRef.current?.('out');
        }
        return;
      }
      edgeSwipeArmed = false;

      // 拖拽 / 长按后松手：不参与 tap 判定
      if (moved || elapsed > INTERACT_LONG_PRESS_MS) {
        lastTapAt = 0;
        return;
      }

      // ② 单指双击 → drillIn
      const now = Date.now();
      const isDoubleTap =
        now - lastTapAt < INTERACT_DOUBLE_TAP_MS &&
        Math.abs(endX - lastTapX) < INTERACT_DOUBLE_TAP_SLOP &&
        Math.abs(endY - lastTapY) < INTERACT_DOUBLE_TAP_SLOP;

      if (!isDoubleTap) {
        lastTapAt = now;
        lastTapX = endX;
        lastTapY = endY;
        return;
      }

      lastTapAt = 0;
      // 第一下已经由 R3F 的 onClick 下钻过的话，这里不再重复
      if (useDrillStore.getState().currentLevel !== levelAtStart) return;

      const hit = interactRaycaster.pick(endX, endY);
      if (!hit) return;
      useDrillStore.getState().drillIn(hit.nodeId);
      drillRef.current?.('in');
    };

    const onTouchCancel = () => {
      clearPress();
      multiTouch = false;
      edgeSwipeArmed = false;
      lastTapAt = 0;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      clearPress();
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
    // 回调通过 ref 读取，依赖只留 enabled，避免每次 render 重绑事件
  }, [enabled]);
}

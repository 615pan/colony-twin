/**
 * COLONY TWIN · 交互状态（角色D独占）
 * 归属：src/store/useInteractionStore.ts
 *
 * 只保存「交互层」自己的三个字段：mode / hoveredObject / isMuted。
 * 层级与路径的唯一真源仍是 useDrillStore；本 store 只读它、不写它。
 * mode 会镜像一份到 globalStore.interaction（供其他角色读取），
 * 但相机过渡窗口（isTransitioning）内不写，避免与 CameraRig 的 TRANSITION 抢字段。
 */

import { create } from 'zustand';
import type { InteractionMode } from '@/types/contracts';
import { useGlobalStore } from './globalStore';
import { useDrillStore } from './useDrillStore';

export interface IInteractionStore {
  /** 交互模式：IDLE 空闲 / FOCUS 悬停在可交互对象上 / TRANSITION 相机飞行中 */
  mode: InteractionMode;
  /** 当前悬停的可交互节点 id（基地 / 建筑 / 楼层 / 房间） */
  hoveredObject: string | null;
  /** 全局静音开关 */
  isMuted: boolean;
  setMode: (mode: InteractionMode) => void;
  setHovered: (id: string | null) => void;
  toggleMute: () => void;
}

/** 把 mode 镜像进 globalStore.interaction；飞行中让位给 CameraRig */
function mirrorMode(mode: InteractionMode): void {
  if (useDrillStore.getState().isTransitioning) return;
  useGlobalStore.getState().setInteraction({ mode });
}

export const useInteractionStore = create<IInteractionStore>()((set, get) => ({
  mode: 'IDLE',
  hoveredObject: null,
  isMuted: false,

  setMode: (mode) => {
    if (get().mode === mode) return;
    set({ mode });
    mirrorMode(mode);
  },

  setHovered: (id) => {
    if (get().hoveredObject === id) return;
    set({ hoveredObject: id });
    // 悬停即可交互对象 → FOCUS；离开 → 回 IDLE（TRANSITION 期间不抢占）
    if (!useDrillStore.getState().isTransitioning) {
      get().setMode(id ? 'FOCUS' : 'IDLE');
    }
  },

  toggleMute: () => {
    const next = !get().isMuted;
    set({ isMuted: next });
  },
}));

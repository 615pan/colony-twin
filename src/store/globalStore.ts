/**
 * COLONY TWIN · 全局状态（只读共享文件）
 * 合并 scene / ui / interaction 三段状态，三者为唯一写入入口
 * 其他模块只允许通过 setScene / setUI / setInteraction 写，通过 selector 读
 */

import { create } from 'zustand';
import {
  DrillLevel,
  type IInteractionState,
  type ISceneState,
  type IUIState,
} from '@/types/contracts';

export interface IGlobalStore {
  scene: ISceneState;
  ui: IUIState;
  interaction: IInteractionState;
  setScene: (patch: Partial<ISceneState>) => void;
  setUI: (patch: Partial<IUIState>) => void;
  setInteraction: (patch: Partial<IInteractionState>) => void;
}

export const useGlobalStore = create<IGlobalStore>()((set) => ({
  scene: {
    currentLevel: DrillLevel.PLANET,
    focusTarget: null,
    drillPath: [],
  },
  ui: {
    panelVisible: true,
    activeTab: 'overview',
    alertLevel: 'green',
  },
  interaction: {
    mode: 'IDLE',
  },

  setScene: (patch) =>
    set((state) => ({ scene: { ...state.scene, ...patch } })),

  setUI: (patch) => set((state) => ({ ui: { ...state.ui, ...patch } })),

  setInteraction: (patch) =>
    set((state) => ({ interaction: { ...state.interaction, ...patch } })),
}));

/**
 * COLONY TWIN · 数据中枢（角色C）
 * 名称空间：UI_
 *
 * 唯一的「数据真源」：
 * - 订阅 dataSimulator 的 2s tick，产出当前层级的快照
 * - 监听 globalStore.scene 变化，层级/焦点一变立刻重算（不等下一个 tick）
 * - 按 aiClient 给的周期轮询 AI 预测
 *
 * 只读 globalStore.scene；只写 globalStore.ui 由 aiClient 内部完成。
 */

import { create } from 'zustand';
import { DrillLevel } from '@/types/contracts';
import { useGlobalStore } from '@/store/globalStore';
import {
  buildSnapshot,
  simulator,
  type ISimSnapshot,
} from '@/services/dataSimulator';
import {
  describeProviderChain,
  isAiConfigured,
  predict,
  resolvePredictInterval,
  type IAiPrediction,
} from '@/services/aiClient';

export interface IDataStore {
  snapshot: ISimSnapshot;
  aiPrediction: IAiPrediction | null;
  aiLoading: boolean;
  aiChain: string;
  aiConfigured: boolean;
  /** 已完成的 AI 预测次数（面板上当作「心跳」展示） */
  aiRounds: number;
  start: () => void;
  stop: () => void;
  refreshAi: () => Promise<void>;
}

function readSnapshot(): ISimSnapshot {
  const { scene } = useGlobalStore.getState();
  return buildSnapshot(scene.currentLevel, scene.focusTarget, simulator.currentTick);
}

const INITIAL_SNAPSHOT = buildSnapshot(DrillLevel.PLANET, null, 0);

/* ------------------------------------------------------------------ *
 * 副作用生命周期（放在模块级，避免 React 重渲染反复建定时器）
 * ------------------------------------------------------------------ */

let consumers = 0;
let unsubSim: (() => void) | null = null;
let unsubScene: (() => void) | null = null;
let aiTimer: ReturnType<typeof setInterval> | null = null;

export const useDataStore = create<IDataStore>()((set, get) => ({
  snapshot: INITIAL_SNAPSHOT,
  aiPrediction: null,
  aiLoading: false,
  aiChain: describeProviderChain(),
  aiConfigured: isAiConfigured(),
  aiRounds: 0,

  start: () => {
    consumers += 1;
    if (consumers > 1) return;
    if (unsubSim) return;

    unsubSim = simulator.subscribe(() => {
      set({ snapshot: readSnapshot() });
    });
    simulator.start();

    unsubScene = useGlobalStore.subscribe((state, prevState) => {
      const changed =
        state.scene.currentLevel !== prevState.scene.currentLevel ||
        state.scene.focusTarget !== prevState.scene.focusTarget;
      if (changed) set({ snapshot: readSnapshot() });
    });

    aiTimer = setInterval(() => {
      void get().refreshAi();
    }, resolvePredictInterval());

    void get().refreshAi();
  },

  stop: () => {
    consumers = Math.max(0, consumers - 1);
    if (consumers > 0) return;

    if (unsubSim) {
      unsubSim();
      unsubSim = null;
    }
    if (unsubScene) {
      unsubScene();
      unsubScene = null;
    }
    if (aiTimer !== null) {
      clearInterval(aiTimer);
      aiTimer = null;
    }
    simulator.stop();
  },

  refreshAi: async () => {
    if (get().aiLoading) return;
    set({ aiLoading: true });
    try {
      const prediction = await predict(get().snapshot);
      set((state) => ({
        aiPrediction: prediction,
        aiLoading: false,
        aiRounds: state.aiRounds + 1,
      }));
    } catch (error) {
      // predict 内部已保证不抛错，这里只是防御
      console.warn('[useDataStore] 预测异常:', error);
      set({ aiLoading: false });
    }
  },
}));

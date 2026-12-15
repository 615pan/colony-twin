/**
 * COLONY TWIN · 下钻状态机（角色A独占）
 * 唯一维护「当前层级 + 历史路径栈」的地方，CameraRig / 场景 / 面包屑都从这里读
 */

import { create } from 'zustand';
import {
  DRILL_MAX_LEVEL,
  DrillLevel,
  EVENTS,
  findNode,
  type AlertLevel,
} from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';
import { useGlobalStore } from './globalStore';

export interface IDrillStore {
  /** 当前层级 */
  currentLevel: DrillLevel;
  /** 历史路径栈：下标 i 对应层级 i+1 的节点 id */
  drillPath: string[];
  /** 相机是否正在飞行（相机过渡中禁止用户操作） */
  isTransitioning: boolean;
  /** 下钻一级：层级+1，push 路径，emit DRILL_IN */
  drillIn: (targetId: string) => void;
  /** 回退一级：层级-1，pop 路径，emit DRILL_OUT */
  drillOut: () => void;
  /** 面包屑跳转：直接回到指定层级 */
  jumpToLevel: (level: DrillLevel) => void;
  setTransitioning: (value: boolean) => void;
  reset: () => void;
}

function syncScene(level: DrillLevel, path: string[]): void {
  useGlobalStore.getState().setScene({
    currentLevel: level,
    focusTarget: path.length > 0 ? path[path.length - 1] : null,
    drillPath: [...path],
  });
}

function emitAlert(targetId: string): void {
  const node = findNode(targetId);
  if (!node) {
    useGlobalStore.getState().setUI({ alertLevel: 'green' });
    return;
  }
  const alertLevel: AlertLevel = node.status;
  useGlobalStore.getState().setUI({ alertLevel });
  if (alertLevel === 'green') return;
  eventBus.emit(EVENTS.ALERT_TRIGGER, {
    id: node.id,
    level: alertLevel,
    message: `${node.name} · ${alertLevel === 'red' ? '严重异常' : '轻度异常'}，建议立即巡检`,
  });
}

export const useDrillStore = create<IDrillStore>()((set, get) => ({
  currentLevel: DrillLevel.PLANET,
  drillPath: [],
  isTransitioning: false,

  drillIn: (targetId) => {
    const { currentLevel, drillPath } = get();
    if (currentLevel >= DRILL_MAX_LEVEL) return;

    const nextLevel = (currentLevel + 1) as DrillLevel;
    const nextPath = [...drillPath, targetId];

    set({ currentLevel: nextLevel, drillPath: nextPath, isTransitioning: true });
    syncScene(nextLevel, nextPath);
    eventBus.emit(EVENTS.DRILL_IN, {
      level: nextLevel,
      targetId,
      path: nextPath,
    });
    emitAlert(targetId);
  },

  drillOut: () => {
    const { currentLevel, drillPath } = get();
    if (currentLevel <= DrillLevel.PLANET) return;

    const nextLevel = (currentLevel - 1) as DrillLevel;
    const nextPath = drillPath.slice(0, nextLevel);

    set({ currentLevel: nextLevel, drillPath: nextPath, isTransitioning: true });
    syncScene(nextLevel, nextPath);
    eventBus.emit(EVENTS.DRILL_OUT, {
      level: nextLevel,
      targetId: nextPath.length > 0 ? nextPath[nextPath.length - 1] : null,
      path: nextPath,
    });
    emitAlert(nextPath.length > 0 ? nextPath[nextPath.length - 1] : '');
  },

  jumpToLevel: (level) => {
    const { currentLevel, drillPath } = get();
    if (level === currentLevel || level > currentLevel) return;

    const nextPath = drillPath.slice(0, level);
    set({ currentLevel: level, drillPath: nextPath, isTransitioning: true });
    syncScene(level, nextPath);
    eventBus.emit(EVENTS.DRILL_OUT, {
      level,
      targetId: nextPath.length > 0 ? nextPath[nextPath.length - 1] : null,
      path: nextPath,
    });
    emitAlert(nextPath.length > 0 ? nextPath[nextPath.length - 1] : '');
  },

  setTransitioning: (value) => set({ isTransitioning: value }),

  reset: () => {
    set({
      currentLevel: DrillLevel.PLANET,
      drillPath: [],
      isTransitioning: true,
    });
    syncScene(DrillLevel.PLANET, []);
    eventBus.emit(EVENTS.DRILL_OUT, {
      level: DrillLevel.PLANET,
      targetId: null,
      path: [],
    });
  },
}));

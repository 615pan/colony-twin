'use client';

/**
 * COLONY TWIN · 加载进度条状态（角色D独占）
 * 归属：src/hooks/useLoadingProgress.ts
 *
 * 数据来源优先级：
 *   1. 真实事件 LOADING_PROGRESS（角色A的 CameraRig 在每次下钻过渡时发 0→100）
 *   2. 兜底模拟：挂载后每 200ms +10%，直到 100%（前三棒一个事件都没发时也不会空着）
 *
 * 视觉：到 100% 后停留 500ms 再隐藏，配合组件的 opacity 过渡完成淡出。
 */

import { useEffect, useRef, useState } from 'react';
import { EVENTS, type DrillLevel } from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';

const INTERACT_SIM_STEP_MS = 200;
const INTERACT_SIM_STEP_VALUE = 10;
/** 到 100% 后停留多久再淡出（题目要求 0.5s） */
const INTERACT_HOLD_MS = 500;
/** 模拟启动延迟：给真实事件一个插队窗口 */
const INTERACT_SIM_DELAY_MS = 420;

const LEVEL_LOADING_LABEL = ['定位殖民地', '展开基地', '展开建筑', '展开楼层', '进入舱室'];

export interface ILoadingProgress {
  visible: boolean;
  progress: number;
  label: string;
  /** 当前是否处于「首屏模拟」阶段（真实事件接管后为 false） */
  simulated: boolean;
}

export function useLoadingProgress(): ILoadingProgress {
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [label, setLabel] = useState(LEVEL_LOADING_LABEL[0]);
  const [simulated, setSimulated] = useState(true);

  const simInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const simStart = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const simRunning = useRef(false);
  const finished = useRef(false);

  useEffect(() => {
    const stopSim = () => {
      simRunning.current = false;
      if (simInterval.current) {
        clearInterval(simInterval.current);
        simInterval.current = null;
      }
      if (simStart.current) {
        clearTimeout(simStart.current);
        simStart.current = null;
      }
    };

    const finish = () => {
      if (finished.current) return;
      finished.current = true;
      if (holdTimer.current) clearTimeout(holdTimer.current);
      holdTimer.current = setTimeout(() => setVisible(false), INTERACT_HOLD_MS);
    };

    // ---- 兜底模拟：挂载即开始，真事件一到立即让位 ----
    setVisible(true);
    setProgress(0);
    setLabel(LEVEL_LOADING_LABEL[0]);
    simRunning.current = true;
    simStart.current = setTimeout(() => {
      simInterval.current = setInterval(() => {
        setProgress((current) => {
          const next = Math.min(100, current + INTERACT_SIM_STEP_VALUE);
          if (next >= 100) {
            stopSim();
            setSimulated(false);
            finish();
          }
          return next;
        });
      }, INTERACT_SIM_STEP_MS);
    }, INTERACT_SIM_DELAY_MS);

    // ---- 真实进度事件 ----
    const unsubscribe = eventBus.on(EVENTS.LOADING_PROGRESS, (payload) => {
      // 首屏 CameraRig 只发一个 100（没有递增过程）：让模拟条继续跑完更自然
      if (simRunning.current && payload.progress >= 100) return;

      setLabel(LEVEL_LOADING_LABEL[payload.level] ?? '加载中');

      if (payload.progress < 100) {
        stopSim();
        setSimulated(false);
        finished.current = false;
        if (holdTimer.current) clearTimeout(holdTimer.current);
        setVisible(true);
        setProgress(payload.progress);
        return;
      }

      stopSim();
      setSimulated(false);
      setProgress(100);
      finish();
    });

    return () => {
      unsubscribe();
      stopSim();
      if (holdTimer.current) clearTimeout(holdTimer.current);
    };
  }, []);

  return { visible, progress, label, simulated };
}

'use client';

/**
 * COLONY TWIN · 新手引导状态机（角色D独占）
 * 归属：src/hooks/useOnboarding.ts
 *
 * 三步引导：
 *   0 → 点击星球表面探索基地（高亮星球 + 呼吸光圈）
 *   1 → 点击建筑查看内部结构（高亮当前层级的可交互对象）
 *   2 → 右侧面板实时显示殖民地数据（高亮数据面板区域）
 *
 * 推进方式：监听 DRILL_IN（用户真的下钻了一级就说明学会了上一步），
 * 也可以点「下一步 / 跳过」；完成后写 localStorage，后续不再弹出。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { EVENTS } from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';

export const INTERACT_ONBOARDING_STORAGE_KEY = 'INTERACT_onboarding_done_v1';

export type INTERACT_OnboardingStep = 0 | 1 | 2;

export interface INTERACT_OnboardingStepDef {
  index: INTERACT_OnboardingStep;
  title: string;
  hint: string;
  /** 高亮目标：星球中心 / 场景内可交互对象 / 数据面板 DOM */
  highlight: 'planet' | 'objects' | 'panel';
}

export const INTERACT_ONBOARDING_STEPS: INTERACT_OnboardingStepDef[] = [
  {
    index: 0,
    title: '点击星球表面探索基地',
    hint: '星球上有 3 个基地标记，点击任意一个下钻到基地层',
    highlight: 'planet',
  },
  {
    index: 1,
    title: '点击建筑查看内部结构',
    hint: '进入基地后点击建筑 → 楼层 → 房间，一路下钻到舱室内部',
    highlight: 'objects',
  },
  {
    index: 2,
    title: '右侧面板实时显示殖民地数据',
    hint: '指标卡每 2 秒刷新，AI 预测横幅会给出异常建议',
    highlight: 'panel',
  },
];

export interface IOnboardingState {
  active: boolean;
  step: INTERACT_OnboardingStep;
  total: number;
  next: () => void;
  skip: () => void;
}

function readDone(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(INTERACT_ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

function writeDone(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INTERACT_ONBOARDING_STORAGE_KEY, '1');
  } catch {
    /* 隐私模式下 localStorage 不可写：引导照旧，只是下次还会出现 */
  }
}

export function useOnboarding(): IOnboardingState {
  // 首屏先当作「不显示」，挂载后再读 localStorage，避免 SSR/CSR 不一致
  const [active, setActive] = useState(false);
  const [step, setStep] = useState<INTERACT_OnboardingStep>(0);
  const doneRef = useRef(false);

  useEffect(() => {
    if (readDone()) {
      doneRef.current = true;
      return;
    }
    doneRef.current = false;
    setActive(true);
    setStep(0);
  }, []);

  const finish = useCallback(() => {
    doneRef.current = true;
    writeDone();
    setActive(false);
  }, []);

  const next = useCallback(() => {
    setStep((current) => {
      if (current >= INTERACT_ONBOARDING_STEPS.length - 1) {
        doneRef.current = true;
        writeDone();
        setActive(false);
        return current;
      }
      return (current + 1) as INTERACT_OnboardingStep;
    });
  }, []);

  const skip = useCallback(() => {
    finish();
  }, [finish]);

  // 用户真的下钻了一级 → 自动推进到下一步（说明上一步已经学会了）
  useEffect(() => {
    if (!active) return;
    const unsubscribe = eventBus.on(EVENTS.DRILL_IN, () => {
      if (doneRef.current) return;
      next();
    });
    return unsubscribe;
  }, [active, next]);

  return {
    active,
    step,
    total: INTERACT_ONBOARDING_STEPS.length,
    next,
    skip,
  };
}

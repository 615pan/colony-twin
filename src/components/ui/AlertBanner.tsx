'use client';

/**
 * COLONY TWIN · 预测横幅（角色C）
 * 面板顶部：绿 / 黄 / 红三色状态条 + 文字说明；红色时整条脉冲闪烁
 *
 * 数据来源（两条链路合并）：
 * 1. globalStore.ui.alertLevel —— A 的下钻 emitAlert 与 C 的 AI 预测都会写这里
 * 2. eventBus ALERT_TRIGGER —— 拿到具体文案；DRILL_IN 时清掉旧文案，避免「进了绿色房间还挂着红色提示」
 */

import { useEffect, useRef, useState } from 'react';
import {
  EVENTS,
  LEVEL_LABEL,
  statusColor,
  type AlertLevel,
} from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';
import { useGlobalStore } from '@/store/globalStore';
import { useDataStore } from '@/store/useDataStore';

const LEVEL_TEXT: Record<AlertLevel, string> = {
  green: '稳态运行',
  yellow: '轻度预警',
  red: '严重告警',
};

const DEFAULT_MESSAGE: Record<AlertLevel, string> = {
  green: '各项指标处于安全区间',
  yellow: '指标出现偏移，建议关注',
  red: '存在异常，需立即处置',
};

interface IAlertState {
  level: AlertLevel;
  message: string;
  fromAi: boolean;
}

export default function AlertBanner() {
  const storeLevel = useGlobalStore((state) => state.ui.alertLevel);
  const currentLevel = useGlobalStore((state) => state.scene.currentLevel);
  const aiPrediction = useDataStore((state) => state.aiPrediction);
  const [alert, setAlert] = useState<IAlertState>({
    level: storeLevel,
    message: DEFAULT_MESSAGE[storeLevel],
    fromAi: false,
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 事件驱动：ALERT_TRIGGER 覆盖文案，DRILL_IN 清回默认文案
  useEffect(() => {
    const offAlert = eventBus.on(EVENTS.ALERT_TRIGGER, (payload) => {
      setAlert({
        level: payload.level,
        message: payload.message,
        fromAi: payload.id === 'UI_AI_PREDICTOR',
      });
    });

    const offDrill = eventBus.on(EVENTS.DRILL_IN, () => {
      if (timer.current) clearTimeout(timer.current);
      // drillIn 内部顺序是 emit(DRILL_IN) → emitAlert(setUI)，等一个宏任务再读 store
      timer.current = setTimeout(() => {
        const next = useGlobalStore.getState().ui.alertLevel;
        setAlert({
          level: next,
          message: DEFAULT_MESSAGE[next],
          fromAi: false,
        });
      }, 0);
    });

    return () => {
      offAlert();
      offDrill();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  // store 里的 alertLevel 被外部改动（AI 预测 / 下钻）时同步底色
  useEffect(() => {
    setAlert((prev) =>
      prev.level === storeLevel
        ? prev
        : { ...prev, level: storeLevel, message: DEFAULT_MESSAGE[storeLevel] },
    );
  }, [storeLevel]);

  const color = statusColor(alert.level);
  const isCritical = alert.level === 'red';
  const aiLevel = aiPrediction?.level;
  const levelLabel = LEVEL_LABEL[currentLevel];

  return (
    <div
      className="relative overflow-hidden rounded-xl border border-white/15 bg-white/5"
      data-testid="UI_ALERT_BANNER"
      data-alert-level={alert.level}
    >
      {/* 左侧状态色条 */}
      <span
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: color, boxShadow: `0 0 12px ${color}` }}
      />

      {/* 红色脉冲叠层 */}
      {isCritical && (
        <span
          className="animate-pulse absolute inset-0 bg-red-500/15"
          data-testid="UI_ALERT_PULSE"
        />
      )}

      <div className="relative flex items-start gap-2 py-2 pl-3 pr-2.5">
        <span className="relative mt-1 flex h-2 w-2 shrink-0">
          <span
            className={`absolute inset-0 rounded-full ${isCritical ? 'animate-ping' : ''}`}
            style={{ backgroundColor: color }}
          />
          <span
            className="relative h-2 w-2 rounded-full"
            style={{ backgroundColor: color }}
          />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p
              className="text-[10px] font-medium tracking-[0.14em]"
              style={{ color }}
            >
              {LEVEL_TEXT[alert.level]}
            </p>
            <span className="rounded-sm bg-white/10 px-1 py-px text-[9px] tracking-wider text-slate-400">
              {alert.fromAi ? 'AI 预测' : levelLabel}
            </span>
            {aiLevel && (
              <span className="text-[9px] tracking-wider text-slate-500">
                AI: {LEVEL_TEXT[aiLevel]}
              </span>
            )}
          </div>
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-300">
            {alert.message}
          </p>
        </div>
      </div>
    </div>
  );
}

'use client';

/**
 * COLONY TWIN · 场景 HUD（角色A独占）
 * 消费 LOADING_PROGRESS 事件显示过渡进度条，右下角显示当前层级
 */

import { useEffect, useRef, useState } from 'react';
import {
  EVENTS,
  LEVEL_LABEL,
  statusColor,
} from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';
import { useDrillStore } from '@/store/useDrillStore';
import { useGlobalStore } from '@/store/globalStore';

export default function SceneHud() {
  const level = useDrillStore((state) => state.currentLevel);
  const alertLevel = useGlobalStore((state) => state.ui.alertLevel);
  const [progress, setProgress] = useState(100);
  const [visible, setVisible] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubscribe = eventBus.on(EVENTS.LOADING_PROGRESS, (payload) => {
      setProgress(payload.progress);
      if (payload.progress < 100) {
        setVisible(true);
        if (hideTimer.current) clearTimeout(hideTimer.current);
      } else if (hideTimer.current) {
        clearTimeout(hideTimer.current);
      }
      if (payload.progress >= 100) {
        hideTimer.current = setTimeout(() => setVisible(false), 220);
      }
    });

    return () => {
      unsubscribe();
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  return (
    <>
      {/* 过渡进度条 */}
      <div
        className="pointer-events-none fixed inset-x-0 top-[50px] z-40 h-[2px] transition-opacity duration-300"
        style={{ opacity: visible ? 1 : 0 }}
      >
        <div
          className="h-full bg-gradient-to-r from-cyan-400 via-sky-300 to-emerald-300 shadow-[0_0_12px_rgba(56,189,248,0.8)] transition-[width] duration-100 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* 当前层级 + 告警灯 */}
      <div className="pointer-events-none fixed bottom-3 right-3 z-40 flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/60 px-3 py-1.5 backdrop-blur-md">
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: statusColor(alertLevel) }}
        />
        <span className="text-[10px] tracking-[0.22em] text-slate-400">
          L{level} · {LEVEL_LABEL[level]}
        </span>
      </div>
    </>
  );
}

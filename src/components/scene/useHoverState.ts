'use client';

/**
 * COLONY TWIN · 场景悬停统一出口（角色A独占）
 * 所有 HOVER_ENTER / HOVER_EXIT 事件从这里统一发出，避免多处重复实现
 */

import { useCallback, useState } from 'react';
import { DrillLevel, EVENTS } from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';

export interface IHoverState {
  hoveredId: string | null;
  enter: (id: string) => void;
  leave: (id: string) => void;
}

export function useHoverState(level: DrillLevel): IHoverState {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const enter = useCallback(
    (id: string) => {
      setHoveredId(id);
      if (typeof document !== 'undefined') document.body.style.cursor = 'pointer';
      eventBus.emit(EVENTS.HOVER_ENTER, { id, level });
    },
    [level],
  );

  const leave = useCallback(
    (id: string) => {
      setHoveredId((current) => (current === id ? null : current));
      if (typeof document !== 'undefined') document.body.style.cursor = 'auto';
      eventBus.emit(EVENTS.HOVER_EXIT, { id, level });
    },
    [level],
  );

  return { hoveredId, enter, leave };
}

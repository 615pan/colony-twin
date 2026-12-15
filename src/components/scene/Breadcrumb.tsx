'use client';

/**
 * COLONY TWIN · 面包屑（角色A独占）
 * 顶部固定，显示「星球 > 基地Alpha > 反应堆 > 3F」，点击任一层级可跳回
 */

import { Fragment, useEffect, useMemo } from 'react';
import {
  COLONY,
  DrillLevel,
  LEVEL_LABEL,
  findNode,
  statusColor,
} from '@/types/contracts';
import { useDrillStore } from '@/store/useDrillStore';
import { useGlobalStore } from '@/store/globalStore';

interface ICrumb {
  level: DrillLevel;
  label: string;
}

export default function Breadcrumb() {
  const currentLevel = useDrillStore((state) => state.currentLevel);
  const drillPath = useDrillStore((state) => state.drillPath);
  const drillOut = useDrillStore((state) => state.drillOut);
  const jumpToLevel = useDrillStore((state) => state.jumpToLevel);
  const alertLevel = useGlobalStore((state) => state.ui.alertLevel);

  const crumbs = useMemo<ICrumb[]>(() => {
    const list: ICrumb[] = [
      { level: DrillLevel.PLANET, label: `星球 · ${COLONY.code}` },
    ];
    drillPath.forEach((id, index) => {
      list.push({
        level: (index + 1) as DrillLevel,
        label: findNode(id)?.name ?? id,
      });
    });
    return list;
  }, [drillPath]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') drillOut();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drillOut]);

  return (
    <nav className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-2 pt-2 sm:px-4 sm:pt-3">
      <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white/10 bg-slate-950/70 px-2 py-1.5 shadow-lg shadow-black/40 backdrop-blur-md sm:gap-1.5 sm:px-3">
        <button
          type="button"
          onClick={drillOut}
          disabled={currentLevel === DrillLevel.PLANET}
          aria-label="返回上一级"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 text-xs text-slate-300 transition-colors hover:border-cyan-300/60 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-30"
        >
          ←
        </button>

        {crumbs.map((crumb, index) => {
          const isCurrent = crumb.level === currentLevel;
          return (
            <Fragment key={`${crumb.level}-${crumb.label}`}>
              {index > 0 && (
                <span className="shrink-0 text-[10px] text-slate-600">›</span>
              )}
              <button
                type="button"
                onClick={() => jumpToLevel(crumb.level)}
                disabled={isCurrent}
                className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] tracking-[0.12em] transition-colors sm:text-[11px] ${
                  isCurrent
                    ? 'bg-cyan-400/15 text-cyan-200'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                {crumb.label}
              </button>
            </Fragment>
          );
        })}

        <span className="mx-1 hidden h-3 w-px shrink-0 bg-white/10 sm:block" />

        <span className="flex shrink-0 items-center gap-1 text-[10px] tracking-[0.16em] text-slate-500">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: statusColor(alertLevel) }}
          />
          {LEVEL_LABEL[currentLevel]}
        </span>
      </div>
    </nav>
  );
}

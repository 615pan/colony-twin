'use client';

/**
 * COLONY TWIN · 玻璃拟态数据面板（角色C）
 *
 * - 监听 globalStore.scene.currentLevel：PLANET / BASE / BUILDING / FLOOR / ROOM 五级各有独立指标组
 * - 桌面：右侧固定玻璃面板；移动端：底部抽屉（上滑展开 / 下滑收起）
 * - 开合状态写 globalStore.ui.panelVisible（A 的 HUD 只读不写）
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DrillLevel, statusColor } from '@/types/contracts';
import { useGlobalStore } from '@/store/globalStore';
import { useDataStore } from '@/store/useDataStore';
import type { AiSource } from '@/services/aiClient';
import AlertBanner from './AlertBanner';
import BuildingSparkline from './charts/BuildingSparkline';
import EnergyTrendChart from './charts/EnergyTrendChart';
import PersonnelPieChart from './charts/PersonnelPieChart';

const SOURCE_LABEL: Record<AiSource, string> = {
  glm: 'GLM-4-Flash',
  deepseek: 'DeepSeek',
  mock: '本地模拟',
};

const LEVEL_TAG: Record<DrillLevel, string> = {
  [DrillLevel.PLANET]: 'L0 · 行星总览',
  [DrillLevel.BASE]: 'L1 · 基地概览',
  [DrillLevel.BUILDING]: 'L2 · 建筑剖面',
  [DrillLevel.FLOOR]: 'L3 · 楼层剖面',
  [DrillLevel.ROOM]: 'L4 · 舱室实况',
};

function Section({
  title,
  extra,
  children,
}: {
  title: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[9px] tracking-[0.16em] text-slate-500">{title}</p>
        {extra}
      </div>
      {children}
    </div>
  );
}

export default function DataPanel() {
  const start = useDataStore((state) => state.start);
  const stop = useDataStore((state) => state.stop);
  const snapshot = useDataStore((state) => state.snapshot);
  const aiPrediction = useDataStore((state) => state.aiPrediction);
  const aiLoading = useDataStore((state) => state.aiLoading);
  const aiRounds = useDataStore((state) => state.aiRounds);
  const aiChain = useDataStore((state) => state.aiChain);
  const refreshAi = useDataStore((state) => state.refreshAi);

  const panelVisible = useGlobalStore((state) => state.ui.panelVisible);
  const setUI = useGlobalStore((state) => state.setUI);

  const [expanded, setExpanded] = useState(false);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    start();
    return () => stop();
  }, [start, stop]);

  if (!panelVisible) {
    return (
      <button
        type="button"
        onClick={() => setUI({ panelVisible: true })}
        className="pointer-events-auto fixed right-3 top-[52px] z-40 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] tracking-[0.18em] text-cyan-200 shadow-2xl backdrop-blur-xl transition-colors hover:bg-white/15"
        data-testid="UI_PANEL_OPEN"
      >
        数据面板
      </button>
    );
  }

  return (
    <section
      data-testid="UI_DATA_PANEL"
      data-level={snapshot.level}
      className={`pointer-events-auto fixed inset-x-0 bottom-0 z-40 flex max-h-[66vh] flex-col overflow-hidden rounded-t-2xl border border-white/20 bg-white/10 shadow-2xl backdrop-blur-xl transition-transform duration-300 ease-out md:inset-x-auto md:bottom-14 md:right-3 md:top-[52px] md:max-h-none md:w-[330px] md:translate-y-0 md:rounded-2xl ${
        expanded ? 'translate-y-0' : 'translate-y-[calc(100%-3.25rem)]'
      }`}
    >
      {/* 移动端不透明垫层：抽屉收起时压住底部提示文案，桌面端保持纯玻璃 */}
      <div className="pointer-events-none absolute inset-0 -z-10 rounded-t-2xl bg-[#05080f]/92 md:hidden" />

      {/* 移动端拖拽把手 */}
      <div
        className="flex shrink-0 cursor-grab touch-none flex-col items-center pt-1.5 md:hidden"
        onClick={() => setExpanded((value) => !value)}
        onTouchStart={(event) => {
          touchStartY.current = event.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(event) => {
          const startY = touchStartY.current;
          touchStartY.current = null;
          if (startY === null) return;
          const delta = (event.changedTouches[0]?.clientY ?? startY) - startY;
          if (delta < -28) setExpanded(true);
          else if (delta > 28) setExpanded(false);
        }}
        data-testid="UI_DRAWER_HANDLE"
      >
        <span className="h-1 w-10 rounded-full bg-white/30" />
      </div>

      {/* 头部 */}
      <header className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2 pt-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[9px] tracking-[0.18em] text-cyan-300/70">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inset-0 rounded-full bg-cyan-400/70" />
              <span className="relative h-1.5 w-1.5 rounded-full bg-cyan-400" />
            </span>
            LIVE · {LEVEL_TAG[snapshot.level]}
          </p>
          <h2 className="mt-0.5 truncate text-[13px] font-medium tracking-[0.08em] text-slate-100">
            {snapshot.targetName}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setUI({ panelVisible: false })}
          aria-label="收起数据面板"
          className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 text-[11px] text-slate-400 transition-colors hover:border-cyan-300/50 hover:text-cyan-200 md:flex"
          data-testid="UI_PANEL_CLOSE"
        >
          →
        </button>
      </header>

      {/* 内容 */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 pb-4 [scrollbar-width:thin]">
        <AlertBanner />

        {/* 指标卡 */}
        <div className="grid grid-cols-2 gap-2" data-testid="UI_METRIC_GRID">
          {snapshot.metrics.map((metric, index) => {
            const isLastOdd =
              snapshot.metrics.length % 2 === 1 && index === snapshot.metrics.length - 1;
            return (
              <div
                key={metric.key}
                className={`rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 ${
                  isLastOdd ? 'col-span-2' : ''
                }`}
                data-testid={`UI_METRIC_${metric.key}`}
              >
                <p className="text-[9px] tracking-[0.14em] text-slate-500">
                  {metric.label}
                </p>
                <p className="mt-0.5 flex items-baseline gap-1 font-mono">
                  <span className="text-[17px] leading-none text-slate-100">
                    {metric.value.toFixed(metric.digits)}
                  </span>
                  <span className="text-[9px] text-slate-500">{metric.unit}</span>
                </p>
                <p
                  className={`mt-0.5 font-mono text-[9px] ${
                    metric.trend === 0
                      ? 'text-slate-500'
                      : metric.trend > 0
                        ? 'text-emerald-300/70'
                        : 'text-amber-300/70'
                  }`}
                >
                  {metric.trend === 0
                    ? '· 稳定'
                    : `${metric.trend > 0 ? '▲' : '▼'} ${Math.abs(metric.trend).toFixed(2)}%`}
                </p>
              </div>
            );
          })}
        </div>

        {/* 能源趋势折线 */}
        <Section title={`${snapshot.energyLabel}（24h · 60 点）`}>
          <EnergyTrendChart
            series={snapshot.energySeries}
            unit={snapshot.energyUnit}
            label={snapshot.energyLabel}
          />
        </Section>

        {/* 人员分布饼图 */}
        <Section title={snapshot.pieTitle}>
          <PersonnelPieChart data={snapshot.pie} title={snapshot.pieTitle} />
        </Section>

        {/* 建筑能耗 sparkline */}
        <Section title={snapshot.sparkTitle}>
          <BuildingSparkline items={snapshot.spark} />
        </Section>

        {/* 状态列表：基地 → 建筑 / 建筑 → 楼层 / 楼层 → 房间 / 房间 → 设备 */}
        <Section title={snapshot.listTitle}>
          <ul className="space-y-1" data-testid="UI_STATUS_LIST">
            {snapshot.list.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: statusColor(item.status) }}
                />
                <span className="min-w-0 flex-1 truncate text-[11px] text-slate-300">
                  {item.name}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-slate-400">
                  {item.value.toFixed(1)} {item.unit}
                </span>
              </li>
            ))}
          </ul>
        </Section>

        {/* AI 预测 */}
        <Section
          title="AI 预测引擎"
          extra={
            <button
              type="button"
              onClick={() => void refreshAi()}
              disabled={aiLoading}
              className="rounded-full border border-white/15 px-2 py-0.5 text-[9px] tracking-[0.12em] text-slate-300 transition-colors hover:border-cyan-300/50 hover:text-cyan-200 disabled:opacity-40"
              data-testid="UI_AI_REFRESH"
            >
              {aiLoading ? '分析中…' : '立即预测'}
            </button>
          }
        >
          {aiPrediction ? (
            <div className="space-y-1" data-testid="UI_AI_CARD">
              <p className="flex items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: statusColor(aiPrediction.level) }}
                />
                <span
                  className="text-[10px] tracking-[0.14em]"
                  style={{ color: statusColor(aiPrediction.level) }}
                >
                  {SOURCE_LABEL[aiPrediction.source]}
                </span>
                <span className="text-[9px] text-slate-500">
                  第 {aiRounds} 轮 ·{' '}
                  {new Date(aiPrediction.at).toLocaleTimeString('zh-CN', {
                    hour12: false,
                  })}
                </span>
              </p>
              <p className="text-[11px] leading-relaxed text-slate-200">
                {aiPrediction.message}
              </p>
              {aiPrediction.advice && (
                <p className="text-[10px] leading-relaxed text-slate-400">
                  建议：{aiPrediction.advice}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[10px] text-slate-500">正在建立预测基线…</p>
          )}
          <p className="mt-1.5 border-t border-white/5 pt-1 text-[9px] leading-relaxed text-slate-600">
            链路：{aiChain}
          </p>
        </Section>
      </div>
    </section>
  );
}

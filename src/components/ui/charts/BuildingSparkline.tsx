'use client';

/**
 * COLONY TWIN · 建筑能耗 sparkline 组（角色C）
 * 每个条目一条无坐标轴的迷你折线，一眼看出「谁在飙升」
 */

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { ISparkSeries } from '@/services/dataSimulator';

const ReactECharts = dynamic(() => import('echarts-for-react'), {
  ssr: false,
  loading: () => <div className="h-full w-full" />,
});

interface IBuildingSparklineProps {
  items: ISparkSeries[];
}

function buildOption(item: ISparkSeries): EChartsOption {
  return {
    animation: false,
    grid: { left: 0, right: 0, top: 2, bottom: 2 },
    xAxis: { type: 'category', show: false, boundaryGap: false },
    yAxis: { type: 'value', show: false, scale: true },
    series: [
      {
        type: 'line',
        smooth: 0.4,
        showSymbol: false,
        silent: true,
        data: item.series,
        lineStyle: { width: 1.3, color: item.accent },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: `${item.accent}55` },
              { offset: 1, color: `${item.accent}00` },
            ],
          },
        },
      },
    ],
  };
}

function SparkRow({ item }: { item: ISparkSeries }) {
  const option = useMemo(() => buildOption(item), [item]);
  const first = item.series[0] ?? item.value;
  const delta = first === 0 ? 0 : ((item.value - first) / first) * 100;

  return (
    <li
      className="flex items-center gap-2"
      data-testid={`UI_SPARK_${item.id}`}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: item.accent }}
      />
      <span className="w-[52px] shrink-0 truncate text-[10px] text-slate-400">
        {item.name}
      </span>
      <span className="h-[22px] min-w-0 flex-1">
        <ReactECharts
          option={option}
          style={{ height: '100%', width: '100%' }}
          opts={{ renderer: 'svg' }}
          notMerge={false}
          lazyUpdate
        />
      </span>
      <span className="w-[46px] shrink-0 text-right font-mono text-[10px] text-slate-300">
        {item.value.toFixed(1)}
      </span>
      <span
        className={`w-[38px] shrink-0 text-right font-mono text-[9px] ${
          delta >= 0 ? 'text-emerald-300/80' : 'text-amber-300/80'
        }`}
      >
        {delta >= 0 ? '+' : ''}
        {delta.toFixed(1)}%
      </span>
    </li>
  );
}

export default function BuildingSparkline({ items }: IBuildingSparklineProps) {
  if (items.length === 0) {
    return <p className="text-[10px] text-slate-500">暂无能耗数据</p>;
  }

  return (
    <ul className="space-y-1" data-testid="UI_CHART_SPARKLINE_GROUP">
      {items.map((item) => (
        <SparkRow key={item.id} item={item} />
      ))}
    </ul>
  );
}

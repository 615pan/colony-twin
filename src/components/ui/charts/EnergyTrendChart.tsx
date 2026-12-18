'use client';

/**
 * COLONY TWIN · 能源趋势折线图（角色C）
 * 每 2s 追加一个点，滚动窗口 60 点（= ENERGY_WINDOW）
 */

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';

const ReactECharts = dynamic(() => import('echarts-for-react'), {
  ssr: false,
  loading: () => <div className="h-full w-full" />,
});

interface IEnergyTrendChartProps {
  series: number[];
  unit: string;
  label: string;
  /** 窗口总时长（小时），用于生成 X 轴时间刻度 */
  windowHours?: number;
}

export default function EnergyTrendChart({
  series,
  unit,
  label,
  windowHours = 24,
}: IEnergyTrendChartProps) {
  const option = useMemo<EChartsOption>(() => {
    const labels = (() => {
      const stepMs = (windowHours * 60 * 60 * 1000) / Math.max(1, series.length);
      const now = Date.now();
      return series.map((_, index) => {
        const offset = series.length - 1 - index;
        const date = new Date(now - offset * stepMs);
        return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
      });
    })();

    return {
      animation: false,
      grid: { left: 34, right: 6, top: 8, bottom: 16 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(8, 14, 26, 0.92)',
        borderColor: 'rgba(148, 163, 184, 0.25)',
        borderWidth: 1,
        padding: [6, 8],
        textStyle: { color: '#cbd5f5', fontSize: 10 },
        axisPointer: { type: 'line', lineStyle: { color: 'rgba(34, 211, 238, 0.4)' } },
        valueFormatter: (value) => `${Number(value).toFixed(2)} ${unit}`,
      },
      xAxis: {
        type: 'category',
        data: labels,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.18)' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#5b6b85',
          fontSize: 8,
          interval: Math.max(0, Math.floor(series.length / 4) - 1),
          hideOverlap: true,
        },
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitNumber: 2,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#5b6b85', fontSize: 8, margin: 4 },
        splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.08)' } },
      },
      series: [
        {
          name: label,
          type: 'line',
          smooth: 0.35,
          showSymbol: false,
          data: series,
          lineStyle: { width: 1.6, color: '#22d3ee', shadowColor: 'rgba(34,211,238,0.45)', shadowBlur: 8 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(34, 211, 238, 0.32)' },
                { offset: 1, color: 'rgba(34, 211, 238, 0)' },
              ],
            },
          },
        },
      ],
    };
  }, [series, unit, label, windowHours]);

  return (
    <div className="h-[112px] w-full" data-testid="UI_CHART_ENERGY_TREND">
      <ReactECharts
        option={option}
        style={{ height: '100%', width: '100%' }}
        opts={{ renderer: 'canvas' }}
        notMerge={false}
        lazyUpdate
      />
    </div>
  );
}

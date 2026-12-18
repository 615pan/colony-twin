'use client';

/**
 * COLONY TWIN · 人员分布饼图（角色C）
 * 展示当前范围内各基地 / 各建筑的人员占比
 */

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { IPieSlice } from '@/services/dataSimulator';

const ReactECharts = dynamic(() => import('echarts-for-react'), {
  ssr: false,
  loading: () => <div className="h-full w-full" />,
});

interface IPersonnelPieChartProps {
  data: IPieSlice[];
  title: string;
}

export default function PersonnelPieChart({ data, title }: IPersonnelPieChartProps) {
  const option = useMemo<EChartsOption>(() => {
    const total = data.reduce((sum, slice) => sum + slice.value, 0);

    return {
      animation: false,
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(8, 14, 26, 0.92)',
        borderColor: 'rgba(148, 163, 184, 0.25)',
        borderWidth: 1,
        padding: [6, 8],
        textStyle: { color: '#cbd5f5', fontSize: 10 },
        formatter: (params) => {
          const item = Array.isArray(params) ? params[0] : params;
          const value = Number(item.value ?? 0);
          const percent = total === 0 ? 0 : (value / total) * 100;
          return `${item.name}<br/>${value} 人 · ${percent.toFixed(1)}%`;
        },
      },
      legend: {
        orient: 'vertical',
        right: 0,
        top: 'middle',
        itemWidth: 6,
        itemHeight: 6,
        itemGap: 6,
        icon: 'circle',
        textStyle: { color: '#8b9bb4', fontSize: 9 },
      },
      series: [
        {
          name: title,
          type: 'pie',
          radius: ['46%', '72%'],
          center: ['34%', '50%'],
          avoidLabelOverlap: true,
          padAngle: 2,
          itemStyle: { borderRadius: 3, borderColor: 'rgba(4, 6, 13, 0.6)', borderWidth: 1 },
          label: { show: false },
          labelLine: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          data: data.map((slice) => ({
            name: slice.name,
            value: slice.value,
            itemStyle: { color: slice.color },
          })),
        },
      ],
    };
  }, [data, title]);

  return (
    <div className="h-[104px] w-full" data-testid="UI_CHART_PERSONNEL_PIE">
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

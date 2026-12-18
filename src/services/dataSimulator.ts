/**
 * COLONY TWIN · 数据模拟引擎（角色C）
 * 名称空间：UI_ / AI_
 *
 * 设计要点：
 * 1. 每 2s 一个 tick；数值 = base × (1 + 0.05 × wave(tick, phase))，
 *    wave 由三组不同频率的正弦叠加而成，|wave| ≤ 1，因此波动幅度严格 ≤ ±5%。
 * 2. 相位由目标 id 的 FNV-1a 哈希决定 —— 同一节点每次刷新相位一致（不闪跳），
 *    不同节点之间的曲线互不同步（不会「所有数字一起动」）。
 * 3. 历史曲线不做「累积状态」，而是用 tick 反推：第 i 个点 = tick - (N-1) + i。
 *    好处：切换层级/刷新组件后台账天然一致，无需在 store 里维护数组。
 * 4. 不引第三方噪声库（题目明确不需要真 Perlin）。
 */

import {
  COLONY,
  DrillLevel,
  LEVEL_LABEL,
  worstStatus,
  type AlertLevel,
  type IBase,
  type IBuilding,
  type IFloor,
  type IRoom,
} from '@/types/contracts';

/* ------------------------------------------------------------------ *
 * 常量
 * ------------------------------------------------------------------ */

/** 数据刷新周期（毫秒） */
export const SIM_TICK_MS = 2000;

/** 能源趋势折线图的滚动窗口点数 */
export const ENERGY_WINDOW = 60;

/** 建筑能耗 sparkline 的窗口点数 */
export const SPARK_WINDOW = 20;

/** 单个 tick 的最大相对波动（严格 ≤ 5%） */
export const MAX_SWING = 0.05;

/* ------------------------------------------------------------------ *
 * 类型
 * ------------------------------------------------------------------ */

export interface IMetric {
  key: string;
  label: string;
  value: number;
  unit: string;
  digits: number;
  /** 相对上一个 tick 的变化率（百分比，可正可负） */
  trend: number;
}

export interface IListItem {
  id: string;
  name: string;
  value: number;
  unit: string;
  status: AlertLevel;
  accent: string;
}

export interface ISparkSeries {
  id: string;
  name: string;
  accent: string;
  series: number[];
  value: number;
}

export interface IPieSlice {
  name: string;
  value: number;
  color: string;
}

export interface ISimSnapshot {
  tick: number;
  timestamp: number;
  level: DrillLevel;
  levelLabel: string;
  targetId: string | null;
  targetName: string;
  metrics: IMetric[];
  listTitle: string;
  list: IListItem[];
  energySeries: number[];
  energyUnit: string;
  energyLabel: string;
  pieTitle: string;
  pie: IPieSlice[];
  sparkTitle: string;
  spark: ISparkSeries[];
  health: number;
  personCount: number;
}

/* ------------------------------------------------------------------ *
 * 纯数学：正弦叠加 + 稳定哈希
 * ------------------------------------------------------------------ */

/** 三组频率叠加，权重和为 1，因此返回值落在 [-1, 1] */
export function waveAt(tick: number, phase: number): number {
  return (
    0.5 * Math.sin(tick * 0.52 + phase) +
    0.3 * Math.sin(tick * 1.17 + phase * 1.7) +
    0.2 * Math.sin(tick * 2.31 + phase * 2.9)
  );
}

/** FNV-1a → [0,1)，用于给每个节点一个稳定的相位与基准偏移 */
export function seededUnit(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 100000) / 100000;
}

function phaseOf(seed: string): number {
  return seededUnit(seed) * Math.PI * 2;
}

/** 稳定偏移：让不同基地/房间的基准值有差异（静态，不随时间变化） */
function stableOffset(seed: string, ratio = 0.12): number {
  return 1 + (seededUnit(`${seed}#offset`) - 0.5) * 2 * ratio;
}

/** 带正弦波动的数值 */
function fluctuate(base: number, seed: string, tick: number): number {
  return base * (1 + MAX_SWING * waveAt(tick, phaseOf(seed)));
}

function round(value: number, digits: number): number {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
}

/* ------------------------------------------------------------------ *
 * 拓扑定位：从任意节点 id 反查 base / building / floor / room
 * ------------------------------------------------------------------ */

export interface ILocation {
  base: IBase | null;
  building: IBuilding | null;
  floor: IFloor | null;
  room: IRoom | null;
}

const EMPTY_LOCATION: ILocation = {
  base: null,
  building: null,
  floor: null,
  room: null,
};

export function locate(targetId: string | null): ILocation {
  if (!targetId) return EMPTY_LOCATION;

  for (const base of COLONY.bases) {
    if (base.id === targetId) return { ...EMPTY_LOCATION, base };
    for (const building of base.buildings) {
      if (building.id === targetId) return { ...EMPTY_LOCATION, base, building };
      for (const floor of building.floors) {
        if (floor.id === targetId) return { ...EMPTY_LOCATION, base, building, floor };
        for (const room of floor.rooms) {
          if (room.id === targetId) {
            return { base, building, floor, room };
          }
        }
      }
    }
  }
  return EMPTY_LOCATION;
}

/** 当前层级所属的基地：PLANET 为 null */
export function activeBase(targetId: string | null): IBase | null {
  return locate(targetId).base;
}

/* ------------------------------------------------------------------ *
 * 各层级的数据定义
 * 每级：指标（base/单位/小数位）、能源曲线基准、列表语义
 * ------------------------------------------------------------------ */

interface IMetricSpec {
  key: string;
  label: string;
  base: number;
  unit: string;
  digits: number;
  /** 基准值是否随节点 id 做静态偏移（默认 true） */
  seeded?: boolean;
  /** 是否参与正弦波动（默认 true；基地数这类常量应设 false） */
  dynamic?: boolean;
  /** 绝对取值上限，避免百分比类指标越界（如健康度 > 100%） */
  clamp?: [number, number];
}

interface ILevelSpec {
  metrics: IMetricSpec[];
  energyBase: number;
  energyUnit: string;
  energyLabel: string;
  listTitle: string;
  sparkTitle: string;
  pieTitle: string;
}

const LEVEL_SPECS: Record<DrillLevel, ILevelSpec> = {
  [DrillLevel.PLANET]: {
    metrics: [
      { key: 'population', label: '总人口', base: 1284, unit: '人', digits: 0 },
      { key: 'energy', label: '总能源', base: 4.82, unit: 'GW', digits: 2 },
      { key: 'bases', label: '基地数', base: COLONY.bases.length, unit: '座', digits: 0, seeded: false, dynamic: false },
      { key: 'health', label: '全局健康度', base: 94.6, unit: '%', digits: 1, seeded: false, clamp: [0, 100] },
    ],
    energyBase: 4820,
    energyUnit: 'MW',
    energyLabel: '全球能源趋势',
    listTitle: '基地状态',
    sparkTitle: '各基地能耗',
    pieTitle: '人口分布',
  },
  [DrillLevel.BASE]: {
    metrics: [
      { key: 'energy', label: '能源', base: 92.4, unit: 'kW', digits: 1 },
      { key: 'oxygen', label: '氧气', base: 21.3, unit: '%', digits: 1, clamp: [0, 100] },
      { key: 'personnel', label: '人员', base: 148, unit: '人', digits: 0 },
    ],
    energyBase: 92.4,
    energyUnit: 'kW',
    energyLabel: '基地能源趋势',
    listTitle: '建筑状态',
    sparkTitle: '各建筑能耗',
    pieTitle: '人员分布',
  },
  [DrillLevel.BUILDING]: {
    metrics: [
      { key: 'load', label: '电力负载', base: 38.6, unit: 'kW', digits: 1 },
      { key: 'oxygen', label: '氧气', base: 20.8, unit: '%', digits: 1, clamp: [0, 100] },
      { key: 'personnel', label: '人员', base: 42, unit: '人', digits: 0 },
    ],
    energyBase: 38.6,
    energyUnit: 'kW',
    energyLabel: '建筑能源趋势',
    listTitle: '楼层状态',
    sparkTitle: '各楼层能耗',
    pieTitle: '人员分布',
  },
  [DrillLevel.FLOOR]: {
    metrics: [
      { key: 'load', label: '楼层负载', base: 12.4, unit: 'kW', digits: 1 },
      { key: 'temperature', label: '温度', base: 22.6, unit: '°C', digits: 1 },
      { key: 'personnel', label: '人员', base: 14, unit: '人', digits: 0 },
    ],
    energyBase: 12.4,
    energyUnit: 'kW',
    energyLabel: '楼层能源趋势',
    listTitle: '房间状态',
    sparkTitle: '各房间能耗',
    pieTitle: '人员分布',
  },
  [DrillLevel.ROOM]: {
    metrics: [
      { key: 'temperature', label: '温度', base: 22.4, unit: '°C', digits: 1 },
      { key: 'pressure', label: '气压', base: 101.2, unit: 'kPa', digits: 1 },
      { key: 'oxygen', label: '氧气', base: 20.9, unit: '%', digits: 1, clamp: [0, 100] },
      { key: 'personnel', label: '人员', base: 4, unit: '人', digits: 0 },
    ],
    energyBase: 3.24,
    energyUnit: 'kW',
    energyLabel: '房间能源趋势',
    listTitle: '设备状态',
    sparkTitle: '各楼层能耗',
    pieTitle: '人员分布',
  },
};

const ROOM_DEVICES = ['生命维持', '照明阵列', '数据终端', '空气循环泵'] as const;

/* ------------------------------------------------------------------ *
 * 快照构建
 * ------------------------------------------------------------------ */

function buildMetrics(
  level: DrillLevel,
  targetId: string | null,
  tick: number,
): IMetric[] {
  const spec = LEVEL_SPECS[level];
  const seedKey = targetId ?? `level-${level}`;

  return spec.metrics.map((metric) => {
    // 真实拓扑里的基准值优先（房间温度/氧气取自 contracts.ts 的 COLONY）
    const base = resolveBase(metric, level, targetId, seedKey);
    if (metric.dynamic === false) {
      return {
        key: metric.key,
        label: metric.label,
        value: round(base, metric.digits),
        unit: metric.unit,
        digits: metric.digits,
        trend: 0,
      };
    }

    const current = clampValue(fluctuate(base, `${seedKey}:${metric.key}`, tick), metric.clamp);
    const previous = clampValue(fluctuate(base, `${seedKey}:${metric.key}`, tick - 1), metric.clamp);
    const trend = previous === 0 ? 0 : ((current - previous) / previous) * 100;

    return {
      key: metric.key,
      label: metric.label,
      value: round(current, metric.digits),
      unit: metric.unit,
      digits: metric.digits,
      trend: round(trend, 2),
    };
  });
}

function clampValue(value: number, range?: [number, number]): number {
  if (!range) return value;
  return Math.min(range[1], Math.max(range[0], value));
}

function resolveBase(
  metric: IMetricSpec,
  level: DrillLevel,
  targetId: string | null,
  seedKey: string,
): number {
  const location = level === DrillLevel.ROOM || metric.key === 'oxygen' || metric.key === 'temperature'
    ? locate(targetId)
    : EMPTY_LOCATION;

  if (metric.key === 'temperature' && location.room) {
    return location.room.temperature * stableOffset(seedKey, 0.04);
  }
  if (metric.key === 'oxygen' && location.room) {
    return location.room.oxygen * stableOffset(seedKey, 0.02);
  }
  if (metric.seeded === false) return metric.base;
  return metric.base * stableOffset(seedKey);
}

function buildEnergySeries(base: number, seed: string, tick: number): number[] {
  const series: number[] = [];
  for (let i = 0; i < ENERGY_WINDOW; i += 1) {
    const t = tick - (ENERGY_WINDOW - 1) + i;
    series.push(round(fluctuate(base, seed, t), 3));
  }
  return series;
}

/** 生成某个节点的迷你曲线（各建筑/各楼层/各房间的能耗） */
function sparkFor(
  items: { id: string; name: string; accent: string; base: number }[],
  tick: number,
): ISparkSeries[] {
  return items.map((item) => {
    const series: number[] = [];
    for (let i = 0; i < SPARK_WINDOW; i += 1) {
      const t = tick - (SPARK_WINDOW - 1) + i;
      series.push(round(fluctuate(item.base, `${item.id}:spark`, t), 2));
    }
    return {
      id: item.id,
      name: item.name,
      accent: item.accent,
      series,
      value: series[series.length - 1],
    };
  });
}

function buildPie(level: DrillLevel, location: ILocation, tick: number): IPieSlice[] {
  if (level === DrillLevel.PLANET) {
    return COLONY.bases.map((base) => ({
      name: base.name,
      value: Math.round(fluctuate(428, `${base.id}:pop`, tick)),
      color: base.color,
    }));
  }

  const base = location.base ?? COLONY.bases[0];
  const total = 148;
  return base.buildings.map((building, index) => ({
    name: building.name,
    value: Math.round(
      fluctuate(total * (0.1 + seededUnit(`${building.id}:share`) * 0.16), `${building.id}:pop`, tick),
    ),
    color: building.accent ?? ['#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#f472b6'][index],
  }));
}

function buildList(level: DrillLevel, location: ILocation, tick: number): IListItem[] {
  if (level === DrillLevel.PLANET) {
    return COLONY.bases.map((base) => {
      const status = base.buildings.reduce<AlertLevel>(
        (acc, building) => worstStatus(acc, building.status),
        'green',
      );
      return {
        id: base.id,
        name: base.name,
        value: round(fluctuate(92, `${base.id}:load`, tick), 1),
        unit: 'kW',
        status,
        accent: base.color,
      };
    });
  }

  if (level === DrillLevel.BASE && location.base) {
    return location.base.buildings.map((building) => ({
      id: building.id,
      name: building.name,
      value: round(fluctuate(38.6, `${building.id}:load`, tick), 1),
      unit: 'kW',
      status: building.status,
      accent: building.accent,
    }));
  }

  if (level === DrillLevel.BUILDING && location.building) {
    return location.building.floors.map((floor) => ({
      id: floor.id,
      name: floor.name,
      value: round(fluctuate(12.4, `${floor.id}:load`, tick), 1),
      unit: 'kW',
      status: floor.rooms.reduce<AlertLevel>(
        (acc, room) => worstStatus(acc, room.status),
        'green',
      ),
      accent: location.building?.accent ?? '#38bdf8',
    }));
  }

  if (level === DrillLevel.FLOOR && location.floor) {
    return location.floor.rooms.map((room) => ({
      id: room.id,
      name: room.name,
      value: round(fluctuate(room.power * 0.12, `${room.id}:load`, tick), 1),
      unit: 'kW',
      status: room.status,
      accent: location.building?.accent ?? '#38bdf8',
    }));
  }

  // ROOM：设备状态（数值 = 设备健康度 %）
  const accent = location.building?.accent ?? '#38bdf8';
  return ROOM_DEVICES.map((name, index) => {
    const seed = `${location.room?.id ?? 'room'}:dev${index}`;
    const deviceHealth = fluctuate(92 - index * 5, seed, tick);
    const status: AlertLevel =
      deviceHealth < 74 ? 'red' : deviceHealth < 82 ? 'yellow' : 'green';
    return {
      id: `${location.room?.id ?? 'room'}-dev${index + 1}`,
      name,
      value: round(deviceHealth, 0),
      unit: '%',
      status,
      accent,
    };
  });
}

function buildSparkItems(
  level: DrillLevel,
  location: ILocation,
): { id: string; name: string; accent: string; base: number }[] {
  if (level === DrillLevel.PLANET) {
    return COLONY.bases.map((base) => ({
      id: base.id,
      name: base.name,
      accent: base.color,
      base: 1600,
    }));
  }
  const base = location.base ?? COLONY.bases[0];
  if (level === DrillLevel.ROOM && location.building) {
    return location.building.floors.map((floor) => ({
      id: floor.id,
      name: floor.name,
      accent: base.color,
      base: 12.4,
    }));
  }
  return base.buildings.map((building) => ({
    id: building.id,
    name: building.name,
    accent: building.accent,
    base: 38.6,
  }));
}

export function buildSnapshot(
  level: DrillLevel,
  targetId: string | null,
  tick: number,
): ISimSnapshot {
  const spec = LEVEL_SPECS[level];
  const location = locate(targetId);
  const seedKey = targetId ?? `level-${level}`;
  const metrics = buildMetrics(level, targetId, tick);

  const overload = COLONY.bases.reduce<number>((acc, base) => {
    return (
      acc +
      base.buildings.reduce<number>(
        (sum, building) => sum + (building.status === 'red' ? 1 : building.status === 'yellow' ? 0.4 : 0),
        0,
      )
    );
  }, 0);

  // PLANET 层直接用指标卡里的「全局健康度」，其余层级用拓扑推算值
  const healthMetric = metrics.find((metric) => metric.key === 'health');
  const health = healthMetric
    ? healthMetric.value
    : round(
        Math.min(
          99.4,
          Math.max(58, 97.2 - overload * 1.6 + 1.4 * waveAt(tick, 1.31)),
        ),
        1,
      );

  const energyBase = spec.energyBase * stableOffset(seedKey, 0.08);
  const personMetric = metrics.find((metric) => metric.key === 'personnel');
  const targetName = location.room?.name
    ?? location.floor?.name
    ?? location.building?.name
    ?? location.base?.name
    ?? COLONY.code;

  return {
    tick,
    timestamp: Date.now(),
    level,
    levelLabel: LEVEL_LABEL[level],
    targetId,
    targetName,
    metrics,
    listTitle: spec.listTitle,
    list: buildList(level, location, tick),
    energySeries: buildEnergySeries(energyBase, `${seedKey}:energy`, tick),
    energyUnit: spec.energyUnit,
    energyLabel: spec.energyLabel,
    pieTitle: spec.pieTitle,
    pie: buildPie(level, location, tick),
    sparkTitle: spec.sparkTitle,
    spark: sparkFor(buildSparkItems(level, location), tick),
    health,
    personCount: Math.round(personMetric?.value ?? 0),
  };
}

/* ------------------------------------------------------------------ *
 * 引擎：唯一持有 setInterval 的地方
 * ------------------------------------------------------------------ */

export interface ISimFrame {
  tick: number;
  timestamp: number;
}

type SimListener = (frame: ISimFrame) => void;

export class ColonySimulator {
  private timer: ReturnType<typeof setInterval> | null = null;

  private tick = 0;

  private readonly listeners = new Set<SimListener>();

  get currentTick(): number {
    return this.tick;
  }

  /** 订阅 tick；订阅时立刻回调一次，保证 UI 首帧就有数据 */
  subscribe(listener: SimListener): () => void {
    this.listeners.add(listener);
    listener({ tick: this.tick, timestamp: Date.now() });
    return () => {
      this.listeners.delete(listener);
    };
  }

  start(): void {
    if (this.timer !== null) return;
    this.timer = setInterval(() => {
      this.tick += 1;
      const frame: ISimFrame = { tick: this.tick, timestamp: Date.now() };
      this.listeners.forEach((listener) => {
        try {
          listener(frame);
        } catch (error) {
          console.error('[dataSimulator] tick 回调异常:', error);
        }
      });
    }, SIM_TICK_MS);
  }

  stop(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  get running(): boolean {
    return this.timer !== null;
  }
}

export const simulator = new ColonySimulator();

/** 面板展示用：把快照压成给 AI 的精简状态（避免把 180 个房间全塞进 prompt） */
export function toAiStatePayload(snapshot: ISimSnapshot): Record<string, unknown> {
  return {
    colony: COLONY.code,
    level: snapshot.levelLabel,
    target: snapshot.targetName,
    metrics: snapshot.metrics.map((metric) => ({
      name: metric.label,
      value: metric.value,
      unit: metric.unit,
      trend: metric.trend,
    })),
    energyTrend: snapshot.energySeries.slice(-8),
    health: snapshot.health,
    list: snapshot.list.map((item) => ({
      name: item.name,
      value: item.value,
      unit: item.unit,
      status: item.status,
    })),
  };
}

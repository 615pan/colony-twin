/**
 * COLONY TWIN · 共享契约层
 * 归属：只读共享文件（A / B / C / D 均可读，任何人不许改）
 * 修改需全员同步；此文件中的类型即模块间的接口定义
 */

/* ------------------------------------------------------------------ *
 * 1. 下钻层级
 * ------------------------------------------------------------------ */

export enum DrillLevel {
  PLANET = 0,
  BASE = 1,
  BUILDING = 2,
  FLOOR = 3,
  ROOM = 4,
}

export const DRILL_MAX_LEVEL = DrillLevel.ROOM;

export const LEVEL_LABEL: Record<DrillLevel, string> = {
  [DrillLevel.PLANET]: '星球',
  [DrillLevel.BASE]: '基地',
  [DrillLevel.BUILDING]: '建筑',
  [DrillLevel.FLOOR]: '楼层',
  [DrillLevel.ROOM]: '房间',
};

/* ------------------------------------------------------------------ *
 * 2. 三段全局状态（globalStore 合并存放）
 * ------------------------------------------------------------------ */

export type AlertLevel = 'green' | 'yellow' | 'red';
export type InteractionMode = 'IDLE' | 'FOCUS' | 'TRANSITION';
export type Vec3 = [number, number, number];

export interface ISceneState {
  currentLevel: DrillLevel;
  focusTarget: string | null;
  drillPath: string[];
}

export interface IUIState {
  panelVisible: boolean;
  activeTab: string;
  alertLevel: AlertLevel;
}

export interface IInteractionState {
  mode: InteractionMode;
}

/* ------------------------------------------------------------------ *
 * 3. 事件总线契约
 * ------------------------------------------------------------------ */

export const EVENTS = {
  DRILL_IN: 'DRILL_IN',
  DRILL_OUT: 'DRILL_OUT',
  HOVER_ENTER: 'HOVER_ENTER',
  HOVER_EXIT: 'HOVER_EXIT',
  ALERT_TRIGGER: 'ALERT_TRIGGER',
  LOADING_PROGRESS: 'LOADING_PROGRESS',
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

export interface IEventPayloadMap {
  DRILL_IN: { level: DrillLevel; targetId: string; path: string[] };
  DRILL_OUT: { level: DrillLevel; targetId: string | null; path: string[] };
  HOVER_ENTER: { id: string; level: DrillLevel };
  HOVER_EXIT: { id: string; level: DrillLevel };
  ALERT_TRIGGER: { id: string; level: AlertLevel; message: string };
  LOADING_PROGRESS: { level: DrillLevel; progress: number };
}

/* ------------------------------------------------------------------ *
 * 4. 命名空间（强制）
 *    SCENE_ → 角色A | FX_ → 角色B | UI_ / AI_ → 角色C | INTERACT_ → 角色D
 *    用途：three.js object.name、DOM id、data-testid、自定义事件名
 * ------------------------------------------------------------------ */

export const NAMESPACE = {
  A: 'SCENE_',
  B: 'FX_',
  C: 'UI_',
  D: 'INTERACT_',
} as const;

/* ------------------------------------------------------------------ *
 * 5. 殖民地数据拓扑（Planet → Base → Building → Floor → Room）
 *    全程序化生成，无任何外部资源
 * ------------------------------------------------------------------ */

export type BuildingKind = 'cylinder' | 'box' | 'cone' | 'octahedron' | 'torus';

export interface IRoom {
  id: string;
  name: string;
  status: AlertLevel;
  temperature: number;
  power: number;
  oxygen: number;
}

export interface IFloor {
  id: string;
  name: string;
  level: number;
  rooms: IRoom[];
}

export interface IBuilding {
  id: string;
  name: string;
  kind: BuildingKind;
  accent: string;
  status: AlertLevel;
  floors: IFloor[];
}

export interface IBase {
  id: string;
  name: string;
  color: string;
  position: Vec3;
  buildings: IBuilding[];
}

export interface IColony {
  name: string;
  code: string;
  bases: IBase[];
}

const STATUS_COLORS: Record<AlertLevel, string> = {
  green: '#34d399',
  yellow: '#fbbf24',
  red: '#f87171',
};

export function statusColor(status: AlertLevel): string {
  return STATUS_COLORS[status];
}

const STATUS_RANK: Record<AlertLevel, number> = { green: 0, yellow: 1, red: 2 };

export function worstStatus(a: AlertLevel, b: AlertLevel): AlertLevel {
  return STATUS_RANK[a] >= STATUS_RANK[b] ? a : b;
}

/** 确定性状态分布：保证演示时既有正常区域也有告警区域 */
function statusFromSeed(seed: number): AlertLevel {
  const m = seed % 11;
  if (m === 0) return 'red';
  if (m === 4 || m === 7) return 'yellow';
  return 'green';
}

/** 经纬度 → 球面坐标（星球半径 5） */
function onSphere(lat: number, lon: number, radius = 5.06): Vec3 {
  const phi = (lat * Math.PI) / 180;
  const theta = (lon * Math.PI) / 180;
  return [
    radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.sin(phi),
    radius * Math.cos(phi) * Math.cos(theta),
  ];
}

const BASE_TEMPLATES = [
  { id: 'base-alpha', name: '基地Alpha', color: '#38bdf8', lat: 34, lon: 22 },
  { id: 'base-beta', name: '基地Beta', color: '#a78bfa', lat: -22, lon: 126 },
  { id: 'base-gamma', name: '基地Gamma', color: '#34d399', lat: 8, lon: -84 },
] as const;

const BUILDING_TEMPLATES = [
  { kind: 'cylinder', name: '反应堆', accent: '#38bdf8' },
  { kind: 'box', name: '生态舱', accent: '#34d399' },
  { kind: 'cone', name: '指挥塔', accent: '#a78bfa' },
  { kind: 'octahedron', name: '机库', accent: '#fbbf24' },
  { kind: 'torus', name: '水循环', accent: '#f472b6' },
] as const;

const ROOM_TEMPLATES = ['主控室', '能源舱', '气闸区', '储备间'] as const;

function createColony(): IColony {
  const bases: IBase[] = BASE_TEMPLATES.map((base, baseIndex) => {
    const buildings: IBuilding[] = BUILDING_TEMPLATES.map((tpl, buildingIndex) => {
      const floors: IFloor[] = [1, 2, 3].map((floorNo) => {
        const rooms: IRoom[] = ROOM_TEMPLATES.map((roomName, roomIndex) => {
          const seed =
            baseIndex * 31 + buildingIndex * 17 + floorNo * 5 + roomIndex * 3;
          return {
            id: `${base.id}-b${buildingIndex + 1}-f${floorNo}-r${roomIndex + 1}`,
            name: roomName,
            status: statusFromSeed(seed),
            temperature: 18 + (seed % 14),
            power: 38 + ((seed * 7) % 62),
            oxygen: 87 + (seed % 13),
          };
        });
        return {
          id: `${base.id}-b${buildingIndex + 1}-f${floorNo}`,
          name: `${floorNo}F`,
          level: floorNo,
          rooms,
        };
      });

      const status = floors.reduce<AlertLevel>(
        (acc, floor) =>
          floor.rooms.reduce<AlertLevel>((s, room) => worstStatus(s, room.status), acc),
        'green',
      );

      return {
        id: `${base.id}-b${buildingIndex + 1}`,
        name: tpl.name,
        kind: tpl.kind,
        accent: tpl.accent,
        status,
        floors,
      };
    });

    return {
      id: base.id,
      name: base.name,
      color: base.color,
      position: onSphere(base.lat, base.lon),
      buildings,
    };
  });

  return { name: 'COLONY TWIN', code: 'KEPLER-442b', bases };
}

export const COLONY: IColony = createColony();

/* ------------------------------------------------------------------ *
 * 6. 节点索引（面包屑 / 告警 / 数据面板按 id 反查）
 * ------------------------------------------------------------------ */

export interface INodeRef {
  id: string;
  name: string;
  level: DrillLevel;
  status: AlertLevel;
  parentId: string | null;
}

const NODE_INDEX = new Map<string, INodeRef>();

COLONY.bases.forEach((base) => {
  NODE_INDEX.set(base.id, {
    id: base.id,
    name: base.name,
    level: DrillLevel.BASE,
    status: base.buildings.reduce<AlertLevel>(
      (acc, building) => worstStatus(acc, building.status),
      'green',
    ),
    parentId: null,
  });

  base.buildings.forEach((building) => {
    NODE_INDEX.set(building.id, {
      id: building.id,
      name: building.name,
      level: DrillLevel.BUILDING,
      status: building.status,
      parentId: base.id,
    });

    building.floors.forEach((floor) => {
      NODE_INDEX.set(floor.id, {
        id: floor.id,
        name: floor.name,
        level: DrillLevel.FLOOR,
        status: floor.rooms.reduce<AlertLevel>(
          (acc, room) => worstStatus(acc, room.status),
          'green',
        ),
        parentId: building.id,
      });

      floor.rooms.forEach((room) => {
        NODE_INDEX.set(room.id, {
          id: room.id,
          name: room.name,
          level: DrillLevel.ROOM,
          status: room.status,
          parentId: floor.id,
        });
      });
    });
  });
});

export function findNode(id: string | null): INodeRef | null {
  if (!id) return null;
  return NODE_INDEX.get(id) ?? null;
}

/* ------------------------------------------------------------------ *
 * 7. 相机位姿（每级一组，索引 = DrillLevel，长度必须为 5）
 * ------------------------------------------------------------------ */

export interface ICameraPose {
  position: Vec3;
  lookAt: Vec3;
  /** 该层级内容半径，用于竖屏自动拉远；0 表示不做适配（房间内部保持贴近） */
  fitRadius: number;
}

export const CAMERA_POSITIONS: [
  ICameraPose,
  ICameraPose,
  ICameraPose,
  ICameraPose,
  ICameraPose,
] = [
  // PLANET：远观整颗星球
  { position: [0, 4.6, 17.6], lookAt: [0, 0.4, 0], fitRadius: 6.4 },
  // BASE：俯视基地与 5 座建筑
  { position: [0, 8.6, 11.8], lookAt: [0, 1.4, 0], fitRadius: 6.5 },
  // BUILDING：斜侧视角看楼层剖面
  { position: [8.8, 7.6, 9.8], lookAt: [0, 2.6, 0], fitRadius: 5.2 },
  // FLOOR：俯视房间平面
  { position: [0, 9.6, 10.4], lookAt: [0, 0.4, 0], fitRadius: 4.8 },
  // ROOM：贴近房间内部
  { position: [0, 2.9, 7.4], lookAt: [0, 1.0, 0], fitRadius: 0 },
];

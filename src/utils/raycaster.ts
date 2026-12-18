/**
 * COLONY TWIN · 射线拾取单例（角色D独占）
 * 归属：src/utils/raycaster.ts
 *
 * 职责：
 *   1. 持有唯一的 THREE.Raycaster 与「相机 / 场景 / 画布」引用（由 INTERACT_PointerProbe 注入）
 *   2. 按客户端坐标拾取「可下钻节点」，并把 three 对象名反解成契约里的节点 id
 *   3. 用图层（layers）过滤：只有被标记为 INTERACT_PICK_LAYER 的场景层网格参与拾取，
 *      粒子层 / 后处理层 / DOM（Html）层全部跳过，避免 10 万粒子吃掉每帧的拾取预算
 *
 * 对象名约定（来自角色A的 scene/，只读不改）：
 *   SCENE_base_marker_<baseId>      L0 星球上的基地标记      → 节点层级 BASE
 *   SCENE_building_<buildingId>     L1 基地里的建筑          → 节点层级 BUILDING
 *   SCENE_floor_<floorId>           L2 建筑里的楼层板        → 节点层级 FLOOR
 *   SCENE_room_<roomId>             L3 楼层里的房间色块      → 节点层级 ROOM
 * 容器组（SCENE_building_section_* / SCENE_floor_plan_* / SCENE_room_interior_*）不是点击目标，向上穿透。
 */

import * as THREE from 'three';
import {
  DrillLevel,
  NAMESPACE,
  findNode,
  type Vec3,
} from '@/types/contracts';

/** 拾取专用图层：只标记可下钻网格，避免与粒子 / 特效争抢 */
export const INTERACT_PICK_LAYER = 1;

export interface INTERACT_RaycastContext {
  camera: THREE.Camera;
  scene: THREE.Scene;
  domElement: HTMLCanvasElement;
}

export interface INTERACT_PickResult {
  /** 契约节点 id，可直接喂给 useDrillStore.drillIn / findNode */
  nodeId: string;
  /** 该节点在拓扑中的层级（findNode().level） */
  nodeLevel: DrillLevel;
  /** 拾取点世界坐标 */
  point: Vec3;
  /** 命中网格的近似世界半径，用于画悬停高亮壳 */
  radius: number;
  /** 相机到命中点的距离 */
  distance: number;
}

interface INTERACT_NamedNode {
  id: string;
  nodeLevel: DrillLevel;
}

const PREFIX = NAMESPACE.A;

/** 把 three 对象名解析成契约节点；容器组 / 非 SCENE_ 对象返回 null */
function parseIntersectName(name: string): INTERACT_NamedNode | null {
  if (!name.startsWith(PREFIX)) return null;
  const rest = name.slice(PREFIX.length);

  if (rest.startsWith('base_marker_')) {
    return { id: rest.slice('base_marker_'.length), nodeLevel: DrillLevel.BASE };
  }
  // 容器组：向上继续找真正的可点击祖先
  if (rest.startsWith('building_section_')) return null;
  if (rest.startsWith('building_')) {
    return { id: rest.slice('building_'.length), nodeLevel: DrillLevel.BUILDING };
  }
  if (rest.startsWith('floor_plan_')) return null;
  if (rest.startsWith('floor_')) {
    return { id: rest.slice('floor_'.length), nodeLevel: DrillLevel.FLOOR };
  }
  if (rest.startsWith('room_interior_')) return null;
  if (rest.startsWith('room_')) {
    return { id: rest.slice('room_'.length), nodeLevel: DrillLevel.ROOM };
  }
  return null;
}

/** 从命中网格往上找可下钻祖先 */
function resolveNode(object: THREE.Object3D): INTERACT_NamedNode | null {
  let cursor: THREE.Object3D | null = object;
  while (cursor) {
    const parsed = parseIntersectName(cursor.name);
    if (parsed) return parsed;
    cursor = cursor.parent;
  }
  return null;
}

/** 场景遍历：收集所有挂在可下钻祖先下的 mesh，并给它们打上拾取图层 */
function collectCandidates(scene: THREE.Scene): THREE.Mesh[] {
  const list: THREE.Mesh[] = [];
  scene.traverse((object) => {
    if (!(object as THREE.Mesh).isMesh) return;
    const named = resolveNode(object);
    if (!named) return;
    // 只加不删：enable(1) 不会把对象从 0 层移除，渲染不受影响
    object.layers.enable(INTERACT_PICK_LAYER);
    list.push(object as THREE.Mesh);
  });
  return list;
}

function meshRadius(mesh: THREE.Mesh): number {
  const geometry = mesh.geometry;
  if (!geometry) return 0.5;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const base = geometry.boundingSphere?.radius ?? 0.5;
  const scale = mesh.getWorldScale(new THREE.Vector3());
  const maxScale = Math.max(scale.x, scale.y, scale.z);
  return Math.max(0.12, base * (Number.isFinite(maxScale) && maxScale > 0 ? maxScale : 1));
}

class INTERACT_Raycaster {
  private readonly raycaster = new THREE.Raycaster();

  private readonly pointer = new THREE.Vector2();

  private context: INTERACT_RaycastContext | null = null;

  constructor() {
    this.raycaster.layers.set(INTERACT_PICK_LAYER);
    // 拾取只看「最近的一层」，不需要穿透测试
    this.raycaster.near = 0.1;
    this.raycaster.far = 240;
  }

  attach(context: INTERACT_RaycastContext): void {
    this.context = context;
  }

  detach(): void {
    this.context = null;
  }

  isAttached(): boolean {
    return this.context !== null;
  }

  /** 客户端坐标（CSS px，相对视口）→ 拾取结果 */
  pick(clientX: number, clientY: number): INTERACT_PickResult | null {
    const ctx = this.context;
    if (!ctx) return null;

    const rect = ctx.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;

    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );

    this.raycaster.setFromCamera(this.pointer, ctx.camera);

    const candidates = collectCandidates(ctx.scene);
    if (candidates.length === 0) return null;

    const hits = this.raycaster.intersectObjects(candidates, false);
    for (const hit of hits) {
      const named = resolveNode(hit.object);
      if (!named) continue;
      return {
        nodeId: named.id,
        nodeLevel: findNode(named.id)?.level ?? named.nodeLevel,
        point: [hit.point.x, hit.point.y, hit.point.z],
        radius: meshRadius(hit.object as THREE.Mesh),
        distance: hit.distance,
      };
    }
    return null;
  }

  /** 世界坐标 → 客户端坐标（引导光圈定位用） */
  project(world: THREE.Vector3): { x: number; y: number } | null {
    const ctx = this.context;
    if (!ctx) return null;
    const rect = ctx.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;

    const ndc = world.clone().project(ctx.camera);
    if (ndc.z > 1) return null;
    return {
      x: rect.left + ((ndc.x + 1) / 2) * rect.width,
      y: rect.top + ((-ndc.y + 1) / 2) * rect.height,
    };
  }

  /** 当前场景里所有可下钻节点（按 id 去重），引导高亮 / 调试用 */
  listInteractive(): { id: string; level: DrillLevel; position: Vec3 }[] {
    const ctx = this.context;
    if (!ctx) return [];

    const seen = new Map<string, Vec3>();
    ctx.scene.traverse((object) => {
      if (!(object as THREE.Mesh).isMesh) return;
      const named = resolveNode(object);
      if (!named || seen.has(named.id)) return;
      const world = object.getWorldPosition(new THREE.Vector3());
      seen.set(named.id, [world.x, world.y, world.z]);
    });

    return Array.from(seen.entries()).map(([id, position]) => ({
      id,
      level: findNode(id)?.level ?? DrillLevel.PLANET,
      position,
    }));
  }
}

export const interactRaycaster = new INTERACT_Raycaster();

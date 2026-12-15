'use client';

/**
 * COLONY TWIN · 层级2「建筑」（角色A独占）
 * 建筑以剖面形式展开：3 层楼板带间隙呈现，点击楼板进入楼层
 */

import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  COLONY,
  DrillLevel,
  NAMESPACE,
  statusColor,
  worstStatus,
  type IBuilding,
  type IFloor,
  type AlertLevel,
} from '@/types/contracts';
import { useDrillStore } from '@/store/useDrillStore';
import SceneErrorBoundary from './SceneErrorBoundary';
import { useHoverState } from './useHoverState';

const SLAB_GAP = 1.9;

function findBuilding(buildingId: string): IBuilding | null {
  for (const base of COLONY.bases) {
    const hit = base.buildings.find((building) => building.id === buildingId);
    if (hit) return hit;
  }
  return null;
}

function FloorSlab({
  floor,
  index,
  buildingName,
  hovered,
  onEnter,
  onLeave,
}: {
  floor: IFloor;
  index: number;
  buildingName: string;
  hovered: boolean;
  onEnter: (id: string) => void;
  onLeave: (id: string) => void;
}) {
  const drillIn = useDrillStore((state) => state.drillIn);
  const size = 5.6 - index * 0.55;
  const y = 0.6 + index * SLAB_GAP;
  const floorStatus = floor.rooms.reduce<AlertLevel>(
    (acc, room) => worstStatus(acc, room.status),
    'green',
  );

  return (
    <group position={[0, y, 0]} name={`${NAMESPACE.A}floor_${floor.id}`}>
      <mesh
        scale={hovered ? 1.04 : 1}
        onClick={(event) => {
          event.stopPropagation();
          onLeave(floor.id);
          drillIn(floor.id);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          onEnter(floor.id);
        }}
        onPointerOut={(event) => {
          event.stopPropagation();
          onLeave(floor.id);
        }}
      >
        <boxGeometry args={[size, 0.34, size]} />
        <meshStandardMaterial
          color={hovered ? '#1b3a56' : '#132638'}
          emissive={statusColor(floorStatus)}
          emissiveIntensity={hovered ? 0.85 : 0.28}
          roughness={0.5}
          metalness={0.55}
        />
      </mesh>

      {/* 楼板边缘描边 */}
      <mesh scale={hovered ? 1.04 : 1}>
        <boxGeometry args={[size + 0.03, 0.38, size + 0.03]} />
        <meshBasicMaterial
          color={hovered ? '#67e8f9' : '#38bdf8'}
          wireframe
          transparent
          opacity={hovered ? 0.85 : 0.35}
        />
      </mesh>

      <Html position={[size / 2 + 1.05, 0, 0]} center style={{ pointerEvents: 'none' }}>
        <div
          className={`whitespace-nowrap rounded border px-2 py-0.5 text-[10px] tracking-[0.16em] transition-colors ${
            hovered
              ? 'border-cyan-300/80 bg-cyan-400/20 text-cyan-100'
              : 'border-white/10 bg-black/40 text-slate-400'
          }`}
        >
          {buildingName} · {floor.name}
        </div>
      </Html>
    </group>
  );
}

export default function Building({ buildingId }: { buildingId: string }) {
  const { hoveredId, enter, leave } = useHoverState(DrillLevel.BUILDING);
  const building = useMemo(() => findBuilding(buildingId), [buildingId]);

  if (!building) {
    return (
      <mesh>
        <boxGeometry args={[2, 2, 2]} />
        <meshStandardMaterial color="#f87171" wireframe />
      </mesh>
    );
  }

  return (
    <group name={`${NAMESPACE.A}building_section_${building.id}`}>
      {/* 建筑外轮廓（幽灵线框） */}
      <mesh position={[0, 3.1, 0]}>
        <boxGeometry args={[6.3, 6.2, 6.3]} />
        <meshBasicMaterial
          color={building.accent}
          wireframe
          transparent
          opacity={0.12}
        />
      </mesh>

      {/* 竖向核心筒 */}
      <mesh position={[0, 3.1, 0]}>
        <cylinderGeometry args={[0.38, 0.38, 6, 18]} />
        <meshStandardMaterial
          color="#94a3b8"
          emissive="#38bdf8"
          emissiveIntensity={0.5}
          roughness={0.4}
          metalness={0.8}
        />
      </mesh>

      <Html position={[0, 6.9, 0]} center style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-1 text-[10px] tracking-[0.24em] text-cyan-200">
          {building.name} · 楼层剖面
        </div>
      </Html>

      {building.floors.map((floor, index) => (
        <SceneErrorBoundary key={floor.id} label={`${building.name} ${floor.name}`} scale={0.8}>
          <FloorSlab
            floor={floor}
            index={index}
            buildingName={building.name}
            hovered={hoveredId === floor.id}
            onEnter={enter}
            onLeave={leave}
          />
        </SceneErrorBoundary>
      ))}

      {/* 底部基座，呼应基地中的建筑 */}
      <mesh position={[0, 0.18, 0]} receiveShadow>
        <cylinderGeometry args={[4.1, 4.3, 0.36, 40]} />
        <meshStandardMaterial color="#0b1626" roughness={0.9} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.37, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[4.0, 4.25, 48]} />
        <meshBasicMaterial color={building.accent} transparent opacity={0.6} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

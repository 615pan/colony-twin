'use client';

/**
 * COLONY TWIN · 层级3「楼层」（角色A独占）
 * 楼层平面：4 个房间色块，点击房间飞入房间内部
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
  type AlertLevel,
  type IFloor,
  type IRoom,
} from '@/types/contracts';
import { useDrillStore } from '@/store/useDrillStore';
import SceneErrorBoundary from './SceneErrorBoundary';
import { useHoverState } from './useHoverState';

function findFloor(floorId: string): IFloor | null {
  for (const base of COLONY.bases) {
    for (const building of base.buildings) {
      const hit = building.floors.find((floor) => floor.id === floorId);
      if (hit) return hit;
    }
  }
  return null;
}

const ROOM_OFFSETS: [number, number][] = [
  [-1.62, -1.62],
  [1.62, -1.62],
  [-1.62, 1.62],
  [1.62, 1.62],
];

function RoomTile({
  room,
  index,
  hovered,
  onEnter,
  onLeave,
}: {
  room: IRoom;
  index: number;
  hovered: boolean;
  onEnter: (id: string) => void;
  onLeave: (id: string) => void;
}) {
  const drillIn = useDrillStore((state) => state.drillIn);
  const [x, z] = ROOM_OFFSETS[index % ROOM_OFFSETS.length];

  return (
    <group position={[x, 0, z]} name={`${NAMESPACE.A}room_${room.id}`}>
      <mesh
        position={[0, 0.36, 0]}
        scale={hovered ? 1.05 : 1}
        onClick={(event) => {
          event.stopPropagation();
          onLeave(room.id);
          drillIn(room.id);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          onEnter(room.id);
        }}
        onPointerOut={(event) => {
          event.stopPropagation();
          onLeave(room.id);
        }}
      >
        <boxGeometry args={[2.9, 0.5, 2.9]} />
        <meshStandardMaterial
          color={hovered ? '#1d4a63' : '#12293a'}
          emissive={statusColor(room.status)}
          emissiveIntensity={hovered ? 0.9 : 0.3}
          roughness={0.45}
          metalness={0.6}
        />
      </mesh>

      <mesh position={[0, 0.36, 0]} scale={hovered ? 1.05 : 1}>
        <boxGeometry args={[2.94, 0.54, 2.94]} />
        <meshBasicMaterial
          color={hovered ? '#67e8f9' : statusColor(room.status)}
          wireframe
          transparent
          opacity={hovered ? 0.9 : 0.45}
        />
      </mesh>

      <Html position={[0, 1.15, 0]} center style={{ pointerEvents: 'none' }}>
        <div
          className={`whitespace-nowrap rounded border px-2 py-0.5 text-[10px] tracking-[0.14em] transition-colors ${
            hovered
              ? 'border-cyan-300/80 bg-cyan-400/20 text-cyan-100'
              : 'border-white/10 bg-black/40 text-slate-400'
          }`}
        >
          <span
            className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle"
            style={{ backgroundColor: statusColor(room.status) }}
          />
          {room.name}
        </div>
      </Html>
    </group>
  );
}

export default function Floor({ floorId }: { floorId: string }) {
  const { hoveredId, enter, leave } = useHoverState(DrillLevel.FLOOR);
  const floor = useMemo(() => findFloor(floorId), [floorId]);
  const floorStatus = floor
    ? floor.rooms.reduce<AlertLevel>(
        (acc, room) => worstStatus(acc, room.status),
        'green',
      )
    : 'green';

  if (!floor) {
    return (
      <mesh>
        <boxGeometry args={[2, 2, 2]} />
        <meshStandardMaterial color="#f87171" wireframe />
      </mesh>
    );
  }

  return (
    <group name={`${NAMESPACE.A}floor_plan_${floor.id}`}>
      {/* 楼板 */}
      <mesh position={[0, 0, 0]} receiveShadow>
        <boxGeometry args={[6.9, 0.24, 6.9]} />
        <meshStandardMaterial color="#0c1826" roughness={0.85} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.13, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.3, 3.42, 56]} />
        <meshBasicMaterial
          color={statusColor(floorStatus)}
          transparent
          opacity={0.65}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 四面矮墙 */}
      {[
        { position: [0, 0.6, -3.4] as [number, number, number], size: [7, 1.2, 0.16] as [number, number, number] },
        { position: [0, 0.6, 3.4] as [number, number, number], size: [7, 1.2, 0.16] as [number, number, number] },
        { position: [-3.4, 0.6, 0] as [number, number, number], size: [0.16, 1.2, 7] as [number, number, number] },
        { position: [3.4, 0.6, 0] as [number, number, number], size: [0.16, 1.2, 7] as [number, number, number] },
      ].map((wall) => (
        <mesh key={wall.position.join(',')} position={wall.position}>
          <boxGeometry args={wall.size} />
          <meshStandardMaterial
            color="#1e3a52"
            transparent
            opacity={0.55}
            roughness={0.4}
            metalness={0.5}
          />
        </mesh>
      ))}

      <Html position={[0, 0.25, 4.5]} center style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-1 text-[10px] tracking-[0.24em] text-cyan-200">
          {floor.name} · 房间平面
        </div>
      </Html>

      {floor.rooms.map((room, index) => (
        <SceneErrorBoundary key={room.id} label={room.name} scale={0.6}>
          <RoomTile
            room={room}
            index={index}
            hovered={hoveredId === room.id}
            onEnter={enter}
            onLeave={leave}
          />
        </SceneErrorBoundary>
      ))}
    </group>
  );
}

'use client';

/**
 * COLONY TWIN · 层级1「基地」（角色A独占）
 * 5 座不同几何体的建筑，每座建筑独立包裹 ErrorBoundary
 */

import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  COLONY,
  DrillLevel,
  NAMESPACE,
  statusColor,
  type IBuilding,
  type BuildingKind,
} from '@/types/contracts';
import { useDrillStore } from '@/store/useDrillStore';
import SceneErrorBoundary from './SceneErrorBoundary';
import { useHoverState } from './useHoverState';

const ORBIT_RADIUS = 3.2;

function Shape({ kind, accent }: { kind: BuildingKind; accent: string }) {
  switch (kind) {
    case 'cylinder':
      return (
        <mesh position={[0, 1.45, 0]} castShadow>
          <cylinderGeometry args={[1.05, 1.05, 2.5, 24]} />
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={0.35}
            roughness={0.28}
            metalness={0.7}
          />
        </mesh>
      );
    case 'box':
      return (
        <mesh position={[0, 1.3, 0]} castShadow>
          <boxGeometry args={[1.9, 2.4, 1.9]} />
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={0.3}
            roughness={0.42}
            metalness={0.55}
          />
        </mesh>
      );
    case 'cone':
      return (
        <mesh position={[0, 1.7, 0]} castShadow>
          <coneGeometry args={[1.2, 3.2, 20]} />
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={0.4}
            roughness={0.3}
            metalness={0.65}
          />
        </mesh>
      );
    case 'octahedron':
      return (
        <mesh position={[0, 1.75, 0]} scale={[1.15, 1.25, 1.15]} castShadow>
          <octahedronGeometry args={[1.35, 0]} />
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={0.45}
            roughness={0.25}
            metalness={0.75}
            flatShading
          />
        </mesh>
      );
    case 'torus':
      return (
        <mesh position={[0, 1.7, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <torusGeometry args={[1.1, 0.32, 18, 42]} />
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={0.5}
            roughness={0.2}
            metalness={0.85}
          />
        </mesh>
      );
    default:
      return null;
  }
}

function BuildingNode({
  building,
  index,
  hovered,
  onEnter,
  onLeave,
}: {
  building: IBuilding;
  index: number;
  hovered: boolean;
  onEnter: (id: string) => void;
  onLeave: (id: string) => void;
}) {
  const drillIn = useDrillStore((state) => state.drillIn);
  const angle = (index / 5) * Math.PI * 2;
  const position = useMemo<[number, number, number]>(
    () => [Math.sin(angle) * ORBIT_RADIUS, 0, Math.cos(angle) * ORBIT_RADIUS],
    [angle],
  );
  const accent = building.accent;

  return (
    <group
      position={position}
      name={`${NAMESPACE.A}building_${building.id}`}
      scale={hovered ? 1.07 : 1}
    >
      {/* 基座 */}
      <mesh position={[0, 0.12, 0]} receiveShadow>
        <cylinderGeometry args={[1.55, 1.7, 0.24, 24]} />
        <meshStandardMaterial color="#132033" roughness={0.9} metalness={0.2} />
      </mesh>

      <group
        onClick={(event) => {
          event.stopPropagation();
          onLeave(building.id);
          drillIn(building.id);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          onEnter(building.id);
        }}
        onPointerOut={(event) => {
          event.stopPropagation();
          onLeave(building.id);
        }}
      >
        <Shape kind={building.kind} accent={accent} />
      </group>

      {/* 状态指示环 */}
      <mesh position={[0, 0.27, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.72, 1.86, 40]} />
        <meshBasicMaterial
          color={statusColor(building.status)}
          transparent
          opacity={hovered ? 1 : 0.7}
          side={THREE.DoubleSide}
        />
      </mesh>

      <Html position={[0, 3.5, 0]} center style={{ pointerEvents: 'none' }}>
        <div
          className={`whitespace-nowrap rounded border px-2 py-0.5 text-[10px] tracking-[0.14em] transition-colors ${
            hovered
              ? 'border-cyan-300/80 bg-cyan-400/20 text-cyan-100'
              : 'border-white/10 bg-black/40 text-slate-300'
          }`}
        >
          <span
            className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle"
            style={{ backgroundColor: statusColor(building.status) }}
          />
          {building.name}
        </div>
      </Html>
    </group>
  );
}

export default function Base({ baseId }: { baseId: string }) {
  const { hoveredId, enter, leave } = useHoverState(DrillLevel.BASE);
  const base = COLONY.bases.find((item) => item.id === baseId) ?? COLONY.bases[0];

  return (
    <group name={`${NAMESPACE.A}base_${base.id}`}>
      {/* 基地平台 */}
      <mesh position={[0, -0.15, 0]} receiveShadow>
        <cylinderGeometry args={[5.6, 5.9, 0.3, 64]} />
        <meshStandardMaterial color="#0b1626" roughness={0.85} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[5.2, 5.45, 64]} />
        <meshBasicMaterial color={base.color} transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.1, 1.2, 48]} />
        <meshBasicMaterial color={base.color} transparent opacity={0.35} side={THREE.DoubleSide} />
      </mesh>

      {/* 中央能量柱 */}
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[0.42, 0.5, 1.2, 20]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#38bdf8"
          emissiveIntensity={1.4}
          transparent
          opacity={0.75}
          roughness={0.2}
          metalness={0.6}
        />
      </mesh>

      <Html position={[0, 0.35, 5.1]} center style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-1 text-[10px] tracking-[0.28em] text-cyan-200">
          {base.name}
        </div>
      </Html>

      {base.buildings.map((building, index) => (
        <SceneErrorBoundary key={building.id} label={building.name} scale={0.9}>
          <BuildingNode
            building={building}
            index={index}
            hovered={hoveredId === building.id}
            onEnter={enter}
            onLeave={leave}
          />
        </SceneErrorBoundary>
      ))}
    </group>
  );
}

'use client';

/**
 * COLONY TWIN · 层级0「星球」（角色A独占）
 * 程序化球体 + 3 个基地标记，点击标记下钻到基地层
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
} from '@/types/contracts';
import { useDrillStore } from '@/store/useDrillStore';
import { useHoverState } from './useHoverState';

const UP = new THREE.Vector3(0, 1, 0);

function BaseMarker({
  baseId,
  name,
  color,
  position,
  status,
  hovered,
  onEnter,
  onLeave,
}: {
  baseId: string;
  name: string;
  color: string;
  position: [number, number, number];
  status: AlertLevel;
  hovered: boolean;
  onEnter: (id: string) => void;
  onLeave: (id: string) => void;
}) {
  const drillIn = useDrillStore((state) => state.drillIn);

  const quaternion = useMemo(() => {
    const normal = new THREE.Vector3(...position).normalize();
    return new THREE.Quaternion().setFromUnitVectors(UP, normal);
  }, [position]);

  return (
    <group
      position={position}
      quaternion={quaternion}
      name={`${NAMESPACE.A}base_marker_${baseId}`}
    >
      <mesh
        position={[0, 0.28, 0]}
        scale={hovered ? 1.25 : 1}
        onClick={(event) => {
          event.stopPropagation();
          onLeave(baseId);
          drillIn(baseId);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          onEnter(baseId);
        }}
        onPointerOut={(event) => {
          event.stopPropagation();
          onLeave(baseId);
        }}
      >
        <cylinderGeometry args={[0.18, 0.26, 0.85, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={hovered ? 2.2 : 1.1}
          roughness={0.3}
          metalness={0.4}
        />
      </mesh>

      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.42, 0.62, 28]} />
        <meshBasicMaterial
          color={statusColor(status)}
          transparent
          opacity={hovered ? 0.95 : 0.6}
          side={THREE.DoubleSide}
        />
      </mesh>

      <Html
        position={[0, 1.15, 0]}
        center
        occlude="raycast"
        style={{ pointerEvents: 'none' }}
      >
        <div
          className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] tracking-[0.16em] backdrop-blur transition-colors ${
            hovered
              ? 'border-cyan-300/80 bg-cyan-400/20 text-cyan-100'
              : 'border-white/15 bg-black/40 text-slate-300'
          }`}
        >
          <span
            className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle"
            style={{ backgroundColor: statusColor(status) }}
          />
          {name}
        </div>
      </Html>
    </group>
  );
}

export default function Planet() {
  const { hoveredId, enter, leave } = useHoverState(DrillLevel.PLANET);

  return (
    <group name={`${NAMESPACE.A}planet`}>
      {/* 星球本体 */}
      <mesh castShadow receiveShadow>
        <sphereGeometry args={[5, 48, 32]} />
        <meshStandardMaterial
          color="#123058"
          roughness={0.72}
          metalness={0.2}
          flatShading
        />
      </mesh>

      {/* 背面补光：勾勒星球轮廓 */}
      <pointLight position={[0, 1.5, -13]} intensity={45} distance={48} color="#4f9cff" />

      {/* 经纬网格 */}
      <mesh scale={1.002}>
        <sphereGeometry args={[5, 24, 16]} />
        <meshBasicMaterial
          color="#38bdf8"
          wireframe
          transparent
          opacity={0.12}
        />
      </mesh>

      {COLONY.bases.map((base) => {
        const status = base.buildings.reduce<AlertLevel>(
          (acc, building) => worstStatus(acc, building.status),
          'green',
        );

        return (
          <BaseMarker
            key={base.id}
            baseId={base.id}
            name={base.name}
            color={base.color}
            position={base.position}
            status={status}
            hovered={hoveredId === base.id}
            onEnter={enter}
            onLeave={leave}
          />
        );
      })}
    </group>
  );
}

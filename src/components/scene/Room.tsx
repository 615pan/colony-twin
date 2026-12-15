'use client';

/**
 * COLONY TWIN · 层级4「房间」（角色A独占）
 * 房间内部：墙体、设备、状态信标，最深层级
 */

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { COLONY, NAMESPACE, statusColor, type IRoom } from '@/types/contracts';

function findRoom(roomId: string): IRoom | null {
  for (const base of COLONY.bases) {
    for (const building of base.buildings) {
      for (const floor of building.floors) {
        const hit = floor.rooms.find((room) => room.id === roomId);
        if (hit) return hit;
      }
    }
  }
  return null;
}

export default function Room({ roomId }: { roomId: string }) {
  const room = useMemo(() => findRoom(roomId), [roomId]);
  const ringRef = useRef<THREE.Mesh>(null);
  const accent = statusColor(room?.status ?? 'green');

  useFrame((state) => {
    if (ringRef.current) {
      ringRef.current.rotation.z = state.clock.elapsedTime * 0.6;
      ringRef.current.position.y = 1.35 + Math.sin(state.clock.elapsedTime * 1.2) * 0.06;
    }
  });

  if (!room) {
    return (
      <mesh>
        <boxGeometry args={[2, 2, 2]} />
        <meshStandardMaterial color="#f87171" wireframe />
      </mesh>
    );
  }

  return (
    <group name={`${NAMESPACE.A}room_interior_${room.id}`}>
      {/* 地板 */}
      <mesh position={[0, -0.1, 0]} receiveShadow>
        <boxGeometry args={[6.4, 0.2, 6.4]} />
        <meshStandardMaterial color="#0a141f" roughness={0.8} metalness={0.4} />
      </mesh>

      {/* 后墙 + 左右墙（前方留空以便观察） */}
      <mesh position={[0, 1.5, -3.1]}>
        <boxGeometry args={[6.4, 3, 0.2]} />
        <meshStandardMaterial
          color="#16273c"
          emissive="#0b2133"
          emissiveIntensity={0.6}
          roughness={0.7}
          metalness={0.3}
        />
      </mesh>
      <mesh position={[-3.1, 1.5, 0]}>
        <boxGeometry args={[0.2, 3, 6.4]} />
        <meshStandardMaterial
          color="#132234"
          emissive="#0a1c2c"
          emissiveIntensity={0.5}
          roughness={0.7}
          metalness={0.3}
        />
      </mesh>
      <mesh position={[3.1, 1.5, 0]}>
        <boxGeometry args={[0.2, 3, 6.4]} />
        <meshStandardMaterial
          color="#132234"
          emissive="#0a1c2c"
          emissiveIntensity={0.5}
          roughness={0.7}
          metalness={0.3}
        />
      </mesh>

      {/* 后墙舱门框 */}
      <mesh position={[0, 1.15, -2.98]}>
        <boxGeometry args={[1.5, 2.3, 0.06]} />
        <meshBasicMaterial color={accent} transparent opacity={0.22} />
      </mesh>

      {/* 地面网格 */}
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.2, 2.32, 56]} />
        <meshBasicMaterial color={accent} transparent opacity={0.35} side={THREE.DoubleSide} />
      </mesh>

      {/* 中央操作台 */}
      <mesh position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.22, 0.3, 1, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.8} />
      </mesh>
      <mesh position={[0, 1.02, 0]}>
        <cylinderGeometry args={[0.85, 0.95, 0.1, 40]} />
        <meshStandardMaterial
          color="#0f2b3d"
          emissive={accent}
          emissiveIntensity={0.5}
          roughness={0.3}
          metalness={0.7}
        />
      </mesh>
      <mesh ref={ringRef} position={[0, 1.35, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.62, 0.025, 12, 48]} />
        <meshBasicMaterial color={accent} transparent opacity={0.9} />
      </mesh>

      {/* 机柜 */}
      {[-2.35, 2.35].map((x) => (
        <mesh key={x} position={[x, 0.9, -2.5]}>
          <boxGeometry args={[0.95, 1.8, 0.65]} />
          <meshStandardMaterial
            color="#16283c"
            emissive="#38bdf8"
            emissiveIntensity={0.22}
            roughness={0.45}
            metalness={0.65}
          />
        </mesh>
      ))}

      {/* 状态信标 */}
      <mesh position={[0, 2.62, -2.82]}>
        <sphereGeometry args={[0.14, 20, 16]} />
        <meshStandardMaterial
          color={accent}
          emissive={accent}
          emissiveIntensity={1.1}
          roughness={0.2}
        />
      </mesh>
      <pointLight position={[0, 2.4, -1.8]} intensity={1.4} distance={9} color={accent} />

      <Html position={[0, 3.35, -1.2]} center style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded-full border border-white/15 bg-black/55 px-3 py-1 text-[10px] tracking-[0.22em] text-slate-200">
          <span
            className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle"
            style={{ backgroundColor: accent }}
          />
          {room.name} · {room.temperature}°C · {room.power}% 负载
        </div>
      </Html>
    </group>
  );
}

'use client';

/**
 * COLONY TWIN · 全息星球表面（角色B独占）
 * 仅 L0 挂载：把角色A的实心星球「盖上」一层程序化全息壳
 * —— A 的 Planet.tsx 是独占文件（闸门7 禁止修改），因此用同半径外壳叠加实现「替换材质」的视觉效果
 * —— raycast 被置空，绝不吃掉 A 的基地标记点击
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  FX_HOLO_FRAGMENT_SHADER,
  FX_HOLO_PRIMARY,
  FX_HOLO_SECONDARY,
  FX_HOLO_UNIFORM_DEFAULTS,
  FX_HOLO_VERTEX_SHADER,
} from '@/shaders/holoGrid';
import { DrillLevel, NAMESPACE } from '@/types/contracts';
import { useGlobalStore } from '@/store/globalStore';

const FX_PLANET_RADIUS = 5.03;
const FX_NO_RAYCAST: THREE.Object3D['raycast'] = () => undefined;

export default function HoloPlanet() {
  const level = useGlobalStore((state) => state.scene.currentLevel);
  const alertLevel = useGlobalStore((state) => state.ui.alertLevel);
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const alertTarget = useRef(0);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(FX_HOLO_PRIMARY) },
      uSecondary: { value: new THREE.Color(FX_HOLO_SECONDARY) },
      uGridScale: { value: FX_HOLO_UNIFORM_DEFAULTS.uGridScale },
      uGridWidth: { value: FX_HOLO_UNIFORM_DEFAULTS.uGridWidth },
      uOpacity: { value: 0 },
      uScanSpeed: { value: FX_HOLO_UNIFORM_DEFAULTS.uScanSpeed },
      uScanFreq: { value: FX_HOLO_UNIFORM_DEFAULTS.uScanFreq },
      uAlertMix: { value: 0 },
    }),
    [],
  );

  useEffect(() => {
    alertTarget.current = alertLevel === 'red' ? 1 : alertLevel === 'yellow' ? 0.4 : 0;
  }, [alertLevel]);

  useEffect(
    () => () => {
      // 卸载/层级切换时释放 GPU 上的程序
      materialRef.current?.dispose();
    },
    [],
  );

  useFrame((state, delta) => {
    const material = materialRef.current;
    if (!material) return;
    const step = Math.min(delta, 0.05);
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uAlertMix.value = THREE.MathUtils.damp(
      material.uniforms.uAlertMix.value,
      alertTarget.current,
      4,
      step,
    );
    // 只在星球层展开，其余层级通过 uOpacity 淡出（不用卸载，避免着色器反复编译）
    const target = level === DrillLevel.PLANET ? 1 : 0;
    material.uniforms.uOpacity.value = THREE.MathUtils.damp(
      material.uniforms.uOpacity.value,
      target,
      6,
      step,
    );
  });

  return (
    <mesh name={`${NAMESPACE.B}holo_planet_shell`} raycast={FX_NO_RAYCAST} renderOrder={2}>
      <sphereGeometry args={[FX_PLANET_RADIUS, 96, 64]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={FX_HOLO_VERTEX_SHADER}
        fragmentShader={FX_HOLO_FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.FrontSide}
        toneMapped={false}
      />
    </mesh>
  );
}

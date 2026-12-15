'use client';

/**
 * COLONY TWIN · 光照方案（角色B独占，P1）
 * 归属：src/components/lighting/
 *
 * 只加不改：角色A的 4 盏灯继续留在 SceneCanvas 里，这里补的是「殖民地主色光照」——
 *   1. 环境光 0.3            —— 兜底亮度，避免暗部纯黑
 *   2. 方向光 #00d4ff 1.5     —— 全息主光，从右上方压下来，给网格线高光
 *   3. 点光   #7b2fff 0.8     —— 紫色补光，从背后打亮建筑轮廓（能量芯的冷光）
 *   4. 建筑自发光            —— 用低位点光模拟基地能量核心对地面的反射
 *
 * three r155+ 默认物理光照单位，点光 intensity 需要更大的数值才有可见亮度，
 * 因此 0.8 的「观感强度」换算为 intensity≈18 / distance≈26 / decay≈2（换算比写进交接单）。
 */

import { useMemo } from 'react';
import * as THREE from 'three';
import { NAMESPACE } from '@/types/contracts';

export default function ColonyLights() {
  const primary = useMemo(() => new THREE.Color('#00d4ff'), []);
  const secondary = useMemo(() => new THREE.Color('#7b2fff'), []);

  return (
    <group name={`${NAMESPACE.B}colony_lights`}>
      {/* 1. 环境光 */}
      <ambientLight intensity={0.3} color="#cfe8ff" />

      {/* 2. 全息主方向光 */}
      <directionalLight
        position={[7.5, 11, 5.5]}
        intensity={1.5}
        color={primary}
      />

      {/* 3. 紫色点光补光 */}
      <pointLight
        position={[0, 4.2, -7.5]}
        intensity={18}
        distance={26}
        decay={2}
        color={secondary}
      />

      {/* 4. 基地能量核心自发光（贴地反射） */}
      <pointLight
        position={[0, 0.9, 0]}
        intensity={9}
        distance={12}
        decay={2}
        color="#38bdf8"
      />
    </group>
  );
}

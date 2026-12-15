'use client';

/**
 * COLONY TWIN · 视觉层聚合入口（角色B独占）
 * 归属：src/components/effects/
 *
 * 这是插进角色A的 SceneCanvas.tsx 第 41 行 FX_SLOT 的唯一入口，内部三件套：
 *   HoloPlanet   —— L0 全息星球壳（六边形网格 + 声呐扫光 + Fresnel 边缘光）
 *   ParticleFlow —— 建筑间贝塞尔粒子流（10 万 / 5 万）+ 下钻爆散
 *   PostFX       —— SMAA → Bloom → DOF + ACES 色调映射
 *
 * 约定：不 import 任何 scene/ 下的组件，只通过 globalStore / eventBus 通信。
 */

import HoloPlanet from './HoloPlanet';
import ParticleFlow from './ParticleFlow';
import PostFX from './PostFX';

export default function Effects() {
  return (
    <>
      <HoloPlanet />
      <ParticleFlow />
      <PostFX />
    </>
  );
}

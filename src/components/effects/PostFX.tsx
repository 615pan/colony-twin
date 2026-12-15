'use client';

/**
 * COLONY TWIN · 后处理链（角色B独占）
 * 归属：src/components/effects/
 *
 * 链路顺序：SMAA → Bloom(threshold 0.8 / intensity 1.5) → DOF(bokehScale 3)
 * 色调映射：renderer.toneMapping = ACESFilmicToneMapping（在 Canvas 之外，无法改 SceneCanvas，故在此设置）
 * 移动端降级：关闭 DOF，Bloom intensity → 1.0
 */

import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Bloom, DepthOfField, EffectComposer, SMAA } from '@react-three/postprocessing';
import { BlendFunction, KernelSize } from 'postprocessing';
import * as THREE from 'three';

const FX_BLOOM_THRESHOLD = 0.8;
const FX_BLOOM_INTENSITY_DESKTOP = 1.5;
const FX_BLOOM_INTENSITY_MOBILE = 1.0;
const FX_DOF_BOKEH_SCALE = 3;

export default function PostFX() {
  const gl = useThree((state) => state.gl);
  const isMobile = useMemo(
    () => typeof window !== 'undefined' && window.innerWidth < 768,
    [],
  );

  useEffect(() => {
    const previousToneMapping = gl.toneMapping;
    const previousExposure = gl.toneMappingExposure;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.05;
    return () => {
      gl.toneMapping = previousToneMapping;
      gl.toneMappingExposure = previousExposure;
    };
  }, [gl]);

  const fxEffects: JSX.Element[] = [
    // 1. SMAA 抗锯齿（Bloom 之前，保证线条边缘干净）
    <SMAA key="fx-smaa" />,
    // 2. Bloom：只让真正的高光溢出（0.8 阈值）
    <Bloom
      key="fx-bloom"
      blendFunction={BlendFunction.ADD}
      intensity={isMobile ? FX_BLOOM_INTENSITY_MOBILE : FX_BLOOM_INTENSITY_DESKTOP}
      luminanceThreshold={FX_BLOOM_THRESHOLD}
      luminanceSmoothing={0.18}
      mipmapBlur
      kernelSize={KernelSize.LARGE}
      radius={0.72}
    />,
  ];

  // 3. 景深：移动端直接跳过（GPU 压力最大的一个 pass）
  if (!isMobile) {
    fxEffects.push(
      <DepthOfField
        key="fx-dof"
        focusDistance={0.012}
        focalLength={0.28}
        bokehScale={FX_DOF_BOKEH_SCALE}
      />,
    );
  }

  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {fxEffects}
    </EffectComposer>
  );
}

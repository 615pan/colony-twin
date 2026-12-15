'use client';

/**
 * COLONY TWIN · 粒子流（角色B独占）
 * 归属：src/components/effects/
 *
 * - 桌面 10 万 / 移动 5 万粒子（window.innerWidth < 768 判定）
 * - InstancedBufferGeometry：每颗粒子的三次贝塞尔控制点作为 instanced attribute，位移全部在 GPU 求值
 * - 颜色渐变 #00d4ff → #7b2fff
 * - DRILL_IN ：从点击点向外扩散 2000 粒子，0.8s 消散；同时主流向中心汇聚
 * - DRILL_OUT：主流向外扩散
 *
 * 全部 mesh 的 raycast 置空，绝不与角色A的拾取抢事件。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { DrillLevel, EVENTS, NAMESPACE } from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';
import { useGlobalStore } from '@/store/globalStore';
import {
  FX_BURST_FRAGMENT_SHADER,
  FX_BURST_VERTEX_SHADER,
  FX_FLOW_FRAGMENT_SHADER,
  FX_FLOW_VERTEX_SHADER,
  FX_PARTICLE_COLOR_A,
  FX_PARTICLE_COLOR_B,
} from '@/shaders/particleFlow';

/* ------------------------------------------------------------------ *
 * 常量
 * ------------------------------------------------------------------ */

const FX_DESKTOP_COUNT = 100_000;
const FX_MOBILE_COUNT = 50_000;
const FX_BURST_COUNT_DESKTOP = 2_000;
const FX_BURST_COUNT_MOBILE = 1_000;
const FX_BURST_DURATION = 0.8;
const FX_NO_RAYCAST: THREE.Object3D['raycast'] = () => undefined;

const FX_PI2 = Math.PI * 2;

/* ------------------------------------------------------------------ *
 * 每级的「流动节点」：粒子在相邻节点之间走三次贝塞尔
 * 节点坐标严格对齐角色A的几何体（Base 轨道半径 3.2 / Building 楼板 1.9 间距 / Floor 房间 ±1.62）
 * ------------------------------------------------------------------ */

interface FXAnchorSet {
  points: [number, number, number][];
  /** 贝塞尔弧的抬升方向 */
  lift: [number, number, number];
  liftAmount: number;
  jitter: number;
  size: number;
}

function fxAnchorSetForLevel(level: DrillLevel): FXAnchorSet {
  switch (level) {
    case DrillLevel.PLANET: {
      const count = 10;
      const radius = 5.75;
      const points: [number, number, number][] = [];
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * FX_PI2;
        points.push([
          Math.sin(angle) * radius,
          Math.sin(angle * 2) * 0.5,
          Math.cos(angle) * radius,
        ]);
      }
      return { points, lift: [0, 1, 0], liftAmount: 1.1, jitter: 1.5, size: 0.02 };
    }
    case DrillLevel.BASE: {
      // 对应 Base.tsx：ORBIT_RADIUS = 3.2，5 座建筑
      const points: [number, number, number][] = [];
      for (let i = 0; i < 5; i += 1) {
        const angle = (i / 5) * FX_PI2;
        points.push([Math.sin(angle) * 3.2, 1.55, Math.cos(angle) * 3.2]);
      }
      return { points, lift: [0, 1, 0], liftAmount: 0.55, jitter: 1.1, size: 0.019 };
    }
    case DrillLevel.BUILDING: {
      // 对应 Building.tsx：SLAB_GAP = 1.9，轴对齐的 5 层板角点
      const points: [number, number, number][] = [];
      for (let floorIndex = 0; floorIndex < 3; floorIndex += 1) {
        const half = (5.6 - floorIndex * 0.55) / 2;
        const y = 0.6 + floorIndex * 1.9;
        const corners: [number, number][] = [
          [-half, -half],
          [half, -half],
          [half, half],
          [-half, half],
        ];
        corners.forEach(([x, z]) => points.push([x, y, z]));
      }
      return { points, lift: [0, 1, 0], liftAmount: 0.6, jitter: 0.6, size: 0.024 };
    }
    case DrillLevel.FLOOR: {
      // 对应 Floor.tsx：ROOM_OFFSETS = ±1.62
      const points: [number, number, number][] = [
        [-1.62, 0.62, -1.62],
        [1.62, 0.62, -1.62],
        [1.62, 0.62, 1.62],
        [-1.62, 0.62, 1.62],
      ];
      return { points, lift: [0, 1, 0], liftAmount: 0.85, jitter: 0.45, size: 0.021 };
    }
    case DrillLevel.ROOM:
    default: {
      // 对应 Room.tsx：房间内部 6.4 见方，粒子在设备之间穿行
      const points: [number, number, number][] = [
        [-2.35, 1.1, -2.45],
        [0, 1.5, -2.4],
        [2.35, 1.1, -2.45],
        [2.2, 1.6, 1.6],
        [0, 1.9, 2.1],
        [-2.2, 1.6, 1.6],
      ];
      return { points, lift: [0, 1, 0], liftAmount: 0.5, jitter: 0.4, size: 0.018 };
    }
  }
}

/* ------------------------------------------------------------------ *
 * 几何体构建
 * ------------------------------------------------------------------ */

function fxBaseQuad(): THREE.InstancedBufferGeometry {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position').clone());
  quad.dispose();
  return geometry;
}

function fxCurveLength(a: readonly number[], b: readonly number[]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function fxBuildFlowGeometry(level: DrillLevel, count: number): THREE.InstancedBufferGeometry {
  const geometry = fxBaseQuad();
  const anchors = fxAnchorSetForLevel(level);
  const points = anchors.points;
  const segmentCount = points.length;

  const p0 = new Float32Array(count * 3);
  const p1 = new Float32Array(count * 3);
  const p2 = new Float32Array(count * 3);
  const p3 = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const rate = new Float32Array(count);
  const size = new Float32Array(count);
  const mix = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const a = points[i % segmentCount];
    const b = points[(i + 1) % segmentCount];
    const i3 = i * 3;

    // 端点抖动：让同一段曲线变成一束
    const jx = (Math.random() - 0.5) * anchors.jitter;
    const jy = (Math.random() - 0.5) * anchors.jitter;
    const jz = (Math.random() - 0.5) * anchors.jitter;

    const ax = a[0] + jx;
    const ay = a[1] + jy;
    const az = a[2] + jz;
    const bx = b[0] + jx * 0.8;
    const by = b[1] + jy * 0.8;
    const bz = b[2] + jz * 0.8;

    const lift = anchors.liftAmount * (0.55 + Math.random() * 0.9);
    const lx = anchors.lift[0] * lift;
    const ly = anchors.lift[1] * lift;
    const lz = anchors.lift[2] * lift;

    // 控制点：沿弦 1/3、2/3 处抬起，形成拱形能量通道
    p0[i3] = ax;
    p0[i3 + 1] = ay;
    p0[i3 + 2] = az;

    p1[i3] = ax + (bx - ax) * 0.34 + lx;
    p1[i3 + 1] = ay + (by - ay) * 0.34 + ly;
    p1[i3 + 2] = az + (bz - az) * 0.34 + lz;

    p2[i3] = ax + (bx - ax) * 0.67 + lx;
    p2[i3 + 1] = ay + (by - ay) * 0.67 + ly;
    p2[i3 + 2] = az + (bz - az) * 0.67 + lz;

    p3[i3] = bx;
    p3[i3 + 1] = by;
    p3[i3 + 2] = bz;

    // 速度 0.5 ~ 2.0 世界单位/秒 → 换算成每秒推进的 t
    const speed = 0.5 + Math.random() * 1.5;
    const length = Math.max(fxCurveLength(a, b) * 1.15, 0.6);
    rate[i] = speed / length;
    seed[i] = Math.random();
    size[i] = anchors.size * (0.55 + Math.random() * 0.9);
    mix[i] = Math.random();
  }

  geometry.setAttribute('aP0', new THREE.InstancedBufferAttribute(p0, 3));
  geometry.setAttribute('aP1', new THREE.InstancedBufferAttribute(p1, 3));
  geometry.setAttribute('aP2', new THREE.InstancedBufferAttribute(p2, 3));
  geometry.setAttribute('aP3', new THREE.InstancedBufferAttribute(p3, 3));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  geometry.setAttribute('aRate', new THREE.InstancedBufferAttribute(rate, 1));
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1));
  geometry.setAttribute('aMix', new THREE.InstancedBufferAttribute(mix, 1));
  geometry.instanceCount = count;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 40);

  return geometry;
}

function fxBuildBurstGeometry(count: number): THREE.InstancedBufferGeometry {
  const geometry = fxBaseQuad();
  const dir = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const size = new Float32Array(count);
  const seed = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    // 球面均匀分布
    const u = Math.random() * 2 - 1;
    const theta = Math.random() * FX_PI2;
    const r = Math.sqrt(1 - u * u);
    const i3 = i * 3;
    dir[i3] = Math.cos(theta) * r;
    dir[i3 + 1] = u;
    dir[i3 + 2] = Math.sin(theta) * r;
    speed[i] = 2.4 + Math.random() * 4.6;
    size[i] = 0.05 + Math.random() * 0.09;
    seed[i] = Math.random();
  }

  geometry.setAttribute('aDir', new THREE.InstancedBufferAttribute(dir, 3));
  geometry.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speed, 1));
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  geometry.instanceCount = count;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 60);

  return geometry;
}

/* ------------------------------------------------------------------ *
 * 组件
 * ------------------------------------------------------------------ */

export default function ParticleFlow() {
  const level = useGlobalStore((state) => state.scene.currentLevel);
  const { camera, gl } = useThree();

  const [isMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768,
  );
  const count = isMobile ? FX_MOBILE_COUNT : FX_DESKTOP_COUNT;
  const burstCount = isMobile ? FX_BURST_COUNT_MOBILE : FX_BURST_COUNT_DESKTOP;

  const flowGeometry = useMemo(() => fxBuildFlowGeometry(level, count), [level, count]);
  const burstGeometry = useMemo(() => fxBuildBurstGeometry(burstCount), [burstCount]);

  useEffect(
    () => () => {
      flowGeometry.dispose();
    },
    [flowGeometry],
  );

  useEffect(
    () => () => {
      burstGeometry.dispose();
    },
    [burstGeometry],
  );

  const flowUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSpread: { value: 0 },
      uOpacity: { value: 0 },
      uColorA: { value: new THREE.Color(FX_PARTICLE_COLOR_A) },
      uColorB: { value: new THREE.Color(FX_PARTICLE_COLOR_B) },
    }),
    [],
  );

  const burstUniforms = useMemo(
    () => ({
      uProgress: { value: 1 },
      uOrigin: { value: new THREE.Vector3(0, 1.2, 0) },
      uImplode: { value: 0 },
      uOpacity: { value: 0 },
      uColorA: { value: new THREE.Color(FX_PARTICLE_COLOR_A) },
      uColorB: { value: new THREE.Color(FX_PARTICLE_COLOR_B) },
    }),
    [],
  );

  /** 点击点（世界坐标）—— 用 DOM 指针事件反算，不注册任何 R3F 事件，不影响角色A的拾取 */
  const pointerWorld = useRef(new THREE.Vector3(0, 1.2, 0));
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const burst = useRef({ startedAt: -1, active: false });
  const spreadTarget = useRef(0);
  const spreadUntil = useRef(0);

  useEffect(() => {
    const element = gl.domElement;

    const handlePointerDown = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      // 沿视线取「到场景中心」的深度，得到点击点在三维空间中的近似位置
      const depth = raycaster.ray.origin.distanceTo(new THREE.Vector3(0, 1.2, 0));
      pointerWorld.current
        .copy(raycaster.ray.origin)
        .addScaledVector(raycaster.ray.direction, depth);
    };

    element.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => element.removeEventListener('pointerdown', handlePointerDown);
  }, [camera, gl, raycaster]);

  useEffect(() => {
    const offIn = eventBus.on(EVENTS.DRILL_IN, () => {
      burst.current = { startedAt: -1, active: true };
      burstUniforms.uImplode.value = 0;
      burstUniforms.uOrigin.value.copy(pointerWorld.current);
      spreadTarget.current = 0.72;
      spreadUntil.current = performance.now() + 900;
    });

    const offOut = eventBus.on(EVENTS.DRILL_OUT, () => {
      burst.current = { startedAt: -1, active: true };
      burstUniforms.uImplode.value = 1;
      burstUniforms.uOrigin.value.set(0, 1.4, 0);
      spreadTarget.current = -0.55;
      spreadUntil.current = performance.now() + 900;
    });

    return () => {
      offIn();
      offOut();
    };
  }, [burstUniforms]);

  useFrame((state, delta) => {
    const step = Math.min(delta, 0.05);
    const now = performance.now();

    if (now > spreadUntil.current) spreadTarget.current = 0;

    flowUniforms.uTime.value = state.clock.elapsedTime;
    flowUniforms.uSpread.value = THREE.MathUtils.damp(
      flowUniforms.uSpread.value,
      spreadTarget.current,
      5,
      step,
    );
    flowUniforms.uOpacity.value = THREE.MathUtils.damp(
      flowUniforms.uOpacity.value,
      level === DrillLevel.PLANET ? 0.16 : 0.2,
      4,
      step,
    );

    if (burst.current.active) {
      if (burst.current.startedAt < 0) burst.current.startedAt = state.clock.elapsedTime;
      const progress = (state.clock.elapsedTime - burst.current.startedAt) / FX_BURST_DURATION;
      if (progress >= 1) {
        burst.current.active = false;
        burstUniforms.uProgress.value = 1;
        burstUniforms.uOpacity.value = 0;
      } else {
        burstUniforms.uProgress.value = progress;
        burstUniforms.uOpacity.value = 1;
      }
    }
  });

  return (
    <group name={`${NAMESPACE.B}particle_flow`}>
      <mesh
        name={`${NAMESPACE.B}particle_stream`}
        geometry={flowGeometry}
        frustumCulled={false}
        raycast={FX_NO_RAYCAST}
        renderOrder={3}
      >
        <shaderMaterial
          vertexShader={FX_FLOW_VERTEX_SHADER}
          fragmentShader={FX_FLOW_FRAGMENT_SHADER}
          uniforms={flowUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>

      <mesh
        name={`${NAMESPACE.B}particle_burst`}
        geometry={burstGeometry}
        frustumCulled={false}
        raycast={FX_NO_RAYCAST}
        renderOrder={4}
      >
        <shaderMaterial
          vertexShader={FX_BURST_VERTEX_SHADER}
          fragmentShader={FX_BURST_FRAGMENT_SHADER}
          uniforms={burstUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

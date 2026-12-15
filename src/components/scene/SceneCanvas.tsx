'use client';

/**
 * COLONY TWIN · Canvas 宿主（角色A独占）
 * B / C / D 三个角色的插入位在此文件内已用注释标出
 */

import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { CAMERA_POSITIONS } from '@/types/contracts';
import { useDrillStore } from '@/store/useDrillStore';
import ColonyScene from './ColonyScene';
import CameraRig from '../camera/CameraRig';
import SceneHud from './SceneHud';
import Effects from '../effects/Effects';
import Lighting from '../lighting/ColonyLights';

export default function SceneCanvas() {
  const isTransitioning = useDrillStore((state) => state.isTransitioning);
  const initialPose = CAMERA_POSITIONS[0];

  return (
    <>
      <Canvas
        className="absolute inset-0"
        dpr={[1, 1.75]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{
          position: initialPose.position,
          fov: 50,
          near: 0.1,
          far: 220,
        }}
      >
        <color attach="background" args={['#04060d']} />
        <fog attach="fog" args={['#04060d', 30, 70]} />

        <ambientLight intensity={0.75} />
        <hemisphereLight args={['#6fb2ef', '#04060d', 0.7]} />
        <directionalLight position={[8, 12, 6]} intensity={2.2} color="#cfe8ff" />
        <directionalLight position={[-10, -6, -8]} intensity={0.8} color="#3b82f6" />

        {/* FX_SLOT（角色B）：全息星球 / 粒子流 / 后处理 + 殖民地光照 */}
        <Effects />
        <Lighting />
        {/* --- B 关闭区 --- */}

        <ColonyScene />
        <CameraRig />

        <OrbitControls
          makeDefault
          enabled={!isTransitioning}
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.55}
          zoomSpeed={0.7}
          minDistance={1.5}
          maxDistance={36}
        />
      </Canvas>

      <SceneHud />
    </>
  );
}

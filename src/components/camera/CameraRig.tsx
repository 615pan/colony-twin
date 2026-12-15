'use client';

/**
 * COLONY TWIN · 相机控制器（角色A独占）
 * 每级独立位姿数组 CAMERA_POSITIONS[5] + GSAP 过渡
 */

import { useCallback, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import {
  CAMERA_POSITIONS,
  EVENTS,
  type DrillLevel,
  type ICameraPose,
} from '@/types/contracts';
import { useDrillStore } from '@/store/useDrillStore';
import { useGlobalStore } from '@/store/globalStore';
import { eventBus } from '@/utils/eventBus';

interface IOrbitLike {
  target: THREE.Vector3;
  update: () => void;
}

const TRANSITION_DURATION = 1.2;

export default function CameraRig() {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as unknown as IOrbitLike | null;
  const level = useDrillStore((state) => state.currentLevel);
  const setTransitioning = useDrillStore((state) => state.setTransitioning);

  const lookTarget = useRef(new THREE.Vector3(...CAMERA_POSITIONS[0].lookAt));
  const animating = useRef(false);
  const previousLevel = useRef<DrillLevel | null>(null);

  const syncControls = useCallback(() => {
    if (controls) {
      controls.target.copy(lookTarget.current);
      controls.update();
    }
  }, [controls]);

  useFrame(() => {
    if (animating.current) camera.lookAt(lookTarget.current);
  });

  useEffect(() => {
    const isFirstPose = previousLevel.current === null;
    const levelChanged = previousLevel.current !== level;
    previousLevel.current = level;

    if (!levelChanged) {
      // 仅 OrbitControls 重新挂载等情况：同步一次目标点，不重复播放动画
      syncControls();
      return;
    }

    const basePose = CAMERA_POSITIONS[level] ?? CAMERA_POSITIONS[0];
    const pose: ICameraPose = basePose;
    const targetPosition = new THREE.Vector3(...pose.position);
    const targetLook = new THREE.Vector3(...pose.lookAt);

    // 窄屏（竖屏 / 移动端）：按内容半径自动拉远，保证主体完整入画
    if (pose.fitRadius > 0 && camera instanceof THREE.PerspectiveCamera) {
      const halfFovY = THREE.MathUtils.degToRad(camera.fov / 2);
      const halfFovX = Math.atan(Math.tan(halfFovY) * camera.aspect);
      const fitTan = Math.min(Math.tan(halfFovY), Math.tan(halfFovX));
      const requiredDistance = (pose.fitRadius / fitTan) * 1.06;
      const offset = targetPosition.clone().sub(targetLook);
      if (offset.length() < requiredDistance) {
        targetPosition.copy(
          offset.normalize().multiplyScalar(requiredDistance).add(targetLook),
        );
      }
    }

    if (isFirstPose) {
      camera.position.copy(targetPosition);
      lookTarget.current.copy(targetLook);
      camera.lookAt(targetLook);
      animating.current = false;
      syncControls();
      eventBus.emit(EVENTS.LOADING_PROGRESS, { level, progress: 100 });
      return;
    }

    animating.current = true;
    setTransitioning(true);
    useGlobalStore.getState().setInteraction({ mode: 'TRANSITION' });
    eventBus.emit(EVENTS.LOADING_PROGRESS, { level, progress: 0 });

    const positionTween = gsap.to(camera.position, {
      x: targetPosition.x,
      y: targetPosition.y,
      z: targetPosition.z,
      duration: TRANSITION_DURATION,
      ease: 'expo.out',
      onUpdate: () => {
        eventBus.emit(EVENTS.LOADING_PROGRESS, {
          level,
          progress: Math.round(positionTween.progress() * 100),
        });
      },
      onComplete: () => {
        animating.current = false;
        setTransitioning(false);
        useGlobalStore.getState().setInteraction({ mode: 'IDLE' });
        eventBus.emit(EVENTS.LOADING_PROGRESS, { level, progress: 100 });
        syncControls();
      },
    });

    const lookTween = gsap.to(lookTarget.current, {
      x: targetLook.x,
      y: targetLook.y,
      z: targetLook.z,
      duration: TRANSITION_DURATION,
      ease: 'expo.out',
    });

    return () => {
      positionTween.kill();
      lookTween.kill();
      animating.current = false;
    };
  }, [camera, level, setTransitioning, syncControls]);

  return null;
}

'use client';

/**
 * COLONY TWIN · 场景级错误边界（角色A独占）
 * 任一建筑 / 层级崩溃时只替换局部，显示占位几何体，不影响其他区域
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { NAMESPACE } from '@/types/contracts';

export interface ISceneErrorBoundaryProps {
  /** 出错时占位体上显示的名称 */
  label: string;
  children: ReactNode;
  /** 占位体缩放 */
  scale?: number;
}

interface ISceneErrorBoundaryState {
  hasError: boolean;
}

function LostPlaceholder({ label, scale = 1 }: { label: string; scale?: number }) {
  return (
    <group name={`${NAMESPACE.A}lost_${label}`} scale={scale}>
      <mesh position={[0, 1, 0]}>
        <boxGeometry args={[2.2, 2, 2.2]} />
        <meshBasicMaterial
          color="#f87171"
          wireframe
          transparent
          opacity={0.45}
        />
      </mesh>
      <mesh position={[0, 1, 0]}>
        <boxGeometry args={[2.2, 2, 2.2]} />
        <meshStandardMaterial
          color="#1f2937"
          transparent
          opacity={0.25}
          roughness={1}
          side={THREE.DoubleSide}
        />
      </mesh>
      <Html position={[0, 2.6, 0]} center style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded border border-red-400/50 bg-red-950/70 px-2 py-1 text-[10px] tracking-widest text-red-200">
          该区域数据丢失
          <span className="ml-1 text-red-400/70">{label}</span>
        </div>
      </Html>
    </group>
  );
}

export default class SceneErrorBoundary extends Component<
  ISceneErrorBoundaryProps,
  ISceneErrorBoundaryState
> {
  state: ISceneErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ISceneErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[SCENE_ERROR] 区域渲染失败:', this.props.label, error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return <LostPlaceholder label={this.props.label} scale={this.props.scale} />;
    }
    return this.props.children;
  }
}

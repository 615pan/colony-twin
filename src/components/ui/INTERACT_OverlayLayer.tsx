'use client';

/**
 * COLONY TWIN · 交互覆盖层（角色D独占）
 * 归属：src/components/ui/INTERACT_OverlayLayer.tsx
 *
 * 本文件导出两个组件，分别挂在角色A指定的两个插入位：
 *   <INTERACT_PointerProbe />  → SceneCanvas.tsx 内、<ColonyScene /> 之后（Canvas 内）
 *   <INTERACT_OverlayLayer />  → </Canvas> 之后、与 <SceneHud /> 并列（DOM 层，z-index 最高）
 *
 * 覆盖层包含：加载进度条 / 新手引导三步 / 返回区域 / 音效开关 / 长按 tooltip
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  COLONY,
  DRILL_MAX_LEVEL,
  DrillLevel,
  EVENTS,
  LEVEL_LABEL,
  NAMESPACE,
  findNode,
  statusColor,
} from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';
import { useDrillStore } from '@/store/useDrillStore';
import { useGlobalStore } from '@/store/globalStore';
import { useInteractionStore } from '@/store/useInteractionStore';
import { interactRaycaster, type INTERACT_PickResult } from '@/utils/raycaster';
import {
  INTERACT_attachUnlock,
  INTERACT_bindAudioEvents,
  INTERACT_bindMuteState,
  INTERACT_playClick,
  INTERACT_toggleMute,
} from '@/utils/audioEngine';
import { useLoadingProgress } from '@/hooks/useLoadingProgress';
import {
  INTERACT_ONBOARDING_STEPS,
  useOnboarding,
} from '@/hooks/useOnboarding';
import { useMobileGestures } from '@/hooks/useMobileGestures';

const INTERACT_NO_RAYCAST = () => null;

/* ================================================================== *
 * 1. Canvas 内：射线拾取探针 + 悬停高亮壳
 * ================================================================== */

interface INTERACT_OrbitLike {
  rotateSpeed: number;
  zoomSpeed: number;
}

interface INTERACT_HighlightState {
  point: [number, number, number];
  radius: number;
}

export function INTERACT_PointerProbe() {
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as
    | INTERACT_OrbitLike
    | null;

  const [highlight, setHighlight] = useState<INTERACT_HighlightState | null>(null);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null);

  const pointer = useRef({ x: 0, y: 0, active: false });
  const hovered = useRef<{ id: string; level: DrillLevel } | null>(null);
  const levelAtPointerDown = useRef<DrillLevel>(useDrillStore.getState().currentLevel);

  /* 1.1 把相机 / 场景 / 画布交给射线单例 */
  useEffect(() => {
    interactRaycaster.attach({ camera, scene, domElement: gl.domElement });
    return () => interactRaycaster.detach();
  }, [camera, scene, gl]);

  /* 1.2 悬停变化时对外发事件（HOVER_ENTER / HOVER_EXIT 归 D 独占发出） */
  const applyHover = useCallback((next: INTERACT_PickResult | null) => {
    const previous = hovered.current;
    const nextId = next?.nodeId ?? null;
    if ((previous?.id ?? null) === nextId) return;

    if (previous) {
      eventBus.emit(EVENTS.HOVER_EXIT, { id: previous.id, level: previous.level });
    }

    if (next) {
      const level = useGlobalStore.getState().scene.currentLevel;
      hovered.current = { id: next.nodeId, level };
      eventBus.emit(EVENTS.HOVER_ENTER, { id: next.nodeId, level });
      setHighlight({ point: next.point, radius: next.radius });
    } else {
      hovered.current = null;
      setHighlight(null);
    }

    useInteractionStore.getState().setHovered(nextId);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = nextId ? 'pointer' : 'auto';
    }
  }, []);

  /* 1.3 指针 / 点击监听（passive，不改 R3F 任何行为） */
  useEffect(() => {
    const canvas = gl.domElement;

    const onPointerDown = (event: PointerEvent) => {
      levelAtPointerDown.current = useDrillStore.getState().currentLevel;
      pointer.current.x = event.clientX;
      pointer.current.y = event.clientY;
      pointer.current.active = event.pointerType === 'mouse';
    };

    const onPointerMove = (event: PointerEvent) => {
      pointer.current.x = event.clientX;
      pointer.current.y = event.clientY;
      pointer.current.active = event.pointerType === 'mouse';
    };

    const onPointerLeave = () => {
      pointer.current.active = false;
      applyHover(null);
    };

    // 桌面点击下钻：若角色A的 R3F onClick 已经改过层级，这里不重复执行
    const onClick = (event: MouseEvent) => {
      const levelAtDown = levelAtPointerDown.current;
      // 延到当前事件循环末尾，等 R3F 的 onClick（角色A 的 drillIn）先跑完再判定
      window.setTimeout(() => {
        const store = useDrillStore.getState();
        if (store.currentLevel !== levelAtDown) return;
        if (store.currentLevel >= DRILL_MAX_LEVEL) return;
        const hit = interactRaycaster.pick(event.clientX, event.clientY);
        if (!hit) return;
        INTERACT_playClick();
        applyHover(null);
        store.drillIn(hit.nodeId);
      }, 0);
    };

    canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
    canvas.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('pointerleave', onPointerLeave, { passive: true });
    canvas.addEventListener('click', onClick);
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('click', onClick);
    };
  }, [gl, applyHover]);

  /* 1.4 触摸设备灵敏度优化（只调 OrbitControls 参数，不动它的实现） */
  useEffect(() => {
    if (!controls || typeof window === 'undefined') return;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (!coarse) return;
    const previous = { rotateSpeed: controls.rotateSpeed, zoomSpeed: controls.zoomSpeed };
    controls.rotateSpeed = 0.78;
    controls.zoomSpeed = 0.95;
    return () => {
      controls.rotateSpeed = previous.rotateSpeed;
      controls.zoomSpeed = previous.zoomSpeed;
    };
  }, [controls]);

  /* 1.5 每帧检测：鼠标位置 → 可交互对象 */
  useFrame((state) => {
    const level = useGlobalStore.getState().scene.currentLevel;
    if (hovered.current && hovered.current.level !== level) {
      // 层级切换后旧对象已卸载，立刻收掉悬停态
      applyHover(null);
    }

    if (pointer.current.active) {
      applyHover(interactRaycaster.pick(pointer.current.x, pointer.current.y));
    }

    if (materialRef.current) {
      const pulse = 0.3 + Math.sin(state.clock.elapsedTime * 4.4) * 0.16;
      materialRef.current.opacity = pulse;
    }
  });

  if (!highlight) return null;

  return (
    <mesh
      position={highlight.point}
      raycast={INTERACT_NO_RAYCAST}
      renderOrder={8}
      name={`${NAMESPACE.D}hover_shell`}
    >
      <sphereGeometry
        args={[Math.max(0.35, highlight.radius * 1.16), 20, 14]}
      />
      <meshBasicMaterial
        ref={materialRef}
        color="#00d4ff"
        wireframe
        transparent
        opacity={0.34}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

/* ================================================================== *
 * 2. DOM 层：加载进度条 + 新手引导 + 返回区域 + 音效开关 + tooltip
 * ================================================================== */

interface INTERACT_ScreenRing {
  key: string;
  x: number;
  y: number;
  size: number;
  label?: string;
}

interface INTERACT_PanelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function INTERACT_OverlayLayer() {
  const level = useDrillStore((state) => state.currentLevel);
  const drillOut = useDrillStore((state) => state.drillOut);
  const isMuted = useInteractionStore((state) => state.isMuted);

  const loading = useLoadingProgress();
  const onboarding = useOnboarding();

  /* 2.1 音效：解锁 / 事件绑定 / 静音同步 */
  useEffect(() => {
    const unbindMute = INTERACT_bindMuteState();
    const unbindEvents = INTERACT_bindAudioEvents();
    const detachUnlock = INTERACT_attachUnlock();
    return () => {
      unbindEvents();
      unbindMute();
      detachUnlock();
    };
  }, []);

  /* 2.2 长按 tooltip */
  const [tooltip, setTooltip] = useState<{
    nodeId: string;
    clientX: number;
    clientY: number;
  } | null>(null);
  const tooltipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleLongPress = useCallback(
    (info: { nodeId: string; clientX: number; clientY: number } | null) => {
      if (tooltipTimer.current) clearTimeout(tooltipTimer.current);
      setTooltip(info);
      if (info) {
        INTERACT_playClick();
        tooltipTimer.current = setTimeout(() => setTooltip(null), 2600);
      }
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (tooltipTimer.current) clearTimeout(tooltipTimer.current);
    };
  }, []);

  useMobileGestures({ onLongPress: handleLongPress });

  /* 2.3 引导高亮：把 3D 目标投影到屏幕（每 120ms 重算一次） */
  const [rings, setRings] = useState<INTERACT_ScreenRing[]>([]);
  const [panelRect, setPanelRect] = useState<INTERACT_PanelRect | null>(null);

  const stepDef = onboarding.active
    ? INTERACT_ONBOARDING_STEPS[onboarding.step]
    : null;

  useEffect(() => {
    if (!onboarding.active || !stepDef) {
      setRings([]);
      setPanelRect(null);
      return;
    }

    let frame = 0;
    const measure = () => {
      if (stepDef.highlight === 'planet') {
        const projected = interactRaycaster.project(new THREE.Vector3(0, 0, 0));
        // 用基地标记的球面半径（contracts 里约 5.06）换算星球在屏幕上的像素半径，光圈永远贴合星球大小
        const rimRadius = Math.hypot(...(COLONY.bases[0]?.position ?? [0, 0, 5.06]));
        const rim = interactRaycaster.project(new THREE.Vector3(rimRadius, 0, 0));
        const radiusPx =
          projected && rim ? Math.hypot(rim.x - projected.x, rim.y - projected.y) : 0;
        const size = Math.max(200, radiusPx * 2 * 1.16);
        setRings(
          projected
            ? [{ key: 'planet', x: projected.x, y: projected.y, size, label: '星球' }]
            : [],
        );
        setPanelRect(null);
        return;
      }

      if (stepDef.highlight === 'objects') {
        const nodes = interactRaycaster.listInteractive();
        const next: INTERACT_ScreenRing[] = [];
        nodes.forEach((node) => {
          const projected = interactRaycaster.project(
            new THREE.Vector3(node.position[0], node.position[1], node.position[2]),
          );
          if (!projected) return;
          next.push({
            key: node.id,
            x: projected.x,
            y: projected.y,
            size: 96,
            label: findNode(node.id)?.name ?? node.id,
          });
        });
        setRings(next);
        setPanelRect(null);
        return;
      }

      setRings([]);
      const el = document.querySelector('[data-testid="UI_DATA_PANEL"]');
      if (el) {
        const rect = el.getBoundingClientRect();
        setPanelRect({
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        });
      } else {
        setPanelRect(null);
      }
    };

    measure();
    const tick = () => {
      measure();
      frame = window.setTimeout(tick, 120);
    };
    frame = window.setTimeout(tick, 120);

    return () => window.clearTimeout(frame);
  }, [onboarding.active, stepDef]);

  /* 2.4 tooltip 内容 */
  const tooltipContent = useMemo(() => {
    if (!tooltip) return null;
    const node = findNode(tooltip.nodeId);
    if (!node) return null;

    let extra = '';
    if (node.level === DrillLevel.ROOM) {
      for (const base of COLONY.bases) {
        for (const building of base.buildings) {
          for (const floor of building.floors) {
            const room = floor.rooms.find((item) => item.id === node.id);
            if (room) {
              extra = `${room.temperature}°C · 负载 ${room.power}% · 氧气 ${room.oxygen}%`;
            }
          }
        }
      }
    }

    return {
      name: node.name,
      level: LEVEL_LABEL[node.level],
      status: node.status,
      extra,
    };
  }, [tooltip]);

  return (
    <>
      {/* 加载进度条：顶部 2px，青蓝 → 紫渐变 */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px] transition-opacity duration-500"
        style={{ opacity: loading.visible ? 1 : 0 }}
        data-testid="INTERACT_LOADING_BAR"
      >
        <div
          className="h-full w-full"
          style={{ backgroundColor: 'rgba(2, 8, 24, 0.9)' }}
        />
        <div
          className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#00d4ff] to-[#7b2fff] shadow-[0_0_10px_rgba(0,212,255,0.85)] transition-[width] duration-150 ease-out"
          style={{ width: `${loading.progress}%` }}
        />
      </div>

      {/* 返回区域（题目要求的「点击返回区域 → drillOut」）+ 音效开关 */}
      {level > DrillLevel.PLANET && (
        <button
          type="button"
          onClick={() => drillOut()}
          className="pointer-events-auto fixed left-2 top-1/2 z-[45] -translate-y-1/2 rounded-full border border-white/15 bg-slate-950/70 px-2 py-2 text-[10px] tracking-[0.16em] text-slate-300 shadow-lg shadow-black/40 backdrop-blur-md transition-colors hover:border-cyan-300/60 hover:text-cyan-200"
          aria-label="返回上一级"
          data-testid="INTERACT_BACK_ZONE"
        >
          ←
        </button>
      )}

      <button
        type="button"
        onClick={() => INTERACT_toggleMute()}
        className={`pointer-events-auto fixed left-2 z-[45] rounded-full border px-2 py-1 text-[9px] tracking-[0.14em] shadow-lg shadow-black/40 backdrop-blur-md transition-colors ${
          level > DrillLevel.PLANET ? 'top-[calc(50%+28px)]' : 'top-1/2 -translate-y-1/2'
        } ${
          isMuted
            ? 'border-white/10 bg-slate-950/70 text-slate-500 hover:text-slate-300'
            : 'border-cyan-300/40 bg-cyan-400/10 text-cyan-200 hover:bg-cyan-400/20'
        }`}
        aria-label={isMuted ? '开启音效' : '关闭音效'}
        data-testid="INTERACT_MUTE"
      >
        {isMuted ? '音效·关' : '音效·开'}
      </button>

      {/* 长按 tooltip */}
      {tooltip && tooltipContent && (
        <div
          className="pointer-events-none fixed z-[65] max-w-[220px] rounded-lg border border-cyan-300/40 bg-slate-950/90 px-2.5 py-1.5 shadow-xl shadow-black/50 backdrop-blur-md"
          style={{
            left: Math.min(tooltip.clientX + 12, window.innerWidth - 232),
            top: Math.max(12, tooltip.clientY - 64),
          }}
          data-testid="INTERACT_TOOLTIP"
        >
          <p className="flex items-center gap-1.5 text-[11px] text-slate-100">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: statusColor(tooltipContent.status) }}
            />
            {tooltipContent.name}
          </p>
          <p className="mt-0.5 text-[9px] tracking-[0.14em] text-cyan-300/80">
            {tooltipContent.level}
            {tooltipContent.extra ? ` · ${tooltipContent.extra}` : ''}
          </p>
        </div>
      )}

      {/* 新手引导 */}
      {onboarding.active && stepDef && (
        <div
          className="pointer-events-none fixed inset-0 z-[70]"
          data-testid="INTERACT_ONBOARDING"
          data-step={onboarding.step}
        >
          {/* 压暗场景，弱化粒子干扰：第一步用「聚光灯」留出星球，其余步骤整体压暗 */}
          <div
            className="absolute inset-0"
            style={
              stepDef.highlight === 'planet' && rings[0]
                ? {
                    background: `radial-gradient(circle at ${rings[0].x}px ${rings[0].y}px, rgba(2,8,24,0.04) 0px, rgba(2,8,24,0.04) ${Math.round(
                      rings[0].size * 0.52,
                    )}px, rgba(2,8,24,0.66) ${Math.round(rings[0].size * 0.92)}px)`,
                  }
                : { backgroundColor: 'rgba(2, 8, 24, 0.55)' }
            }
          />

          {/* 高亮光圈 */}
          {rings.map((ring) => (
            <div
              key={ring.key}
              className="absolute rounded-full border-[3px] border-[#00d4ff] shadow-[0_0_28px_rgba(0,212,255,0.55)]"
              style={{
                left: ring.x - ring.size / 2,
                top: ring.y - ring.size / 2,
                width: ring.size,
                height: ring.size,
                animation: 'INTERACT_breathe 2.1s ease-in-out infinite',
              }}
            />
          ))}

          {panelRect && (
            <div
              className="absolute rounded-2xl border-[3px] border-[#00d4ff] shadow-[0_0_28px_rgba(0,212,255,0.45)]"
              style={{
                left: panelRect.left - 4,
                top: panelRect.top - 4,
                width: panelRect.width + 8,
                height: panelRect.height + 8,
                animation: 'INTERACT_breathe 2.1s ease-in-out infinite',
              }}
            />
          )}

          {/* 文案卡 */}
          <div className="pointer-events-auto absolute inset-x-3 bottom-24 mx-auto max-w-[440px] rounded-2xl border border-cyan-300/30 bg-slate-950/85 p-3 shadow-2xl shadow-black/60 backdrop-blur-md md:bottom-8">
            <p className="flex items-center justify-between text-[9px] tracking-[0.22em] text-cyan-300/80">
              <span>
                新手引导 {onboarding.step + 1}/{onboarding.total}
              </span>
              <button
                type="button"
                onClick={() => onboarding.skip()}
                className="rounded-full border border-white/15 px-2 py-0.5 text-[9px] tracking-[0.14em] text-slate-400 transition-colors hover:border-cyan-300/50 hover:text-cyan-200"
                data-testid="INTERACT_ONBOARDING_SKIP"
              >
                跳过
              </button>
            </p>
            <p className="mt-1.5 text-[13px] tracking-[0.06em] text-slate-100">
              {stepDef.title}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
              {stepDef.hint}
            </p>
            <div className="mt-2 flex items-center justify-between">
              <span className="flex gap-1">
                {INTERACT_ONBOARDING_STEPS.map((item) => (
                  <span
                    key={item.index}
                    className={`h-1 w-4 rounded-full transition-colors ${
                      item.index === onboarding.step
                        ? 'bg-[#00d4ff]'
                        : 'bg-white/15'
                    }`}
                  />
                ))}
              </span>
              <button
                type="button"
                onClick={() => onboarding.next()}
                className="rounded-full border border-cyan-300/40 bg-cyan-400/10 px-3 py-1 text-[10px] tracking-[0.14em] text-cyan-200 transition-colors hover:bg-cyan-400/20"
                data-testid="INTERACT_ONBOARDING_NEXT"
              >
                {onboarding.step + 1 === onboarding.total ? '开始探索' : '下一步'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 呼吸光圈关键帧（局部注入，避免改动 globals.css） */}
      <style jsx global>{`
        @keyframes INTERACT_breathe {
          0%,
          100% {
            transform: scale(0.96);
            opacity: 0.75;
          }
          50% {
            transform: scale(1.04);
            opacity: 1;
          }
        }
      `}</style>
    </>
  );
}

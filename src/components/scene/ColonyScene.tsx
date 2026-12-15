'use client';

/**
 * COLONY TWIN · 场景路由（角色A独占）
 * 按当前层级渲染唯一活动层，每层独立 ErrorBoundary
 */

import { DrillLevel } from '@/types/contracts';
import { useDrillStore } from '@/store/useDrillStore';
import Planet from './Planet';
import Base from './Base';
import Building from './Building';
import Floor from './Floor';
import Room from './Room';
import SceneErrorBoundary from './SceneErrorBoundary';

export default function ColonyScene() {
  const level = useDrillStore((state) => state.currentLevel);
  const drillPath = useDrillStore((state) => state.drillPath);
  const focusTarget = drillPath.length > 0 ? drillPath[drillPath.length - 1] : null;

  if (level === DrillLevel.PLANET || !focusTarget) {
    return (
      <SceneErrorBoundary key="planet" label="星球">
        <Planet />
      </SceneErrorBoundary>
    );
  }

  const sceneKey = `${level}-${focusTarget}`;

  switch (level) {
    case DrillLevel.BASE:
      return (
        <SceneErrorBoundary key={sceneKey} label="基地">
          <Base baseId={focusTarget} />
        </SceneErrorBoundary>
      );
    case DrillLevel.BUILDING:
      return (
        <SceneErrorBoundary key={sceneKey} label="建筑">
          <Building buildingId={focusTarget} />
        </SceneErrorBoundary>
      );
    case DrillLevel.FLOOR:
      return (
        <SceneErrorBoundary key={sceneKey} label="楼层">
          <Floor floorId={focusTarget} />
        </SceneErrorBoundary>
      );
    case DrillLevel.ROOM:
      return (
        <SceneErrorBoundary key={sceneKey} label="房间">
          <Room roomId={focusTarget} />
        </SceneErrorBoundary>
      );
    default:
      return null;
  }
}

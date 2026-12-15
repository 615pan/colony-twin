# COLONY TWIN · 交接单（第一棒 A）

> 交付人：系统架构师 A ｜ 交付范围：项目地基 + 五级下钻链路 + 接口契约
> 项目根目录：`colony-twin/` ｜ 技术栈：Next.js 14.2.5 (App Router) + R3F 8.17 + drei 9.114 + Zustand 4.5 + GSAP 3.12 + TS strict

---

## 0. 30 秒上手

```bash
cd colony-twin
npm install
npm run dev        # 本机 3000 被占用时会自动切到 3001，以终端输出为准
npx tsc --noEmit   # 应为 0 错误
```

可运行链路：星球 → 点击基地标记 → 基地（5 座建筑）→ 建筑（楼层剖面）→ 楼层（4 个房间）→ 房间内部；
面包屑可跳回任意层级，`Esc` 等价于回退一级。

---

## 1. 我创建的完整文件列表

### 1.1 共享契约层（**只读，任何人不得修改**）

| 文件 | 说明 |
| --- | --- |
| `src/types/contracts.ts` | 层级枚举、三段状态、EVENTS、事件 payload 类型、命名空间、殖民地数据拓扑、节点索引 `findNode()`、相机位姿 `CAMERA_POSITIONS[5]` |
| `src/store/globalStore.ts` | scene / ui / interaction 三段状态 + `setScene` / `setUI` / `setInteraction` |
| `src/utils/eventBus.ts` | `on` / `off` / `emit` / `listenerCount`，emit 时运行时校验事件名 |

### 1.2 角色 A 独占（scene / camera / useDrillStore）

| 文件 | 说明 |
| --- | --- |
| `src/store/useDrillStore.ts` | 下钻状态机：`currentLevel` + `drillPath` 历史栈 + `drillIn` / `drillOut` / `jumpToLevel` / `reset` / `setTransitioning` |
| `src/components/camera/CameraRig.tsx` | 每级位姿 + GSAP 1.2s `expo.out` 过渡 + 竖屏自动拉远 + `LOADING_PROGRESS` 发射 |
| `src/components/scene/SceneCanvas.tsx` | `<Canvas>` 宿主、灯光、OrbitControls，**B / D 的插入位在此** |
| `src/components/scene/ColonyScene.tsx` | 按层级路由唯一活动层 |
| `src/components/scene/Planet.tsx` | L0 星球：球体 + 经纬网格 + 3 个基地标记 |
| `src/components/scene/Base.tsx` | L1 基地：平台 + 5 座不同几何体建筑（圆柱/立方/锥/八面体/环） |
| `src/components/scene/Building.tsx` | L2 建筑：楼层剖面展开（3 层楼板带间隙） |
| `src/components/scene/Floor.tsx` | L3 楼层：房间平面（2×2 共 4 个房间） |
| `src/components/scene/Room.tsx` | L4 房间：墙体 + 舱门 + 操作台 + 机柜 + 状态信标 |
| `src/components/scene/Breadcrumb.tsx` | 顶部面包屑 + 回退按钮 + `Esc` 快捷键 |
| `src/components/scene/SceneHud.tsx` | 过渡进度条（消费 `LOADING_PROGRESS`）+ 当前层级/告警点 |
| `src/components/scene/SceneErrorBoundary.tsx` | 场景级错误边界 + 「该区域数据丢失」占位几何体 |
| `src/components/scene/useHoverState.ts` | `HOVER_ENTER` / `HOVER_EXIT` 的唯一发射点（含 cursor 处理） |

### 1.3 应用外壳（A 重写）

| 文件 | 说明 |
| --- | --- |
| `src/app/page.tsx` | 页面外壳，**C 的 `<DataPanel />` 插入位在此** |
| `src/app/layout.tsx` | 去掉 `next/font/google`（零外部资源），补 viewport / themeColor |
| `src/app/globals.css` | 深空底色、`100dvh`、禁用滚动与触摸高亮 |

### 1.4 空目录（已建好 `.gitkeep`，等待对应角色填充）

`src/components/effects/`（B）、`src/components/lighting/`（B）、`src/shaders/`（B）、
`src/components/ui/`（C/D）、`src/services/`（C）、`src/hooks/`（D）、`docs/`

### 1.5 依赖与清理

- 新增依赖：`three@0.169` `@react-three/fiber@8.17` `@react-three/drei@9.114` `zustand@4.5` `gsap@3.12` `@types/three`
- 删除脚手架自带且未使用的 `public/next.svg`、`public/vercel.svg`（零外部资源）

---

## 2. 我暴露的接口清单

### 2.1 `src/types/contracts.ts`

```ts
export enum DrillLevel { PLANET = 0, BASE = 1, BUILDING = 2, FLOOR = 3, ROOM = 4 }

export interface ISceneState { currentLevel: DrillLevel; focusTarget: string | null; drillPath: string[] }
export interface IUIState { panelVisible: boolean; activeTab: string; alertLevel: 'green' | 'yellow' | 'red' }
export interface IInteractionState { mode: 'IDLE' | 'FOCUS' | 'TRANSITION' }

export const EVENTS = {
  DRILL_IN: 'DRILL_IN', DRILL_OUT: 'DRILL_OUT',
  HOVER_ENTER: 'HOVER_ENTER', HOVER_EXIT: 'HOVER_EXIT',
  ALERT_TRIGGER: 'ALERT_TRIGGER', LOADING_PROGRESS: 'LOADING_PROGRESS',
} as const;
```

补充导出（同文件，均为只读）：

| 导出 | 用途 |
| --- | --- |
| `IEventPayloadMap` | 6 个事件的 payload 类型（见 2.3） |
| `LEVEL_LABEL` / `DRILL_MAX_LEVEL` | 层级中文名 / 最大层级 |
| `COLONY: IColony` | 全量拓扑：3 基地 × 5 建筑 × 3 楼层 × 4 房间 = 180 个房间，含 `status/temperature/power/oxygen` |
| `findNode(id): INodeRef \| null` | 按 id 反查 `{ id, name, level, status, parentId }`（面包屑 / 告警 / 面板都用它） |
| `statusColor(status)` / `worstStatus(a,b)` | 状态配色 / 取更严重的状态 |
| `CAMERA_POSITIONS: [ICameraPose × 5]` | 索引 = `DrillLevel`，每项 `{ position, lookAt, fitRadius }` |
| `NAMESPACE` | `{ A:'SCENE_', B:'FX_', C:'UI_', D:'INTERACT_' }` |

节点 id 规则（可直接用于构造测试数据）：
`base-alpha` → `base-alpha-b1`（建筑）→ `base-alpha-b1-f2`（楼层）→ `base-alpha-b1-f2-r3`（房间）。

### 2.2 `src/store/globalStore.ts`

```ts
useGlobalStore.getState().setScene({ currentLevel, focusTarget, drillPath }); // 已由 useDrillStore 自动同步
useGlobalStore.getState().setUI({ panelVisible, activeTab, alertLevel });
useGlobalStore.getState().setInteraction({ mode });
// 读取：useGlobalStore((s) => s.ui.alertLevel)
```

约定：`useDrillStore` 是层级/路径的**唯一真源**，每次变更自动写入 `globalStore.scene`；
`currentLevel` 变化时 `interaction.mode` 由 `CameraRig` 置为 `TRANSITION`，动画结束回 `IDLE`；`FOCUS` 留给 D。

### 2.3 `src/utils/eventBus.ts` 与 6 个事件

```ts
const off = eventBus.on(EVENTS.DRILL_IN, (p) => {});  // p 类型自动推断
eventBus.emit(EVENTS.DRILL_IN, { level, targetId, path });
eventBus.off(EVENTS.DRILL_IN, handler);
```

| 事件 | payload | 发射点（可验证的调用点） |
| --- | --- | --- |
| `DRILL_IN` | `{ level, targetId, path }` | `src/store/useDrillStore.ts` → `drillIn()` |
| `DRILL_OUT` | `{ level, targetId, path }` | `src/store/useDrillStore.ts` → `drillOut()` / `jumpToLevel()` / `reset()` |
| `HOVER_ENTER` | `{ id, level }` | `src/components/scene/useHoverState.ts` → `enter()` |
| `HOVER_EXIT` | `{ id, level }` | `src/components/scene/useHoverState.ts` → `leave()` |
| `ALERT_TRIGGER` | `{ id, level: 'yellow'\|'red', message }` | `src/store/useDrillStore.ts` → `emitAlert()`（进入非 green 节点时） |
| `LOADING_PROGRESS` | `{ level, progress: 0..100 }` | `src/components/camera/CameraRig.tsx`（GSAP onUpdate/onComplete） |

---

## 3. 角色 B 插入位置（effects / shaders / lighting）

1. **`<Effects />`** → `src/components/scene/SceneCanvas.tsx` **第 41 行** 的注释
   `{/* FX_SLOT（角色B）：在下一行插入 <Effects /> */}` 之后、`<ColonyScene />`（第 44 行）之前插入：
   ```tsx
   <Effects />            // 建议放 Bloom / Vignette 等后处理，注意保持 Canvas 内、CameraRig 之前
   ```
2. **灯光接管**：`SceneCanvas.tsx` 第 36–39 行的 `ambientLight / hemisphereLight / directionalLight` 若要替换为
   `src/components/lighting/*`，请**只加不改**（保留现有 3 个方向光，否则其他层级会变黑）。
3. 转场钩子：监听 `eventBus.on(EVENTS.DRILL_IN / DRILL_OUT)` 或读 `useDrillStore((s) => s.currentLevel)`；
   `useDrillStore((s) => s.isTransitioning)` 可判断 1.2s 飞行窗口，用于闪白/冲击波等效果。

## 4. 角色 C 插入位置（ui / services / useDataStore）

1. **`<DataPanel />`** → `src/app/page.tsx` **第 21 行** 的注释
   `{/* UI_SLOT（角色C）：在此处插入 <DataPanel /> */}` 位置插入（`<main>` 内、`Breadcrumb` 之后，
   建议 `fixed` 定位并用 `pointer-events-auto`，页面外层是 `pointer-events-none` 的提示层，不会被遮挡）。
2. 数据来源：`globalStore.scene`（当前层级与路径）+ `findNode(id)` + `COLONY`（温度/电量/氧气）+ `ALERT_TRIGGER` 事件。
3. 请勿修改 `Breadcrumb.tsx` / `SceneHud.tsx`；如需显示层信息，用 `globalStore.ui`（`activeTab` / `panelVisible` / `alertLevel`）。
4. 面板开合请写 `setUI({ panelVisible })`，A 的 HUD 只读不写。

## 5. 角色 D 挂载位置（raycaster / audio / hooks / useInteractionStore）

| 内容 | 挂载点 |
| --- | --- |
| 射线拾取（自定义 hover/select 增强） | `src/components/scene/SceneCanvas.tsx` 第 44 行 `<ColonyScene />` **之后、`<CameraRig />` 之前**（Canvas 内）挂 `<PointerProbe />` |
| 音效引擎（`src/utils/audioEngine.ts`） | 推荐在 `src/components/scene/SceneCanvas.tsx` 第 58 行 `</Canvas>` **之后**、`<SceneHud />` 旁挂 `<AudioBridge />`（DOM 侧，避免 useFrame 中做音频调度） |
| 事件驱动音效 | `eventBus.on(EVENTS.DRILL_IN / DRILL_OUT)` 做下钻音，`HOVER_ENTER` 做轻音，`ALERT_TRIGGER` 做告警音 |
| 交互模式 | `globalStore.setInteraction({ mode: 'FOCUS' })` 由你在 hover/选中时写入；`TRANSITION` 由 A 的 CameraRig 占用，请勿覆盖 |

> 现有 hover 事件已由 `src/components/scene/useHoverState.ts` 统一发射；如需扩展请在**你自己的 hook**里组合，
> 不要直接改该文件（如必须改，先在群里同步，避免与 A 的后续修改冲突）。

---

## 6. 质量闸门（6/6 全过，附证据）

| 闸门 | 结果 | 证据 |
| --- | --- | --- |
| 1. `npm run dev` 零报错启动 | 通过 | `✓ Ready in 2.9s`；浏览器 console 无 error（含桌面 1440×900 与 iPhone 竖屏 390×844 两轮） |
| 2. 五级链路可走通 | 通过 | 自动化点击验证：面包屑依次为 `星球 · KEPLER-442b` → `› 基地Alpha` → `› 反应堆` → `› 1F` → `› 储备间`，无中断 |
| 3. 面包屑可回退任意层级 | 通过 | 从 L4 点击「星球 · KEPLER-442b」直接回到 L0，路径栈清空、相机动画正常 |
| 4. `npx tsc --noEmit` | 通过 | 0 错误；`npm run build` 亦通过（含 ESLint 校验） |
| 5. 契约与实现一致 | 通过 | L0–L4 组件全部只读 `contracts.ts` 的类型与 `CAMERA_POSITIONS`；`drillPath.length === currentLevel` 为强制不变量 |
| 6. 6 个事件均有实际调用点 | 通过 | 见 2.3 表；`HOVER_ENTER/EXIT` 另有光标变化实测（`pointer` ↔ `auto`），`ALERT_TRIGGER` 实测使告警点变红 `rgb(248,113,113)` |

---

## 7. 已知限制与注意事项

1. **相机位姿是「每级一组」**：同一层级内不同目标共用位姿（不做按目标偏移），这是契约里 `CAMERA_POSITIONS[5]` 的设计前提；若后续要按目标差异化，需要扩契约 → 全员同步。
2. **星球已去掉自转**：自转会破坏点击定位与自动化验证；如 B 要加自转，请确保拾取仍然可用（或改为「空闲 5s 后自转，hover 暂停」）。
3. **渲染环境**：headless 浏览器默认无 WebGL，视觉回归需加 `--enable-unsafe-swiftshader`（本机验证方式）；无 WebGL 时不做降级提示，建议 C/D 后续补一个兜底文案。
4. **`<Html>` 标签是 DOM 实现**：每级最多约 7 个，移动端暂未见性能问题；若 B 加大量后处理，优先降低标签数量。
5. **横竖屏切换**：`CameraRig` 只在层级变化时做 GSAP 过渡，窗口尺寸突变会瞬移相机（不做补间）。
6. **过渡期间** `OrbitControls` 被禁用（`enabled={!isTransitioning}`），避免与 GSAP 抢相机。
7. **开发端口**：本机 3000 被其它项目占用时会自动使用 3001，请以终端输出为准。
8. **不要并行跑 `npm run build` 与 `npm run dev`**：build 会覆盖 `.next`，导致 dev 报 `Cannot find module './xxx.js'`，重启 dev 即可恢复。
9. **Git 未安装**：当前环境 `git` 命令不存在（`C:\Program Files\Git` 不存在），因此**未能执行** `git init / add / commit / push`。仓库根 `.gitignore` 已由脚手架生成（含 `node_modules`、`.next`）。装好 Git 后执行：
   ```bash
   cd colony-twin && git init && git add . && git commit -m "feat(A): 系统架构+下钻链路+接口契约 [闸门: 6/6通过]"
   ```
10. **契约修改流程**：`contracts.ts` / `globalStore.ts` / `eventBus.ts` 只读共享，任何改动都必须全组同步后再改，否则 B/C/D 会同时类型报错（这正是排查类型错误的第一个检查点）。

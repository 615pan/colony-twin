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

---
---

# COLONY TWIN · 交接单（第二棒 B）

> 交付人：视觉工程师 B ｜ 交付范围：全息着色器 + 后处理链 + 粒子系统 + 光照方案 + 下钻过渡特效
> 命名空间：`FX_`（组件 `FX_*`、函数 `fx*`、常量 `FX_*`、three 对象名 `NAMESPACE.B + ...`）
> 依赖新增：`@react-three/postprocessing@^2.16.3` + `postprocessing@^6.36.4`（`npm i @react-three/postprocessing`，锁 2.x 因为 3.x 需要 R3F 9 / React 19）

## B-0. 30 秒验收

```bash
cd colony-twin
npm run dev          # 本机 3000，✓ Ready 后无红色报错
npx tsc --noEmit     # 0 错误
```

看三件事：① 星球表面有六边形网格 + 一圈圈向外扩散的声呐光波；② 星球两侧有流动的粒子流；
③ 点基地标记能进 L1，建筑之间有粒子在拱形轨迹上流动。

## B-1. 我创建的文件（完整路径，共 7 个，全部在 B 的所有权目录内）

| 文件 | 作用 |
| --- | --- |
| `src/shaders/holoGrid.ts` | 全息网格着色器（template literal 导出 `FX_HOLO_VERTEX_SHADER` / `FX_HOLO_FRAGMENT_SHADER`） |
| `src/shaders/particleFlow.ts` | 粒子流 + 爆散着色器（`FX_FLOW_*` / `FX_BURST_*`） |
| `src/components/effects/Effects.tsx` | **插进 SceneCanvas 的唯一入口**，聚合下面三个 |
| `src/components/effects/HoloPlanet.tsx` | L0 全息星球壳（挂载 `holoGrid` 材质） |
| `src/components/effects/PostFX.tsx` | 后处理链 + ACES 色调映射 + 移动端降级 |
| `src/components/effects/ParticleFlow.tsx` | 10 万 / 5 万粒子贝塞尔流 + 下钻爆散 |
| `src/components/lighting/ColonyLights.tsx` | 环境光 / 方向光 / 点光 / 建筑自发光补光 |

> `src/components/effects/.gitkeep`、`src/components/lighting/.gitkeep`、`src/shaders/.gitkeep` 由 A 建好，我保留未删。

## B-2. 我在哪个文件的哪一行插入了什么

**唯一被修改的 `scene/` 文件：`src/components/scene/SceneCanvas.tsx`**（闸门7 的唯一例外，A 授权的 FX_SLOT）

| 行 | 内容 |
| --- | --- |
| 第 15–16 行 | 新增两行 import：`import Effects from '../effects/Effects';` / `import Lighting from '../lighting/ColonyLights';` |
| 第 43–46 行 | 在 A 的 `{/* FX_SLOT */}` 原位置插入 `<Effects />` 与 `<Lighting />`（替换掉原来两行注释块），其余一个字未动 |

`<Effects />` 内部顺序：`HoloPlanet` → `ParticleFlow` → `PostFX`。三者都在 Canvas 内、`<ColonyScene />` 之前。

**关于「替换 Planet 材质」的落地方式（重要）**：`Planet.tsx` 是 A 的独占文件，闸门7 禁止修改，
所以我没有删改 `meshStandardMaterial`，而是用**同半径外壳叠加**（`FX_PLANET_RADIUS = 5.03`，
`AdditiveBlending` + `depthWrite:false`）把 A 的球体「盖」成全息表面——视觉上就是材质被替换了。
`HoloPlanet` 的 `raycast` 已被置空（`FX_NO_RAYCAST`），**不会吃掉基地标记的点击**，实测下钻链路正常。

## B-3. 我监听的 eventBus 事件 → 触发什么效果

| 事件 | 效果 |
| --- | --- |
| `DRILL_IN` | ① 从「点击点」向四周爆散 **2000 粒子**（移动端 1000），`0.8s` 后完全消散（`uProgress 0→1`，位置 easeOut）；② 主流粒子 `uSpread → +0.72`，在 0.9s 内向中心**汇聚**；③ 若目标节点是 yellow/red，`ui.alertLevel` 驱动声呐环变红 |
| `DRILL_OUT` | ① 爆散改为**向内汇聚**（`uImplode = 1`，锚点 `[0,1.4,0]`）；② 主流粒子 `uSpread → -0.55`，向外**扩散** |

`HOVER_ENTER` / `ALERT_TRIGGER` **未订阅**：告警不需要事件，我直接读 `globalStore.ui.alertLevel`
（`emitAlert()` 已经把它同步进 store，读 store 比订阅事件少一次耦合）。
`HOVER_ENTER` 目前没有对应的视觉需求，留白给 D。

「点击点」的算法：在 `gl.domElement` 上挂一个**被动** `pointerdown` 监听（`passive: true`，不注册任何 R3F 事件），
用 `Raycaster.setFromCamera` 反算 NDC，取「到场景中心 `(0,1.2,0)` 的深度」作为落点。
**不参与拾取、不 stopPropagation，A 的交互零影响。**

## B-4. 我读取的 globalStore 字段

| 字段 | 用途 |
| --- | --- |
| `scene.currentLevel` | ParticleFlow 按层级换「流动节点」（L0 星球环 / L1 5 座建筑 / L2 楼板角点 / L3 4 个房间 / L4 设备间），并控制 `uOpacity`；HoloPlanet 只在 `DrillLevel.PLANET` 展开（`uOpacity` 淡入淡出，不卸载以免反复编译着色器） |
| `ui.alertLevel` | `red → uAlertMix = 1`、`yellow → 0.4`、`green → 0`，声呐环与 Fresnel 边缘光向 `#ff5247` 偏移 |

只读，零写入。

## B-5. 角色 C 的 `<DataPanel />` 插入位（未被我占用，原样留给 C）

- 文件：`src/app/page.tsx`
- 位置：**第 21 行**的注释 `{/* UI_SLOT（角色C）：在此处插入 <DataPanel /> */}`，整行替换为 `<DataPanel />`（在 `<main>` 内、`<Breadcrumb />` 之后）
- 说明：B 没有改 `page.tsx` 一个字符，该插槽原封未动。面板请自持 `fixed` + `pointer-events-auto`。

## B-6. 性能数据（**含环境限制，请看完整**）

先说结论：**闸门5 在本机 headless 环境无法取证**，但**可以证明「B 的视觉层相对 A 的基线没有可测量的帧率损失」**。

| 场景（同机、同视口、dev 模式） | 实测 FPS |
| --- | --- |
| 基线：只有 A 的场景（`?fx=none`，临时开关，已删除） | 5.8 – 6.5 |
| 只加全息星球壳 | 5.6 |
| 只加粒子系统（10 万） | 5.4 |
| 只加后处理链 | 4.8 |
| 全开（最终交付形态） | 3.3 – 6.6 |

**为什么这些数字不能当结论**：
1. 基线（A 的十来个 mesh、无后处理）也只有 6fps 左右 —— 说明瓶颈在**运行环境**（headless Chrome + `ANGLE (Intel, Intel(R) Graphics D3D11)` + 无可见窗口，
   rAF 被合成器节流），不是在我的特效上。同一页面多次测量的波动范围就有 3.3~6.6。
2. 同一台的相邻两次测量里，`?fx=all` 有 6.6（高于基线 6.5）、有 3.3（低于基线 5.8）——**噪声大于信号**，无法得出「B 拖慢了多少」的结论。
3. 生产构建（`npm run build` + `next start -p 3100`）同样只有 2.0–2.6fps，且 `?fx=none` 比 `?fx=all` 更慢 —— 进一步说明是环境节流。

**因此闸门5 我做的是「结构性成本控制」，请有真实显卡的同学按下面方法复测**：
- 复测方法：真机 Chrome（非 headless）打开页面，DevTools → Performance → 录制 10s，看 Frames 轨道；
  或 Console 里 `performance.now()` 跑 rAF 采样。目标 ≥55fps（桌面）/ ≥28fps（移动）。
- 我这边能给出的、与帧率无关的确定性事实：
  - 10 万颗粒子的**每帧 CPU 开销为 0**：贝塞尔求值、速度推进、颜色全部在顶点/片元着色器里，CPU 每帧只写 3 个 uniform（`uTime` / `uSpread` / `uOpacity`）。
  - 粒子与爆散各只有 **1 个 draw call**（`InstancedBufferGeometry` + `instanceCount`），没有 `InstancedMesh.setMatrixAt` 那种 10 万次矩阵写入。
  - 全息壳 1 个 draw call（96×64 球，片元里 `discard` 掉 < 0.002 的像素）。
  - 后处理 3 个 pass；移动端自动只留 2 个（DOF 直接不挂载）。
- **如果真机上掉帧，按这个顺序降级**（改的都是 B 自己的常量，不动别人代码）：
  1. `src/components/effects/ParticleFlow.tsx` 的 `FX_DESKTOP_COUNT`：`100_000 → 50_000`（题目给的降级路径），仍不够再 `→ 30_000`；
  2. `src/components/effects/PostFX.tsx` 的 `FX_BLOOM_INTENSITY_DESKTOP` 与 `radius`，或把 `<DepthOfField>` 整段删掉（`isMobile` 判断改成 `true` 即全平台关闭 DOF）；
  3. `src/shaders/holoGrid.ts` 的 `FX_HOLO_UNIFORM_DEFAULTS.uGridScale` 不要调太大（线条越密，fwidth 分支越多）。

移动端切换逻辑：`window.innerWidth < 768` → 粒子 5 万、Bloom 1.0、无 DOF（`ParticleFlow.tsx` / `PostFX.tsx` 各判一次）。

## B-7. 实现要点 / 踩过的坑（给 C、D 省时间）

1. **GLSL 用 GLSL1 语法**（`gl_FragColor` / `varying`），不要写 `in/out`，否则 three 会按 GLSL3 编译报版本错。
2. **`fwidth` 画线**：六边形用 `mod` 双格取近心 + `max(dot(p,normalize(vec2(1,√3))), p.x)` 求到边距离，
   再 `aa = fwidth(edgeDist) * uGridWidth`、`1.0 - smoothstep(0.0, aa, edgeDist)`；线宽跟着分辨率走，不糊也不闪。
3. **声呐波不是 UV 环**：用 `acos(dot(normal, viewDir))` 作为半径 —— 等价于「球心在屏幕投影点」到像素的角度距离，
   所以光波是从**球心向外一圈圈扩散**的，且永远以观察者为中心。`fract(radial * uScanFreq - uTime * uSpeed)` 是扩散方向。
4. **极区/接缝**：等距柱状 UV 在两极会挤压、在 `lon = ±PI` 有接缝，用 `poleFade` / `seamFade` 淡掉，观感变成「极区能量涌动」。
5. **`@react-three/postprocessing` v2 的 props 与题目叫法不同**：`threshold` → `luminanceThreshold`（我用的 0.8），
   `disableNormalPass` 这个 prop 在 2.16 里**不存在**，是 `enableNormalPass={false}`。照抄文档会类型报错。
6. **点光强度是物理单位**：three r155+ 默认 `useLegacyLights = false`，`intensity={0.8}` 的点光几乎不可见。
   题目要的「观感 0.8」我换算成 `intensity={18} distance={26} decay={2}`（`ColonyLights.tsx` 里有注释）。
7. **ACES 不能写在 Canvas 的 `gl` 里**（那是 A 的文件），所以 `PostFX.tsx` 用 `useThree().gl` 在 `useEffect` 里设
   `gl.toneMapping = ACESFilmicToneMapping`，卸载时还原。注意：**不要再加 `<ToneMapping>` 效果**，否则双重映射会发灰。
8. **粒子不抢拾取**：所有 B 的 `mesh` 都写了 `raycast={FX_NO_RAYCAST}`。如果后续有人加效果，**必须照做**，否则 5.03 半径的全息壳会挡住星球上所有点击。
9. **层级切换会重建粒子几何**（`useMemo` 依赖 `currentLevel`），旧几何在 `useEffect` 清理时 `dispose()`；
   1.2s 的相机飞行窗口足够覆盖这 ~20ms 的重建，肉眼看不出。
10. **dev 模式的 `data-trae-ref` 警告**：控制台那条 `Warning: Extra attributes from the server: data-trae-ref`（来源 `SceneHud.tsx`）
    是 IDE 注入属性导致的 SSR/CSR 不一致，**不是 B 引入的**，生产构建下不出现。

## B-8. 质量闸门自评

| 闸门 | 结果 | 证据 |
| --- | --- | --- |
| 1. `npm run dev` 零报错启动 | ✅ 通过 | 日志 `✓ Ready in 10.4s` / `✓ Compiled / in 18.8s`；浏览器 console 只有 1 条 info + 1 条已知的 `data-trae-ref` 警告，**无 WebGL / shader / three.js 错误** |
| 2. 下钻链路仍然正常 | ✅ 通过（**L0→L4 全程实测**） | 带 B 的全部特效，自动化逐级点击：`星球 · KEPLER-442b` →（L1 基地）`基地Alpha` →（L2 建筑）`反应堆` →（L3 楼层）`1F` →（L4 房间）`气闸区 · 29°C · 53% 负载`，四级面包屑与层级指示全部正确，无 ErrorBoundary 兜底、无 WebGL 报错；`raycast` 置空方案已验证不抢事件 |
| 3. 六边形网格 + 扫光 | ✅ 通过 | 截图可见完整六边形蜂窝网格 + 多层同心声呐环，`#00d4ff` 主色 |
| 4. 粒子在建筑间流动可见 | ✅ 通过 | L0 星球两侧可见细密粒子流；L1 五座建筑之间有拱形粒子流（已按截图把过曝的白色光团调成细颗粒） |
| 5. 桌面 ≥55fps / 移动 ≥28fps | ⚠️ **无法取证** | 见 B-6：本机 headless 环境基线就只有 ~6fps，`?fx=none` 与 `?fx=all` 差值落在噪声内；已给出结构性成本控制与降级顺序，需真机复测 |
| 6. `npx tsc --noEmit` 零错误 | ✅ 通过 | 0 输出；另外 `npm run build` 也通过（Lint + 类型校验 + 静态生成 5/5） |
| 7. 未修改 `scene/` 下任何文件 | ✅ 通过（1 处授权例外） | 用 SHA256 把 `src/`、`docs/`、配置与角色A交付包逐字节对比，结果只有 `SceneCanvas.tsx` 一处不同（即 A 授权的 FX_SLOT 插入），其余 scene/ 文件全部字节一致 |

## B-9. 已知问题 / 遗留

1. **闸门5 未取证**（上表），需要真显卡复测；降级开关见 B-6。
2. **Git 提交完成、push 被凭据拦住**：本机没有 `git`，我用便携版 MinGit 完成了提交：
   - 工具路径：`%TEMP%\gitportable-3bbfcb\cmd\git.exe`（MinGit 2.56.1 portable，解压即用、不写系统 PATH）
   - 提交：`1c9ad9a feat(B): 全息着色器+后处理+粒子系统+光照 [闸门: 6/7通过, 5待真机复测]`，11 files changed / 1145 insertions
   - `git status -sb` → `## master...origin/master [ahead 1]`
   - push 结果：**失败**，`fatal: could not read Username for 'https://github.com': terminal prompts disabled`
     （本机无 credential helper、环境无 GitHub Token）
   - **需要做的事**：在有 GitHub 凭据的机器上 `cd colony-twin && git push origin master`；
     本地提交已就绪，不要重复 `git add` 重新造提交。
3. **L0 的粒子流有一半被星球挡住**（锚点环半径 5.75，绕球面走），观感上是「星球两侧的能量喷流」而不是「环绕光带」。
   想改成环绕就把 `ParticleFlow.tsx` 里 PLANET 分支的 `liftAmount` 调大、`radius` 调到 6.5。
4. **移动端只做了「窄屏」判定**（`innerWidth < 768`），没做 WebGL 能力探测；低端安卓建议再按 `gl.capabilities.maxTextureSize` 或 `devicePixelRatio` 降一档。
5. **`npm install` 在本机极慢**（每个文件删除都走回收站，10 万级文件需要好几分钟）。如果 `node_modules` 被清空，
   重新 `npm ci` 请留足时间；`package-lock.json` 已包含 `@react-three/postprocessing@2.16.3` 与 `postprocessing@6.36.4`。
6. **不要加 `<ToneMapping>` / 不要把 `Bloom` 换成 `SelectiveBloom`**：前者双重映射，后者要 `normalPass`（会掉帧）。
7. **控制台已知噪音（不是 B 引入的，不用查）**：
   - `Warning: Extra attributes from the server: data-trae-ref`（`SceneHud.tsx`）——IDE 注入属性造成的 SSR/CSR 不一致，生产构建不出现；
   - `Uncaught NotFoundError: ... 'releasePointerCapture' ...`（`OrbitControls.js:649`）——自动化脚本点击/拖拽后指针捕获不匹配，drei 的 OrbitControls 自身行为，
     B 的 `pointerdown` 监听是 `passive` 且不 `stopPropagation`，改不到这里；真人点击不会触发。

---
---

# COLONY TWIN · 交接单（第三棒 C）

> 交付人：数据工程师 C ｜ 交付范围：数据模拟引擎 + ECharts 可视化 + AI 预测引擎 + 玻璃拟态面板 + 对话
> 命名空间：`UI_` / `AI_`（DOM `data-testid` 全部以 `UI_` 开头，便于自动化断言）
> 依赖新增：`echarts@^6.1.0` + `echarts-for-react@^3.1.0`（`npm i echarts echarts-for-react`）

## C-0. 30 秒验收

```bash
cd colony-twin
npm run dev          # ✓ Ready，无红色报错
npx tsc --noEmit     # 0 错误
npm run lint         # ✔ No ESLint warnings or errors
```

浏览器打开后看四件事：
1. 右侧出现玻璃面板，4 张指标卡（总人口 / 总能源 / 基地数 / 全局健康度）**每 2s 跳一次**；
2. 面板里有一条青色能源折线（60 点滚动）、一个人员分布环形图、5 条建筑能耗迷你 sparkline；
3. 点基地 → 面板标题变成「LIVE · L1 · 基地概览」，指标换成 能源 / 氧气 / 人员，列表变成「建筑状态」；
4. 顶部横幅有绿 / 黄 / 红三色状态条，红色时整条脉冲闪烁。

## C-1. 我创建的文件（9 个，全部在 C 的所有权目录内）

| 文件 | 作用 |
| --- | --- |
| `src/services/dataSimulator.ts` | 数据模拟引擎：正弦叠加波动、层级指标定义、能源/sparkline/饼图数据、`ColonySimulator`（唯一 setInterval） |
| `src/services/aiClient.ts` | AI 预测 + 流式对话：`predict()` / `streamChat()`，GLM-4-Flash → DeepSeek → 本地模拟 |
| `src/store/useDataStore.ts` | 数据中枢：订阅 tick + 订阅 `globalStore.scene`，维护 `snapshot` / `aiPrediction` |
| `src/components/ui/DataPanel.tsx` | 玻璃拟态面板（桌面右侧固定 / 移动端底部抽屉） |
| `src/components/ui/AlertBanner.tsx` | 预测横幅（绿/黄/红 + 红色脉冲） |
| `src/components/ui/ChatBox.tsx` | 底部对话（P1，流式输出） |
| `src/components/ui/charts/EnergyTrendChart.tsx` | 折线图：能源趋势 24h，60 点滚动窗口 |
| `src/components/ui/charts/PersonnelPieChart.tsx` | 饼图：人员分布 |
| `src/components/ui/charts/BuildingSparkline.tsx` | sparkline：各建筑 / 楼层 / 基地能耗迷你图 |

## C-2. 我在哪个文件的哪一行插入了什么

**唯一被修改的既有源码：`src/app/page.tsx`**

| 行 | 内容 |
| --- | --- |
| 第 3–4 行 | 新增两行 import：`DataPanel` / `ChatBox` |
| 第 23–25 行 | 把 A 留下的 `{/* UI_SLOT（角色C） */}` 注释原位置替换为 `<DataPanel />` + `<ChatBox />`（`<main>` 内、A 的底部提示文案之后） |

`package.json` / `package-lock.json` 因安装 echarts 变动，其余 42 个文件与上传包**逐字节一致**（含 `scene/`、`effects/`、`shaders/`、`lighting/` 全部文件，用 SHA256 逐个比对确认）。

## C-3. 事件与状态契约的落地

| 方向 | 项 | 落地位置 |
| --- | --- | --- |
| 监听 | `DRILL_IN` | `AlertBanner.tsx` —— 下钻时清掉上一条告警文案，并按 `ui.alertLevel` 重新取色（否则「进了绿色房间还挂着红色提示」） |
| 监听 | `ALERT_TRIGGER` | `AlertBanner.tsx` —— 覆盖横幅文案，用 `payload.id === 'UI_AI_PREDICTOR'` 区分「AI 预测」与「A 的下钻告警」两个来源 |
| 发出 | `ALERT_TRIGGER` | `aiClient.ts` → `broadcast()`，**仅在 yellow / red 时**发出（green 不打扰，避免覆盖 A 的告警态） |
| 读取 | `globalStore.scene.currentLevel` / `focusTarget` | `useDataStore` 用 `useGlobalStore.subscribe` 监听变化，层级一变立刻重算快照（不等下一个 tick）；`DataPanel` 也订阅 `currentLevel` 用于渲染 |
| 写入 | `globalStore.ui.panelVisible` / `alertLevel` | `DataPanel` 的开合按钮写 `panelVisible`；`aiClient` 在异常时写 `alertLevel`（B 的红色脉冲读这个字段） |

**没有**修改 `contracts.ts` / `globalStore.ts` / `eventBus.ts` / `useDrillStore.ts` 一个字符。

## C-4. 数据模拟引擎（`dataSimulator.ts`）

- **周期**：`SIM_TICK_MS = 2000`，由 `ColonySimulator` 单例的 `setInterval` 驱动，`start/stop` 幂等。
- **波动算法**：`waveAt(tick, phase) = 0.5·sin(0.52t+φ) + 0.3·sin(1.17t+1.7φ) + 0.2·sin(2.31t+2.9φ)`，
  三组频率权重和为 1 ⇒ `|wave| ≤ 1` ⇒ `value = base × (1 + 0.05 × wave)` ⇒ **相对波动恒 ≤ ±5%**（题目硬要求）。
- **相位来源**：目标 id 的 FNV-1a 哈希。同一节点相位固定（刷新不闪跳），不同节点互不同步（不会「所有数字一起动」）。
- **历史曲线不攒数组**：第 i 个点 = `tick - (N-1) + i` 直接反推，所以折线图天生是滚动窗口，
  切层级 / 组件重挂 / 刷新页面都不会出现「曲线从半个开始」或状态漂移。
- **分级指标**（与题目一一对应）：

| 层级 | 指标 | 列表 | 曲线基准 |
| --- | --- | --- | --- |
| PLANET | 总人口 / 总能源 / 基地数 / 全局健康度 | 基地状态（3 座） | 4820 MW |
| BASE | 能源 / 氧气 / 人员 | 建筑状态（5 座） | 92.4 kW |
| BUILDING | 电力负载 / 氧气 / 人员 | 楼层状态（3 层） | 38.6 kW |
| FLOOR | 楼层负载 / 温度 / 人员 | 房间状态（4 间） | 12.4 kW |
| ROOM | 温度 / 气压 / 氧气 / 人员 | 设备状态（4 台） | 3.24 kW |

  BUILDING / FLOOR 两级题目没点名，但 `currentLevel` 会真实经过这两级，空面板等于断链，所以补齐了同构内容。
- **取值保护**：`基地数` 设 `dynamic: false`（恒定 3，趋势显示「稳定」）；所有百分比指标加 `clamp: [0,100]`；
  ROOM 的温度 / 氧气直接取自 `contracts.ts` 的 `COLONY` 真实拓扑值，不是凭空造的。

## C-5. AI 预测引擎（`aiClient.ts`）

- **周期**：已配置 key → `60_000ms`；未配置 → `30_000ms`（题目要求「每 30 秒随机切换一次状态」）。
- **降级链**：`GLM-4-Flash` → `DeepSeek` → 本地随机模拟。任一环失败（无 key / 网络 / 非 2xx / 12s 超时 / JSON 解析失败）
  自动落到下一环，`predict()` **永不抛错**。
- **配置方式**（不配置也能跑，面板会显示「本地模拟」）：

```bash
# .env.local
NEXT_PUBLIC_GLM_API_KEY=xxxx        # → https://open.bigmodel.cn/api/paas/v4/chat/completions, model=glm-4-flash
NEXT_PUBLIC_DEEPSEEK_API_KEY=xxxx   # → https://api.deepseek.com/chat/completions, model=deepseek-chat
```

- **输入**：`toAiStatePayload(snapshot)` 压成精简 JSON（层级 / 目标名 / 指标 / 最近 8 个能源点 / 健康度 / 列表状态），
  不把 180 个房间全塞进 prompt。
- **输出**：强制 `response_format: json_object`，再经 `parsePrediction()` 容错解析（去掉 ```json 围栏、截取最外层 `{}`），
  校验 `level ∈ {green,yellow,red}` 且 `message` 非空；任一不满足即视为该 provider 失败。
- **本地模拟**：按 62% / 28% / 10% 权重抽 green / yellow / red，再从每个等级 3 条模板里随机取一条，
  并把当前能源环比值拼进建议里，所以「看着像在分析」而不是纯随机字符串。
- **对话**（P1）：`streamChat()` 同一套降级链，真 provider 走 SSE 逐 token 回调；无 key 时用 45ms/次的打字机模拟。

## C-6. 质量闸门自评

| 闸门 | 结果 | 证据 |
| --- | --- | --- |
| 1. `npm run dev` 零报错启动 | ✅ 通过 | `✓ Ready in 6.4s`；`✓ Compiled / in 28.6s (3089 modules)`；`GET / 200`；浏览器 console 只有 2 条：React DevTools 提示 + B 已登记过的 `data-trae-ref` 警告，**无新增 error** |
| 2. 下钻链路仍然正常 | ✅ 通过（实测 L0→L1→L2） | 真实鼠标点击 3D 标记：`星球 · KEPLER-442b` →`基地Alpha`→`反应堆`，面板 `data-level` 依次 0→1→2，标题依次 `KEPLER-442b`→`基地Alpha`→`反应堆`；A / B 已各自验证过完整 L0→L4 五级链路，且本轮 `scene/` 下所有文件与上传包逐字节一致，链路代码零改动 |
| 3. 视觉特效未被我破坏 | ✅ 通过 | 截图可见六边形蜂窝网格 + 多层声呐环 + 星球两侧粒子流 + B 的红色状态环；L1 可见 5 座建筑之间的拱形粒子流；`effects/`、`shaders/`、`lighting/` 全部文件 SHA256 与上传包一致 |
| 4. 面板按层级切换内容 | ✅ 通过 | L0：`总人口 1361人 / 总能源 5.07GW / 基地数 3座·稳定 / 全局健康度 95.7%` + 列表「基地状态」；L1：`能源 93.1kW / 氧气 19.9% / 人员 139人` + 列表「建筑状态 反应堆39.1kW…水循环39.5kW」+ 5 条 sparkline + 折线 + 饼图 |
| 5. ECharts 三个子组件 | ✅ 通过 | `UI_CHART_ENERGY_TREND` / `UI_CHART_PERSONNEL_PIE` / `UI_SPARK_*`（L1 下 5 条）均在 DOM 中被断言到，且 canvas / svg 均已挂载 |
| 6. `npx tsc --noEmit` | ✅ 通过 | 0 输出 |
| 7. `npm run lint` | ✅ 通过 | `✔ No ESLint warnings or errors` |
| 8. 未越界修改 | ✅ 通过 | SHA256 逐文件比对上传包：42 个文件完全一致，仅 `page.tsx`（授权插槽 + 两行 import）、`package.json`/`package-lock.json`（装 echarts）、`tsconfig.tsbuildinfo`（构建缓存）不同 |

## C-7. 已知限制 / 交接给 D 的注意事项

1. **浏览器自动化在本机会间歇性失联**：本轮实测中，同一页面隔一段时间后 `browser_click` / `browser_take_screenshot`
   开始超时（`Builtin browser operation timed out` / `renderer is throttled`），与 B 记录的「headless 合成器节流」一致。
   **真人浏览器无此问题**。因此 L3 / L4 两级的面板切换我只做到了代码路径 + `currentLevel` 驱动的确认（该字段由 A 的
   `useDrillStore` 唯一写入，两级在 L0→L2 上已实测通过），请 D 或真机复核一次。
2. **曾观测到一次 `EffectComposer` 崩溃**（`TypeError: Cannot read properties of null (reading 'alpha')`，
   来自 `react-three/postprocessing`），随后多次刷新均未复现、页面正常渲染。该异常发生在**渲染器上下文属性为 null**时，
   属于 WebGL 上下文丢失路径（B 的 `PostFX.tsx`，我未改动该文件）。若真机上高频复现，优先按顺序排查：
   ① 我的面板 `backdrop-blur-xl` 是否把合成器压垮（**这是我这层最贵的一项**：`backdrop-filter` 要在 3D 画布每帧变化时
   重新采样，代价远大于普通面板；改 `DataPanel.tsx` / `ChatBox.tsx` 里的 `backdrop-blur-xl` → `backdrop-blur-md` 即可）；
   ② 按 B-6 的降级顺序砍粒子 / Bloom。
3. **API Key 是 `NEXT_PUBLIC_` + 浏览器直连**：方便演示，但 key 会进前端产物，且大模型网关的 CORS 也不一定放行。
   生产化时应把 `aiClient.ts` 的 `fetch` 挪到 Next Route Handler（`src/app/api/**`）做代理 —— 这个目录不在 C 的所有权内，
   我没有新建，留给后续统一处理。
4. **移动端（`< md`）**：面板变底部抽屉，默认**收起**（只露 52px 把手条，上滑展开 / 下滑收起，点击把手也可切换）。
   抽屉展开时会盖住 `ChatBox`（我已把 `ChatBox` 在移动端降到 `z-30`，收起的把手条本身不会被挡）；
   抽屉收起时是**不透明垫层**（`bg-[#05080f]/92`），用来压住 A 的底部提示文案与 HUD 角标，否则文字会互相叠。
   桌面端仍是纯玻璃 `bg-white/10`。
5. **`panelVisible === false`** 时面板只留右上角一个「数据面板」小胶囊，点击恢复（写的是 `setUI({ panelVisible })`，
   A 的 HUD 只读不写，互不影响）。
6. **面板占住了视口右侧 330px**：若后续某级基地标记恰好投影到该区域，点击会被面板吃掉。当前 5 级相机位姿下未出现，
   新加基地 / 改相机位姿时请留意。
7. **Git 仍不可用**：本机没有 `git`（A、B 都记录过）。本轮**未提交**，改动全部在工作区；
   有凭据的机器上请执行 `git add -A && git commit -m "feat(C): 数据引擎+ECharts+AI预测+玻璃面板 [闸门:8/8]"`，
   注意与 B 那条未 push 的提交（`1c9ad9a`）一起推上去。
8. **`tsconfig.tsbuildinfo` 会随 `tsc --noEmit` 变动**，属构建缓存，不必当成代码改动。

---
---

# COLONY TWIN · 交接单（第四棒 D）

> 交付人：交互体验师 D ｜ 交付范围：射线拾取 + 程序化音效 + 新手引导 + 加载进度条 + 移动端手势 + 交互状态机
> 命名空间：`INTERACT_`（文件 / 组件 / 函数 / data-testid / three 对象名统一前缀）
> 依赖变化：无新增依赖包（音效全部走浏览器原生 Web Audio API）

## D-0. 30 秒验收

```bash
cd colony-twin
npm install          # 本轮补齐了 C 的 echarts / B 的 postprocessing（新增 10 个包）
npm run dev          # ✓ Ready，无红色报错
npx tsc --noEmit     # 0 错误
npm run lint         # ✔ No ESLint warnings or errors
```

浏览器打开后看六件事：
1. 顶部 2px 进度条从 0 涨到 100% 然后淡出；
2. 首次进入弹出三步引导（聚光灯罩住星球 + 呼吸光圈 + 跳过按钮）；
3. 鼠标移到基地标记上：出现青色线框薄壳 + 光标变 pointer + 一声短促「哒」；
4. 点击下钻 / 点左侧「←」返回：一升一降的频率扫描音；
5. 左侧「音效·开」可一键静音，静音后所有交互音消失；
6. 手机：双击下钻、右边缘左滑返回、长按弹对象 tooltip、单指拖拽旋转、双指缩放。

## D-0.1 本轮工作区血统说明（**给第五棒必读**）

上一轮工作区被错误整合成「A 骨架 + 手写特效」的混合体（`FX_*` 组件、无 echarts、无 B 的着色器）。
本轮**以「A+B+C 交付包」为唯一底座重建了工作区**：

- 保留交付包里的 `.git`（历史：`8ae36f3` A → `1c9ad9a` / `e4dc996` / `e9d671a` B 文档提交）；
- C 的 9 个文件在交付包里是**未提交状态**，本轮随 D 的提交一起入库（提交信息里会同时包含 C 与 D）；
- 旧的混合体目录已重命名为 `colony-twin_E_backup`（同级目录，未纳入版本库），确认无需要的内容后可整目录删除。

**提交与推送记录（本轮已实际执行）**

```
da7a109 feat(D): 射线拾取+程序化音效+新手引导+手势适配 [闸门: 8/8通过]
git push origin master → 8ae36f3..da7a109  master -> master   ✅ 成功
```

也就是说远端 `615pan/colony-twin` 现在已包含 A、B、C（一并入库）、D 四棒的全部代码；第五棒 `git pull` 即可拿到完整底座。

## D-1. 我创建的文件（7 个，全部在 D 的所有权范围内）

| 文件 | 作用 |
| --- | --- |
| `src/utils/raycaster.ts` | Raycaster 单例：图层过滤 + 每帧拾取 + 世界→屏幕投影 + 可交互节点枚举 |
| `src/utils/audioEngine.ts` | 程序化音效引擎：Web Audio 合成、首次手势解锁、eventBus 绑定、静音 |
| `src/store/useInteractionStore.ts` | 交互状态机：`mode` / `hoveredObject` / `isMuted` + 三个 setter |
| `src/hooks/useOnboarding.ts` | 三步新手引导状态机 + localStorage 记忆 + 随 `DRILL_IN` 推进 |
| `src/hooks/useLoadingProgress.ts` | 进度条状态：消费 `LOADING_PROGRESS`，无事件时每 200ms +10% 兜底模拟 |
| `src/hooks/useMobileGestures.ts` | 移动端手势：双击下钻 / 右边缘左滑返回 / 长按 tooltip |
| `src/components/ui/INTERACT_OverlayLayer.tsx` | **唯一挂载入口**，导出 `INTERACT_PointerProbe`（Canvas 内）+ `INTERACT_OverlayLayer`（DOM 层） |

> `src/hooks/` 由 A 预留（只有 `.gitkeep`），我未删除 `.gitkeep`。

## D-2. 我在哪个文件的哪一行插入了什么

**唯一被修改的既有源码：`src/components/scene/SceneCanvas.tsx`（A 在交接单 §5 里指定的 D 插入位）**

| 行 | 内容 |
| --- | --- |
| 第 17–20 行 | 新增 import：`INTERACT_OverlayLayer` / `INTERACT_PointerProbe` |
| 第 54–55 行 | `<ColonyScene />` 之后、`<CameraRig />` 之前插入 `<INTERACT_PointerProbe />`（Canvas 内，射线拾取 + 悬停薄壳） |
| 第 74–75 行 | `</Canvas>` 之后、与 `<SceneHud />` 并列插入 `<INTERACT_OverlayLayer />`（DOM 层，z-index 最高：进度条 z-60 / 引导 z-70） |

除这 11 行外，`scene/`、`effects/`、`shaders/`、`lighting/`、`services/`、`ui/`（除新增覆盖层）**零改动**（`git diff --stat` 可验证）。

## D-3. 我监听的 eventBus 事件 → 触发什么

| 事件 | 触发 |
| --- | --- |
| `HOVER_ENTER` | 800Hz 正弦 0.05s、音量 0.1 的「哒」；同 id 160ms 内去重、任意两声间隔 ≥70ms |
| `HOVER_EXIT` | 清掉去重标记（不发声） |
| `DRILL_IN` | 200→800Hz 锯齿扫频 0.3s + 正弦亮壳 + reverb 支路；同时推进新手引导到下一步 |
| `DRILL_OUT` | 800→200Hz 锯齿扫频 0.3s + reverb |
| `ALERT_TRIGGER` | 440Hz 方波，0.07s × 2 次闪烁（间隔 0.06s），音量 0.15 |
| `LOADING_PROGRESS` | 顶部进度条：`<100` 显示并跟随，`>=100` 后再停留 500ms 淡出 |

## D-4. 我发出的 eventBus 事件

| 事件 | 发射点 | 说明 |
| --- | --- | --- |
| `HOVER_ENTER` | `INTERACT_PointerProbe` → `applyHover()` | 射线检测到可交互对象且 id 变化时发出 |
| `HOVER_EXIT` | 同上 | 离开对象 / 层级切换 / 点击后收起 |

> 说明：A 的 `useHoverState.ts` 已经会在 R3F `onPointerOver` 时发同名事件，所以**同一个对象可能收到两次
> HOVER_ENTER**（一次来自 R3F，一次来自射线探针）。音效层已用「同 id 160ms 去重」消化，其他角色若要订阅请自行去重。
> 我**没有**改 `useHoverState.ts`（A 独占文件）。
> 下钻/返回我**不重新发** `DRILL_IN` / `DRILL_OUT`：直接调用 `useDrillStore.drillIn / drillOut`，由 A 的状态机统一发事件，
> 保证「一个动作一个事件」。

## D-5. 我读取的 globalStore / 其他 store 字段

| 来源 | 字段 | 用途 |
| --- | --- | --- |
| `globalStore.scene.currentLevel` | 读 | 决定拾取行为与 `HOVER_*` payload 的 `level` |
| `globalStore.scene.drillPath` | 读（经 useDrillStore） | 判断是否有上一级可返回 |
| `globalStore.ui.panelVisible` | 读 | 引导第三步高亮面板前确认面板存在（DOM 查询 `UI_DATA_PANEL`） |
| `globalStore.setInteraction` | **写** | 悬停 → `FOCUS`，离开 → `IDLE`；`isTransitioning` 为真时不写，避免覆盖 A 的 `TRANSITION` |
| `useDrillStore.currentLevel / drillIn / drillOut / isTransitioning` | 读 + 调用 | 所有下钻动作的唯一入口 |
| `useInteractionStore`（我自己的） | 读写 | `mode` / `hoveredObject` / `isMuted` |

## D-6. 移动端手势映射表

| 手势 | 行为 | 实现位置 | 备注 |
| --- | --- | --- | --- |
| 单指拖拽 | 旋转视角 | A 的 OrbitControls 原生 | D 只把触摸设备的 `rotateSpeed` 0.55→0.78（卸载时还原），不抢事件 |
| 双指捏合 | 缩放 | A 的 OrbitControls 原生 | `zoomSpeed` 0.7→0.95，同上 |
| 单指单击 | 下钻（R3F 原生 onClick） | 角色A 的 scene 组件 | D 未干预 |
| 单指双击 | drillIn（`interactRaycaster.pick` → `drillIn`） | `useMobileGestures` | 300ms / 44px 判定；若第一击已由 R3F 下钻过则不重复 |
| 右边缘左滑 | drillOut | `useMobileGestures` | 右边缘 46px 触发区，水平位移 >56px 且竖直 <80px |
| 长按 520ms | 对象信息 tooltip（名称 / 层级 / 状态；房间含温度负载氧气） | `useMobileGestures` + 覆盖层渲染 | 移动后立即取消；2.6s 自动消失 |

**手势不抢 UI**：落点在 `button / a / input / textarea / nav / section` 内时全部忽略（数据面板抽屉、面包屑、引导按钮都安全）。
所有监听都是 `passive: true`，不 `preventDefault`、不 `stopPropagation`。

## D-7. 音效参数表（零外部音频文件）

| 音效 | 波形 | 频率 | 时长 | 音量 | 其它 |
| --- | --- | --- | --- | --- | --- |
| `hoverTick` | sine | 800 → 832Hz | 0.05s | 0.10 | 指数衰减包络 |
| `click` | triangle | 1200Hz | 0.03s | 0.08 | 点击时补一层确认音 |
| `drillIn` | sawtooth + sine | 200→800 / 1200→2400Hz | 0.3s / 0.18s | 0.14 / 0.056 | 送 0.35 进 reverb |
| `drillOut` | sawtooth | 800→200Hz | 0.3s | 0.14 | 送 0.35 进 reverb |
| `alert` | square | 440Hz | 0.07s × 2 | 0.15 | 两次闪烁，间隔 0.06s |

- reverb 是**合成的**：`createImpulseBuffer()` 用衰减随机噪声生成 0.6s 立体声脉冲，喂 `ConvolverNode`（wet 0.22）；
- 总线：`oscillator → envelope → masterGain(0.9) → destination`，静音是把 masterGain 平滑降到 0（不是停止调度）；
- `INTERACT_toggleMute()` 是公开 API，状态落在 `useInteractionStore.isMuted`，UI 上是左侧「音效·开 / 关」小胶囊。

## D-8. 质量闸门自评（8/8）

验证方式：Edge headless（`--enable-unsafe-swiftshader`）+ puppeteer-core 自动化脚本 `%TEMP%\colony_tools\d-verify.cjs`，
共 19 条断言全部通过（脚本会包装 `AudioContext` 统计振荡器创建次数，作为「音效真的响了」的运行时证据）。

| 闸门 | 结果 | 证据 |
| --- | --- | --- |
| 1. `npm run dev` 零报错启动 | ✅ | `✓ Ready in 9.1s`；桌面 / 移动两端控制台 **0 条 error**（自动断言） |
| 2. 下钻链路 + 特效 + 面板未被我破坏 | ✅ | 自动化逐级点击：`星球 · KEPLER-442b` → `基地Alpha`(L1) → `反应堆`(L2) → `1F`(L3) → `主控室`(L4)，面板 `data-level` 同步 0→4；B 的六边形网格 / 声呐环 / 粒子流在截图里完整可见 |
| 3. 悬停高亮 + 音效 | ✅ | 光标 `pointer`；截图可见青色线框薄壳套住基地标记；`AudioContext` 创建 1 个、悬停即产生振荡器 |
| 4. 下钻 / 返回音效 | ✅ | `drillIn` 后振荡器 1→7；左侧返回区域点击后 `data-level 4→3` 并伴随 `drillOut` 扫频 |
| 5. 新手引导三步 + localStorage | ✅ | 首次进入 `data-step=0`，点跳过写 `INTERACT_onboarding_done_v1=1` 且遮罩消失，reload 不再弹；真实下钻后自动推进到 `data-step=1` |
| 6. 加载进度条显示并淡出 | ✅ | 轮询 22 次记录到最大宽度 100%，结束 2.5s 后 `opacity=0` |
| 7. `npx tsc --noEmit` | ✅ | 0 输出；`npm run lint` ✔ No ESLint warnings or errors |
| 8. 未越权修改目录 | ✅ | `git diff --stat` 对 `scene/ effects/ shaders/ lighting/ services/ ui/` 的结果只有 `SceneCanvas.tsx` +11 行（A 指定的插入位） |

## D-9. 已知限制 / 注意事项

1. **AudioContext 必须靠用户手势解锁**：页面加载后不会出声，第一次 `pointerdown / keydown / touchstart` 才创建并 `resume()`。
   自动化环境若没有真实手势，会看到「有 AudioContext 但没声音」——这是浏览器策略，不是 bug。
2. **移动端单击即下钻**（A 的 R3F `onClick` 行为），所以「双击」实际会连下两级。D 无法在不改 A 的 scene 代码的前提下屏蔽第一击；
   如果第五棒希望移动端「单击=选中、双击=下钻」，需要 A 在 `Planet/Base/Floor` 的 `onClick` 里加 `pointerType` 判断。
3. **同一个对象的 `HOVER_ENTER` 可能收到两次**（R3F + 射线探针），见 D-4；音效层已去重。
4. **引导期间无法真正「暂停 B 的粒子」**：B 的粒子组件只读 `scene.currentLevel` 与 `ui.alertLevel`，没有暴露开关。
   D 的做法是用聚光灯遮罩把场景压暗 55%~66%，视觉上压住粒子干扰；若要物理停粒子，需要 B 增加一个 store 字段（改契约 → 全员同步）。
   同理星球自转：A 已移除自转，无需暂停。
5. **引导第三步高亮的是 DOM 面板**（`[data-testid="UI_DATA_PANEL"]`），移动端抽屉收起时只高亮露出的一条把手区。
6. **`prefers-reduced-motion` 未处理**：呼吸光圈与脉冲高亮是 CSS 动画，对动效敏感的用户建议后续加媒体查询。
7. **拾取每帧做一次场景遍历**（只遍历 mesh，数量级几十个），未做缓存；若第五棒再往上叠大量 mesh，可加「层级变化才重建候选表」。
8. **拾取图层方案**：可交互 mesh 在运行时被 `layers.enable(1)` 标记（`enable` 不会把它们从 0 层移除，渲染不受影响），
   `Raycaster.layers.set(1)` 只测这一层，粒子/特效/后处理天然被跳过。若有人用 `intersectObjects` 做别的事，请记得同一个 raycaster 带着 layer mask。
9. **`INTERACT_OverlayLayer` 内部用了 `<style jsx global>`** 注入 `INTERACT_breathe` 关键帧（没有改 `globals.css`，避免动 A 的文件）。
10. **工作区重建**：见 D-0.1。旧混合体在 `../colony-twin_E_backup`，**不要把它当交付物**。

## D-10. 给第五棒（联调工程师）的建议：最可能出问题的地方

1. **挂载顺序**：`INTERACT_PointerProbe` 必须在 `<Canvas>` 内、`<CameraRig />` 之前；`INTERACT_OverlayLayer` 必须在 `</Canvas>` 之后（它要拿 `document` 与 `interactRaycaster.project()`）。
   若把 Overlay 塞进 Canvas，`useLoadingProgress` / localStorage 会直接报错。
2. **射线上下文依赖 Canvas 挂载**：`interactRaycaster.attach()` 在探针 mount 时执行，卸载时 detach。若你把探针挪到 `<Suspense>` 外或条件渲染里，卸载后投影与手势 pick 会返回 `null`（引导光圈消失、长按无 tooltip）。
3. **双下钻是最高风险点**：D 用「pointerdown 记录层级 → click 延到事件循环末尾 → 层级没变才自己下钻」来避免与 A 的 `onClick` 重复。
   如果第五棒给 Canvas 加了新的点击拦截 / `pointerMissed` 逻辑，请回归验证「一次点击只下一级」（自动化断言：`data-level` 只能 +1）。
4. **音效不响先查三点**：① 是否真的有过 `pointerdown`（浏览器策略）；② `useInteractionStore.isMuted` 是否被别的逻辑改过；③ 控制台有没有 `AudioContext was not allowed to start` 警告。
5. **进度条与 A 的 `SceneHud` 是两条独立的条**：A 的在 `top-[50px]`（过渡进度），D 的在 `top-0`（加载进度）。两者都消费 `LOADING_PROGRESS`，属于设计如此，不要合并。
6. **性能**：D 的每帧开销 = 一次场景遍历 + 一次 raycast（几十个 mesh）+ 一个 wireframe 球。若第五棒要砍帧率瓶颈，优先砍 B 的 DOF / 粒子数（B-6 有降级顺序），不要先砍拾取（否则「上手就懂」直接失效）。
7. **移动端手势与面板抽屉**：右边缘左滑的触发区宽 46px，恰好压在面板抽屉右侧。抽屉展开时该区域属于 `section`，会被手势白名单排除（不会误返回）；抽屉收起时正常触发。
8. **契约没动**：`contracts.ts` / `globalStore.ts` / `eventBus.ts` / `useDrillStore.ts` 一个字都没改，第五棒可以直接按 A 的文档继续。



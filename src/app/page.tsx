import Breadcrumb from '@/components/scene/Breadcrumb';
import SceneCanvas from '@/components/scene/SceneCanvas';
import DataPanel from '@/components/ui/DataPanel';
import ChatBox from '@/components/ui/ChatBox';

export default function Home() {
  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#04060d] text-slate-200">
      <SceneCanvas />

      <Breadcrumb />

      {/* 底部提示 */}
      <div className="pointer-events-none fixed bottom-3 left-3 z-40 max-w-[62%] sm:max-w-none">
        <p className="text-[10px] tracking-[0.2em] text-slate-500">
          COLONY TWIN · 星际殖民地数字孪生
        </p>
        <p className="mt-1 text-[10px] leading-relaxed tracking-[0.08em] text-slate-600">
          点击星球上的基地标记 → 建筑 → 楼层 → 房间；拖拽旋转，滚轮缩放，Esc 返回上一级
        </p>
      </div>

      {/* UI_SLOT（角色C）：数据面板 + 对话 */}
      <DataPanel />
      <ChatBox />
    </main>
  );
}

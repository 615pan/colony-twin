import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "COLONY TWIN · 星际殖民地数字孪生",
  description:
    "五级下钻式 3D 殖民地实时监控可视化系统：星球 → 基地 → 建筑 → 楼层 → 房间",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#04060d",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="bg-[#04060d] text-slate-200 antialiased">{children}</body>
    </html>
  );
}

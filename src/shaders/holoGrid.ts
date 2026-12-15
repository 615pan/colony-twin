/**
 * COLONY TWIN · 全息网格着色器（角色B独占）
 * 归属：src/shaders/ ｜ 命名空间：FX_
 *
 * 组成：
 *  1. 六边形网格线 —— 顶点着色器把球面 position 转成等距柱状 UV，片元用 fwidth 做 1px 抗锯齿描边
 *  2. 声呐扫光 —— uTime 驱动，以「球心→相机」夹角为半径向外扩散的环形光波
 *  3. Fresnel 边缘光 —— dot(viewDir, normal) 驱动，视角掠射处发亮，勾出星球轮廓
 *
 * 主色 #00d4ff / 次色 #7b2fff
 */

export const FX_HOLO_PRIMARY = '#00d4ff';
export const FX_HOLO_SECONDARY = '#7b2fff';

export const FX_HOLO_VERTEX_SHADER = /* glsl */ `
varying vec2 vGridUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;
varying float vRadialDist;

const float FX_PI = 3.141592653589793;

void main() {
  vec3 localPos = position;
  float radius = max(length(localPos), 0.0001);

  /* ---- 顶点着色器计算 UV：等距柱状投影，不依赖几何体自带 uv（避免接缝对不上） ---- */
  float lon = atan(localPos.z, localPos.x);              // -PI .. PI
  float lat = asin(clamp(localPos.y / radius, -1.0, 1.0)); // -PI/2 .. PI/2
  vGridUv = vec2(lon / (2.0 * FX_PI), lat / FX_PI);

  vec4 worldPos = modelMatrix * vec4(localPos, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDirW = normalize(cameraPosition - worldPos.xyz);

  /* 声呐波的半径：法线与视线的夹角，等价于「球心在屏幕上的投影点」到当前像素的角度距离 */
  vRadialDist = acos(clamp(dot(vNormalW, vViewDirW), -1.0, 1.0));

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const FX_HOLO_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3  uPrimary;
uniform vec3  uSecondary;
uniform float uGridScale;   // 六边形密度（经纬方向格子数）
uniform float uGridWidth;   // 线条粗细（像素量级，交给 fwidth 归一化）
uniform float uOpacity;
uniform float uScanSpeed;   // 声呐扩散速度
uniform float uScanFreq;    // 环形波数量
uniform float uAlertMix;    // 0 = 常态，1 = 红色告警

varying vec2 vGridUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;
varying float vRadialDist;

const vec2 FX_HEX_R = vec2(1.0, 1.7320508);

/* 最近六边形中心 → (局部坐标, 格心坐标) */
vec4 fxHexCoords(vec2 uv) {
  vec2 h = FX_HEX_R * 0.5;
  vec2 a = mod(uv, FX_HEX_R) - h;
  vec2 b = mod(uv - h, FX_HEX_R) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  return vec4(gv, uv - gv);
}

/* 到六边形边界的角度距离，0 = 边界，0.5 = 格心 */
float fxHexDist(vec2 p) {
  p = abs(p);
  return max(dot(p, normalize(FX_HEX_R)), p.x);
}

void main() {
  /* 经纬 UV 在两级会挤压、在 ±PI 处有接缝，用淡出遮掉，视觉上变成「极区能量涌动」 */
  float poleFade = smoothstep(0.5, 0.34, abs(vGridUv.y));
  float seamFade = smoothstep(0.5, 0.44, abs(vGridUv.x));

  /* --- 1. 六边形网格线 --- */
  vec2 gridUv = vGridUv * uGridScale;
  vec4 hex = fxHexCoords(gridUv);
  float edgeDist = 0.5 - fxHexDist(hex.xy);          // 0 = 压线，0.5 = 格心
  float aa = max(fwidth(edgeDist) * uGridWidth, 1e-5);
  float gridLine = 1.0 - smoothstep(0.0, aa, edgeDist);
  float cellGlow = smoothstep(0.5, 0.0, edgeDist) * 0.10;

  /* --- 2. 声呐扫光：从球心（屏幕圆心）向外扩散的环形光波 --- */
  float wave = fract(vRadialDist * uScanFreq - uTime * uScanSpeed);
  float ring = smoothstep(0.0, 0.05, wave) * (1.0 - smoothstep(0.10, 0.34, wave));
  float ringTail = smoothstep(0.30, 0.0, wave) * 0.25;
  /* 声呐只照亮正面朝向观察者的半球 */
  float front = smoothstep(0.0, 0.85, dot(vNormalW, vViewDirW));

  /* --- 3. Fresnel 边缘光 --- */
  float fresnel = pow(1.0 - clamp(dot(vNormalW, vViewDirW), 0.0, 1.0), 2.4);

  vec3 accent = mix(uSecondary, vec3(1.0, 0.32, 0.28), uAlertMix * 0.85);

  vec3 color = uPrimary * gridLine * 1.15;
  color += mix(uPrimary, accent, 0.65) * (ring + ringTail) * 1.05;
  color += accent * fresnel * 0.9;
  color += uPrimary * cellGlow;

  float alpha = gridLine * 0.92 + (ring + ringTail) * 0.62 * front + fresnel * 0.72 + cellGlow;
  alpha *= poleFade * seamFade * uOpacity;

  if (alpha < 0.002) discard;

  gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
}
`;

/** uTime 之外的静态 uniform 默认值，HoloPlanet / 其他 B 侧组件共用 */
export const FX_HOLO_UNIFORM_DEFAULTS = {
  uGridScale: 34,
  uGridWidth: 1.35,
  uOpacity: 1,
  uScanSpeed: 0.32,
  uScanFreq: 7,
  uAlertMix: 0,
} as const;

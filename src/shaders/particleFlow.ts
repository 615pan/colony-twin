/**
 * COLONY TWIN · 粒子流着色器（角色B独占）
 * 归属：src/shaders/ ｜ 命名空间：FX_
 *
 * FX_FLOW_*  ：建筑间三次贝塞尔流。每条粒子的 4 个控制点作为 instanced attribute 上传，
 *              顶点着色器里用 uTime 求值 → 10 万粒子零 CPU 开销。
 * FX_BURST_* ：下钻爆散。从点击点向外扩散 / 向上汇聚，由 uProgress(0..1) 驱动。
 */

export const FX_PARTICLE_COLOR_A = '#00d4ff';
export const FX_PARTICLE_COLOR_B = '#7b2fff';

export const FX_FLOW_VERTEX_SHADER = /* glsl */ `
attribute vec3  aP0;
attribute vec3  aP1;
attribute vec3  aP2;
attribute vec3  aP3;
attribute float aSeed;   // 相位 0..1
attribute float aRate;   // 每秒推进的 t 量（已按曲线长度换算）
attribute float aSize;   // 世界单位
attribute float aMix;    // 颜色抖动 0..1

uniform float uTime;
uniform float uSpread;   // >0 向中心汇聚（下钻）｜<0 向外扩散（回退）
uniform float uOpacity;

varying float vT;
varying float vMix;
varying float vFade;

vec3 fxBezier3(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
  float it = 1.0 - t;
  float it2 = it * it;
  float t2 = t * t;
  return it2 * it * p0 + 3.0 * it2 * t * p1 + 3.0 * it * t2 * p2 + t2 * t * p3;
}

void main() {
  float t = fract(aSeed + uTime * aRate);
  vec3 center = fxBezier3(aP0, aP1, aP2, aP3, t);

  /* 下钻汇聚 / 回退扩散 */
  center *= (1.0 - uSpread);

  vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);

  /* 视空间 billboard：基础几何体是 1x1 的四边形，position.xy 落在 [-0.5, 0.5] */
  float pulse = 1.0 + 0.35 * sin(t * 6.2831853 + aSeed * 12.0);
  mvCenter.xy += position.xy * aSize * pulse;
  gl_Position = projectionMatrix * mvCenter;

  vT = t;
  vMix = aMix;
  /* 首尾淡出，避免粒子在曲线端点「闪现」 */
  vFade = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.88, 1.0, t));
}
`;

export const FX_FLOW_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec3  uColorA;
uniform vec3  uColorB;
uniform float uOpacity;

varying float vT;
varying float vMix;
varying float vFade;

void main() {
  float mixAmount = clamp(vT * 0.7 + vMix * 0.55, 0.0, 1.0);
  vec3 color = mix(uColorA, uColorB, mixAmount);
  float alpha = vFade * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

export const FX_BURST_VERTEX_SHADER = /* glsl */ `
attribute vec3  aDir;    // 单位方向
attribute float aSpeed;  // 最大位移（世界单位）
attribute float aSize;
attribute float aSeed;

uniform float uProgress; // 0..1
uniform vec3  uOrigin;
uniform float uImplode;  // 0 = 向外爆散｜1 = 向内汇聚

varying float vFade;

void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  float eased = 1.0 - pow(1.0 - p, 2.6);          // easeOut
  float dist = aSpeed * mix(eased, 1.0 - eased, uImplode);

  vec3 center = uOrigin + aDir * dist;
  vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
  mvCenter.xy += position.xy * aSize * (1.0 - p * 0.72);
  gl_Position = projectionMatrix * mvCenter;

  vFade = (1.0 - p) * (0.65 + 0.35 * sin(aSeed * 6.2831853 + p * 9.0));
}
`;

export const FX_BURST_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec3  uColorA;
uniform vec3  uColorB;
uniform float uOpacity;

varying float vFade;

void main() {
  vec3 color = mix(uColorA, uColorB, 0.45);
  float alpha = vFade * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

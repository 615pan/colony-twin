/**
 * COLONY TWIN · 程序化音效引擎（角色D独占）
 * 归属：src/utils/audioEngine.ts
 *
 * 约定：
 *   · 零外部音频文件，全部由 Web Audio API 现场合成（OscillatorNode / GainNode / ConvolverNode）
 *   · AudioContext 惰性创建 + 首次用户手势解锁（浏览器自动播放策略）
 *   · 事件驱动：HOVER_ENTER / DRILL_IN / DRILL_OUT / ALERT_TRIGGER
 *   · 静音开关：INTERACT_toggleMute()，状态落在 useInteractionStore.isMuted
 */

import { EVENTS } from '@/types/contracts';
import { useInteractionStore } from '@/store/useInteractionStore';
import { eventBus } from '@/utils/eventBus';

/* ------------------------------------------------------------------ *
 * 1. 参数表（改音量 / 音色只需要动这里）
 * ------------------------------------------------------------------ */

const INTERACT_MASTER_GAIN = 0.9;

const INTERACT_HOVER_TICK = {
  frequency: 800,
  duration: 0.05,
  gain: 0.1,
} as const;

const INTERACT_CLICK = {
  frequency: 1200,
  duration: 0.03,
  gain: 0.08,
} as const;

const INTERACT_DRILL = {
  from: 200,
  to: 800,
  duration: 0.3,
  gain: 0.14,
} as const;

const INTERACT_ALERT = {
  frequency: 440,
  duration: 0.2,
  gain: 0.15,
  /** 0.2s 内闪两次：每个音块 0.07s，间隔 0.06s */
  blinks: 2,
  blinkOn: 0.07,
  blinkGap: 0.06,
} as const;

/** 同一 id 的悬停音去重窗口（A 的 R3F hover 与 D 的射线 hover 会各发一次） */
const INTERACT_HOVER_DEDUPE_MS = 160;
/** 任意两声悬停音的最小间隔 */
const INTERACT_HOVER_MIN_GAP_MS = 70;

/* ------------------------------------------------------------------ *
 * 2. 内部状态
 * ------------------------------------------------------------------ */

type INTERACT_AudioContextCtor = typeof AudioContext;

let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let reverbSend: GainNode | null = null;
let lastHoverAt = 0;
let lastHoverId: string | null = null;
let muted = false;
let unlockBound = false;
let unbindEvents: (() => void) | null = null;
let unbindStore: (() => void) | null = null;

function getAudioContextCtor(): INTERACT_AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    AudioContext?: INTERACT_AudioContextCtor;
    webkitAudioContext?: INTERACT_AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/** 合成的衰减噪声脉冲，当轻量 reverb 用（0 外部文件） */
function createImpulseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const buffer = ctx.createBuffer(2, length, rate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      const decay = Math.pow(1 - i / length, 2.6);
      data[i] = (Math.random() * 2 - 1) * decay * 0.5;
    }
  }
  return buffer;
}

/** 惰性建图：master → destination，另有一条 reverb 支路 */
function ensureContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  if (audioContext) return audioContext;

  try {
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = muted ? 0 : INTERACT_MASTER_GAIN;
    master.connect(ctx.destination);

    const convolver = ctx.createConvolver();
    convolver.buffer = createImpulseBuffer(ctx, 0.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    wet.connect(convolver);
    convolver.connect(master);

    audioContext = ctx;
    masterGain = master;
    reverbSend = wet;
    return ctx;
  } catch (error) {
    console.warn('[INTERACT_audio] AudioContext 创建失败:', error);
    return null;
  }
}

function now(): number {
  return audioContext?.currentTime ?? 0;
}

/* ------------------------------------------------------------------ *
 * 3. 合成基元
 * ------------------------------------------------------------------ */

interface INTERACT_ToneOptions {
  type: OscillatorType;
  from: number;
  to?: number;
  startAt?: number;
  duration: number;
  gain: number;
  /** 0..1，送多少信号进 reverb 支路 */
  reverb?: number;
}

function playTone(options: INTERACT_ToneOptions): void {
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const startAt = now() + (options.startAt ?? 0);
  const endAt = startAt + options.duration;

  const oscillator = ctx.createOscillator();
  oscillator.type = options.type;
  oscillator.frequency.setValueAtTime(Math.max(20, options.from), startAt);
  if (typeof options.to === 'number') {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(20, options.to),
      endAt,
    );
  }

  const envelope = ctx.createGain();
  // 5ms 起音避免爆音，随后指数衰减到接近 0
  envelope.gain.setValueAtTime(0.0001, startAt);
  envelope.gain.exponentialRampToValueAtTime(
    Math.max(0.0002, options.gain),
    startAt + Math.min(0.008, options.duration * 0.25),
  );
  envelope.gain.exponentialRampToValueAtTime(0.0001, endAt);

  oscillator.connect(envelope);
  envelope.connect(masterGain);

  if (options.reverb && reverbSend) {
    const send = ctx.createGain();
    send.gain.value = options.reverb;
    envelope.connect(send);
    send.connect(reverbSend);
  }

  oscillator.start(startAt);
  oscillator.stop(endAt + 0.02);
  oscillator.onended = () => {
    oscillator.disconnect();
    envelope.disconnect();
  };
}

/* ------------------------------------------------------------------ *
 * 4. 音效清单
 * ------------------------------------------------------------------ */

export function INTERACT_playHoverTick(): void {
  if (muted) return;
  const stamp = Date.now();
  if (stamp - lastHoverAt < INTERACT_HOVER_MIN_GAP_MS) return;
  lastHoverAt = stamp;
  playTone({
    type: 'sine',
    from: INTERACT_HOVER_TICK.frequency,
    to: INTERACT_HOVER_TICK.frequency * 1.04,
    duration: INTERACT_HOVER_TICK.duration,
    gain: INTERACT_HOVER_TICK.gain,
  });
}

export function INTERACT_playClick(): void {
  if (muted) return;
  playTone({
    type: 'triangle',
    from: INTERACT_CLICK.frequency,
    duration: INTERACT_CLICK.duration,
    gain: INTERACT_CLICK.gain,
  });
}

export function INTERACT_playDrillIn(): void {
  if (muted) return;
  playTone({
    type: 'sawtooth',
    from: INTERACT_DRILL.from,
    to: INTERACT_DRILL.to,
    duration: INTERACT_DRILL.duration,
    gain: INTERACT_DRILL.gain,
    reverb: 0.35,
  });
  // 叠一层正弦做「亮」的外壳，听感更接近科幻 UI
  playTone({
    type: 'sine',
    from: INTERACT_DRILL.to * 1.5,
    to: INTERACT_DRILL.to * 3,
    duration: INTERACT_DRILL.duration * 0.6,
    gain: INTERACT_DRILL.gain * 0.4,
    reverb: 0.5,
  });
}

export function INTERACT_playDrillOut(): void {
  if (muted) return;
  playTone({
    type: 'sawtooth',
    from: INTERACT_DRILL.to,
    to: INTERACT_DRILL.from,
    duration: INTERACT_DRILL.duration,
    gain: INTERACT_DRILL.gain,
    reverb: 0.35,
  });
}

export function INTERACT_playAlert(): void {
  if (muted) return;
  for (let i = 0; i < INTERACT_ALERT.blinks; i += 1) {
    playTone({
      type: 'square',
      from: INTERACT_ALERT.frequency,
      duration: INTERACT_ALERT.blinkOn,
      gain: INTERACT_ALERT.gain,
      startAt: i * (INTERACT_ALERT.blinkOn + INTERACT_ALERT.blinkGap),
      reverb: 0.3,
    });
  }
}

/* ------------------------------------------------------------------ *
 * 5. 静音 / 解锁 / 事件绑定
 * ------------------------------------------------------------------ */

export function INTERACT_applyMute(value: boolean): void {
  muted = value;
  if (masterGain && audioContext) {
    masterGain.gain.setTargetAtTime(
      value ? 0 : INTERACT_MASTER_GAIN,
      audioContext.currentTime,
      0.02,
    );
  }
}

/** 全局静音开关（题目要求的公开 API） */
export function INTERACT_toggleMute(): boolean {
  useInteractionStore.getState().toggleMute();
  return useInteractionStore.getState().isMuted;
}

/** 首次用户手势后解锁 AudioContext（浏览器自动播放策略） */
export function INTERACT_attachUnlock(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const unlock = () => {
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  };
  const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart'];
  events.forEach((name) => window.addEventListener(name, unlock, { passive: true }));
  unlockBound = true;

  return () => {
    events.forEach((name) => window.removeEventListener(name, unlock));
    unlockBound = false;
  };
}

export function INTERACT_isUnlockBound(): boolean {
  return unlockBound;
}

/** 绑定 eventBus → 音效；返回解绑函数（组件 unmount 必须调用） */
export function INTERACT_bindAudioEvents(): () => void {
  if (unbindEvents) return unbindEvents;

  const offHover = eventBus.on(EVENTS.HOVER_ENTER, (payload) => {
    const stamp = Date.now();
    if (payload.id === lastHoverId && stamp - lastHoverAt < INTERACT_HOVER_DEDUPE_MS) {
      return;
    }
    lastHoverId = payload.id;
    INTERACT_playHoverTick();
  });
  const offHoverExit = eventBus.on(EVENTS.HOVER_EXIT, (payload) => {
    if (lastHoverId === payload.id) lastHoverId = null;
  });
  const offDrillIn = eventBus.on(EVENTS.DRILL_IN, () => INTERACT_playDrillIn());
  const offDrillOut = eventBus.on(EVENTS.DRILL_OUT, () => INTERACT_playDrillOut());
  const offAlert = eventBus.on(EVENTS.ALERT_TRIGGER, () => INTERACT_playAlert());

  unbindEvents = () => {
    offHover();
    offHoverExit();
    offDrillIn();
    offDrillOut();
    offAlert();
    unbindEvents = null;
  };
  return unbindEvents;
}

/** 同步 store 里的静音状态到音频图；返回解绑函数 */
export function INTERACT_bindMuteState(): () => void {
  if (unbindStore) return unbindStore;
  muted = useInteractionStore.getState().isMuted;
  INTERACT_applyMute(muted);
  const unsubscribe = useInteractionStore.subscribe((state) => {
    if (state.isMuted !== muted) INTERACT_applyMute(state.isMuted);
  });
  unbindStore = () => {
    unsubscribe();
    unbindStore = null;
  };
  return unbindStore;
}

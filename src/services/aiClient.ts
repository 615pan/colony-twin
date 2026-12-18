/**
 * COLONY TWIN · AI 预测引擎（角色C）
 * 名称空间：AI_
 *
 * 职责：
 * 1. 每 AI_PREDICT_INTERVAL_MS（60s）把当前殖民地状态压成 JSON，交给大模型判断异常。
 * 2. 降级链：GLM-4-Flash → DeepSeek → 本地随机模拟。
 *    任一环失败（无 key / 网络 / 非 2xx / 超时 / JSON 解析失败）自动落到下一环，永不抛错。
 * 3. 未配置任何 API key 时走「本地模拟」，且刷新周期缩短为 30s（题目要求每 30s 随机切一次状态）。
 * 4. 预测为 yellow / red 时：emit ALERT_TRIGGER（B 监听做红色脉冲）+ 同步 ui.alertLevel。
 *    green 时**不写** ui.alertLevel —— 避免把 A 下钻链路已经点亮的告警覆盖掉。
 */

import { EVENTS, type AlertLevel } from '@/types/contracts';
import { eventBus } from '@/utils/eventBus';
import { useGlobalStore } from '@/store/globalStore';
import { toAiStatePayload, type ISimSnapshot } from './dataSimulator';

/* ------------------------------------------------------------------ *
 * 常量与类型
 * ------------------------------------------------------------------ */

/** 已配置 API key 时的预测周期 */
export const AI_PREDICT_INTERVAL_MS = 60_000;

/** 纯本地模拟时的状态切换周期 */
export const AI_MOCK_INTERVAL_MS = 30_000;

/** 单次请求超时 */
export const AI_TIMEOUT_MS = 12_000;

export type AiSource = 'glm' | 'deepseek' | 'mock';

export interface IAiPrediction {
  level: AlertLevel;
  message: string;
  advice: string;
  source: AiSource;
  latencyMs: number;
  at: number;
}

export interface IChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface IAiProvider {
  source: Exclude<AiSource, 'mock'>;
  label: string;
  endpoint: string;
  model: string;
  apiKey: string;
}

interface IChatCompletionPayload {
  choices?: Array<{
    delta?: { content?: string | null };
    message?: { content?: string | null };
  }>;
}

/* ------------------------------------------------------------------ *
 * Provider 解析（环境变量）
 * ------------------------------------------------------------------ */

function resolveProviders(): IAiProvider[] {
  const providers: IAiProvider[] = [];

  const glmKey = process.env.NEXT_PUBLIC_GLM_API_KEY?.trim();
  if (glmKey) {
    providers.push({
      source: 'glm',
      label: 'GLM-4-Flash',
      endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      model: 'glm-4-flash',
      apiKey: glmKey,
    });
  }

  const deepseekKey = process.env.NEXT_PUBLIC_DEEPSEEK_API_KEY?.trim();
  if (deepseekKey) {
    providers.push({
      source: 'deepseek',
      label: 'DeepSeek',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: 'deepseek-chat',
      apiKey: deepseekKey,
    });
  }

  return providers;
}

/** 是否配置了至少一个真实 provider */
export function isAiConfigured(): boolean {
  return resolveProviders().length > 0;
}

/** 当前应使用的刷新周期（无 key → 30s 本地模拟） */
export function resolvePredictInterval(): number {
  return isAiConfigured() ? AI_PREDICT_INTERVAL_MS : AI_MOCK_INTERVAL_MS;
}

/** 当前链路的人话描述，面板直接展示 */
export function describeProviderChain(): string {
  const providers = resolveProviders();
  if (providers.length === 0) return '本地模拟（未配置 API Key）';
  return `${providers.map((p) => p.label).join(' → ')} → 本地模拟`;
}

/* ------------------------------------------------------------------ *
 * 通用请求
 * ------------------------------------------------------------------ */

async function requestChatCompletion(
  provider: IAiProvider,
  messages: IChatMessage[],
  options: { stream: boolean; jsonMode: boolean },
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  try {
    const response = await fetch(provider.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify({
        model: provider.model,
        messages,
        stream: options.stream,
        temperature: 0.5,
        max_tokens: 512,
        ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`${provider.label} HTTP ${response.status}`);
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ *
 * 预测：prompt + 解析 + 降级
 * ------------------------------------------------------------------ */

const PREDICT_SYSTEM_PROMPT = `你是星际殖民地 COLONY TWIN 的运维预测核心。
用户会给你一段殖民地实时状态 JSON。请基于指标数值、能源趋势与设备状态，判断未来 10 分钟内最可能发生的异常。
只输出一个 JSON 对象，不要任何解释、不要 markdown 代码块，字段如下：
{"level":"green|yellow|red","message":"20~40字的中文结论","advice":"20~40字的中文建议"}
level 判定标准：green = 各项指标平稳；yellow = 单项指标轻微越界或趋势持续下滑；red = 出现严重越界或连锁风险。`;

function buildPredictMessages(snapshot: ISimSnapshot): IChatMessage[] {
  return [
    { role: 'system', content: PREDICT_SYSTEM_PROMPT },
    {
      role: 'user',
      content: `殖民地状态 JSON：\n${JSON.stringify(toAiStatePayload(snapshot))}`,
    },
  ];
}

function normalizeLevel(value: unknown): AlertLevel | null {
  if (value === 'green' || value === 'yellow' || value === 'red') return value;
  return null;
}

/** 从模型返回的文本里抽出 JSON；容忍 ```json 围栏与前后废话 */
export function parsePrediction(text: string): { level: AlertLevel; message: string; advice: string } | null {
  if (!text) return null;

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;

  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    const level = normalizeLevel(parsed.level);
    if (!level) return null;
    const message = typeof parsed.message === 'string' ? parsed.message.trim() : '';
    if (!message) return null;
    const advice = typeof parsed.advice === 'string' ? parsed.advice.trim() : '';
    return { level, message, advice };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ *
 * 本地模拟
 * ------------------------------------------------------------------ */

const MOCK_TEMPLATES: Record<AlertLevel, { message: string; advice: string }[]> = {
  green: [
    { message: '各项指标处于稳态区间，未来十分钟无异常征兆', advice: '维持当前调度策略，保持巡检节奏即可' },
    { message: '能源曲线波动平稳，氧气与气压均在安全区间内', advice: '可按计划执行一次例行设备自检' },
    { message: '全局健康度良好，未检测到设备连锁风险', advice: '建议保持人员轮换，避免长时间值守' },
  ],
  yellow: [
    { message: '能源负载小幅偏移基线，生命维持系统出现轻微抖动', advice: '建议十五分钟内巡检能源舱，并核对待机负载' },
    { message: '氧气浓度呈缓慢下行趋势，尚未触及警戒阈值', advice: '建议提前启动备用制氧机，观察一小时' },
    { message: '某建筑设备温度偏高，存在散热效率下降风险', advice: '建议检查冷却回路并清理通风滤网' },
  ],
  red: [
    { message: '检测到能源供给骤降与设备过载并发，存在停机风险', advice: '立即切至备用电源，并疏散非必要人员' },
    { message: '气压与氧气同时越界，气闸区疑似存在泄漏', advice: '立即封闭该区域并启动应急补气程序' },
    { message: '反应堆负载持续攀升，散热能力已低于安全冗余', advice: '立即降载运行，优先保障生命维持系统' },
  ],
};

const MOCK_WEIGHTS: Array<{ level: AlertLevel; weight: number }> = [
  { level: 'green', weight: 62 },
  { level: 'yellow', weight: 28 },
  { level: 'red', weight: 10 },
];

function pickMockLevel(): AlertLevel {
  const total = MOCK_WEIGHTS.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  for (const item of MOCK_WEIGHTS) {
    roll -= item.weight;
    if (roll <= 0) return item.level;
  }
  return 'green';
}

function mockPrediction(snapshot: ISimSnapshot): IAiPrediction {
  const level = pickMockLevel();
  const pool = MOCK_TEMPLATES[level];
  const template = pool[Math.floor(Math.random() * pool.length)];
  const trend = snapshot.metrics.find((metric) => metric.key === 'energy')?.trend ?? 0;

  return {
    level,
    message: `${snapshot.targetName} · ${template.message}`,
    advice: `${template.advice}（能源环比 ${trend > 0 ? '+' : ''}${trend.toFixed(2)}%）`,
    source: 'mock',
    latencyMs: 0,
    at: Date.now(),
  };
}

/* ------------------------------------------------------------------ *
 * 对外主入口
 * ------------------------------------------------------------------ */

async function callProvider(
  provider: IAiProvider,
  snapshot: ISimSnapshot,
): Promise<IAiPrediction> {
  const startedAt = Date.now();
  const response = await requestChatCompletion(provider, buildPredictMessages(snapshot), {
    stream: false,
    jsonMode: true,
  });
  const data = (await response.json()) as IChatCompletionPayload;
  const content = data.choices?.[0]?.message?.content ?? '';
  const parsed = parsePrediction(content);
  if (!parsed) {
    throw new Error(`${provider.label} 返回内容无法解析为预测 JSON`);
  }

  return {
    ...parsed,
    message: parsed.message,
    advice: parsed.advice,
    source: provider.source,
    latencyMs: Date.now() - startedAt,
    at: Date.now(),
  };
}

/** 广播预测结果：只在 yellow / red 时打扰全局（B 的红色脉冲靠这个事件） */
function broadcast(prediction: IAiPrediction): void {
  if (prediction.level === 'green') return;
  eventBus.emit(EVENTS.ALERT_TRIGGER, {
    id: 'UI_AI_PREDICTOR',
    level: prediction.level,
    message: prediction.message,
  });
  useGlobalStore.getState().setUI({ alertLevel: prediction.level });
}

/**
 * 生成一次预测。永不抛错：真实 provider 全挂则回退本地模拟。
 */
export async function predict(snapshot: ISimSnapshot): Promise<IAiPrediction> {
  const providers = resolveProviders();

  for (const provider of providers) {
    try {
      const prediction = await callProvider(provider, snapshot);
      broadcast(prediction);
      return prediction;
    } catch (error) {
      console.warn(
        `[aiClient] ${provider.label} 预测失败，降级到下一级：`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  const fallback = mockPrediction(snapshot);
  broadcast(fallback);
  return fallback;
}

/* ------------------------------------------------------------------ *
 * Chat（P1）：同一套 provider 链，流式输出
 * ------------------------------------------------------------------ */

const CHAT_SYSTEM_PROMPT = `你是星际殖民地 COLONY TWIN 的数字孪生助手，回答要简洁、专业、可执行，控制在 120 字以内。
你只能基于给定的殖民地状态作答，不要编造不存在的设备。`;

const CHAT_MOCK_REPLIES: string[] = [
  '当前殖民地主能源供给稳定在安全区间，能源曲线未见异常拐点，短时无需干预。',
  '建议优先巡检告警建筑的生命维持回路，其余设备可按原计划轮换维护。',
  '氧气与气压两项指标均在阈值内，若下行趋势延续，建议提前启动备用制氧机。',
  '人员分布集中在主控室与能源舱，可考虑把夜班人员向机库方向小幅调平。',
];

async function streamFromProvider(
  provider: IAiProvider,
  messages: IChatMessage[],
  onDelta: (chunk: string) => void,
): Promise<string> {
  const response = await requestChatCompletion(provider, messages, {
    stream: true,
    jsonMode: false,
  });

  const reader = response.body?.getReader();
  if (!reader) throw new Error(`${provider.label} 未返回流式响应体`);

  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payloadText = trimmed.slice(5).trim();
      if (!payloadText || payloadText === '[DONE]') continue;
      try {
        const chunk = JSON.parse(payloadText) as IChatCompletionPayload;
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          full += delta;
          onDelta(delta);
        }
      } catch {
        // 半包 SSE，等下一次拼接
      }
    }
  }

  return full;
}

function streamMock(reply: string, onDelta: (chunk: string) => void): Promise<string> {
  return new Promise((resolve) => {
    const chars = Array.from(reply);
    let index = 0;
    const timer = setInterval(() => {
      const step = 2 + Math.floor(Math.random() * 3);
      const chunk = chars.slice(index, index + step).join('');
      index += step;
      if (chunk) onDelta(chunk);
      if (index >= chars.length) {
        clearInterval(timer);
        resolve(reply);
      }
    }, 45);
  });
}

/**
 * 流式对话。同样永不抛错：真实 provider 全挂则用本地文案模拟打字机输出。
 */
export async function streamChat(
  history: IChatMessage[],
  snapshot: ISimSnapshot,
  onDelta: (chunk: string) => void,
): Promise<{ text: string; source: AiSource }> {
  const messages: IChatMessage[] = [
    { role: 'system', content: CHAT_SYSTEM_PROMPT },
    {
      role: 'system',
      content: `当前殖民地状态：${JSON.stringify(toAiStatePayload(snapshot))}`,
    },
    ...history,
  ];

  for (const provider of resolveProviders()) {
    try {
      const text = await streamFromProvider(provider, messages, onDelta);
      if (text.trim().length > 0) return { text, source: provider.source };
      throw new Error('空响应');
    } catch (error) {
      console.warn(
        `[aiClient] ${provider.label} 对话失败，降级：`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  const reply =
    CHAT_MOCK_REPLIES[Math.floor(Math.random() * CHAT_MOCK_REPLIES.length)] ??
    CHAT_MOCK_REPLIES[0];
  const text = await streamMock(reply, onDelta);
  return { text, source: 'mock' };
}

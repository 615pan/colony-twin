/**
 * COLONY TWIN · 事件总线（只读共享文件）
 * 模块间唯一合法通信路径之一：eventBus.emit 发事件，eventBus.on 收事件
 */

import {
  EVENTS,
  type EventName,
  type IEventPayloadMap,
} from '@/types/contracts';

type Handler<K extends EventName> = (payload: IEventPayloadMap[K]) => void;

type AnyHandler = (payload: never) => void;

const registry = new Map<EventName, Set<AnyHandler>>();

function isEventName(value: string): value is EventName {
  return Object.prototype.hasOwnProperty.call(EVENTS, value);
}

export const eventBus = {
  /** 订阅事件，返回取消订阅函数 */
  on<K extends EventName>(event: K, handler: Handler<K>): () => void {
    if (!isEventName(event)) {
      console.warn('[eventBus] 非法事件名，已忽略订阅:', event);
      return () => undefined;
    }
    let handlers = registry.get(event);
    if (!handlers) {
      handlers = new Set<AnyHandler>();
      registry.set(event, handlers);
    }
    handlers.add(handler as AnyHandler);

    return () => {
      registry.get(event)?.delete(handler as AnyHandler);
    };
  },

  /** 取消订阅 */
  off<K extends EventName>(event: K, handler: Handler<K>): void {
    registry.get(event)?.delete(handler as AnyHandler);
  },

  /** 发布事件：运行时校验事件名必须存在于 EVENTS 枚举 */
  emit<K extends EventName>(event: K, payload: IEventPayloadMap[K]): void {
    if (!isEventName(event)) {
      console.warn('[eventBus] 非法事件名，已忽略发布:', event);
      return;
    }
    const handlers = registry.get(event);
    if (!handlers || handlers.size === 0) return;

    handlers.forEach((handler) => {
      try {
        (handler as unknown as Handler<K>)(payload);
      } catch (error) {
        console.error(`[eventBus] 事件 ${event} 的订阅者抛错:`, error);
      }
    });
  },

  /** 当前订阅数量（调试用） */
  listenerCount(event: EventName): number {
    return registry.get(event)?.size ?? 0;
  },
};

export type { EventName, IEventPayloadMap };

'use client';

/**
 * COLONY TWIN · 底部对话（角色C，P1）
 * 与 aiClient 共用同一条降级链，流式渲染；无 key 时走本地文案的打字机模拟
 */

import { useEffect, useRef, useState } from 'react';
import { streamChat, type AiSource, type IChatMessage } from '@/services/aiClient';
import { useDataStore } from '@/store/useDataStore';

interface IDisplayMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: AiSource;
}

const SUGGESTIONS = ['当前能源风险如何？', '哪个建筑最需要巡检？', '氧气还能撑多久？'];

export default function ChatBox() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [messages, setMessages] = useState<IDisplayMessage[]>([]);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  const submit = async (raw: string) => {
    const text = raw.trim();
    if (!text || pending) return;

    const userId = `UI_USER_${Date.now()}`;
    const aiId = `UI_AI_${Date.now()}`;
    const drafts: IChatMessage[] = [
      ...messages.map(
        (message): IChatMessage => ({ role: message.role, content: message.content }),
      ),
      { role: 'user', content: text },
    ];
    const history = drafts.slice(-8);

    setInput('');
    setPending(true);
    setMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', content: text },
      { id: aiId, role: 'assistant', content: '' },
    ]);

    try {
      const result = await streamChat(history, useDataStore.getState().snapshot, (chunk) => {
        setMessages((prev) =>
          prev.map((message) =>
            message.id === aiId ? { ...message, content: message.content + chunk } : message,
          ),
        );
      });
      setMessages((prev) =>
        prev.map((message) =>
          message.id === aiId ? { ...message, source: result.source } : message,
        ),
      );
    } catch (error) {
      setMessages((prev) =>
        prev.map((message) =>
          message.id === aiId
            ? { ...message, content: '链路异常，请稍后重试' }
            : message,
        ),
      );
      console.warn('[ChatBox] 对话失败:', error);
    } finally {
      setPending(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="UI_CHAT_OPEN"
        className="pointer-events-auto fixed inset-x-3 bottom-[4.5rem] z-30 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-left text-[11px] tracking-[0.1em] text-slate-400 shadow-2xl backdrop-blur-xl transition-colors hover:text-cyan-200 md:inset-x-auto md:bottom-16 md:left-3 md:z-40 md:w-[372px]"
      >
        向殖民地 AI 提问…
      </button>
    );
  }

  return (
    <section
      data-testid="UI_CHAT_BOX"
      className="pointer-events-auto fixed inset-x-3 bottom-[4.5rem] z-30 overflow-hidden rounded-2xl border border-white/20 bg-white/10 shadow-2xl backdrop-blur-xl md:inset-x-auto md:bottom-16 md:left-3 md:z-40 md:w-[372px]"
    >
      <header className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
        <p className="text-[9px] tracking-[0.18em] text-cyan-300/80">AI 助手</p>
        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="text-[9px] tracking-[0.12em] text-slate-500 transition-colors hover:text-slate-300"
            >
              清空
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="收起对话"
            className="flex h-4 w-4 items-center justify-center rounded-full border border-white/15 text-[9px] text-slate-400 transition-colors hover:text-cyan-200"
          >
            ×
          </button>
        </div>
      </header>

      <div
        ref={listRef}
        className="max-h-[188px] space-y-2 overflow-y-auto px-3 py-2"
        data-testid="UI_CHAT_MESSAGES"
      >
        {messages.length === 0 ? (
          <div className="space-y-1.5">
            <p className="text-[10px] leading-relaxed text-slate-500">
              基于当前殖民地状态作答，试试：
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void submit(suggestion)}
                  className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 transition-colors hover:border-cyan-300/40 hover:text-cyan-200"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
            >
              <p
                className={`max-w-[86%] rounded-xl px-2.5 py-1.5 text-[11px] leading-relaxed ${
                  message.role === 'user'
                    ? 'bg-cyan-400/15 text-cyan-100'
                    : 'bg-white/5 text-slate-300'
                }`}
              >
                {message.content}
                {message.role === 'assistant' && pending && message.content === '' && (
                  <span className="ml-0.5 animate-pulse text-slate-500">▍</span>
                )}
                {message.role === 'assistant' && message.source === 'mock' && (
                  <span className="ml-1 text-[9px] text-slate-600">· 本地</span>
                )}
              </p>
            </div>
          ))
        )}
      </div>

      <form
        className="flex items-center gap-2 border-t border-white/10 px-2 py-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(input);
        }}
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="询问能源 / 氧气 / 人员…"
          className="min-w-0 flex-1 bg-transparent px-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
          data-testid="UI_CHAT_INPUT"
        />
        <button
          type="submit"
          disabled={pending || input.trim().length === 0}
          className="shrink-0 rounded-full border border-cyan-300/40 bg-cyan-400/10 px-2.5 py-1 text-[10px] tracking-[0.1em] text-cyan-200 transition-colors hover:bg-cyan-400/20 disabled:opacity-40"
        >
          {pending ? '…' : '发送'}
        </button>
      </form>
    </section>
  );
}

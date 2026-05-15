'use client';
import { useEffect, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useChatContext } from '@/contexts/ChatContext';

type AnyPart = Record<string, unknown>;

function renderMarkdown(text: string) {
  return text.split('\n').map((line, li) => (
    <span key={li}>
      {line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((chunk, ci) => {
        if (chunk.startsWith('**') && chunk.endsWith('**'))
          return <strong key={ci}>{chunk.slice(2, -2)}</strong>;
        if (chunk.startsWith('*') && chunk.endsWith('*'))
          return <em key={ci}>{chunk.slice(1, -1)}</em>;
        return chunk;
      })}
      {li < text.split('\n').length - 1 && <br />}
    </span>
  ));
}

function extractFill(part: AnyPart): { field: string; value: string; id: string } | null {
  const isDynamic = part.type === 'dynamic-tool' && part.toolName === 'fillField';
  const isStatic = typeof part.type === 'string' && part.type.startsWith('tool-');
  if (!isDynamic && !isStatic) return null;
  if (part.state !== 'output-available') return null;
  const out = part.output as { field?: string; value?: string } | undefined;
  if (!out?.field || out.value === undefined) return null;
  const id = (part.toolCallId ?? part.type + out.field) as string;
  return { field: out.field, value: out.value, id };
}

function getPartText(part: AnyPart): string {
  return part.type === 'text' ? (part.text as string) : '';
}

export function FloatingChat() {
  const ctx = useChatContext();
  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const appliedFills = useRef<Set<string>>(new Set());
  const endRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({
      api: '/api/chat',
      body: () => ({
        context: {
          screenName: ctxRef.current?.screenName,
          fields: ctxRef.current?.fields,
        },
      }),
    }),
  });

  // Apply fills when tool results arrive
  useEffect(() => {
    for (const msg of messages) {
      if (msg.role !== 'assistant') continue;
      const parts = (msg.parts ?? []) as AnyPart[];
      for (const part of parts) {
        const fill = extractFill(part);
        if (fill && !appliedFills.current.has(fill.id)) {
          appliedFills.current.add(fill.id);
          ctxRef.current?.onFill(fill.field, fill.value);
        }
      }
    }
  }, [messages]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!inputValue.trim()) return;
    sendMessage({ text: inputValue });
    setInputValue('');
  }

  const isStreaming = status === 'streaming' || status === 'submitted';

  return (
    <>
      {/* FAB */}
      <button
        onClick={() => setOpen(o => !o)}
        className="fixed bottom-6 right-4 z-50 w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center text-2xl select-none active:scale-95 transition-transform"
        aria-label="Open AI chat"
      >
        {open ? '✕' : '💬'}
      </button>

      {/* Bottom sheet */}
      {open && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end pointer-events-none">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/30 pointer-events-auto"
            onClick={() => setOpen(false)}
          />

          {/* Sheet */}
          <div
            className="relative pointer-events-auto bg-background rounded-t-2xl shadow-2xl flex flex-col"
            style={{ height: '78dvh' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b shrink-0">
              <div>
                <p className="font-semibold text-sm">AI Assistant</p>
                {ctx?.screenName && (
                  <p className="text-xs text-muted-foreground">{ctx.screenName}</p>
                )}
              </div>
              <button onClick={() => setOpen(false)} className="text-muted-foreground text-lg px-1">✕</button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {messages.length === 0 && (
                <p className="text-muted-foreground text-sm text-center mt-6">
                  Ask me anything — I can brainstorm ideas and fill your form fields directly.
                </p>
              )}
              {messages.map(msg => {
                const parts = (msg.parts ?? []) as AnyPart[];
                const text = parts.map(getPartText).join('').trim();
                const fills = parts.map(extractFill).filter(Boolean) as { field: string; value: string; id: string }[];

                if (!text && fills.length === 0) return null;

                return (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div className="max-w-[85%] space-y-1">
                      {fills.map((f) => {
                        const label = ctx?.fields?.find(fi => fi.name === f.field)?.label ?? f.field;
                        return (
                          <div key={f.id} className="inline-flex items-center gap-1 bg-green-100 text-green-800 text-xs rounded-full px-3 py-1 mr-1 mb-1">
                            <span>✓</span>
                            <span className="font-medium">{label}</span>
                          </div>
                        );
                      })}
                      {text && (
                        <div
                          className={`rounded-2xl px-4 py-2 text-sm leading-relaxed ${
                            msg.role === 'user'
                              ? 'bg-primary text-primary-foreground rounded-br-sm'
                              : 'bg-muted text-foreground rounded-bl-sm'
                          }`}
                        >
                          {msg.role === 'assistant' ? renderMarkdown(text) : text}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {error && (
                <div className="flex justify-start">
                  <div className="bg-destructive/10 border border-destructive/30 rounded-2xl rounded-bl-sm px-4 py-2 text-sm text-destructive">
                    Error: {error.message}
                  </div>
                </div>
              )}
              {isStreaming && (
                <div className="flex justify-start">
                  <div className="bg-muted rounded-2xl rounded-bl-sm px-4 py-2">
                    <span className="text-muted-foreground text-sm animate-pulse">…</span>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* Input */}
            <form onSubmit={handleSubmit} className="border-t px-3 py-3 flex gap-2 shrink-0">
              <input
                value={inputValue}
                onChange={e => setInputValue(e.target.value)}
                placeholder={ctx?.screenName ? `Ask about ${ctx.screenName}…` : 'Ask anything…'}
                className="flex-1 border rounded-full px-4 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                disabled={isStreaming}
                autoFocus
              />
              <button
                type="submit"
                disabled={!inputValue.trim() || isStreaming}
                className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm disabled:opacity-40 shrink-0"
              >
                ↑
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

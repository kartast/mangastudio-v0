'use client';
import { ChatContextProvider, type ChatContextValue } from '@/contexts/ChatContext';
import { FloatingChat } from '@/components/FloatingChat';

type ChatPanelProps = ChatContextValue & { children: React.ReactNode };

/**
 * Drop-in wrapper that adds the AI chat FAB to any page.
 *
 * Usage:
 *   <ChatPanel screenName="My Screen" fields={fields} onFill={handleFill}>
 *     <PageContent />
 *   </ChatPanel>
 *
 * For screens with no writable fields (brainstorm-only):
 *   <ChatPanel screenName="My Screen" fields={[]} onFill={() => {}}>
 *     ...
 *   </ChatPanel>
 */
export function ChatPanel({ children, screenName, fields, onFill }: ChatPanelProps) {
  return (
    <ChatContextProvider screenName={screenName} fields={fields} onFill={onFill}>
      {children}
      <FloatingChat />
    </ChatContextProvider>
  );
}

'use client';
import { createContext, useContext } from 'react';

export type ChatField = {
  name: string;
  label: string;
  value: string;
};

export type ChatContextValue = {
  screenName: string;
  fields: ChatField[];
  onFill: (field: string, value: string) => void;
};

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatContextProvider({
  children,
  screenName,
  fields,
  onFill,
}: { children: React.ReactNode } & ChatContextValue) {
  return (
    <ChatContext.Provider value={{ screenName, fields, onFill }}>
      {children}
    </ChatContext.Provider>
  );
}

export function useChatContext() {
  return useContext(ChatContext);
}

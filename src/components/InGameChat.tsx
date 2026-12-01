import React, { useEffect, useRef, useState } from 'react';
import { InGameChatMessage } from '../types/game';
import { formatShortKey } from '../utils/storage';

interface InGameChatProps {
  messages: InGameChatMessage[];
  chatOpen: boolean;
  chatKeyCode: string;
  backgroundColor: string;
  onSend: (text: string) => void;
  onClose: () => void;
}

export const InGameChat: React.FC<InGameChatProps> = ({
  messages,
  chatOpen,
  chatKeyCode,
  backgroundColor,
  onSend,
  onClose,
}) => {
  const [draft, setDraft] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Refresh fading timestamp periodically when closed
  useEffect(() => {
    if (chatOpen) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [chatOpen]);

  useEffect(() => {
    if (chatOpen) {
      setNow(Date.now());
      window.setTimeout(() => inputRef.current?.focus(), 10);
    } else {
      setDraft('');
    }
  }, [chatOpen]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, chatOpen]);

  const visibleMessages = chatOpen
    ? messages.slice(-40)
    : messages.filter((m) => now - m.ts < 7500).slice(-6);

  if (!chatOpen && visibleMessages.length === 0) {
    return null;
  }

  const hex = backgroundColor.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16) || 0;
  const g = parseInt(hex.slice(2, 4), 16) || 0;
  const b = parseInt(hex.slice(4, 6), 16) || 0;
  const isLight = (r * 299 + g * 587 + b * 114) / 1000 > 140;
  const bodyTextClass = isLight ? 'text-slate-900' : 'text-slate-100';
  const nameTextClass = (team: 'cyan' | 'orange') =>
    team === 'cyan'
      ? isLight
        ? 'text-cyan-700'
        : 'text-cyan-400'
      : isLight
        ? 'text-orange-700'
        : 'text-orange-400';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (trimmed) {
      onSend(trimmed);
    }
    setDraft('');
    onClose();
  };

  return (
    <div
      className={`fixed left-5 bottom-36 z-20 w-80 sm:w-96 flex flex-col gap-1.5 ${
        chatOpen ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      <div
        ref={listRef}
        className={`flex flex-col gap-1 rounded px-3 py-2 text-xs leading-snug ${
          chatOpen
            ? 'max-h-48 overflow-y-auto border border-slate-700'
            : 'border border-slate-700/40'
        }`}
        style={{ backgroundColor }}
      >
        {visibleMessages.length === 0 && chatOpen && (
          <div className={`italic ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            No match messages yet. Type below and press Enter to send.
          </div>
        )}
        {visibleMessages.map((m) => (
          <div key={m.id} className={`break-words ${bodyTextClass}`}>
            &lt;
            <span
              className={`rounded px-1 font-semibold ${
                isLight ? 'bg-black/10' : 'bg-white/10'
              } ${nameTextClass(m.team)}`}
            >
              {m.sender}
            </span>
            &gt;{' '}
            <span className="opacity-90">{m.text}</span>
          </div>
        ))}
      </div>

      {chatOpen && (
        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            ref={inputRef}
            type="text"
            value={draft}
            maxLength={160}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.code === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder={`Say something... (Enter to send, Esc to close)`}
            className="flex-1 rounded border border-cyan-500/60 bg-slate-950/95 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            className="rounded bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-300 cursor-pointer"
          >
            Send
          </button>
        </form>
      )}

      {!chatOpen && (
        <div className="text-[10px] text-slate-400/80 pl-1">
          Press {formatShortKey(chatKeyCode)} to chat
        </div>
      )}
    </div>
  );
};

import { useState } from 'react';
import ChatBot from './ChatBot';

export default function FloatingChatButton() {
  const [isChatOpen, setIsChatOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setIsChatOpen((prev) => !prev)}
        aria-label="Open SUBook AI Chatbot"
        className="fixed bottom-8 right-8 bg-gradient-to-br from-[#7A1F3D] to-[#5c162d] w-16 h-16 rounded-full flex items-center justify-center shadow-xl hover:scale-105 active:scale-95 transition-all z-50 cursor-pointer ring-4 ring-white/60"
      >
        {isChatOpen ? (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        ) : (
          <span className="text-white text-lg font-bold tracking-wide">AI</span>
        )}
      </button>

      <ChatBot isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
    </>
  );
}
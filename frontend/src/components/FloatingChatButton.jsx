import { useState } from 'react';
import ChatBot from './ChatBot';
import aiLogo from '../assets/subook-ai-logo.png';

export default function FloatingChatButton() {
  const [isChatOpen, setIsChatOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setIsChatOpen((prev) => !prev)}
        aria-label="Open SUBook AI Chatbot"
        className="fixed bottom-8 right-8 w-20 h-20 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-all z-50 cursor-pointer ring-4 ring-[#F2B705]/80 overflow-hidden bg-gradient-to-br from-[#7A1F3D] to-[#5c162d] shadow-[0_18px_40px_-8px_rgba(122,31,61,0.65),0_8px_16px_-4px_rgba(0,0,0,0.35)] hover:shadow-[0_24px_50px_-8px_rgba(122,31,61,0.8),0_12px_20px_-4px_rgba(0,0,0,0.4)]"
      >
        {isChatOpen ? (
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="white"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        ) : (
          <img
            src={aiLogo}
            alt="SUBook AI"
            className="w-full h-full object-contain scale-110"
          />
        )}
      </button>

      <ChatBot isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
    </>
  );
}
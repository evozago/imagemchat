import React, { useState } from 'react';
import Chat from './components/Chat';
import LiveChat from './components/LiveChat';
import { BotIcon } from './components/icons/BotIcon';

type Mode = 'text' | 'voice';

const App: React.FC = () => {
  const [mode, setMode] = useState<Mode>('text');

  return (
    <div className="flex flex-col h-screen bg-gray-900 text-gray-100 font-sans">
      <header className="bg-gray-800 shadow-md p-4 flex justify-between items-center z-10">
        <div className="flex items-center space-x-3">
          <BotIcon className="h-8 w-8 text-indigo-400" />
          <h1 className="text-xl font-bold text-white">Assistente de Vendas IA</h1>
        </div>
        <div className="flex items-center bg-gray-700 rounded-full p-1">
          <button
            onClick={() => setMode('text')}
            className={`px-4 py-1.5 text-sm font-medium rounded-full transition-colors duration-300 ${
              mode === 'text' ? 'bg-indigo-500 text-white' : 'text-gray-300 hover:bg-gray-600'
            }`}
          >
            Texto e Imagem
          </button>
          <button
            onClick={() => setMode('voice')}
            className={`px-4 py-1.5 text-sm font-medium rounded-full transition-colors duration-300 ${
              mode === 'voice' ? 'bg-indigo-500 text-white' : 'text-gray-300 hover:bg-gray-600'
            }`}
          >
            Voz ao Vivo
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-hidden">
        {mode === 'text' ? <Chat /> : <LiveChat />}
      </main>
    </div>
  );
};

export default App;
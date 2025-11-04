import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ChatMessage, ChatMessageRole, Product } from '../types';
import { getChatResponse } from '../services/geminiService';
import { UserIcon } from './icons/UserIcon';
import { BotIcon } from './icons/BotIcon';
import { SendIcon } from './icons/SendIcon';
import { UploadIcon } from './icons/UploadIcon';
import ProductCard from './ProductCard';
import { Part, Content } from '@google/genai';

const fileToGenerativePart = async (file: File) => {
  const base64EncodedDataPromise = new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
    reader.readAsDataURL(file);
  });
  return {
    inlineData: { data: await base64EncodedDataPromise, mimeType: file.type },
  };
};

const Chat: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: ChatMessageRole.MODEL, text: "Olá! Como posso ajudar você a encontrar o item perfeito hoje? Você pode perguntar sobre produtos ou enviar uma foto." },
  ]);
  const [history, setHistory] = useState<Content[]>([]);
  const [input, setInput] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setImage(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const removeImage = () => {
    setImage(null);
    setImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = useCallback(async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input && !image) return;
    if (isLoading) return;

    setIsLoading(true);

    const userMessage: ChatMessage = { role: ChatMessageRole.USER, text: input };
    const userMessageParts: Part[] = [];

    if (image) {
      userMessage.imageUrl = imagePreview!;
      const imagePart = await fileToGenerativePart(image);
      userMessageParts.push(imagePart);
    }
    if (input) {
      userMessageParts.push({ text: input });
    }
    
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    removeImage();
    
    try {
        const { response, history: newHistory } = await getChatResponse(history, userMessageParts);
        const text = response.text;
        
        let modelResponseText = text;
        let products: Product[] = [];

        try {
            const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/);
            const potentialJson = jsonMatch ? jsonMatch[1] : text.match(/(\[.*\]|\{.*\})/s)?.[0];

            if(potentialJson) {
                const parsed = JSON.parse(potentialJson);
                if (Array.isArray(parsed) && parsed.length > 0 && 'imageUrl' in parsed[0]) {
                    products = parsed;
                    modelResponseText = "Encontrei estes itens similares para você:";
                } else if(parsed.product && 'imageUrl' in parsed.product) {
                    products = [parsed.product];
                    modelResponseText = `Aqui estão as informações sobre ${parsed.product.name}:`;
                }
            }
        } catch(e) { /* Não é um JSON com produtos, ignorar. */ }
        
        const botMessage: ChatMessage = { role: ChatMessageRole.MODEL, text: modelResponseText, products: products.length > 0 ? products : undefined };
        setMessages(prev => [...prev, botMessage]);
        
        // Atualiza o histórico para a próxima chamada com o histórico completo do serviço
        setHistory(newHistory);


    } catch (error) {
        console.error("Error fetching response:", error);
        const errorMessage: ChatMessage = { role: ChatMessageRole.MODEL, text: "Desculpe, estou com problemas para me conectar agora. Por favor, tente novamente mais tarde." };
        setMessages(prev => [...prev, errorMessage]);
    } finally {
        setIsLoading(false);
    }
  }, [input, image, isLoading, history, imagePreview]);

  return (
    <div className="flex flex-col h-full bg-gray-900">
      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
        {messages.map((msg, index) => (
          <div key={index} className={`flex items-start gap-4 ${msg.role === ChatMessageRole.USER ? 'justify-end' : ''}`}>
            {msg.role === ChatMessageRole.MODEL && <BotIcon className="h-8 w-8 text-indigo-400 flex-shrink-0 mt-1" />}
            <div className={`flex flex-col max-w-lg md:max-w-xl lg:max-w-2xl ${msg.role === ChatMessageRole.USER ? 'items-end' : 'items-start'}`}>
                <div className={`rounded-2xl p-4 ${msg.role === ChatMessageRole.USER ? 'bg-indigo-600 text-white rounded-br-none' : 'bg-gray-800 text-gray-200 rounded-bl-none'}`}>
                  {msg.imageUrl && (
                    <img src={msg.imageUrl} alt="User upload" className="rounded-lg mb-2 max-h-64" />
                  )}
                  {msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>}
                   {msg.products && (
                    <div className="mt-4 flex flex-wrap gap-4">
                        {msg.products.map(p => <ProductCard key={p.id} product={p} />)}
                    </div>
                  )}
                </div>
            </div>
            {msg.role === ChatMessageRole.USER && <UserIcon className="h-8 w-8 text-indigo-400 flex-shrink-0 mt-1" />}
          </div>
        ))}
        {isLoading && (
            <div className="flex items-start gap-4">
                <BotIcon className="h-8 w-8 text-indigo-400 flex-shrink-0 mt-1" />
                <div className="bg-gray-800 text-gray-200 rounded-2xl p-4 rounded-bl-none">
                    <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-indigo-400 rounded-full animate-pulse"></div>
                        <div className="w-2 h-2 bg-indigo-400 rounded-full animate-pulse [animation-delay:0.2s]"></div>
                        <div className="w-2 h-2 bg-indigo-400 rounded-full animate-pulse [animation-delay:0.4s]"></div>
                    </div>
                </div>
            </div>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="p-4 bg-gray-800/50 backdrop-blur-sm border-t border-gray-700">
        <form onSubmit={handleSubmit} className="flex items-center space-x-4 max-w-4xl mx-auto">
          <label htmlFor="file-upload" className="cursor-pointer">
            <UploadIcon className="h-6 w-6 text-gray-400 hover:text-indigo-400 transition-colors" />
            <input id="file-upload" type="file" accept="image/*" ref={fileInputRef} onChange={handleImageChange} className="hidden" />
          </label>
          <div className="flex-1 relative">
            {imagePreview && (
              <div className="absolute bottom-12 left-0 p-1 bg-gray-800 rounded-lg shadow-lg">
                <img src={imagePreview} alt="Preview" className="h-20 w-20 object-cover rounded" />
                <button onClick={removeImage} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full h-5 w-5 flex items-center justify-center text-xs">&times;</button>
              </div>
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre um produto ou descreva uma imagem..."
              className="w-full bg-gray-700 border border-gray-600 rounded-full py-3 px-6 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              disabled={isLoading}
            />
          </div>
          <button type="submit" className="bg-indigo-600 rounded-full p-3 text-white hover:bg-indigo-500 disabled:bg-gray-500 transition-colors" disabled={isLoading || (!input && !image)}>
            <SendIcon className="h-6 w-6" />
          </button>
        </form>
      </div>
    </div>
  );
};

export default Chat;
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, LiveSession, Modality, Blob, LiveServerMessage } from '@google/genai';
import { decode, encode, decodeAudioData } from '../utils/audio';
import { MicIcon } from './icons/MicIcon';
import { shopifyFunctions } from '../services/shopifyService';
import { tools } from '../services/geminiService'; // Import shared tools

const LiveChat: React.FC = () => {
    const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
    const [transcripts, setTranscripts] = useState<{ user: string, model: string }[]>([]);
    const [currentInterim, setCurrentInterim] = useState<{ user?: string; model?: string }>({});
    const sessionRef = useRef<LiveSession | null>(null);
    const audioContextRef = useRef<AudioContext | null>(null);
    const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
    const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    
    const startConversation = useCallback(async () => {
        setStatus('connecting');
        setCurrentInterim({});
        setTranscripts([]);

        try {
            if (!process.env.API_KEY) throw new Error("API key not found");
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

            const inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
            const outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
            audioContextRef.current = inputAudioContext;
            let nextStartTime = 0;
            let currentInputTranscription = "";
            let currentOutputTranscription = "";
            const currentTranscriptionRef = { user: "", model: "" };


            const sessionPromise = ai.live.connect({
                model: 'gemini-2.5-flash-native-audio-preview-09-2025',
                config: {
                    responseModalities: [Modality.AUDIO],
                    inputAudioTranscription: {},
                    outputAudioTranscription: {},
                    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } },
                    systemInstruction: "Você é um assistente de vendas prestativo e amigável da Shopify. Mantenha suas respostas concisas e conversacionais. Responda sempre em português do Brasil. Quando perguntado sobre produtos, use as ferramentas fornecidas para obter informações.",
                    tools: [{ functionDeclarations: tools }],
                },
                callbacks: {
                    onopen: () => {
                        setStatus('connected');
                        navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
                            mediaStreamRef.current = stream;
                            const source = inputAudioContext.createMediaStreamSource(stream);
                            mediaStreamSourceRef.current = source;
                            const scriptProcessor = inputAudioContext.createScriptProcessor(4096, 1, 1);
                            scriptProcessorRef.current = scriptProcessor;
                            
                            scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                                const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                                const l = inputData.length;
                                const int16 = new Int16Array(l);
                                for (let i = 0; i < l; i++) {
                                    int16[i] = inputData[i] * 32768;
                                }
                                const pcmBlob: Blob = { data: encode(new Uint8Array(int16.buffer)), mimeType: 'audio/pcm;rate=16000' };
                                sessionPromise.then(session => session.sendRealtimeInput({ media: pcmBlob }));
                            };
                            source.connect(scriptProcessor);
                            scriptProcessor.connect(inputAudioContext.destination);
                        });
                    },
                    onmessage: async (message: LiveServerMessage) => {
                        if (message.serverContent) {
                            if (message.serverContent.inputTranscription) {
                                currentInputTranscription += message.serverContent.inputTranscription.text;
                                setCurrentInterim(prev => ({ ...prev, user: currentInputTranscription }));
                            }
                             if (message.serverContent.outputTranscription) {
                                currentOutputTranscription += message.serverContent.outputTranscription.text;
                                setCurrentInterim(prev => ({...prev, model: currentOutputTranscription }));
                            }
                            if (message.serverContent.turnComplete) {
                                const finalTurn = { user: currentInputTranscription, model: currentOutputTranscription };
                                setTranscripts(prev => [...prev, finalTurn]);
                                currentInputTranscription = "";
                                currentOutputTranscription = "";
                                setCurrentInterim({});
                            }
                            const audioData = message.serverContent.modelTurn?.parts[0]?.inlineData?.data;
                            if (audioData) {
                                nextStartTime = Math.max(nextStartTime, outputAudioContext.currentTime);
                                const audioBuffer = await decodeAudioData(decode(audioData), outputAudioContext, 24000, 1);
                                const source = outputAudioContext.createBufferSource();
                                source.buffer = audioBuffer;
                                source.connect(outputAudioContext.destination);
                                source.start(nextStartTime);
                                nextStartTime += audioBuffer.duration;
                            }
                        }
                        if (message.toolCall?.functionCalls) {
                            for (const fc of message.toolCall.functionCalls) {
                                const functionName = fc.name as keyof typeof shopifyFunctions;
                                if(shopifyFunctions[functionName]) {
                                    const result = await shopifyFunctions[functionName](fc.args as any);
                                    sessionPromise.then(session => session.sendToolResponse({
                                        functionResponses: { id: fc.id, name: fc.name, response: { result: result } }
                                    }));
                                }
                            }
                        }
                    },
                    onclose: () => setStatus('idle'),
                    onerror: (e) => {
                        console.error(e);
                        setStatus('error');
                    }
                }
            });
            sessionRef.current = await sessionPromise;
        } catch (error) {
            console.error("Failed to start conversation:", error);
            setStatus('error');
        }
    }, []);

    const stopConversation = useCallback(() => {
        if (sessionRef.current) {
            sessionRef.current.close();
            sessionRef.current = null;
        }
        if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach(track => track.stop());
            mediaStreamRef.current = null;
        }
        if (scriptProcessorRef.current) {
            scriptProcessorRef.current.disconnect();
            scriptProcessorRef.current = null;
        }
        if (mediaStreamSourceRef.current) {
            mediaStreamSourceRef.current.disconnect();
            mediaStreamSourceRef.current = null;
        }
        if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close().catch(console.error);
            audioContextRef.current = null;
        }
        setStatus('idle');
    }, []);

    useEffect(() => {
        return () => stopConversation();
    }, [stopConversation]);

    const isConversationActive = status === 'connected' || status === 'connecting';
    
    const getStatusLabel = () => {
        switch(status) {
            case 'connecting': return 'Conectando...';
            case 'connected': return 'Conectado. Fale agora!';
            case 'error': return 'Erro na Conexão';
            case 'idle': return 'Inativo';
        }
    };

    return (
        <div className="flex flex-col h-full bg-gray-900 items-center justify-center p-4">
            <div className="w-full max-w-2xl text-center">
                <h2 className="text-2xl font-bold mb-2 text-white">Assistente de Voz ao Vivo</h2>
                <p className="text-gray-400 mb-8">Clique no microfone para iniciar uma conversa em tempo real.</p>

                <div className="relative mb-8 flex flex-col items-center">
                    <button
                        onClick={isConversationActive ? stopConversation : startConversation}
                        className={`relative w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300
                            ${status === 'connected' ? 'bg-red-500 hover:bg-red-600' : 'bg-indigo-600 hover:bg-indigo-500'}`}
                    >
                        {status === 'connected' && <div className="absolute inset-0 bg-red-400 rounded-full animate-ping"></div>}
                        <MicIcon className="h-10 w-10 text-white" />
                    </button>
                    <p className="mt-4 font-medium text-lg text-gray-300">
                        {getStatusLabel()}
                    </p>
                </div>
                
                <div className="bg-gray-800 rounded-lg p-4 h-64 overflow-y-auto text-left space-y-4">
                    {transcripts.map((t, i) => (
                        <div key={i}>
                            <p className="text-indigo-400 font-semibold">Você: <span className="text-gray-200 font-normal">{t.user}</span></p>
                            <p className="text-green-400 font-semibold">Assistente: <span className="text-gray-200 font-normal">{t.model}</span></p>
                        </div>
                    ))}
                     {(currentInterim.user || currentInterim.model) && (
                         <div>
                            {currentInterim.user && <p className="text-indigo-400 font-semibold">Você: <span className="text-gray-400 font-normal italic">{currentInterim.user}</span></p>}
                            {currentInterim.model && <p className="text-green-400 font-semibold">Assistente: <span className="text-gray-400 font-normal italic">{currentInterim.model}</span></p>}
                        </div>
                    )}
                    {status === 'idle' && transcripts.length === 0 && !currentInterim.user && !currentInterim.model &&(
                        <p className="text-gray-500 text-center pt-24">A transcrição aparecerá aqui...</p>
                    )}
                </div>
            </div>
        </div>
    );
};

export default LiveChat;

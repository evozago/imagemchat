import { GoogleGenAI, FunctionDeclaration, Type, GenerateContentResponse, Part, Content } from "@google/genai";
import { shopifyFunctions } from './shopifyService';

if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const tools: FunctionDeclaration[] = [
    {
        name: 'getProductInfo',
        description: 'Obtém informações detalhadas sobre um produto específico, incluindo tamanhos, cores, preço e estoque atual.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                productName: { type: Type.STRING, description: 'O nome do produto a ser pesquisado, por exemplo, "Vestido Azul Elegante".' },
                color: { type: Type.STRING, description: 'A cor específica do produto.' },
                size: { type: Type.STRING, description: 'O tamanho específico do produto (ex: P, M, G, 38, 40).' },
            },
            required: ['productName'],
        },
    },
    {
        name: 'searchProductsByAttributes',
        description: 'Pesquisa produtos na loja com base em atributos visuais extraídos de uma imagem, como tipo de produto, cor, estampa e estilo.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                productType: { type: Type.STRING, description: 'O tipo de produto identificado na imagem (ex: "vestido", "calça", "camiseta").' },
                color: { type: Type.STRING, description: 'A cor predominante do produto na imagem.' },
                pattern: { type: Type.STRING, description: 'A estampa ou padrão do produto (ex: "floral", "listrado", "xadrez").' },
                style: { type: Type.STRING, description: 'O estilo geral da peça (ex: "formal", "casual", "esportivo").' },
            },
            required: ['productType', 'color'],
        },
    },
    {
        name: 'checkStock',
        description: 'Verifica a disponibilidade de estoque de um produto, opcionalmente por cor e tamanho específicos.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                productName: { type: Type.STRING, description: 'O nome do produto para verificar o estoque.' },
                color: { type: Type.STRING, description: 'A cor a ser verificada.' },
                size: { type: Type.STRING, description: 'O tamanho a ser verificado.' },
            },
            required: ['productName'],
        },
    },
    {
        name: 'findSimilarProducts',
        description: 'Encontra e recomenda produtos semelhantes ao que o usuário está pedindo com base em critérios como tipo de produto, tamanho ou marca.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                type: { type: Type.STRING, description: 'A categoria ou tipo do produto. Ex: "vestido", "calca".' },
                brand: { type: Type.STRING, description: 'A marca desejada.' },
            },
        },
    },
];

const systemInstruction = {
    parts: [{ text: "Você é um assistente de vendas amigável e prestativo de uma loja de moda. Responda sempre em português do Brasil. Use as ferramentas disponíveis para obter informações sobre os produtos. Ao receber uma imagem de um produto, sua principal tarefa é identificá-lo. Para isso, analise a imagem para extrair os seguintes atributos: 'productType' (tipo de produto), 'color' (cor principal), 'pattern' (estampa, se houver) e 'style' (estilo, se aparente). Em seguida, OBRIGATORIAMENTE use a função `searchProductsByAttributes` com esses atributos para encontrar o produto na loja. Se não encontrar o produto exato, use `findSimilarProducts`." }]
};


export const getChatResponse = async (history: Content[], newMessageParts: Part[]) => {
    const model = ai.models.generateContent;
    
    // Começa com o histórico existente e adiciona a nova mensagem do usuário
    const contents: Content[] = [...history, { role: 'user', parts: newMessageParts }];

    // Primeira chamada para a API
    let response = await model({
        model: 'gemini-2.5-flash',
        contents,
        config: {
            tools: [{ functionDeclarations: tools }],
            systemInstruction
        }
    });

    const functionCalls = response.functionCalls;

    if (functionCalls && functionCalls.length > 0) {
        // Adiciona a resposta do modelo (com a chamada de função) ao histórico da conversa
        contents.push({ role: 'model', parts: [{ functionCall: functionCalls[0] }] });

        const fc = functionCalls[0];
        const functionName = fc.name as keyof typeof shopifyFunctions;

        if (shopifyFunctions[functionName]) {
            console.log("Calling function:", functionName, "with args:", fc.args);
            const result = await shopifyFunctions[functionName](fc.args as any);
            console.log("Function result:", result);

            // Adiciona a resposta da função ao histórico da conversa
            contents.push({
                role: 'function',
                parts: [{ functionResponse: { name: functionName, response: { content: result } } }],
            });

            // Segunda chamada para a API com a resposta da função incluída no histórico
            response = await model({
                model: 'gem-2.5-flash',
                contents,
                config: { 
                    tools: [{ functionDeclarations: tools }],
                    systemInstruction
                }
            });
        }
    }
    
    // Adiciona a resposta final do modelo ao histórico
    const finalHistory = [...contents, { role: 'model', parts: [{ text: response.text }] }];

    return { response, history: finalHistory };
};
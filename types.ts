export interface Product {
  id: string; // Shopify GID
  name: string;
  brand: string; // Mapeado de 'vendor'
  type: string; // Mapeado de 'productType'
  availableSizes: string[];
  availableColors: string[];
  price: number;
  imageUrl: string;
  isAvailable: boolean; // Verdadeiro se qualquer variante estiver em estoque
  productUrl: string; // Link direto para a página do produto
}

export interface ProductSearchAttributes {
  productType: string;
  color: string;
  pattern?: string;
  style?: string;
}

export enum ChatMessageRole {
  USER = 'user',
  MODEL = 'model',
}

export interface ChatMessage {
  role: ChatMessageRole;
  text?: string;
  products?: Product[];
  imageUrl?: string;
}

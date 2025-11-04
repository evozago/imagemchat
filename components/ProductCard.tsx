import React from 'react';
import { Product } from '../types';

interface ProductCardProps {
  product: Product;
}

const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  return (
    <a 
      href={product.productUrl} 
      target="_blank" 
      rel="noopener noreferrer"
      className="block bg-gray-700 rounded-lg overflow-hidden shadow-lg max-w-xs my-2 border border-gray-600 hover:border-indigo-500 transition-all duration-300 transform hover:-translate-y-1"
    >
      <img className="w-full h-48 object-cover" src={product.imageUrl} alt={product.name} />
      <div className="p-4">
        <h3 className="font-bold text-lg mb-1 text-white truncate">{product.name}</h3>
        <p className="text-gray-400 text-sm mb-2">{product.brand}</p>
        <p className="text-indigo-400 font-semibold text-xl mb-3">R$ {product.price.toFixed(2).replace('.', ',')}</p>
        <div className="flex items-center">
          <span className={`h-3 w-3 rounded-full mr-2 ${product.isAvailable ? 'bg-green-500' : 'bg-red-500'}`}></span>
          <p className={`text-sm font-medium ${product.isAvailable ? 'text-green-400' : 'text-red-400'}`}>
            {product.isAvailable ? 'Em Estoque' : 'Fora de Estoque'}
          </p>
        </div>
      </div>
    </a>
  );
};

export default ProductCard;
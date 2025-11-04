import { Product, ProductSearchAttributes } from '../types';

// ATENÇÃO: Em um ambiente de produção, estas chaves NUNCA devem ser expostas no código do frontend.
// Elas devem ser gerenciadas por meio de variáveis de ambiente seguras.
const SHOPIFY_DOMAIN = 'luibambini-9396.myshopify.com';
const SHOPIFY_STORE_URL = `https://${SHOPIFY_DOMAIN}/api/2023-10/graphql.json`;
const SHOPIFY_STOREFRONT_TOKEN = '6e3ac2e5ee5abf1973d879ddeff32969';

const PRODUCT_QUERY_FRAGMENT = `
  id
  title
  handle
  vendor
  productType
  description
  priceRange {
    minVariantPrice {
      amount
    }
  }
  images(first: 1) {
    edges {
      node {
        url
      }
    }
  }
  variants(first: 20) {
    edges {
      node {
        availableForSale
        quantityAvailable
        selectedOptions {
          name
          value
        }
      }
    }
  }
`;

const mapShopifyProduct = (shopifyProduct: any): Product | null => {
  if (!shopifyProduct || !shopifyProduct.node) return null;
  const { node } = shopifyProduct;

  const variants = node.variants.edges.map((v: any) => v.node);
  const availableVariants = variants.filter((v: any) => v.availableForSale);
  
  const colors = new Set<string>();
  const sizes = new Set<string>();

  variants.forEach((variant: any) => {
    variant.selectedOptions.forEach((option: { name: string; value: string }) => {
      if (option.name.toLowerCase() === 'color' || option.name.toLowerCase() === 'cor') {
        colors.add(option.value);
      }
      if (option.name.toLowerCase() === 'size' || option.name.toLowerCase() === 'tamanho') {
        sizes.add(option.value);
      }
    });
  });

  return {
    id: node.id,
    name: node.title,
    brand: node.vendor,
    type: node.productType,
    price: parseFloat(node.priceRange.minVariantPrice.amount),
    imageUrl: node.images.edges[0]?.node.url || '',
    isAvailable: availableVariants.length > 0,
    availableColors: Array.from(colors),
    availableSizes: Array.from(sizes),
    productUrl: `https://${SHOPIFY_DOMAIN}/products/${node.handle}`,
  };
};


async function shopifyApiRequest(query: string, variables: object = {}) {
    const response = await fetch(SHOPIFY_STORE_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Storefront-Access-Token': SHOPIFY_STOREFRONT_TOKEN,
        },
        body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
        const errorBody = await response.text();
        console.error("Shopify API Error:", errorBody);
        throw new Error(`Shopify API request failed with status ${response.status}`);
    }

    return response.json();
}

export const shopifyFunctions = {
  getProductInfo: async ({ productName, color, size }: { productName: string; color?: string; size?: string; }) => {
    console.log('Function Call: getProductInfo', { productName, color, size });
    const query = `
      query getProduct($query: String!) {
        products(first: 1, query: $query) {
          edges {
            node {
              ${PRODUCT_QUERY_FRAGMENT}
            }
          }
        }
      }
    `;
    const response = await shopifyApiRequest(query, { query: `title:${productName}*` });
    const productData = response.data?.products?.edges[0];
    
    if (!productData) {
      return JSON.stringify({ error: 'Produto não encontrado.' });
    }

    const product = mapShopifyProduct(productData);
    const stockInfo = await shopifyFunctions.checkStock({ productName, color, size });
    
    return JSON.stringify({ product, stockInfo: JSON.parse(stockInfo) });
  },

  searchProductsByAttributes: async (attributes: ProductSearchAttributes) => {
    console.log('Function Call: searchProductsByAttributes', attributes);
    
    const { productType, color, pattern, style } = attributes;
    
    // Constrói uma query de busca que combina os atributos.
    // Prioriza o tipo de produto e adiciona outros termos para refinar.
    let queryString = `product_type:'${productType}'`;
    if (color) {
      queryString += ` AND (title:${color}* OR tag:${color})`;
    }
    if (pattern) {
      queryString += ` AND (title:${pattern}* OR tag:${pattern})`;
    }
    if (style) {
        queryString += ` AND (title:${style}* OR tag:${style})`;
    }

    const query = `
      query searchProducts($query: String!) {
        products(first: 3, query: $query) {
          edges {
            node {
              ${PRODUCT_QUERY_FRAGMENT}
            }
          }
        }
      }
    `;
    const response = await shopifyApiRequest(query, { query: queryString });
    const products = response.data?.products?.edges.map(mapShopifyProduct).filter(Boolean);
    return JSON.stringify(products);
  },

  checkStock: async ({ productName, color, size }: { productName: string; color?: string; size?: string; }) => {
     console.log('Function Call: checkStock', { productName, color, size });
     const query = `
      query getProductVariants($query: String!) {
        products(first: 1, query: $query) {
          edges {
            node {
              variants(first: 50) {
                edges {
                  node {
                    availableForSale
                    quantityAvailable
                    selectedOptions {
                      name
                      value
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;
    const response = await shopifyApiRequest(query, { query: `title:${productName}*` });
    const variants = response.data?.products?.edges[0]?.node?.variants?.edges;

    if (!variants) {
      return JSON.stringify({ available: false, message: 'Produto não encontrado.' });
    }

    if (color && size) {
        const targetVariant = variants.find((v: any) => {
            const options = v.node.selectedOptions;
            const hasColor = options.some((o: any) => (o.name.toLowerCase() === 'color' || o.name.toLowerCase() === 'cor') && o.value.toLowerCase() === color.toLowerCase());
            const hasSize = options.some((o: any) => (o.name.toLowerCase() === 'size' || o.name.toLowerCase() === 'tamanho') && o.value.toUpperCase() === size.toUpperCase());
            return hasColor && hasSize;
        });

        if (targetVariant) {
            const quantity = targetVariant.node.quantityAvailable;
            return JSON.stringify({
                available: quantity > 0 && targetVariant.node.availableForSale,
                quantity,
                message: quantity > 0 ? `Temos ${quantity} em estoque.` : `Desculpe, a cor ${color} no tamanho ${size} está fora de estoque.`
            });
        } else {
             return JSON.stringify({ available: false, message: `Não encontramos a combinação de cor ${color} e tamanho ${size}.` });
        }
    }
    
    const availableOptions = variants
        .filter((v: any) => v.node.availableForSale)
        .map((v: any) => ({
            options: v.node.selectedOptions.map((o: any) => `${o.name}: ${o.value}`).join(', '),
            stock: v.node.quantityAvailable
        }));
        
    return JSON.stringify({ generalAvailability: availableOptions });
  },

  findSimilarProducts: async ({ type, brand }: { type?: string; brand?: string; }) => {
    console.log('Function Call: findSimilarProducts', { type, brand });
    let queryString = "available_for_sale:true";
    if (type) {
      queryString += ` AND product_type:'${type}'`;
    }
    if (brand) {
      queryString += ` AND vendor:'${brand}'`;
    }
    
    const query = `
      query findSimilar($query: String!) {
        products(first: 3, query: $query) {
          edges {
            node {
              ${PRODUCT_QUERY_FRAGMENT}
            }
          }
        }
      }
    `;
    const response = await shopifyApiRequest(query, { query: queryString });
    const products = response.data?.products?.edges.map(mapShopifyProduct).filter(Boolean);
    return JSON.stringify(products);
  },
};
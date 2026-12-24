/** English inquiry templates. Chinese versions are translated by the AI from these. */
export const TEMPLATES = {
  price: ({ product, quantity, link, listed }) => `Hello, I am interested in this exact product: ${product}${link ? ` (${link})` : ''}.${listed ? ` Your listing shows ${listed}.` : ''} Please confirm in writing the unit price for ${quantity} pieces of this exact item, and whether that price is the same for every size and colour. Please also tell me the price for larger quantities, and whether you make it in your own factory.`,
  moq: ({ product }) => `Hello, I am interested in this product: ${product}. What is your minimum order quantity, and how many days do you need to prepare the order?`,
  sample: ({ product }) => `Hello, I am interested in this product: ${product}. Can you send me a sample? What does the sample cost, and how long does shipping take?`,
}

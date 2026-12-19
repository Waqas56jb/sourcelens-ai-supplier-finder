/** English inquiry templates. Chinese versions are translated by the AI from these. */
export const TEMPLATES = {
  price: ({ product, quantity }) => `Hello, I am interested in this product: ${product}. What is your best price per piece for ${quantity} pieces? Please also tell me the price for larger quantities.`,
  moq: ({ product }) => `Hello, I am interested in this product: ${product}. What is your minimum order quantity, and how many days do you need to prepare the order?`,
  sample: ({ product }) => `Hello, I am interested in this product: ${product}. Can you send me a sample? What does the sample cost, and how long does shipping take?`,
}

/**
 * Luxury, designer, watch and major sportswear brands, shared by the server and the app. These brands make their goods
 * in their own or contracted factories and sell them only through their stores, their chosen stockists and authorised
 * distributors: they do not sell through 1688, Alibaba or Made-in-China, where their designs are widely copied.
 * For them the app looks for genuine channels on the web (brand, distributors, stock houses, luxury dropshipping
 * platforms, personal shoppers) and keeps the marketplace look-alikes out of the way. Shop labels such as SHEIN's own
 * brands are not on this list: their makers do sell on those marketplaces.
 */
const BRANDS = [
  'moncler', 'gucci', 'prada', 'louis vuitton', 'lv', 'chanel', 'hermes', 'hermès', 'dior', 'christian dior', 'balenciaga', 'saint laurent', 'ysl',
  'yves saint laurent', 'fendi', 'burberry', 'versace', 'givenchy', 'valentino', 'bottega veneta', 'loewe', 'celine', 'céline', 'miu miu',
  'dolce & gabbana', 'dolce gabbana', 'd&g', 'giorgio armani', 'armani', 'balmain', 'alexander mcqueen', 'mcqueen', 'off-white', 'off white',
  'stone island', 'canada goose', 'fear of god', 'essentials', 'fear of god essentials', 'moschino', 'kenzo', 'palm angels', 'amiri',
  'rick owens', 'chrome hearts', 'tom ford', 'brunello cucinelli', 'loro piana', 'zegna', 'ermenegildo zegna', 'max mara', 'jacquemus',
  'acne studios', 'maison margiela', 'margiela', 'golden goose', 'jimmy choo', 'christian louboutin', 'louboutin', 'salvatore ferragamo',
  'ferragamo', 'tod\'s', 'goyard', 'rolex', 'cartier', 'omega', 'audemars piguet', 'patek philippe', 'van cleef & arpels', 'bulgari', 'bvlgari',
  'tiffany', 'polo ralph lauren', 'ralph lauren', 'lacoste', 'hugo boss', 'boss', 'michael kors', 'coach', 'kate spade', 'tory burch',
  'vivienne westwood', 'thom browne', 'dsquared2', 'philipp plein', 'parajumpers', 'mackage', 'woolrich', 'herno', 'the north face', 'arc\'teryx',
  // Watches.
  'seiko', 'grand seiko', 'tudor', 'tag heuer', 'breitling', 'hublot', 'iwc', 'panerai', 'longines', 'tissot', 'richard mille', 'jaeger-lecoultre',
  'vacheron constantin', 'zenith', 'chopard', 'citizen', 'casio', 'g-shock',
  // Sportswear and streetwear brands that are widely copied.
  'nike', 'jordan', 'air jordan', 'adidas', 'yeezy', 'new balance', 'puma', 'asics', 'under armour', 'supreme', 'bape', 'a bathing ape',
  'stussy', 'corteiz', 'trapstar', 'represent', 'gallery dept', 'palace', 'kith',
]
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9&' -]+/g, ' ').replace(/\s+/g, ' ').trim()
const SET = new Set(BRANDS.map(norm))

/** Is this a luxury or designer brand whose goods are only genuine from the brand's own channels? */
export const isLuxury = (brand) => Boolean(brand) && (SET.has(norm(brand)) || [...SET].some((b) => b.length > 2 && norm(brand).startsWith(b + ' ')))

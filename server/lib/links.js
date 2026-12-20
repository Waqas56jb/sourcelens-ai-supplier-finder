/** Direct search links, built for every search so there is always a way to continue. */

// 1688 reads its keywords as GBK. Node can decode GBK but not encode it, so the table is built by decoding.
let gbk
function gbkTable() {
  if (gbk) return gbk
  gbk = new Map()
  const decoder = new TextDecoder('gbk')
  for (let hi = 0x81; hi <= 0xfe; hi++) {
    for (let lo = 0x40; lo <= 0xfe; lo++) {
      if (lo === 0x7f) continue
      const ch = decoder.decode(Uint8Array.of(hi, lo))
      if (ch.length === 1 && ch !== '\ufffd' && !gbk.has(ch)) gbk.set(ch, `%${hi.toString(16)}%${lo.toString(16)}`.toUpperCase())
    }
  }
  return gbk
}
export const encodeGbk = (s) => [...s].map((c) => (c.charCodeAt(0) < 128 ? encodeURIComponent(c) : gbkTable().get(c) || '')).join('')

export function searchLinks({ keywords_en: en, keywords_zh: zh }) {
  const q = encodeURIComponent(en || zh || '')
  const slug = (en || zh || '').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '')
  return [
    { marketplace: '1688', url: `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeGbk(zh || en || '')}`, keywords: zh || en },
    { marketplace: 'Alibaba', url: `https://www.alibaba.com/trade/search?SearchText=${q}`, keywords: en || zh },
    { marketplace: 'AliExpress', url: `https://www.aliexpress.com/wholesale?SearchText=${q}`, keywords: en || zh },
    { marketplace: 'Made-in-China', url: `https://www.made-in-china.com/products-search/hot-china-products/${encodeURIComponent(slug)}.html`, keywords: en || zh },
    { marketplace: 'DHgate', url: `https://www.dhgate.com/wholesale/search.do?searchkey=${q}`, keywords: en || zh },
    { marketplace: 'Global Sources', url: `https://www.globalsources.com/searchList/products?keyWord=${q}&pageNum=1`, keywords: en || zh },
  ]
}

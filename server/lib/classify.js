/**
 * Reads supplier type and selling terms out of what a listing says.
 * true = the listing says so, false = it says the opposite, null = it does not say.
 */
const DROPSHIP_NO = /不支持代发|不代发|无代发|no\s+drop\s?-?shipping/i
const DROPSHIP = /一件代发|代发|drop\s?-?ship/i
const PRIVATE_LABEL = /\b(OEM|ODM)\b|贴牌|定制|定做|来图|来样|代工|private\s?-?label|white\s?-?label|custom(?:i[sz]ed|\s+logo|\s+brand)|your\s+(?:own\s+)?logo/i
const DIRECT = /一件代发|直邮|direct\s+ship|ships?\s+direct(?:ly)?|door\s+to\s+door/i

const MAKER = /manufactur|factory|工厂|制造|生产|加工|厂$/i
const TRADER = /\btrad(?:e|ing)\b|wholesal|import|export|distribut|贸易|经销|批发|商贸|进出口|商行/i

/** declared: business type published by the marketplace. name: company name, used only when nothing is declared. */
export function supplierType(declared, name, dropshipping) {
  const said = [].concat(declared || []).filter(Boolean).join(' ')
  for (const source of [said, name || '']) {
    if (MAKER.test(source)) return 'manufacturer'
    if (TRADER.test(source)) return 'trading_company'
  }
  return dropshipping ? 'dropshipper' : 'unknown'
}

export function sellingTerms(text) {
  const dropshipping = DROPSHIP_NO.test(text) ? false : DROPSHIP.test(text) ? true : null
  return {
    dropshipping,
    private_label: PRIVATE_LABEL.test(text) ? true : null,
    direct_shipping: dropshipping === false ? null : DIRECT.test(text) ? true : null,
  }
}

// Order matters: "phone case" must win over "electronics", "headphones" over "phone", and a "motorcycle jacket",
// "toy car" or "motorcycle boots" stays clothing, a toy or shoes, so vehicles come after them; a "bean bag sofa" is furniture.
const CATEGORY_WORDS = [
  ['Wigs and hair', /\bwigs?\b|假发|hair extension|发套/i],
  ['Phone accessories', /phone (?:case|cover|holder|stand)|screen protector|手机壳|手机套|钢化膜|手机支架/i],
  ['Electronics', /headphone|earphone|earbud|speaker|charger|bluetooth|\bled\b|耳机|音箱|充电|蓝牙|数码/i],
  ['Machines and equipment', /\bmachine(?:s|ry)?\b(?![\s-]*wash)|\bequipment\b|售货机|贩卖机|机器|机械|设备/i],
  ['Furniture', /\bsofas?\b|\bcouch(?:es)?\b|armchair|furniture|wardrobe|bed frame|dining table|沙发|家具|衣柜|餐桌|床架/i],
  ['Bags', /\b(?:hand)?bags?\b|backpack|wallet|purse|tote|手提包|背包|钱包|托特包|女包|斜挎包/i],
  ['Shoes', /\bshoes?\b|sneaker|\bboots?\b|sandal|slipper|鞋|靴/i],
  ['Beauty', /cosmetic|makeup|perfume|skincare|lipstick|美妆|香水|化妆|口红/i],
  ['Toys', /\btoys?\b|plush|\bdoll|玩具|毛绒|公仔/i],
  ['Sports', /\byoga\b|fitness|\bgym\b|cycling|fishing|camping|瑜伽|健身|运动器材|户外/i],
  ['Fashion', /\bdress(?:es)?\b|t-?shirt|hoodie|jacket|\bskirts?\b|trousers|连衣裙|裙|外套|卫衣|衬衫|裤/i],
  ['Vehicles', /\b(?:cars?|suvs?|trucks?|motorcycles?|e-?bikes?|electric scooters?)\b|汽车|电动车|摩托车|整车|新能源车/i],
  ['Home', /\blamps?\b|\bmugs?\b|kitchen|bedding|\bvase|台灯|马克杯|家居|厨房/i],
]
export const categoryOf = (text, fallback) => CATEGORY_WORDS.find(([, re]) => re.test(text))?.[0] || fallback

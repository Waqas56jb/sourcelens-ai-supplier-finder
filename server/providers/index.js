import { settings } from '../lib/env.js'
import p1688 from './apify-1688.js'
import p1688alt from './apify-1688-alt.js'
import alibaba from './apify-alibaba.js'
import aliexpress from './apify-aliexpress.js'
import dhgate from './apify-dhgate.js'
import madeInChina from './apify-made-in-china.js'
import globalSources from './apify-global-sources.js'

/**
 * A provider is { name, marketplace, lang, ready(), cost, searchByImage?(imageUrl), searchByKeyword?(keywords, lang), details?(urls) }.
 * cost holds a function per method (photo, keywords, details) that turns a number of rows into estimated USD.
 * With several providers for one marketplace, the first one is used and the next ones are its backup.
 * Both searches return raw listings (see normalise.js). To add a source, write one file and list it here;
 * DATA_PROVIDERS then switches it on.
 */
const ALL = [p1688, p1688alt, alibaba, aliexpress, madeInChina, dhgate, globalSources]

export const activeProviders = () => settings().dataProviders.map((name) => ALL.find((p) => p.name === name)).filter((p) => p?.ready())
export const unknownProviders = () => settings().dataProviders.filter((name) => !ALL.some((p) => p.name === name))

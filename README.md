# SourceLens

A private supplier finder. Upload a product photo, or paste a link to a product page or a picture. The app finds the product in the photo, searches wholesale marketplaces by photo, and compares every listing photo with yours. Suppliers of the same product come first, then very similar ones, and inside each group suppliers with MOQ 1 lead. You can filter them, compare up to six side by side, save suppliers with notes and prepare inquiry messages in English or Chinese.

Results are the closest matches found, not every supplier there is. The app shows its strongest factory leads with the evidence for them, never claims to have found the original factory, and it shows "Not specified" for anything a listing does not publish.

| Path | What it is |
|---|---|
| `index.html`, `src/landing/` | Public landing page (its example suppliers are illustrative) |
| `app.html`, `src/app/` | The app |
| `api/` | Vercel functions, one file per route |
| `server/lib/` | Reading photos, visual check (`visual.js`), normalising, ranking, cache, database, login |
| `server/providers/` | One file per marketplace data source |
| `src/shared/order.js` | The order of results, used by the server and the app |
| `supabase/schema.sql` | Tables, access rules, daily counters and the photo bucket |

## Setup

### 1. Supabase

You need a project at [supabase.com](https://supabase.com); the free plan is enough. Copy `.env.example` to `.env.local` and fill in the Supabase values, `OWNER_EMAIL` and the "Local setup only" group. Then:

```bash
npm install
npm run setup:db -- --check   # shows what would be added, saves nothing
npm run setup:db              # applies supabase/schema.sql and adds the owner
```

The script creates the owner's login if there is none. An existing login keeps its password. To do it by hand instead, run `supabase/schema.sql` in the SQL Editor and follow the last comment in that file.

#### Shared project rules

The Supabase project also holds other live apps, so:

- Everything SourceLens creates starts with `sourcelens_`. Never change, rename or drop anything else.
- The setup script compares every database object before and after, in one transaction. If anything of another app would change, it rolls back.
- Do not use `supabase db reset`, `supabase db push` or `supabase migration repair` on this project.
- Do not change project-wide settings such as sign-up, login providers, email templates, redirect URLs or storage settings.
- Public sign-up is on because other apps use it. That does not open SourceLens: only logins listed in `OWNER_EMAIL`, `OWNER_EMAILS` or the `sourcelens_owner` table get in, and row level security gives everyone else nothing.
- Photos are opened with a ten-minute pass instead of the owner's login, so storage rules that other apps set for logged-in users cannot affect SourceLens.
- The owner's login is shared with the other apps. Changing its password changes it there too.

#### More than one login

Each login sees only its own searches, saved suppliers and messages. Add addresses to `OWNER_EMAILS` (comma-separated), or set `CLIENT_EMAIL` and `CLIENT_PASSWORD` in `.env.local`, and run `npm run setup:db` again. It creates missing logins with their email confirmed and adds them to `sourcelens_owner`, which is enough to let them in. `OWNER_EMAIL` is the main owner and the only one who sees the estimated costs, under the round account button.

### 2. Keys

- **OpenAI**: create a key at [platform.openai.com/api-keys](https://platform.openai.com/api-keys) and make sure the account has credit. It reads the photos and writes the Chinese messages. Set a small monthly budget there too.
- **Gemini (optional)**: to use Google instead, set `VISION_PROVIDER=gemini` and `GEMINI_API_KEY`.
- **Email (optional)**: for Gmail, turn on 2-step verification, create an app password in your Google account, and use it as `SMTP_PASS` with `smtp.gmail.com` and port `465`.
- **Apify**: sign up at [apify.com](https://apify.com) and copy the API token from Settings > API & Integrations.

### 3. Run locally

```bash
npm run dev                   # serves the pages and /api together
```

### 4. Vercel

1. Project > Settings > Environment Variables: add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `OWNER_EMAIL`, `OPENAI_API_KEY`, `APIFY_TOKEN` and, for email, the five `SMTP_` variables for Production. Everything else has a default. Never add `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD` or `OWNER_PASSWORD`.
2. Redeploy. New variables only apply to new deployments.
3. The functions run in Tokyo (`hnd1` in `vercel.json`) because the database is there. If your Supabase project is in another region, change it to the nearest [Vercel region](https://vercel.com/docs/regions).
4. Open `/api/health`. It shows the AI provider, whether its key, Apify and SMTP are set, and the name of any missing variable. It never shows values.

## Environment variables

| Name | Default | Purpose |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | required | Database, login and photo storage |
| `OWNER_EMAIL` | required | Main owner; also sees the costs |
| `OWNER_EMAILS` | | More logins that may use the app, comma-separated |
| `OPENAI_API_KEY` | required | Reads photos and translates messages |
| `VISION_PROVIDER` | `openai` | `openai` or `gemini` |
| `VISION_MODEL` | `gpt-5.4-mini` / `gemini-3.1-flash-lite` | Reads the photo, finds the product in it, translates messages |
| `SCAN_MODEL` | `gpt-6-luna` / `gemini-3.1-flash-lite` | First look at all listing photos, and English titles for 1688 |
| `JUDGE_MODEL` | `gpt-6.1-terra` / `gemini-3.1-flash-lite` | Strict comparison of the closest listings |
| `MAX_PHOTOS_COMPARED` | `150` | Listing photos compared per search, up to 200 |
| `MAX_STRICT_CHECKS` | `10` | Listings checked by the strict model, up to 40. The main part of the AI cost |
| `GEMINI_API_KEY` | | Only with `VISION_PROVIDER=gemini` |
| `APIFY_TOKEN` | | Marketplace data. Without it, results are direct search links |
| `SHIP_TO` | `FR` | Buyer's country: delivered-price estimate, Web tab, and AliExpress prices when it is switched on |
| `DATA_PROVIDERS` | `apify-1688,apify-1688-alt,apify-alibaba,apify-made-in-china` | Active sources, in order of preference. AliExpress and DHgate are off: their shops resell finished goods. Add `apify-aliexpress` or `apify-dhgate` to switch them on |
| `MAX_IMAGE_RESULTS` | `60` | Listings per photo search, up to 60 |
| `MAX_KEYWORD_RESULTS` | `10` | Listings per keyword search, up to 60 |
| `MAX_RUN_COST_USD` | `0.03` | Hard ceiling for one marketplace run |
| `WEB_SEARCHES` | `6` | Web searches the AI may run per product for the Websites & distributors tab (about $0.10 per product with `WEB_MODEL`). `0` hides the tab |
| `WEB_MODEL` | `gpt-5.4-mini` | OpenAI model that runs the web search |
| `SHIP_RATE_USD_PER_KG` | `10` | Air parcel rate to the `SHIP_TO` country for the delivered price estimate. Put your shipping agent's rate here |
| `SHIP_MIN_KG` | `0.5` | Smallest weight a parcel is charged for |
| `IMPORT_VAT` | `0.2` | Import VAT added to the delivered price estimate (France: 20%) |
| `EUROPE_RESULTS` | `15` | European manufacturers asked from Europages per search (about $0.006 each). `0` hides the Europe tab |
| `MAX_SEARCHES_PER_DAY` | `0` | Daily search limit. `0` means unlimited, here and below |
| `MAX_VISION_CALLS_PER_DAY` | `0` | Daily limit for reading photos |
| `MAX_TRANSLATIONS_PER_DAY` | `0` | Daily limit for Chinese messages |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | port `465` | Mail server for sending inquiries. Without them, email is off |
| `MAX_EMAILS_PER_DAY` | `20` | Daily email limit, test emails included |
| `FX_CNY_USD` | `0.149` | USD for 1 CNY |
| `FX_USD_EUR` | `0.934` | EUR for 1 USD |

Daily counters reset at 00:00 UTC. Searches, AI calls, marketplace calls and their estimated cost are always counted in `sourcelens_usage`, also without a limit. The exchange rates are from 18 December 2026; update them now and then.

## Data providers

1688 and Alibaba have no free public API for photo search. SourceLens uses independent tools on Apify that read public listing pages. They are not official marketplace APIs.

| Name | Source | Search | Price on Apify |
|---|---|---|---|
| `apify-1688` | [scrapewise/alibaba-1688-scraper](https://apify.com/scrapewise/alibaba-1688-scraper) | Photo, Chinese keywords, listing details | $0.004 per photo, $0.001 per keyword result, $0.002 per opened listing |
| `apify-1688-alt` (backup) | [blueskyscraper/1688-image-search-scraper](https://apify.com/blueskyscraper/1688-image-search-scraper) | Photo | $0.0005 per result |
| `apify-alibaba` | [piotrv1001/alibaba-image-search-scraper](https://apify.com/piotrv1001/alibaba-image-search-scraper) | Photo | $0.02 per photo |
| | [blueskyscraper/alibaba-products-scraper](https://apify.com/blueskyscraper/alibaba-products-scraper) | English keywords, only when the photo search fails | $0.0012 per result |
| `apify-aliexpress` (off) | [piotrv1001/aliexpress-image-search-scraper](https://apify.com/piotrv1001/aliexpress-image-search-scraper) | Photo, single pieces | $0.02 per photo |
| `apify-made-in-china` | [automation-lab/made-in-china-scraper](https://apify.com/automation-lab/made-in-china-scraper) | English keywords | $0.001 per run + $0.0009 per result |
| `apify-dhgate` (off) | [automation-lab/dhgate-product-supplier-scraper](https://apify.com/automation-lab/dhgate-product-supplier-scraper) | English keywords | $0.005 per run + $0.0002 per result |
| SHEIN product links | [topapi/shein-product-scraper](https://apify.com/topapi/shein-product-scraper) | One product by its number, only when a SHEIN link is pasted; four country shops are asked at once | $0.0026 per link |
| `apify-global-sources` (off) | [lentic_clockss/globalsources-scraper](https://apify.com/lentic_clockss/globalsources-scraper) | English keywords, with phone and email | $0.005 per run + $0.003 per result |

**AliExpress and DHgate are off by default** (since 24 Dec 2026): their shops are resellers that buy from the factories, not the source. Searches stored before that are shown without their listings.

A backup starts when the source before it fails, finds nothing or takes longer than 25 seconds. Keyword hits are kept only when their photo passes the visual check.

**Swap a source** by editing `DATA_PROVIDERS` and redeploying. For example, `apify-1688-alt,apify-1688,apify-alibaba` prefers the other 1688 tool and drops Made-in-China.

**Add a source** by writing one file in `server/providers/` that exports `name`, `marketplace`, `lang`, `ready()` and `searchByImage()` and/or `searchByKeyword()`, then listing it in `server/providers/index.js`. Any of the existing files is a template.

## Email

When a supplier publishes an email address, **Send by email** sends the message you prepared from the app. Replies go to the owner's address. The address always comes from the stored listing, and nothing is sent until you press the button. Every email is logged in Messages with its time and result: "Emailed to" means the mail server accepted it, not that the supplier has read it.

Suppliers without an address keep Copy and "Open listing to send". With the default sources that is nearly all of them; see [Known limits](#known-limits).

To check the settings, open the round account button at the top and press **Send test email to myself**.

## How listings are compared

1. The product is cut out of your photo, unless you cropped it yourself.
2. A cheap model looks at up to 150 listing photos and scores each one. The marketplaces take turns, so none is left out.
3. The closest 36 are compared one to one, together with the listing title.
4. A stronger model repeats that for the best 10 and has the last word.

The app, not the model, turns the answers into "same product", "very similar" or "less similar" (the rule is `verdict()` in `visual.js`). Colour alone does not make a product different. Scores are stored, so a listing is never checked twice for the same photo.

## Product page links

A pasted link can be a picture or a product page. From a page the app reads the photo, title, price and brand that the shop publishes for link previews, and the title tells the AI which product in the photo is meant. SHEIN links go through the source in the table above. SHEIN shows a product in one country shop and not, at that moment, in another, so the US, German, Spanish and Dutch shops are asked at once and the first answer counts (about 30 seconds; in testing this read a link that one shop had missed). It does not sign in, and it stops when SHEIN asks for a human check.

In testing, SHEIN, Amazon.com, IKEA and Shopify shops such as Soundcore worked. Etsy, Zalando, Amazon.fr and Walmart refused. The app does not work around a refusal: it asks for a screenshot or the photo's own address instead.

## Order of results

Same product first, then very similar ones. Inside each group direct manufacturers come first (a factory the marketplace inspected, then a factory account, then sellers that do not say, then traders and resellers), and within those MOQ 1, then dropshipping, MOQ 2, MOQ up to 10, MOQ not known yet, larger quantities. Inside each of those the closest matches and then the lowest prices come first. Lowest price, lowest MOQ and best match can be chosen instead.

**Strongest factory leads** lists up to three companies with evidence: their 1688 listing has the same photographs as the shop page (also when only the colour was changed), they sell the same product and have a factory account, they matched other products you searched, or they use the product's label in their own 1688 listings (for an unknown label, one extra keyword search of about $0.01). It is evidence, not proof: photographs can be copied, and many 1688 resellers also call themselves a factory. Famous brands get no leads, because sellers of their designs on these marketplaces are not their factories.

**Websites & distributors** (`server/lib/websearch.js`): the third tab searches beyond the marketplaces with OpenAI's web search: brand owners and licensees, manufacturers, authorized distributors and wholesalers on company websites, brand pages, industrial directories and supplier databases. For branded products it looks for genuine sources only. For a well-known brand a second web search runs at the same time for **branded stock wholesalers**: B2B wholesalers, stock-lot and past-season traders and dropshipping suppliers whose own page says they sell original goods of that brand to businesses (luxury brands such as Moncler and Gucci name no distributors). When the brand was typed, the results page opens on this tab; when it was only seen in the photo, the China tab opens with a note that points to it. The tab shows a checklist for buying branded stock (invoice, VAT number on VIES, bank transfer to the company, one piece first) and says on the China tab that marketplace sellers are not checked. A brand the photo does not show, such as a Moncler logo too small to read, can be typed in the optional **Brand** field on the home screen or in the photo sheet. The app never says goods are genuine: it shows what each company's page says, with the page. In the live test of 23 Dec 2026 a Moncler coat (brand typed) brought 6 such wholesalers, a Gucci track jacket 7 and an Essentials hoodie 5, with minimum orders and contacts where the page gave them. The AI may report only what a page it found says, and every company comes with that page ("Proof page"); a company whose page the search did not visit, and anything on a consumer marketplace, is dropped.

**Luxury and designer brands** (`src/shared/luxury.js`): for a brand on that list, typed or seen in the photo, the results open on the Web tab, and the marketplace listings that look like the item are hidden behind **Show look-alikes**, because these brands do not sell through 1688, Alibaba or Made-in-China. A third web search looks for the channels luxury concierge and sourcing services use: luxury B2B and dropshipping platforms that supply from European boutique and warehouse stock, and personal shoppers who buy at the brand's boutiques. The tab explains the four channels (the brand's wholesale account, stock houses, luxury B2B platforms, personal shoppers) and counts what it found for each. A search stored with an older Web tab gets a new one when the same photo is searched again; only the Web tab is renewed, so it costs no marketplace credit.

**Listed prices** (`server/lib/rank.js`): a listed price is what the seller publishes, not a quote. The results page shows the usual listed price of the same product per marketplace (the middle half of at least three sellers; 1688 sells inside China and is cheaper than Alibaba, so each is measured against itself). A listing under 40% of the middle price of at least four sellers on its marketplace is marked "Below usual price" and never counts as the lowest: such a price is often for the cheapest option or a huge quantity. The "Ask price" message quotes the listing's link and listed price and asks for a written unit price for the quantity, for every size and colour, and whether the seller makes it in its own factory.

**Delivered price** (`src/shared/landed.js`): every supplier shows an estimated price of one piece delivered to the `SHIP_TO` country: the listed price, the seller's shipping inside China when the 1688 listing gives it, air parcel shipping (the AI's estimate of the packed weight × `SHIP_RATE_USD_PER_KG`) and import VAT. Only the price and the China shipping come from the seller, so the app always calls the total an estimate.

**Factories in Europe** (`server/providers/apify-europages.js`): the results page has two tabs. *Factories in China* holds the marketplace results. *Factories in Europe* lists manufacturers from Europages, the European business directory, searched by the product's name at the same time as the marketplaces. Europages has no photo search and no prices, so a company is kept only when a product it shows, its main categories or its description name this kind of product, and parts or accessories for it do not count. These companies usually make to order: the app never says they sell the exact item.

**Factory or reseller** (`src/shared/role.js`): "Verified factory" means 1688 inspected it. "Listed as factory" means the company has a factory account, which nobody checked. "Reseller" is a trader, a shop on AliExpress or DHgate, or a 1688 seller whose photos were uploaded by another seller's account. The last two need the opened listing, which the app does for the eight strongest candidates.

## Cost per search

Average of four real searches on 20 December 2026 (41 to 75 seconds each):

| Part | Cost |
|---|---|
| Apify: marketplace photo searches, keywords and up to eight opened 1688 listings | $0.066 |
| OpenAI: reading the photo | $0.002 |
| OpenAI: visual check and English titles | $0.021 |
| **Total** | **about $0.089** |

| Searches a day | Apify a month | OpenAI a month |
|---|---|---|
| 20 | $40 | $14 |
| 50 | $99 | $35 |
| 100 | $198 | $69 |

Apify's free plan includes $5 of credit a month, or roughly 75 searches. It also runs at most five jobs at once, so searches made at the same time wait for each other. A photo searched again within 7 days costs nothing. To spend less on data, remove `apify-alibaba` ($0.02 a search). To spend less on AI, lower `MAX_STRICT_CHECKS`.

## Known limits

- **Phone and email are rare.** 1688, Alibaba and Made-in-China keep them behind their own chat, so most suppliers only have a contact link. Global Sources publishes more, but its tool took over a minute in testing, once did not finish, and allows 10 runs on Apify's free plan. That is why it is off by default.
- **The visual check can be wrong.** It compares photos and titles, not the goods. It can miss a supplier whose photo is taken from another side, and two plain products such as phone cases can look the same and still differ in material or phone model. Ask for a sample before you order.
- **A photo with one product works best.** The app finds the main product itself; use **Adjust crop** when the photo shows several.
- **Furniture, vehicles and machines.** A photo search for them mostly returns parts and the things placed on or around them, such as cushions and rugs. For these categories the app also searches by keywords, drops parts by the AI's accessory words, and keeps as "less similar" only listings whose title names the product and is not about a prop. In the live test of 23 Dec 2026 the car photo (BYD Seagull) found 20 same listings on Alibaba, the orange-juice vending machine 3 very similar machines, and the sofa only sofas of other designs. When nothing closer is found, any search shows its less similar listings at once instead of behind a button. It gives no air-parcel delivery estimate for them, because they travel as freight; ask the supplier or a forwarder for a quote. The Websites & distributors tab adds brands and dealers.
- **Data credit.** When the Apify account has used up its monthly credit, every marketplace and Europe search comes back empty. The home screen then says so before a search, the account sheet shows this month's Apify spending, and a search shows the reason instead of "not answering".
- **1688 asks foreign visitors to sign in.** In testing, all 1688 listing links opened a login or a slider puzzle, and the Google Translate version did the same. A free 1688 account gets past it. The app therefore shows photos, price steps, MOQ, supplier, location and years itself, with English titles.
- **1688 gives the MOQ only on the listing page.** The app opens up to eight of the closest listings by itself after a search; others when you open them or press **Load 1688 MOQs** ($0.002 each).
- **Some listed prices are placeholders.** A price under 5% of the typical one is marked "Check price" and never counted as the lowest.
- **AliExpress listings have no shop name** when AliExpress is switched on. Its source does not give one, so they appear as "AliExpress seller". Their price is for one piece.
- **A listed price is not a quote.** No marketplace publishes verified factory prices; the real price comes in the seller's written quote. The app shows the usual price range and marks prices far below it, but cannot confirm any price.
- **Genuine luxury has no factory price.** Luxury brands do not sell through factories or marketplaces. The Web tab shows companies that say on their own pages that they sell original goods, each with that page; the app does not check whether goods are genuine.
- **Some fields are estimates.** The match score comes from the visual check. Supplier type, dropshipping and private label are read from the listing's own words and stay empty when unclear.
- **Third-party sources can change or stop.** When a source fails, the backup for that marketplace is used, and the page names what failed. When all fail, the page shows direct search links, and the search is not counted.
- **You are responsible for following each marketplace's terms.**
- **The app cannot post on marketplaces.** It prepares and logs the message; you paste it into the listing yourself. Only email is sent from the app. Replies arrive on the marketplace or in your inbox.
- **Vercel Hobby** is for personal, non-commercial use. A commercial project needs a paid plan.

Built with Vite, three.js, GSAP and Lenis. Landing page photo credits are in `CREDITS.md`.

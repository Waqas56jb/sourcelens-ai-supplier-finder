# SourceLens

A private supplier finder for one owner. Upload a product photo, and the app identifies the product, searches wholesale marketplaces and lists the closest matches, cheapest first. You can filter them, save suppliers with notes and prepare inquiry messages in English or Chinese.

Results are the closest matches found. The app never claims to have found the original factory, and it shows "Not specified" for anything a listing does not publish.

| Path | What it is |
|---|---|
| `index.html`, `src/landing/` | Public landing page (its example suppliers are illustrative) |
| `app.html`, `src/app/` | The app |
| `api/` | Vercel functions, one file per route |
| `server/lib/` | Vision, normalising, classifying, ranking, cache, database, login |
| `server/providers/` | One file per marketplace data source |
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
- Public sign-up is on because other apps use it. That does not open SourceLens: only the user in `sourcelens_owner` whose email is `OWNER_EMAIL` gets in, and row level security gives everyone else nothing.
- Photos are opened with a ten-minute pass instead of the owner's login, so storage rules that other apps set for logged-in users cannot affect SourceLens.
- The owner's login is shared with the other apps. Changing its password changes it there too.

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
| `OWNER_EMAIL` | required | The only account that may log in |
| `OPENAI_API_KEY` | required | Reads photos and translates messages |
| `VISION_PROVIDER` | `openai` | `openai` or `gemini` |
| `VISION_MODEL` | `gpt-4.1-mini` / `gemini-3.1-flash-lite` | Any model of that provider that reads images and returns JSON |
| `GEMINI_API_KEY` | | Only with `VISION_PROVIDER=gemini` |
| `APIFY_TOKEN` | | Marketplace data. Without it, results are direct search links |
| `DATA_PROVIDERS` | `apify-1688,apify-alibaba,apify-made-in-china` | Active sources |
| `MAX_IMAGE_RESULTS` | `40` | Listings per photo search, up to 60 |
| `MAX_KEYWORD_RESULTS` | `10` | Listings per keyword search, up to 60 |
| `MAX_RUN_COST_USD` | `0.03` | Hard ceiling for one marketplace run |
| `MAX_SEARCHES_PER_DAY` | `5` | Daily search limit |
| `MAX_VISION_CALLS_PER_DAY` | `20` | Daily limit for reading photos |
| `MAX_TRANSLATIONS_PER_DAY` | `50` | Daily limit for Chinese messages |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | port `465` | Mail server for sending inquiries. Without them, email is off |
| `MAX_EMAILS_PER_DAY` | `20` | Daily email limit, test emails included |
| `FX_CNY_USD` | `0.149` | USD for 1 CNY |
| `FX_USD_EUR` | `0.934` | EUR for 1 USD |

Daily limits reset at 00:00 UTC. The exchange rates are from 18 December 2026; update them now and then.

## Data providers

1688 and Alibaba have no free public API for photo search. SourceLens uses independent tools on Apify that read public listing pages. They are not official marketplace APIs.

| Name | Source | Search | Price on Apify |
|---|---|---|---|
| `apify-1688` | [scrapewise/alibaba-1688-scraper](https://apify.com/scrapewise/alibaba-1688-scraper) | Photo and Chinese keywords | $0.004 per photo, $0.001 per keyword result |
| `apify-alibaba` | [blueskyscraper/alibaba-products-scraper](https://apify.com/blueskyscraper/alibaba-products-scraper) | English keywords | $0.0012 per result |
| `apify-made-in-china` | [automation-lab/made-in-china-scraper](https://apify.com/automation-lab/made-in-china-scraper) | English keywords | $0.001 per run + $0.0009 per result |
| `apify-1688-alt` (off) | [blueskyscraper/1688-image-search-scraper](https://apify.com/blueskyscraper/1688-image-search-scraper) | Photo | $0.0005 per result |
| `apify-global-sources` (off) | [lentic_clockss/globalsources-scraper](https://apify.com/lentic_clockss/globalsources-scraper) | English keywords, with phone and email | $0.005 per run + $0.003 per result |

**Swap a source** by editing `DATA_PROVIDERS` and redeploying. For example, `apify-1688-alt,apify-alibaba` uses the other 1688 tool and drops Made-in-China.

**Add a source** by writing one file in `server/providers/` that exports `name`, `marketplace`, `lang`, `ready()` and `searchByImage()` and/or `searchByKeyword()`, then listing it in `server/providers/index.js`. Any of the existing files is a template.

## Email

When a supplier publishes an email address, **Send by email** sends the message you prepared from the app. Replies go to the owner's address. The address always comes from the stored listing, and nothing is sent until you press the button. Every email is logged in Messages with its time and result: "Emailed to" means the mail server accepted it, not that the supplier has read it.

Suppliers without an address keep Copy and "Open listing to send". With the default sources that is nearly all of them; see [Known limits](#known-limits).

To check the settings, open the round account button at the top and press **Send test email to myself**.

## Cost per search

With the defaults, and prices checked in December 2026:

| Part | Cost |
|---|---|
| Reading the photo (OpenAI `gpt-4.1-mini`) | $0.0013 |
| 1688 photo search | $0.004 |
| Alibaba, 10 listings | $0.012 |
| Made-in-China, 10 listings | $0.010 |
| 1688 keyword search, only when the photo finds fewer than 12 relevant listings | $0.010 |
| **Total** | **about $0.027 to $0.037** |

One Chinese message costs about $0.0001. The OpenAI figures were measured on five real photos and two messages (about 2,300 to 2,600 input and 190 to 210 output tokens per photo), at $0.40 per million input tokens and $1.60 per million output tokens. OpenAI is prepaid and separate from the Apify credit.

Apify's free plan includes $5 of credit a month, or roughly 138 to 190 searches. Five a day stays within it. Vercel Hobby and Supabase Free cost nothing at this volume. A photo searched again within 7 days comes from the database at no cost.

## Known limits

- **Phone and email are rare.** 1688, Alibaba and Made-in-China keep them behind their own chat, so most suppliers only have a contact link. Global Sources publishes more, but its tool took over a minute in testing, once did not finish, and allows 10 runs on Apify's free plan. That is why it is off by default.
- **Photo search can miss.** Plain photos of one product work best. Listings whose title does not name the product are left out, and the page says how many.
- **Some listed prices are placeholders.** A price under 5% of the typical one is marked "Check price" and never counted as the lowest.
- **Some fields are estimates.** Match score is calculated by the app. Supplier type, dropshipping and private label are read from the listing's own words and stay empty when unclear.
- **Third-party sources can change or stop.** When a source fails, the others are still used. When all fail, the page shows direct search links, and the search is not counted.
- **You are responsible for following each marketplace's terms.**
- **The app cannot post on marketplaces.** It prepares and logs the message; you paste it into the listing yourself. Only email is sent from the app. Replies arrive on the marketplace or in your inbox.
- **Vercel Hobby** is for personal, non-commercial use. A commercial project needs a paid plan.

Built with Vite, three.js, GSAP and Lenis. Landing page photo credits are in `CREDITS.md`.

# SourceLens: AI supplier finder

Upload a product photo and get the closest matching factories from 1688, Alibaba, Made-in-China and Global Sources, with match score, wholesale price, MOQ, lead time and direct contact.

This repository holds the landing page and the app prototype. All factories, prices and contacts are demo data.

## Run it

```bash
npm install
npm run dev       # local development
npm run build     # production files in dist/
npm run preview   # serve the production build
```

`dist/` is a static site, so it can be hosted anywhere (Netlify, Vercel, cPanel, S3). It must be served over HTTP; opening the files directly from disk will not work.

## Structure

| Path | What it is |
|---|---|
| `index.html`, `src/landing/` | Landing page |
| `src/landing/scene.js`, `models.js` | WebGL hero: 3D products, particles and globe |
| `app.html`, `src/app/` | The app: search, results, saved, messages, history |
| `src/shared/data.js` | Demo products and factories used by both pages |
| `public/photos/` | Unsplash photos, credited in `CREDITS.md` |
| `docs/original-prototype.html` | The original single-file prototype |

## Links into the app

- `app.html?sample=mug` runs a sample search (`bag`, `headphones`, `perfume`, `lamp`, `mug`, `speaker`)
- `app.html?sample=mug&factory=hualin-mug` opens one factory

## Connecting a real backend

Image recognition and marketplace search are simulated: every uploaded photo returns the handbag results. Replace the exports in `src/shared/data.js` and the `search()` function in `src/app/app.js` with API calls.

Built with Vite, three.js, GSAP and Lenis.

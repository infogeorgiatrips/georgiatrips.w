# Georgia Trips

Tours, transfers and hotels across Georgia — Next.js 16 (App Router, Turbopack)
with Firebase (Firestore, Auth) and Cloudinary uploads. Five languages: ka, en,
ru, tr, ar (RTL).

## Development

```bash
npm install
npm run dev
```

Open http://localhost:3000. Environment variables live in `.env.local`
(not committed): Firebase, Cloudinary, Google sign-in and
analytics IDs.

## Production

```bash
npm run build
npm run start
```

Without the Vercel credentials `npm run build` stops at the first database read.
`npm run build:sample` checks the same production build with sample content; it
cannot run on Vercel.

## Where things are

- `app/[locale]/` — public pages per language
- `app/admin/` — admin panel
- `app/api/` — server routes (bookings, uploads, analytics)
- `app/components/` — shared UI; `app/styles/` — design system CSS
- `app/lib/i18n/locales/` — all UI text for the five languages
- `firestore.rules` — Firestore security rules
- `proxy.js` — rate limiting and API protection
- `scripts/` — image sizes, transfer place index and IndexNow helpers

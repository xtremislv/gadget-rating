# Gadget Rating

A shared gadget catalogue for a team. Paste a product link and the app pulls in the name, price, photos and key features. Anyone signed in can rate each gadget out of 10 on **Aesthetics, Visuals, Value for Money, TAM, Talking Points and Freshness**, see everyone else's scores, and attach a reference video.

- **Web app**: `web/` (Next.js 16)
- **Android app**: `mobile/` (Expo / React Native)
- **Backend**: `supabase/schema.sql` (Postgres + Google login + storage on Supabase)

👉 **To put it live, follow [DEPLOY.md](DEPLOY.md).**

## Features
- Google sign-in (web and Android), with an optional email/domain allowlist
- One shared catalogue; changes show up live for everyone
- Import from link: reads the product's JSON-LD / OpenGraph data, plus Amazon-specific fields, on the server
- Photos: imported from the shop page, uploaded, pasted from the clipboard, or added as image links
- Reference videos: up to 12 per gadget, each a YouTube (embedded on web) or Instagram link or an uploaded clip of up to 50 MB, with captions and a switchable player
- Ratings from 0 to 10 in half-steps on 4 criteria, plus an optional note; edit or remove your own any time
- Per-gadget table of everyone's scores and the group average; catalogue sorted by overall score or any one criterion, or filtered to "Not rated by me"
- Edit history: every add, edit and delete is recorded, with one-tap undo and restore of deleted gadgets (with their ratings)
- Crash & error reporting (Sentry) for both apps; over-the-air updates for the Android app
- Database security rules: you can only write your own ratings, only the person who added a gadget (or an admin) can delete it, and media uploads go into your own folder

## Layout
```
supabase/schema.sql          tables, security rules, storage bucket, scores view
web/src/app/                 pages: / (catalogue), /g/[id], /g/[id]/edit, /add, /login
web/src/app/api/import       link importer (used by both apps)
web/src/app/api/health       keep-alive ping for the free database
web/src/lib/scrape.ts        product-page parser (with private-address blocking)
mobile/src/app/              screens: index (catalogue), g/[id], edit
mobile/eas.json              APK (preview) and Play Store (production) build profiles
setup/keep-alive.yml         keep-alive job (move to .github/workflows/, see DEPLOY.md step 1)
```

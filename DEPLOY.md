# Deploying Gadget Rating, free

You get three things live:

| Piece | Runs on (free) | What it does |
|---|---|---|
| Database, Google login, photo/video storage | **Supabase** Free | The shared catalogue, ratings, user accounts, uploaded media |
| Website + link importer | **Vercel** Hobby *(or Netlify Free, see below)* | The web app, and the `/api/import` endpoint both apps use to read product pages |
| Android app | **Expo EAS** Free | Builds an installable `.apk` in the cloud. No Android Studio needed |

Takes about 45 minutes the first time. You need a GitHub account, a Google account, and Node.js 20+ on your PC.

---

## Which free host, and the fine print

**Supabase Free** gives a 500 MB database, 1 GB of file storage, 5 GB of bandwidth a month and 50,000 monthly users, which is far more than a team catalogue needs. The catch is that **free projects pause after 7 days with no activity**. The included GitHub Action (`.github/workflows/keep-alive.yml`) pings the site every 3 days to stop that. Max upload is 50 MB per file, so long reference videos should be YouTube links (unlisted is fine).

**Vercel Hobby** is the smoothest host for Next.js (Vercel makes Next.js). Its free plan is **for personal, non-commercial use only**.
→ If this is a personal or side project, use **Vercel** (step 4A).
→ If it's for TechWiser or any business use, use **Netlify Free**, which allows commercial use (300 credits/month, roughly 15 GB of traffic; plenty for a team tool) (step 4B).

**Expo EAS Free** gives a monthly quota of low-priority cloud builds (about 30 a month, and it resets on the 1st). You only need one build per app release, so that's plenty.

---

## 1 · Put the code on GitHub

0. Move the keep-alive job into place. Create the folders `.github\workflows` in the project root and move `setup\keep-alive.yml` into them, so it ends up at `.github\workflows\keep-alive.yml`. On Windows PowerShell, inside `gadget-rating`:
   ```powershell
   mkdir .github\workflows -Force; move setup\keep-alive.yml .github\workflows\
   ```
1. Create a new **private** repo on github.com (e.g. `gadget-rating`). Don't add a README.
2. In a terminal inside the `gadget-rating` folder:
   ```bash
   git init
   git add .
   git commit -m "Gadget Rating"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/gadget-rating.git
   git push -u origin main
   ```

## 2 · Supabase: database, storage, rules

1. Go to **supabase.com** → *New project*. Name it `gadget-rating`, set a database password (save it), and pick region **South Asia (Mumbai)**.
2. When it's ready: **SQL Editor → New query**, paste everything from `supabase/schema.sql`, and click **Run**. This creates the tables, the security rules, live updates, and the `media` storage bucket.
3. **Project Settings → API**, then copy:
   - **Project URL** → `https://xxxx.supabase.co`
   - **anon public** key (long string starting `eyJ…`)

   The anon key is *meant* to be public. The security rules in `schema.sql` decide what each signed-in person may do. **Never** use the `service_role` key anywhere in this project.

## 3 · Google sign-in

1. Open **console.cloud.google.com** → create a project (top bar → *New project* → `Gadget Rating`).
2. **APIs & Services → OAuth consent screen** (also called *Google Auth Platform*):
   - User type: **External**. App name: `Gadget Rating`, plus your support email.
   - Under **Audience**, click **Publish app** (otherwise only listed test users can sign in). Since you only ask for basic profile/email, Google doesn't need to verify the app.
3. **Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized redirect URIs**: `https://xxxx.supabase.co/auth/v1/callback` (your Supabase URL + `/auth/v1/callback`)
   - Create, then copy the **Client ID** and **Client secret**.
4. Back in Supabase: **Authentication → Sign In / Providers → Google** → enable it, paste the Client ID and secret, and save.

The Android app signs in through the same flow (a browser tab that returns to the app), so you **don't** need a separate Android OAuth client.

## 4A · Website on Vercel (personal / non-commercial)

1. **vercel.com** → sign in with GitHub → *Add New… → Project* → import `gadget-rating`.
2. **Root Directory**: click *Edit* and choose **`web`**. The framework is detected as Next.js.
3. **Environment Variables**:
   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | your Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your anon key |
4. **Deploy**. You get a URL like `https://gadget-rating-xyz.vercel.app`. Every push to `main` redeploys it automatically.

## 4B · Website on Netlify (commercial use allowed)

1. **app.netlify.com** → *Add new project → Import an existing project* → GitHub → `gadget-rating`.
2. **Base directory**: `web`. Build command `npm run build`. Netlify detects Next.js and sets up the runtime itself.
3. Add the same two environment variables as in 4A, then **Deploy**. You get `https://your-site.netlify.app`.

## 5 · Tell Supabase where users come back to

Supabase → **Authentication → URL Configuration**:
- **Site URL**: your live site, e.g. `https://gadget-rating-xyz.vercel.app`
- **Redirect URLs** (add each one):
  - `https://gadget-rating-xyz.vercel.app/**`
  - `http://localhost:3000/**` (for running it on your PC)
  - `gadgetrating://**` (the Android app)
  - `exp://**` (only needed for testing in Expo Go)

Now open your site, click **Continue with Google**, and you're in. 🎉

## 6 · Keep the free database awake

GitHub repo → **Settings → Secrets and variables → Actions → Variables tab → New repository variable**
- Name `SITE_URL`, value `https://gadget-rating-xyz.vercel.app` (no trailing slash)

Then **Actions → Keep Supabase awake → Run workflow** once to check it goes green. After that it runs by itself every 3 days.

## 7 · Build the Android app (.apk)

On your PC, in a terminal:
```bash
cd gadget-rating/mobile
npm install
copy .env.example .env        # macOS/Linux: cp .env.example .env
```
Edit `mobile/.env`:
```
EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJ...
EXPO_PUBLIC_API_URL=https://gadget-rating-xyz.vercel.app
```
Then:
```bash
npx eas-cli@latest login            # free account at expo.dev
npx eas-cli@latest init             # links this folder to an EAS project (say yes)
npx eas-cli@latest build -p android --profile preview
```
- On the first build it offers to **generate an Android keystore**. Say **yes**, and EAS stores it safely for you.
- The build waits in the free queue and then runs, usually 10–30 minutes in total. When it finishes you get a **link and QR code to the `.apk`**.
- Open the link on an Android phone → download → install. If asked, allow *Install unknown apps* for your browser. Share the same link with your team.

**App name / package id**: these are set in `mobile/app.json` (`"name"`, `"android.package": "com.techwiser.gadgetrating"`). Change them **before** the first build if you want. The package id can't change later without reinstalling.

**Download button on the website**: copy the APK link EAS gives you, add it as `NEXT_PUBLIC_APK_URL` in Vercel/Netlify environment variables, and redeploy. An *Android app* button then appears in the site's top bar.

**Updating the app**: change code → run the same `build` command again → share the new link. Installing over the old version keeps people signed in.

### Optional: publish on Google Play
Google Play needs a one-time developer account fee. Build an App Bundle with `npx eas-cli@latest build -p android --profile production`, then upload it in Play Console, or run `npx eas-cli@latest submit -p android`.

## 8 · You're the admin; optionally lock it down

After you've signed in once, in Supabase **SQL Editor**:
```sql
update public.profiles set is_admin = true
where id = (select id from auth.users where email = 'you@gmail.com');
```
Admins can delete any gadget. Everyone else can delete only gadgets they added, and only their own ratings.

**Who can join**: by default anyone with a Google account can sign in and use the catalogue. To restrict it:
```sql
insert into public.allowed_emails(pattern) values ('@techwiser.com');   -- whole domain
insert into public.allowed_emails(pattern) values ('friend@gmail.com'); -- one person
```
Once that table has any rows, only matching accounts can see or add anything. Delete all rows to open it up again.

---

## Upgrading an existing setup

**v3 — Talking Points criterion.** If your Supabase project was set up before Talking Points existed, run `supabase/migration-002-talking-points.sql` once (SQL Editor → New query → paste → Run). It's safe to run twice. Existing ratings keep working: their Talking Points shows "–" until that person adds it, and their average uses the criteria they did score. Then push the code (Netlify redeploys the site) and build a new APK (Step 7).

**v4 — Edit history, crash reporting, over-the-air updates.**

1. **Edit history:** run `supabase/migration-003-edit-history.sql` once in the SQL Editor. From then on every add, edit and delete is recorded automatically. You'll find it under *Edit history* at the bottom of each gadget page (with *Undo this edit*), plus *Recently deleted* at the bottom of the home page for admins and for whoever added the gadget.
2. **Crash & error reporting (Sentry, free plan):**
   - Sign up at sentry.io and create **two projects**: one **Next.js** (website) and one **React Native** (app). Each one shows a **DSN**, a link starting `https://…@…ingest.sentry.io/…`. DSNs are public by design.
   - Website: in Netlify → Site configuration → Environment variables, add `NEXT_PUBLIC_SENTRY_DSN` = the Next.js DSN, then redeploy.
   - App: in `mobile/.env`, add `EXPO_PUBLIC_SENTRY_DSN=` followed by the React Native DSN.
   - Until a DSN is set, reporting stays off and nothing is sent.
   - Optional, for readable stack traces: create a Sentry auth token. Add `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` in Netlify (never in a file). For the app, add the token as an EAS secret and remove `SENTRY_DISABLE_AUTO_UPLOAD` from `mobile/eas.json`.
   - What you'll see: crashes and errors from both apps, a report each time the app has to sign someone out (with the reason), and which shops' links fail to import.
3. **Over-the-air updates:** build one new APK (Step 7) and install it over the old one. After that, most changes reach phones without a new APK:
   ```powershell
   cd mobile
   npm run update -- --message "What changed"
   ```
   Phones download the update in the background and show *"A new version of the app is ready" → Restart*.
   **Still needs a new APK:** adding a package with native code, changing `app.json` (icon, permissions, plugins), or a new Expo version. When you do that, bump `"version"` in `mobile/app.json` (e.g. 1.0.0 → 1.1.0) **before** building. Updates only go to APKs with the same version, so an old APK never receives code it can't run.

**v5 — Several reference videos per gadget.**

1. Run `supabase/migration-004-multiple-videos.sql` once in a new SQL Editor tab. Existing videos move into the new list automatically.
2. Push the code. Netlify redeploys the website.
3. App:
   - If your phones already have the APK with over-the-air updates (v4), run `cd mobile` then `npm run update -- --message "Multiple reference videos"`. No new APK is needed.
   - Otherwise, build and install a new APK (Step 7).
   - Phones still on an older version keep working. They see and edit the first video only, and the database keeps the full list in step.

**v6 — Freshness criterion (6 in total); "Price" renamed to "Value for Money".**

1. Run `supabase/migration-005-freshness.sql` once in a new SQL Editor tab. Existing ratings keep working: Freshness shows "–" until that person adds it, and averages use the criteria each person scored. The rename is only a label, so no data changes.
2. Push the code. Netlify redeploys the website.
3. App: `cd mobile`, then `npm run update -- --message "Freshness + Value for Money"`.

All migrations now refresh Supabase's column list automatically, so the "Could not find the … column in the schema cache" error shouldn't come back.

---

## Running it on your PC (optional)

**Website**
```bash
cd web
npm install
copy .env.example .env.local    # then fill in the two values
npm run dev                     # http://localhost:3000
```

**Android app, quick preview** (Expo Go app on your phone, same Wi-Fi):
```bash
cd mobile
npx expo start                  # scan the QR code with Expo Go
```
Sign-in works in Expo Go because you added `exp://**` in step 5. For the real app, use the APK from step 7.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "redirect_uri_mismatch" from Google | The redirect URI in Google Cloud must be exactly `https://xxxx.supabase.co/auth/v1/callback`. |
| After Google login, you land on the login page again | Add your site URL with `/**` under Supabase *Redirect URLs* (step 5). |
| Android: login opens the browser but never returns | Add `gadgetrating://**` to Supabase Redirect URLs. |
| "Import from link" fills only part of the form | Some shops (often Amazon) block automated readers or hide details. The form opens with whatever it got, so fill in the rest by hand. |
| Android import says it's off | `EXPO_PUBLIC_API_URL` was missing from `mobile/.env` when you built. Add it and rebuild. |
| Site shows "permission denied" / empty catalogue | `schema.sql` didn't run completely. Run it again; it's safe to re-run. If `allowed_emails` has rows, make sure your email matches. |
| Database paused | Supabase dashboard → *Restore project*. Then check the keep-alive Action is set up (step 6). |
| Upload fails | Files must be under 50 MB. Use a YouTube link for longer videos. |

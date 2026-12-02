# Aku Boleh Umrah

Landing page + member area (eBook reader, audio player, video playlist, profile).
Plain HTML/CSS/JS (no build step) plus two Vercel serverless functions for payment.

```
index.html        Homepage: Hero · What's Inside · Pricing+Buy · Testimonials · FAQ
login.html        Log masuk / Daftar
app.html          Member area (hash router): Dashboard · eBook · Audio · Video · Profile
js/config.js      ✏️  Price, perks, testimonials, FAQ, Supabase keys
js/content.js     ✏️  Chapters, audio tracks, videos
api/checkout.js   Creates Stripe Checkout session (MYR)
api/webhook.js    Stripe → marks purchase in Supabase
supabase/schema.sql
```

## 1. Try it now (Demo mode, no accounts needed)

```bash
python3 -m http.server 3000     # or: npx vercel dev
# open http://localhost:3000
```

With `supabaseUrl` blank, sign-up/login and the "purchase" are simulated in your browser
(localStorage) so you can click through the whole flow. **Demo mode is not secure; do not launch with it.**

## 2. Push to GitHub

```bash
cd aku-boleh-umrah
git init -b main && git add . && git commit -m "Initial site"
gh repo create aku-boleh-umrah --private --source=. --push
# or create the repo on github.com and:
# git remote add origin https://github.com/<you>/aku-boleh-umrah.git && git push -u origin main
```

## 3. Deploy on Vercel

1. vercel.com → **Add New → Project → Import** the GitHub repo.
2. Framework preset: **Other**. No build command, output directory blank. Deploy.
3. Every `git push` to `main` now redeploys automatically.

## 4. Go live (real accounts + payments)

1. **Supabase**: create a project → SQL Editor → run `supabase/schema.sql`.
   Authentication → URL Configuration: set Site URL to your Vercel URL.
   Storage → bucket `content`: upload files at the paths in `js/content.js`
   (`ebook/aku-boleh-umrah.pdf`, `audio/01-talbiah.mp3`, `video/01-intro.mp4` …).
2. Put `supabaseUrl` and `supabaseAnonKey` (public, safe in the browser) in `js/config.js`.
3. **Stripe**: get API keys; add a webhook endpoint
   `https://<your-domain>/api/webhook` for event `checkout.session.completed`.
4. **Vercel → Settings → Environment Variables**: add everything in `.env.example`, then redeploy.
5. Test with Stripe test keys and card `4242 4242 4242 4242` before switching to live keys.

### Notes
- Prices: the amount shown comes from `js/config.js`; the amount charged comes from `PRICE_SEN`. Keep them in sync.
- Files are served through short-lived signed URLs and only to users with a paid purchase (storage policy in `schema.sql`).
- Testimonials in `config.js` are placeholders. Replace them with real, consented ones before launch.
- Prefer a local Malaysian gateway (ToyyibPay, Billplz, SenangPay)? Replace `api/checkout.js` and `api/webhook.js`; the rest is unchanged.
- Progress (chapters/audio/video completed) is stored per device. Add a table if you want cross-device sync.

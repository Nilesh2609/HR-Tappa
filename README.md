# HR-Tappa

Workers tap their phone on an NFC sticker at the entrance to clock in and out; managers review, fix and export the hours.

## Local setup

You need Node.js 20.9+ and a free [Convex](https://convex.dev) account.

1. `npm install`
2. `npx convex dev`
   - The first run opens your browser to log in and creates your dev deployment.
   - It writes `.env.local` (git-ignored, never commit it) and generates `convex/_generated/`.
   - Leave it running: it pushes changes in `convex/` on every save.
3. In a second terminal: `npm run dev`, then open http://localhost:3000. It should show **Convex: ok**.

## Sign-in (Clerk)

1. At [dashboard.clerk.com](https://dashboard.clerk.com) create a **Consumer** application. Under **User & authentication**: email with verification code **on**; password, phone and social sign-in **off**.
2. Activate Clerk's **Convex integration** and copy the **Frontend API URL** it shows. Check that **Configure → JWT templates** now lists one named `convex`; the app needs it.
3. In the Convex dashboard (dev deployment) → **Settings → Environment Variables**, set `CLERK_JWT_ISSUER_DOMAIN` to that URL.
4. Add the Clerk API keys to `.env.local` (never commit them):
   ```
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
   CLERK_SECRET_KEY=sk_test_...
   ```

Signing in matches your Clerk email to the `employees` table: managers go to `/admin`, workers to `/me`, unknown emails to `/not-registered`.

## Test data

Load fake employees, a location and two weeks of shifts into your **dev** deployment (it refuses to run if employees already exist):

```bash
npx convex run seed:run '{"managerEmail":"you@example.com","managerName":"Your Name"}'
```

Use the email you'll sign in with, so your account becomes the manager. No terminal? In the [Convex dashboard](https://dashboard.convex.dev) open your dev deployment → **Functions** → `seed:run` → **Run function**, and paste the same JSON as arguments.

The output includes `tapPath`, the link that goes on the NFC sticker (`https://<domain>/tap?t=…`). Never run the seed against production.

## Deploy on Vercel

Live at **https://hr-tappa.vercel.app** (Vercel project `hr-tappa`). Every push to the GitHub default branch deploys automatically.

### How builds work (`vercel.json`)

- **Production** (the live site): `npx convex deploy --cmd 'npm run build'` pushes `convex/` to the **production** Convex database, then builds the app pointing at it.
- **Previews** (other branches): plain `npm run build` against the **development** Convex database, so test data never touches real data.

### Environment variables

| Where | Name | Value | Scope |
|---|---|---|---|
| Vercel | `CONVEX_DEPLOY_KEY` | Convex **production** deploy key | Production only, Sensitive |
| Vercel | `NEXT_PUBLIC_CONVEX_URL` | dev deployment URL (`https://<name>.convex.cloud`) | Preview + Development only |
| Vercel | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key | All |
| Vercel | `CLERK_SECRET_KEY` | Clerk secret key | All, Sensitive |
| Convex (each deployment) | `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL, e.g. `https://xxx.clerk.accounts.dev` | Dev and Production |

### First-time setup of a new production database

The production database starts empty, so nobody can sign in as a manager yet.

1. Convex dashboard → **Production** deployment → **Functions** → `setup:firstManager` → **Run** with `{"name": "Your Name", "email": "you@example.com"}`. It refuses once a manager exists.
2. Sign in on the live site with that email → **Dashboard → Sticker link** → create the sticker link.
3. **Employees** → add everyone else.

Never run `seed:run` on production (it's test data).

### Sign-in: Clerk development mode (free) for the pilot

Clerk's development instance works on `hr-tappa.vercel.app`, allows up to 100 users and shows a "Development mode" label. Clerk **production** needs a domain you own. When funded: buy a domain, create the Clerk production instance, put its keys (`pk_live_…`, `sk_live_…`) in Vercel and its Frontend API URL in `CLERK_JWT_ISSUER_DOMAIN` on the Convex production deployment. Workers sign in once more; `linkMe` re-links them by email.

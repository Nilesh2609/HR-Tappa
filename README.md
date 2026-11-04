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

### Now: testing setup (Convex dev + Clerk dev)

Live at **https://hr-tappa.vercel.app** (Vercel project `hr-tappa`). Every push to the GitHub default branch deploys automatically.

Until the real pilot starts, the online app uses the **development** Convex database (with the test data) and the Clerk development app.

- **Build command:** Vercel's default (`npm run build`). Convex functions are pushed separately with `npx convex dev --once`.
- **Environment variables** (Vercel → Project → Settings → Environment Variables, all environments):
  - `NEXT_PUBLIC_CONVEX_URL` = the dev deployment URL (`https://<name>.convex.cloud`)
  - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = Clerk publishable key (`pk_test_…`)
  - `CLERK_SECRET_KEY` = Clerk secret key (`sk_test_…`), marked **Sensitive**

### Later: pilot launch (Convex prod + Clerk prod)

1. In the Convex dashboard, open your project's **Settings** page, click **Generate Production Deploy Key** and copy the key.
2. In Vercel set:
   - **Build Command** (Build and Output Settings → Override):
     ```
     npx convex deploy --cmd 'npm run build'
     ```
   - **Environment variable** `CONVEX_DEPLOY_KEY` = the key from step 1 (Production), and remove `NEXT_PUBLIC_CONVEX_URL`.
   - Clerk **production** keys (`pk_live_…`, `sk_live_…`), and `CLERK_JWT_ISSUER_DOMAIN` for the Clerk production app in the Convex **production** deployment.

`npx convex deploy` pushes the functions in `convex/` to your production Convex deployment, then runs `npm run build` with `NEXT_PUBLIC_CONVEX_URL` pointing at it.

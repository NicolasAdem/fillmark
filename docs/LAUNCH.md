# Launch checklist

Everything technical is done: the database is set up and tested, sign-in and emails work
through Resend, reminders run every morning, and the code on `main` is ready. What's left
needs your accounts and takes about **30 minutes**. Do it in order. If a button has a
slightly different name, pick the one that means the same thing.

Keep a password manager open: you'll copy a few values into it.

## A. Things only you can do (once)

### 1. Put the app on fillmark.ai (Hostinger, ~10 min)

Right now fillmark.ai shows Hostinger's "Coming soon" page. Replace it with the app:

1. Go to **hpanel.hostinger.com** → **Websites** → **Add website** → **Node.js Apps**
   (it may say "Web app").
2. Choose **Import from GitHub** → connect GitHub → pick **nicolasadem/fillmark**, branch
   **main**.
3. Build settings (usually filled in for you): Node.js **22**, package manager **pnpm**,
   build command `pnpm build`, start command `pnpm start`.
4. **Environment variables.** Add each of these _before_ pressing Deploy:

   | Name                            | Where to find the value                                                                       |
   | ------------------------------- | --------------------------------------------------------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`      | supabase.com → your project → **Project Settings → Data API** → Project URL                   |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | supabase.com → **Project Settings → API Keys** → the **Publishable** key (`sb_publishable_…`) |
   | `SUPABASE_SERVICE_ROLE_KEY`     | same page → **Secret keys** → reveal and copy (`sb_secret_…`). Never share it.                |
   | `RESEND_API_KEY`                | resend.com → **API Keys** (the one you already use)                                           |
   | `EMAIL_FROM`                    | type `Fillmark <hello@fillmark.ai>`                                                           |
   | `APP_URL`                       | type `https://fillmark.ai`                                                                    |
   | `CRON_SECRET`                   | the same value you gave Claude. Lost it? See "The morning emails stopped" below.              |

5. Press **Deploy**. Wait for the build to finish (3–5 minutes).
6. **Domains**: point **fillmark.ai** at this new app (hPanel asks you to switch it from the
   old "Coming soon" site), and switch **SSL** on.
7. Check: open **https://fillmark.ai/api/health**. You should see `"ok":true` and
   `"db":"ok"`. If you see `"mode":"maintenance"`, a Supabase variable is missing (step 4).

### 2. Nightly backups (GitHub, ~5 min)

1. supabase.com → your project → **Connect** (top of the page) → **Session pooler** → copy the
   URI. Replace `[YOUR-PASSWORD]` with your database password (forgot it? **Project
   Settings → Database → Reset database password**).
2. Make up a long backup passphrase (your password manager can generate one) and **save it
   in the password manager**. Without it a backup can't be opened.
3. github.com/nicolasadem/fillmark → **Settings** → **Secrets and variables** → **Actions**
   → **New repository secret**, twice:
   - Name `SUPABASE_DB_URL`, value: the URI from step 1.
   - Name `BACKUP_PASSPHRASE`, value: the passphrase from step 2.
4. **Actions** tab → **Nightly backup** → **Run workflow** → **Run workflow**. After about a
   minute it turns green and has an artifact called `fillmark-backup-…`. From now on it runs
   every night and keeps 30 days.

### 3. Get an email if the site goes down (UptimeRobot, ~3 min)

1. Sign up free at **uptimerobot.com**.
2. **New monitor** → type **HTTP(s)** → friendly name `Fillmark` → URL
   `https://fillmark.ai/api/health` → interval **5 minutes**.
3. Under **Alert contacts**, tick your email → **Create monitor**.

### 4. Tidy up access (~2 min)

- supabase.com → your avatar → **Account preferences → Access Tokens**: delete the token you
  made for Claude. (Make a new one if you ever ask Claude to work on the database again.)

### 5. Optional

- **Error emails (Sentry, free):** sentry.io → create a **Next.js** project → copy the
  **DSN** → Hostinger → your app → **Environment variables** → add `SENTRY_DSN` → redeploy.
  In Sentry → **Settings → Security & Privacy**, turn on **Prevent storing of IP
  addresses**. Sentry then emails you whenever a new kind of error happens.
- **Visitor counts (Plausible):** add `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` = `fillmark.ai` in
  Hostinger and redeploy. It's cookie-free, so no cookie banner, and the privacy page lists
  it automatically.

## B. 10-minute test (after A1, and after any big change)

Use your phone for one person and your computer for the other. Any two email addresses you
can read will do.

1. **https://fillmark.ai** loads; the theme button switches light/dark.
2. **Create your team** → name "Test", your name, your email → Next → Next → add a second
   address of yours → **Create team & send invites**. A code arrives within a minute → type
   it → you're on the team page.
3. On the phone, open the **invite email** → **Continue as …** → type the code from the new
   email → you land on the calendar. Tap a few days, press **Homework done**.
4. On the computer: **Paint my year** → mark two days → **Homework done** → back to Home →
   **Generate schedule**. The schedule appears within a few seconds.
5. Both people: **Review** → **Approve**. Confetti. An "approved" email arrives.
6. **Schedule → Export → Download Excel** opens in Excel/Numbers.
7. Home shows **Plan 2028** (or the next year) → press it → the new year opens and the phone
   gets an invite.
8. **Team settings** (gear icon) → **Delete team** → type the name → the "is deleted" page
   appears and both of you get an email → press **Undo** → it's back.
9. **Your teams** (grid icon, top right) → **Download my data** saves a file.
10. Clean up: delete the test teams (Team settings → Delete team). They disappear for good
    after 7 days.

If any step fails, see below.

## C. What to do if…

**The site is down** (UptimeRobot emailed you, or fillmark.ai doesn't load)

1. Open **https://fillmark.ai/api/health**.
   - Doesn't load at all → hPanel → your app → **Deployments/Logs**. Press **Redeploy**. If
     the last build failed after a code change, redeploy the previous one.
   - Shows `"db"` with an error → see "Database paused" below.
   - Shows `"mode":"maintenance"` → a Supabase variable is missing in Hostinger (A1 step 4):
     add it, then **Redeploy**.
2. Still down? Hostinger's status page and live chat (hPanel → Help) are quick.

**Emails aren't arriving**

1. Ask the person to check spam and search for "Fillmark". Codes last 15 minutes; only the
   newest works.
2. resend.com → **Emails**: find the address. "Delivered" = it's in their mailbox
   (spam/quarantine; hospital filters can hold mail for a while). "Bounced" = typo in
   the address: remove and re-add them in Team settings.
3. resend.com → **Usage**: the free plan sends 100 emails a day. If you hit it, upgrade
   (about $20/month) and they flow again.
4. resend.com → **Domains**: fillmark.ai must say **Verified**.

**The database is paused** (health shows a database error; Supabase emailed you)

- supabase.com → your project → **Restore project** / **Resume**. Takes a couple of
  minutes, nothing is lost. The 5-minute health check normally keeps it awake; if it keeps
  happening, check UptimeRobot is still running, or move to Supabase Pro.

**The morning reminder emails stopped**

- supabase.com → **Integrations → Cron** → `fillmark-daily` → recent runs should succeed.
- If you changed `CRON_SECRET` in Hostinger, put the same value in Supabase: **SQL Editor**
  → run `select vault.update_secret((select id from vault.secrets where name = 'fillmark_cron_secret'), 'NEW-SECRET');`
  (replace NEW-SECRET with the new value).

**Someone asks you to delete their data**

- Usually they can do it themselves: **Your teams → Delete my account** (removes them from
  every team) or **Team settings → Delete team**. Reply with that, kindly.
- If they can't sign in any more: supabase.com → **Authentication → Users** → search their
  email → **Delete user**. Then **Table Editor → members** → filter `email` = their address
  → delete those rows. Reply within 30 days and tell them backups expire within 30 days.

**Spam or abuse** (lots of strange teams)

- Hostinger → your app → Environment variables → add `SIGNUPS_PAUSED` = `true` → redeploy.
  New teams pause with a polite message; existing teams keep working. Remove it to reopen.

**You need to restore a backup**

- Follow [`docs/RESTORE.md`](RESTORE.md) step by step (or ask a developer to: it takes about
  15 minutes).

**Dependabot pull requests appear** (every Monday)

- They update libraries. If the checks are green, press **Merge**; Hostinger redeploys.
  If one is red, leave it and ask a developer.

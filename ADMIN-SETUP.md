# Setting up your dashboard

Your dashboard lives at **dylanalcoy.com/admin/**. It lets you:

- **Gallery:** upload photos (or link videos) with a title and description, reorder them, hide them, or delete them.
- **Projects:** create a tracking code for each job and update its progress steps. Clients see their progress in the Client Portal.
- **Clients:** keep names, emails, phones and private notes.

Everything is stored in **Supabase**, a free online database. You only do this setup once (about 10 minutes).

---

## 1. Create a free Supabase project

1. Go to **supabase.com** and click **Start your project**. Signing in with GitHub is easiest.
2. Click **New project**.
   - **Name:** `dylanalcoy-site` (anything is fine)
   - **Database password:** click *Generate a password* and save it in your password manager. You won't need it day to day.
   - **Region:** *West EU (London)*
   - Plan: **Free**
3. Click **Create new project** and wait a minute or two while it sets up.

## 2. Create the database tables

1. In the left menu, open **SQL Editor**, then click **New query**.
2. Open [`supabase/setup.sql`](supabase/setup.sql) from this repo, copy **all** of it, and paste it in.
3. Find the line marked `>>> CHANGE ME <<<` near the top and replace `you@example.com` with the email you'll log in with. Keep the quote marks.
4. Click **Run**. You should see "Success. No rows returned".

This also copies your current gallery and the Jane / Village Barbers project (code `JANE01`) into the database, so nothing is lost.

## 3. Create your login

1. Left menu: **Authentication > Users**, then **Add user > Create new user**.
2. Use the **same email** as in step 2, choose a password, and tick **Auto Confirm User**.
3. Go to **Authentication > Sign In / Providers** (sometimes called *Settings*) and turn **off** "Allow new users to sign up". Only you need an account.
4. Go to **Authentication > URL Configuration**:
   - **Site URL:** `https://dylanalcoy.com`
   - Under **Redirect URLs**, add `https://dylanalcoy.com/admin/` (so "Forgot password?" emails work).

## 4. Connect the website

1. Left menu: **Project Settings > API Keys** (and **Data API** for the URL).
2. Copy two things:
   - **Project URL**, which looks like `https://abcdefghijklm.supabase.co`
   - **Publishable key** (starts with `sb_publishable_`). If you only see the older keys, use the one labelled **anon public**. **Never** use the *secret* or *service_role* key.
3. Either send both to Claude in your project thread, or paste them into [`site-config.js`](site-config.js) yourself (open it on GitHub, click the pencil icon, fill in the two empty `''` values, and commit).

Both of these are meant to be public. The security rules from step 2 decide what visitors can see, and only you can change anything.

## 5. Log in

Open **https://dylanalcoy.com/admin/** and log in with the email and password from step 3. Bookmark it!

The old public `tracking.json` has been removed: client progress now lives only in the database.

---

## Using the dashboard

**Add photos fast:** on the Gallery tab, drag several photos onto the dashed box (or click it to pick them). Each goes to the top of the gallery, named after its file. Click **Edit** on any of them to change the title or add a description.

**Add one photo with details:** click **+ Add photo or video**, choose the photo, write a title and description, and click **Add to gallery**.

**Videos:** big video files are too large for the free plan, so keep uploading them to archive.org or S3 as you do now. In the dashboard choose **Video**, paste the `.mp4` link, and add a cover image.

**Order:** use the ↑ ↓ arrows. The first 6 show on the homepage before "View More".

**Hide without deleting:** Edit, untick **Show on the website**.

**New client job:**
1. **Clients** tab: **+ New client**.
2. Click **+ Project** next to them. A tracking code is made for you, and **Use standard steps** fills in a typical shoot timeline. Change anything you like.
3. On the **Projects** tab, **Copy client link** gives you a link that opens their progress straight away. Send it to them.
4. As the job moves along, click **✓ Next step**. It marks the current step done (with today's date) and moves on to the next one. To add a gallery or video link to a step, use **Edit**.

**Payments:** in a project's **Edit**, paste a Stripe payment link (Stripe > Payment links > New, copy the `buy.stripe.com/…` link), the amount and the button text. The client sees a **Pay** button in their portal. Tick **Paid** once the money arrives and it changes to "Paid, thank you". The Projects tab shows **Unpaid** or **Paid** on each job.

**Delivering photos:** in a project's **Edit**, under **Delivery gallery**, click **+ Add photos**, wait for them to upload, then **Save changes**. They appear at the bottom of the client's portal, where they can open, swipe through and download each one. For full-size originals, paste a WeTransfer, Google Drive or Dropbox link into **"Download all" link**. Anyone with the project's code can see its photos, so treat codes like a password.

Photos are automatically resized to 2560px on the longest side before uploading, so the site stays fast and you stay well inside the free storage.

## Good to know

- **Free plan limits:** 1 GB of photo storage (roughly 1,500+ resized photos) and 500 MB of database. You're nowhere near either.
- **Pausing:** Supabase pauses free projects that get no activity for a week. Normal visits to your site count as activity. If it ever does pause, log in to supabase.com and click **Restore project**. Until then the homepage falls back to its built-in list of photos.
- **iPhone photos:** if a photo won't upload, it's probably HEIC. Export it as JPEG first (or set your iPhone camera to *Most Compatible*).
- **Forgot your password?** Type your email on the login page and click **Forgot password?**.

## Updates

- **Update 2 (portal shows client names):** paste [`supabase/update-2-portal-client-name.sql`](supabase/update-2-portal-client-name.sql) into the SQL Editor and click **Run**. New setups already include it.
- **Update 3 (Enquiries tab, for the ascotvisuals website chat):** paste [`supabase/update-3-chat-leads.sql`](supabase/update-3-chat-leads.sql) into the SQL Editor and click **Run**. Chat enquiries then appear in the **Enquiries** tab. The rest of the chat setup is in `CHAT-SETUP.md` in the aap repo.
- **Update 4 (every website chat, not just enquiries):** paste [`supabase/update-4-chat-conversations.sql`](supabase/update-4-chat-conversations.sql) into the SQL Editor and click **Run**. Conversations then appear under **All chats** on the Enquiries tab.
- **Update 5 (payment links, delivery galleries, and portfolio contact-form enquiries):** paste [`supabase/update-5-portal-payments-enquiries.sql`](supabase/update-5-portal-payments-enquiries.sql) into the SQL Editor and click **Run** (run update 3 first if you haven't). Projects then get **Payment** and **Delivery gallery** sections, and messages from the dylanalcoy.com contact form show on the **Enquiries** tab, tagged by site.
- **Update 6 (automatic emails):** see **Automatic emails** below.

---

## Automatic emails

The **Automations** tab in the dashboard runs three things by itself every morning at about 7am. Each one has its own on/off switch, and they all start off.

- **Unpaid invoice reminders.** When a project has a payment link and isn't ticked **Paid**, the client gets their link again 3, 7 and 14 days after you added it. Changing the link starts the count again.
- **Review requests.** A few days after a project is finished (every step done) and paid, the client gets your Google review link, once. Paste the link in the Automations tab once your Google Business Profile is live. Nothing is sent until you do.
- **Weather and airspace alerts (to you).** 48 hours before a shoot, you get the wind, gusts and chance of rain for that postcode, plus the coordinates and links for your airspace check. Fill in **Shoot date** and **Postcode or place** on the project.

Each project also has an **Automatic emails to this client** tick box, if you ever want to leave a client out.

### Email sending (Resend), shared

The enquiry replies use this too, so you only do it once.

1. Go to **resend.com** and sign up (the free plan is plenty: 100 emails a day, 3,000 a month).
2. **Domains > Add domain**, type `dylanalcoy.com`, and pick **Ireland (eu-west-1)**.
3. Resend shows 3 or 4 DNS records. Add each one where you manage `dylanalcoy.com` (the same place as the GitHub Pages records). Then click **Verify DNS records**. It can take a few minutes to an hour.
4. **API Keys > Create API key**, name it `supabase`, permission **Sending access**, and copy the key (it starts with `re_`). You'll only see it once.

### Setup (about 10 minutes)

1. **Run the SQL.** Supabase > **SQL Editor > New query**, paste all of [`supabase/update-6-automations.sql`](supabase/update-6-automations.sql), click **Run**. You should see a row with `schedule` = 1. If it fails on `pg_cron` or `pg_net` instead, open **Database > Extensions**, search for `pg_cron` and switch it on, do the same for `pg_net`, then run the file again.
2. **Add the two secrets.** Supabase > **Edge Functions > Secrets > Add new secret**:
   - `RESEND_API_KEY` = the `re_…` key from Resend
   - `EMAIL_FROM` = `Dylan Alcoy <hello@dylanalcoy.com>` (any address at your verified domain)
   Skip any that already exist from the enquiry replies setup.
3. **Deploy the function.** **Edge Functions > Deploy a new function > Via Editor**. Name it exactly `admin-automations`. Delete the sample code, paste all of [`supabase/functions/admin-automations/index.ts`](supabase/functions/admin-automations/index.ts), click **Deploy**.
4. **Turn off Verify JWT.** Open the function's **Details** (or settings), switch off **Verify JWT** (it may be called **Enforce JWT verification**), and save. ⚠️ Every time you redeploy from the editor it switches back on, so check this after each redeploy. (The function checks who is calling by itself.)
5. **Test it.** Open the dashboard's **Automations** tab and click **Send me a test email**. Then click **Preview** to see what would go out today, without sending anything.
6. **Switch on** the ones you want.

### Good to know

- Clients' replies to reminders and review requests go to the **Send alerts to** address in the Automations tab.
- Nothing is ever sent twice: the **Sent** list shows every email, and anyone who couldn't be emailed (for example a client with no email address).
- When you first run the SQL, unpaid projects start their 3/7/14-day count from that day, so no client gets a "final reminder" straight away. Review requests are never sent for projects finished more than 60 days ago.
- Weather comes from Open-Meteo and postcodes from postcodes.io. Both are free and need no account. There's no free airspace API, so the airspace check stays a one-tap manual step from the alert email.

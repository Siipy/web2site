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
- **Update 7 (AI reply drafts with quotes):** see the next section.

## AI reply drafts

When an enquiry arrives (website chat or contact form), the AI writes a reply for you using your **private price list**, including a quote when the job is clear enough. You'll find it in the enquiry on the **Enquiries** tab: read it, change anything, and tap **Send**. Nothing goes to a client without you pressing Send, apart from an optional short holding email ("thanks, I'll be in touch") that goes out straight away. You can turn that off.

Your prices live only in the database, behind your login. They are never shown on either website.

### Set it up (about 15 minutes, once)

**1. Database.** Supabase > **SQL Editor** > **New query**. Paste all of [`supabase/update-7-ai-replies.sql`](supabase/update-7-ai-replies.sql) and click **Run**. You should see "Success. No rows returned".

**2. The reply function.**
1. Supabase > **Edge Functions** > **Deploy a new function** > **Via Editor**.
2. Name it `enquiry-reply` (exactly that).
3. Delete the sample code, paste all of [`supabase/functions/enquiry-reply/index.ts`](supabase/functions/enquiry-reply/index.ts) and click **Deploy function**.
4. Open the function's **Details** (or **Settings**), turn **off** "Verify JWT", and **Save**.

Every time you redeploy from the editor, "Verify JWT" turns itself back on. Turn it off again after each redeploy, or new enquiries won't get drafts.

The OpenAI key you added for the website chat is shared, so drafts work from here. Steps 3 and 4 are only for sending emails.

**3. Email sending (Resend), shared.** This also powers the automatic reminder emails, so you only do it once.
1. Go to **resend.com** and sign up (free: 100 emails a day, 3,000 a month).
2. **Domains** > **Add domain**. Type `dylanalcoy.com`, choose region **Ireland (eu-west-1)** and click **Add**.
3. Resend shows a few DNS records (an MX and TXT on `send`, and a TXT on `resend._domainkey`). Add each one at the company you bought the domain from, on its DNS page, exactly as shown. These don't affect your existing email or website.
4. Back in Resend, click **Verify DNS records**. It can take a few minutes, occasionally a few hours.
5. **API Keys** > **Create API key**. Name it `supabase`, permission **Sending access**, click **Add**, and copy the key (starts with `re_`).

**4. Give Supabase the email details.** Supabase > **Edge Functions** > **Secrets**, add two secrets:
- `RESEND_API_KEY`: the key from step 3.
- `EMAIL_FROM`: `Dylan Alcoy <hello@dylanalcoy.com>` (any address at the domain you verified; it doesn't need a real mailbox).

Clients who reply reach **dylan@alcoy.co.uk**. You can change that under **Prices & auto-replies** > "Replies go to".

**5. Check it.** Open dylanalcoy.com/admin > **Enquiries** > **Prices & auto-replies**. The box at the top should show four green ticks. Tap **Send me a test email**. Then send yourself a test enquiry through the contact form: the holding email should arrive within a minute, and the draft appears in the enquiry a few seconds later.

### Using it

- **Prices & auto-replies** (Enquiries tab): edit, add or untick prices, and tell the AI anything for this week ("away 22-28 Dec", "free most weekdays"). The starting prices are suggestions from the pricing research, so change them to suit you. Percent lines (weekend, rush, plan discounts) apply to the work, not to travel.
- Each enquiry shows **Draft ready**, **Drafting…**, **Reply sent** or **Draft failed**. Open it to read the draft. Totals are worked out from your price list, not by the AI, so they always add up.
- Not quite right? Edit the text, or open **Rewrite the draft**, type what to change ("offer the Signature package", "I'm free on the 14th") and tap **Rewrite with AI**.
- Older enquiries, or ones that came in before setup, show **Write a draft**.

### Cost and limits

- Each draft costs about a tenth of a penny on `gpt-4o-mini`, so about $9 of credit covers several thousand drafts.
- At most **30 drafts a day** (change it under "Most AI drafts a day"), at most **20 holding emails a day**, one holding email per person per day, and at most **80 emails a day** in total to stay inside Resend's free plan.

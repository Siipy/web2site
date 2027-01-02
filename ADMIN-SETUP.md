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

**Videos:** big video files are too large for the free plan, so keep uploading them to archive.org or S3 as you do now. In the dashboard choose **Video**, paste the `.mp4` link, and add a cover image. Once your own S3 is connected (see below) you can choose the video file instead.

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

**Your own S3 storage (optional):** follow [S3-SETUP.md](https://github.com/Siipy/aap/blob/main/S3-SETUP.md) in the `aap` repo. After that:
- Gallery photos and videos you add are saved in your S3 bucket and shown from there.
- **Delivery gallery** takes any file up to 5 GB (photos, videos, RAW, PDFs). Clients download the full-size originals, one by one or all together, so you no longer need a WeTransfer link.
- The Gallery tab shows where new photos are saved, with a **Test S3** button.
- Removing a file from a project, or deleting the project, deletes it from S3 as well.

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
- **Update 7 (AI reply drafts with quotes):** see **AI reply drafts** below.
- **Shoot booking and calendar:** see **Shoot booking and calendar** below.
- **Weather alerts from services that are free for business use:** [redeploy the functions](#redeploying-the-functions). The old forecasts came from Open-Meteo, whose free service is for non-commercial use only.
- **Update 9 (emails to hello@ascotphotography.uk become enquiries):** see **Emails to hello@** below.
- **Update 8 (print shop):** paste [`supabase/update-8-print-shop.sql`](supabase/update-8-print-shop.sql) into the SQL Editor and click **Run**. Then use **Prints** at the top of the dashboard. The full guide, including the print lab, Stripe links and what to do when an order comes in, is in [PRINT-SHOP-SETUP.md](PRINT-SHOP-SETUP.md).
- **Delete photos properly:** paste [`supabase/update-delete-photos.sql`](supabase/update-delete-photos.sql) into the SQL Editor and click **Run**. Without it, a photo you remove in the dashboard disappears from the page, but its file stays online. The result lists any files left over from before that no photo or project links to any more. Delete those under **Storage > gallery**. The same file fixes "permission denied for table admins" if you see it under **Automations**. New setups already include both.
- **Update 10 (review link):** paste [`supabase/update-10-review-link.sql`](supabase/update-10-review-link.sql) into the SQL Editor and click **Run**. It points the review-request email's **Leave a review** button at your Google review page.
- **Update 11 (longer Client Portal codes):** paste [`supabase/update-11-portal-codes.sql`](supabase/update-11-portal-codes.sql) into the SQL Editor and click **Run**. Clients can then type their code with or without the dashes. New projects get longer codes by themselves. For a project marked **Short code**, press **Edit**, then **New code**, save, and send the client their new link with **Copy client link**. The old code stops working.

---

## Redeploying the functions

Do this whenever `enquiry-reply` or `admin-automations` changes. There's nothing to paste.

1. On GitHub, open [**Deploy dashboard functions**](https://github.com/Siipy/aap/actions/workflows/deploy-dashboard.yml). It's in the `aap` repo because that one already has the key it needs.
2. Click **Run workflow**, then the green **Run workflow** button. It deploys both functions from this repo and keeps **Verify JWT** off.

If it goes red, the key has probably expired. Step 4 of `CHAT-SETUP.md` in the `aap` repo makes a new one.

---

## Automatic emails

The **Automations** tab in the dashboard runs three things by itself every morning at about 7am. Each one has its own on/off switch, and they all start off.

- **Unpaid invoice reminders.** When a project has a payment link and isn't ticked **Paid**, the client gets their link again 3, 7 and 14 days after you added it. Changing the link starts the count again.
- **Review requests.** A few days after a project is finished (every step done) and paid, the client gets your Google review link, once. Update 10 sets the link to your Google review page (https://g.page/r/CZLmRzFSNue3ECE/review). You can change it in the Automations tab.
- **Weather and airspace alerts (to you).** 48 hours before a shoot, you get the wind, gusts and chance of rain there, plus the coordinates and links for your airspace check. The subject line warns you if anything is over your limits, or if thunder, fog or snow is likely. Fill in **Shoot date** and **Postcode or place** on the project. For somewhere without a postcode, paste its coordinates from Google Maps.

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
4. **Turn off Verify JWT.** Open the function's **Details** (or settings), switch off **Verify JWT** (it may be called **Enforce JWT verification**), and save. ⚠️ Every time you redeploy from the editor it switches back on, so [redeploy with the button](#redeploying-the-functions) instead. (The function checks who is calling by itself.)
5. **Test it.** Open the dashboard's **Automations** tab and click **Send me a test email**. Then click **Preview** to see what would go out today, without sending anything.
6. **Switch on** the ones you want.

### Good to know

- Clients' replies to reminders and review requests go to the **Send alerts to** address in the Automations tab.
- Nothing is ever sent twice: the **Sent** list shows every email, and anyone who couldn't be emailed (for example a client with no email address).
- When you first run the SQL, unpaid projects start their 3/7/14-day count from that day, so no client gets a "final reminder" straight away. Review requests are never sent for projects finished more than 60 days ago.
- Wind and rain come from MET Norway, the same forecast clients see in their portal. It has no gusts or chance of rain for the UK, so those come from the German weather service (DWD), which covers weather stations across the UK. Places come from postcodes.io. All of them are free for business use and need no account. There's no free airspace API, so the airspace check stays a one-tap manual step from the alert email.
- The chance of rain is usually for six hours at a time, so it reads higher than an hourly figure would. If you get too many rain warnings, raise the rain limit in the Automations tab.
- If the gusts can't be fetched, the alert still comes and asks you to check them on the Met Office page it links to.

---

## Shoot booking and calendar

The **Calendar** tab shows your shoots and which days are free. Clients see the free days at **ascotphotography.uk/book** and can ask for one. Asking never books anything: every request waits for you to confirm it.

### Set it up (about 5 minutes, once)

1. Run updates 3, 5 and 6 first if you haven't.
2. Supabase > **SQL Editor** > **New query**. Paste all of [`supabase/update-shoot-booking.sql`](supabase/update-shoot-booking.sql) and click **Run**. You should see a row that starts with "Done". Nothing needs redeploying.
3. Open the dashboard's **Calendar** tab. Under **Your usual week**, tick the days you normally work, and mark any days you're away as **Not free**. Bank holidays up to the end of 2029 are already marked.
4. Switch on **Let clients ask for dates online**. Until then, the page tells people to send an enquiry instead.

### Using it

- **When someone asks for a date,** it shows at the top of the Calendar tab, and also in **Enquiries** with an AI quote draft like any other enquiry. You get an email through Formspree too.
- **Quote first, then confirm.** Send the quote from the enquiry. Once the client accepts, press **Confirm…** in the Calendar tab. That adds the client and the project, and emails them the date with their portal link. You can change the email before it goes.
- **Hold the day** stops anyone else asking for it while you wait to hear back. Without a hold, other people can still ask for the same day.
- **Can't do it…** emails the client the closest free days instead.
- **Other enquiries** (chat, email or the contact form) can be booked in the same way: open the enquiry and press **Book a shoot…**
- **Moving or cancelling a shoot:** press **Open** on the day, then change or clear **Shoot date**. The old day becomes free again. The client isn't emailed about this, so tell them yourself.
- **One shoot a day:** a day with a shoot on it is never offered to clients. You can still add a second one yourself.

### What the client sees

- On the **Request a date** page: only which days are free. Never why a day isn't, your notes, or anyone's name.
- In the **client portal**: the date, time and rough area (the town or first half of the postcode, never the full address). From 8 days before, it shows the forecast too, from MET Norway. It uses your wind limit from the Automations tab.

### Limits

At most 15 date requests an hour across everyone, and 3 waiting requests per email address, so nobody can flood your calendar.

---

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

Every time you redeploy from the editor, "Verify JWT" turns itself back on, and new enquiries stop getting drafts. [Redeploy with the button](#redeploying-the-functions) instead.

The OpenAI key you added for the website chat is shared, so drafts work from here. Steps 3 and 4 are only for sending emails.

**3. Email sending (Resend), shared.** If you already set up Resend for the automatic emails, skip to step 5. Otherwise follow [Email sending (Resend), shared](#email-sending-resend-shared) above (sign up, verify `dylanalcoy.com`, create an API key).

**4. Give Supabase the email details.** Supabase > **Edge Functions** > **Secrets**, add two secrets (skip any that already exist from the automatic emails setup):
- `RESEND_API_KEY`: the `re_…` key from Resend.
- `EMAIL_FROM`: `Dylan Alcoy <hello@dylanalcoy.com>` (any address at the domain you verified; it doesn't need a real mailbox).

Clients who reply reach **dylan@alcoy.co.uk**. You can change that under **Prices & auto-replies** > "Replies go to".

**5. Check it.** Open dylanalcoy.com/admin > **Enquiries** > **Prices & auto-replies**. The box at the top should show four green ticks. Tap **Send me a test email**. Then send yourself a test enquiry through the contact form: the holding email should arrive within a minute, and the draft appears in the enquiry a few seconds later.

### Using it

- **Prices & auto-replies** (Enquiries tab): edit, add or untick prices, and tell the AI anything for this week ("away 22-28 Dec", "free most weekdays"). The starting prices are suggestions from the pricing research, so change them to suit you. Percent lines (weekend, rush, plan discounts) apply to the work, not to travel.
- Each enquiry shows **Draft ready**, **Drafting…**, **Reply sent** or **Draft failed**. Open it to read the draft. Totals are worked out from your price list, not by the AI, so they always add up.
- Not quite right? Edit the text, or open **Rewrite the draft**, type what to change ("offer the Signature package", "I'm free on the 14th") and tap **Rewrite with AI**.
- Older enquiries, or ones that came in before setup, show **Write a draft**.

### Cost and limits

- Each draft costs about a tenth of a penny on `gpt-5.4-nano`, so about $9 of credit covers several thousand drafts.
- At most **30 drafts a day** (change it under "Most AI drafts a day"), at most **20 holding emails a day**, one holding email per person per day, and at most **80 emails a day** in total to stay inside Resend's free plan.

---

## Emails to hello@

Emails to **hello@ascotphotography.uk** can land in the Enquiries tab (tagged **email**), get a short AI first reply, and be forwarded to you. The function lives in the ascotvisuals repo (`Siipy/aap`), which deploys it from GitHub.

1. **Database.** Supabase > **SQL Editor** > **New query**. Paste all of [`supabase/update-9-inbound-email.sql`](supabase/update-9-inbound-email.sql) and click **Run**.
2. **[Redeploy the functions](#redeploying-the-functions).** This makes the confirmation email branded for ascotvisuals and stops a second "thanks" email going to people who emailed hello@ (they get the AI reply instead).
3. Then follow **INBOX-SETUP.md** in the `aap` repo (Resend inbound address, webhook, Fasthosts forward).

The confirmation that chat and form enquiries get is the same holding email as before ("Prices & auto-replies" > "Edit the holding email"). For ascotvisuals enquiries it comes with the logo; dylanalcoy.com enquiries keep the plain version. Neither repeats what was typed in the form, because the address given there may not be the sender's own.

# Setting up the print shop

The print shop is a new page at **dylanalcoy.com/prints**. It shows the gallery photos you mark as for sale, in the sizes you choose. Each size has a **Buy** button that opens a Stripe payment link. When someone buys, you place the order with a print lab, which prints it and posts it straight to them.

Nothing is automatic yet, on purpose: there's no shop software to pay for, and each order takes about 5 minutes. If orders become regular, see "Later" at the bottom.

Everything below can be done from your phone.

---

## 1. Turn it on in the database (2 minutes, once)

1. Open **supabase.com** and log in, then open your `dylanalcoy-site` project.
2. Left menu (tap ☰ on a phone): **SQL Editor**, then **New query**.
3. Open [`supabase/update-6-print-shop.sql`](supabase/update-6-print-shop.sql) on GitHub, tap **Raw**, select all, copy, and paste it into the query box.
4. Tap **Run**. You should see "Success. No rows returned".

Until you do this, the Prints page shows a polite "first prints are on their way" message, so nothing looks broken.

## 2. Pick a print partner

**Recommended: Prodigi** (prodigi.com).

- Based in the UK, with print labs in the UK, Europe and the US, so prints reach UK and French buyers quickly.
- Proper fine art papers (Hahnemühle and others), not poster paper.
- No monthly fee. You only pay for what you order.
- You can place an order by hand on their website, so it works with Stripe payment links and needs no shop software.
- Parcels go out without their branding or prices, so to your buyer it comes from you.

Worth a look if Prodigi doesn't suit you: **theprintspace** (a London fine art lab with its own free selling tools) or a local lab you already trust. The steps below are the same for any lab that lets you place one-off orders.

### Set up Prodigi

1. Go to **prodigi.com** and tap **Sign up**. Use your business email.
2. Confirm your email, then log in to the dashboard.
3. Open **Settings > Billing** and add a card. Orders are charged to it when you place them.
4. Open **Settings > Branding** (if you see it) and add your logo for the packing slip.
5. **Order one sample to yourself** before you go live: see section 5 for how to place an order. Check the colours and paper in daylight. If your screen is bright, prints usually look darker than you expect, so a test print is worth it.

**Which paper?** A matte fine art paper suits most landscape and aerial work. Prodigi's "Enhanced Matte Art" is a good everyday choice, and a Hahnemühle paper is the premium option for limited editions. Stick to one paper so every print you sell looks the same.

## 3. Set your prices

Prices are yours to decide. The site leaves them blank (`£ ___`) until you fill them in.

For each size, look up Prodigi's price for the paper you chose (their dashboard shows product and shipping prices), then fill in this worksheet:

| Size | Print cost | Shipping to UK | Shipping to France | Stripe fee (about 2%) | Your profit | **Your price** |
|---|---|---|---|---|---|---|
| 20 × 30 cm (8 × 12 in) | £ ___ | £ ___ | £ ___ | £ ___ | £ ___ | **£ ___** |
| 30 × 45 cm (12 × 18 in) | £ ___ | £ ___ | £ ___ | £ ___ | £ ___ | **£ ___** |
| 40 × 60 cm (16 × 24 in) | £ ___ | £ ___ | £ ___ | £ ___ | £ ___ | **£ ___** |

Tips:

- Use the **higher** of the two shipping costs, so a French order doesn't lose you money. Or charge shipping separately in Stripe (step 4.6).
- Check Stripe's current card fees at **stripe.com/gb/pricing**. European cards cost a little more than UK ones.
- Limited editions can cost more than open editions of the same photo.
- These three sizes are 2:3, the same shape as your camera's photos, so nothing gets cropped. You can rename or add sizes in the dashboard.

**Is the photo big enough?** For a sharp print you want roughly this many pixels on the long side of your **original** file:

| Size | Good | Minimum |
|---|---|---|
| 30 cm long side | 3,600 px | 1,800 px |
| 45 cm long side | 5,300 px | 2,700 px |
| 60 cm long side | 7,100 px | 3,600 px |

Most modern cameras and the DJI drones manage this easily. Always send the **original** file to the lab, not the copy on the website (website copies are shrunk to 2,560 px).

## 4. Make a Stripe payment link for each size

Do this once per size of each print. On a phone, use **dashboard.stripe.com** in your browser.

1. Stripe dashboard: **Payment links**, then **+ New** (or **Create payment link**).
2. **Product:** tap **+ Add a new product**.
   - **Name:** the photo and size, e.g. `Lake District at first light, 30 × 45 cm print`
   - **Image:** add the photo, so buyers recognise it at checkout
   - **Price:** your price from the worksheet, **One-off**
   - Tap **Add product**.
3. Leave **Let customers adjust quantity** off.
4. Under **Options** (or **After payment** / **Advanced options**, depending on your Stripe layout):
5. Turn on **Collect customers' addresses**, choose **Billing and shipping addresses**, and pick the countries you'll ship to (for example United Kingdom and France, then add others when you're ready).
6. *(Optional)* **Shipping rates:** if you'd rather charge shipping on top, add a rate here (e.g. "UK delivery" and "Europe delivery").
7. Turn on **Require customers to provide a phone number**. Couriers often ask for one.
8. **Limited edition?** If you see **Limit the number of payments**, set it to your edition size, so the link stops working when the edition sells out.
9. **Confirmation page:** choose **Show a custom message** and paste:
   > Thank you! Your print is now being made just for you. I'll email you the tracking link as soon as it ships. Dylan
10. Tap **Create link**, then **Copy**.

Tip: once you've made one, use **⋯ > Duplicate** on it for the next size and just change the name and price.

## 5. Put the print on the site

1. Open **dylanalcoy.com/admin/** and log in.
2. Tap **Prints** at the top.
3. Under **Your gallery photos**, find the photo and tap **Sell as print**. (Only photos already in your Gallery can be sold. Add new ones on the Gallery tab first.)
4. Fill in:
   - **Title** and **About this photo**, in English, and in French if you like. Leave them empty to use what's in the gallery.
   - **Edition size:** e.g. `25`, or empty for an open edition.
   - **Sizes:** the three suggested sizes are already there. For each one, type **Your price** and paste its **Stripe payment link**.
5. Tap **Add to shop**.
6. Tap **View Prints page** to check it.

A size without a payment link shows as "Coming soon", so you can add the print first and the links later. Use the ↑ ↓ arrows to change the order. Untick **Show on the Prints page** to hide a print without losing its details.

You can share a direct link to one print: open it on the Prints page and copy the address (it ends in `#print-…`). Handy for Instagram stories.

## 6. When someone buys

You'll get an email from Stripe: **"Payment of £… from …"**.

1. In Stripe, open the payment. Note the **product name** (photo and size), the **customer's name**, **shipping address**, **email** and **phone**.
2. Log in to **Prodigi** and tap **Create order** (it may be called **New order** or **Place an order**).
3. Choose the product: your paper, as a **fine art print**, in the size they bought.
4. Upload the **original, full-size** photo file.
5. Check the crop preview. With 2:3 sizes it should fill the frame with nothing cut off.
6. Enter the customer's name, address, email and phone, exactly as in Stripe.
7. Choose **Standard** shipping (or whatever you priced in).
8. Use the payment reference from Stripe (starts `pi_`) as your order reference, so the two are easy to match later.
9. Pay and submit.
10. When Prodigi shows the tracking number (in the order page, and usually by email), send it to the customer:

> **English**
> Hi [name], your print of "[title]" has been printed and is on its way. You can follow it here: [tracking link]. Thank you so much for your order, and I hope you love it on your wall. Dylan

> **Français**
> Bonjour [prénom], votre tirage « [titre] » a été imprimé et il est en route. Vous pouvez suivre le colis ici : [lien de suivi]. Merci beaucoup pour votre commande, j'espère qu'il vous plaira. Dylan

**Limited editions:** keep a note (a phone note or spreadsheet is fine) of each buyer and the number they got, e.g. "3 / 25". If you want to sign and number prints, order them to yourself first and post them on.

**A print arrives damaged?** Ask the buyer for a photo, then contact Prodigi support from the order page. Decide your returns policy and add it to your Stripe confirmation message.

## 7. Before you go live

- [ ] Ran update 6 in Supabase
- [ ] Ordered and checked a sample print
- [ ] Filled in the price worksheet
- [ ] Made a payment link for each size, with shipping address collection on
- [ ] Tested one link with Stripe's **Test mode** (card `4242 4242 4242 4242`, any future date, any CVC), then made the real links with Test mode off
- [ ] Added the prints in **/admin → Prints**

## Later: making it automatic

Once you sell more than a few prints a month, Stripe can tell Prodigi about each order automatically (with Zapier, Make, or a small bit of code using Prodigi's API), so you only check the tracking. Ask in the project thread when you get there.

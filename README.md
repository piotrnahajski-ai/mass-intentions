[README.md](https://github.com/user-attachments/files/35915774/README.md)
# Mass Intentions — Parish of St Peter & the Winchester Martyrs

A website for booking Masses for special intentions. It has three kinds of user:

| Who | What they can do |
|---|---|
| **Parishioners** (no login) | See a welcome message and a calendar of available Masses. Book one or more intentions. Choose the offering (£10 recommended, can be raised). Pay by card. Receive a confirmation email. |
| **Office staff** (login) | Everything below, plus: add Masses (single or recurring), set and change the celebrant, edit or delete Masses, add, edit or cancel intentions (e.g. phone or cash bookings), manage user accounts and passwords, view the email log, and back up or restore data. |
| **Priests** (login) | See the calendar, all intentions and all reports. They cannot change anything. |

**Reports** (print or download as a spreadsheet):
1. Intentions for a chosen **day or week**: a sacristy/newsletter list.
2. **Summary by priest** for last week, last month, the last 30 days or custom dates: the number of intention Masses and offerings per celebrant.
3. **Monthly income**: the total received in any calendar month, broken down by celebrant and payment method, plus a year-at-a-glance table.

---

## Demo logins

| Username | Password | Access |
|---|---|---|
| `office` | `office123` | Office (can edit) |
| `admin` | `admin123` | Office (can edit) |
| `priest` | `priest123` | Priest (view only) |

Sample priests, Masses and bookings are generated automatically so the demo looks realistic. Change the priests and churches under **Schedule**. Use **Account → Reset demo data** to start again.

> **Test card:** 4242 4242 4242 4242, any future expiry date, any 3-digit code. In demo mode no money is taken.

---

## Deploying to GitHub Pages (about 10 minutes, no programming needed)

### 1. Create a GitHub account
Go to <https://github.com> and sign up (free). Remember your username: it becomes part of the web address.

### 2. Create a repository
1. Click the **+** at the top right, then **New repository**.
2. Name it `mass-intentions`.
3. Choose **Public**. GitHub Pages is free for public repositories.
4. Click **Create repository**.

### 3. Upload the files
1. Unzip `mass-intentions.zip` on your computer.
2. On the new repository page, click the **uploading an existing file** link.
3. Open the unzipped folder and drag **everything inside it** onto the page: `index.html`, `README.md`, `.nojekyll`, and the `css` and `js` folders.
   *Drag the contents, not the folder itself, so that `index.html` sits at the top level.*
   *On a Mac, press Cmd + Shift + . to show the hidden `.nojekyll` file. The site still works without it.*
4. Click **Commit changes**.

### 4. Turn on GitHub Pages
1. In the repository, go to **Settings**, then **Pages** (in the left menu).
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Set **Branch** to **main**, select the **/ (root)** folder, and click **Save**.
4. Wait 1–2 minutes and refresh. The address will appear at the top:
   **`https://YOUR-USERNAME.github.io/mass-intentions/`**

That's the link to share for the demonstration.

### Making changes later
Open a file on GitHub (e.g. `js/config.js`), click the ✏️ pencil icon, edit, then **Commit changes**. The site updates within a minute or two.

### Using the command line instead (optional)
```bash
cd mass-intentions
git init && git add . && git commit -m "Mass intentions site"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/mass-intentions.git
git push -u origin main
```
Then do step 4 above.

---

## Customising

Everything parish-specific is in **`js/config.js`**: the names, address, phone, email, welcome text, recommended offering (£10), how many intentions per Mass, and how many days' notice is needed. Colours are at the top of **`css/styles.css`** (`--navy`, `--gold`).

---

## ⚠️ Important: demo vs. live use

This version is built for **demonstrating** on GitHub Pages, which only hosts static files. As a result:

- **Data is stored in each visitor's own browser.** A booking made on one computer is **not** seen by the office on another computer. That is fine for a demo, but not for real use.
- **Payments are simulated.** Card details are checked for format only and are never stored or sent anywhere.
- **Emails are shown on screen and saved in the Email Log**, not sent. Real sending is possible now via EmailJS: fill in `emailjs` in `config.js`.
- **Logins are for demonstration.** Passwords are hashed, but because everything runs in the browser, this is not real security.

### Going live: what's needed
1. **A shared database with real logins.** Supabase or Firebase both have free tiers. They replace the browser storage and the login system.
2. **Real card payments.** Stripe Checkout supports a variable amount and keeps card details off your site entirely. It needs a small server function (e.g. a Supabase Edge Function or Netlify Function). UK charities get reduced Stripe fees.
3. **Emails.** Send through Stripe receipts, EmailJS, or a service such as Resend or Postmark.
4. **Hosting.** You can stay on GitHub Pages (with Supabase) or move to Netlify or Vercel. All have free tiers.
5. **Data protection.** The site holds names, emails and phone numbers. Check the parish/diocesan GDPR policy and add a privacy notice.

The screens, workflow and reports in this demo stay the same. Only the storage, payment and email "plumbing" changes.

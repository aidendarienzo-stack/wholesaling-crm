# Wholesaling CRM: setup

No Terminal needed. Supabase stores your data, and Netlify or Cloudflare Pages hosts the app.

## 1. Create the database
1. At supabase.com, create a free account and a new project.
2. Open **SQL Editor**, paste all of `supabase/setup.sql` and run it once.
3. In the **Authentication** settings, turn off new user sign-ups.
4. Under **Authentication > Users**, add yourself with an email and password, and mark the email as confirmed.
5. Back in the SQL Editor, run this with your email: `select app.make_admin('you@company.com');`

## 2. Put the app online
1. In the `app` folder, open `config.js` in a text editor. Paste in your project URL and the publishable (anon) key from Supabase's API settings. Never put the secret (service role) key there.
2. Upload the whole `app` folder to a static host such as Netlify or Cloudflare Pages.

## 3. Install it
Open your new address and sign in.
- Mac or Windows, in Chrome: use the install icon in the address bar.
- iPhone, in Safari: Share, then Add to Home Screen.

## 4. Add your team
Add each person under **Authentication > Users** in Supabase, then pick their role in the CRM under **Settings**. Set your name there too.

## Check it before using real deals
- [ ] All three people see **Live** at the top.
- [ ] A deal you move to Under contract appears for Dispo and TC without refreshing.
- [ ] A file uploads and opens.
- [ ] Dispo cannot see the contract price.

## Good to know
- Free Supabase projects can pause when unused and have limited backups. Check their current plans before you depend on it.
- To change the app, open the `source` folder in Claude Code. For a local copy: `npm install`, copy `.env.example` to `.env.local`, fill it in, then `npm run dev`.

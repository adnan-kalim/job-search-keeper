# Connect Gmail to Daybook

Daybook reads application confirmation emails ("Thank you for applying…", "Your application was sent to…"). When the company and role are both clear, it adds the application for you. When something is unclear, such as a role that isn't in the email, it waits in a review tray on the Applications tab. Rejections and other mail are listed under **Skipped emails**.

Daybook asks Google for **read-only** access (`gmail.readonly`). It can't send, change or delete mail. Your Google credentials and sign-in token stay in Daybook's `data/` folder on your computer.

This is a one-time setup that takes about 10 minutes. You're creating your own small "app" in Google Cloud that only you use.

## 1. Create a Google Cloud project

1. Open <https://console.cloud.google.com/> and sign in with the Gmail account your applications go to.
2. Click the project picker at the top, then **New project**. Name it `Daybook` and click **Create**.
3. Make sure the new project is selected in the project picker.

## 2. Turn on the Gmail API

1. Go to **APIs & Services → Library**.
2. Search for **Gmail API**, open it, and click **Enable**.

## 3. Set up the sign-in screen

1. Go to **Google Auth Platform** (in older consoles: **APIs & Services → OAuth consent screen**) and click **Get started**.
2. App name: `Daybook`. User support email: your address.
3. Audience: **External**.
4. Contact email: your address. Accept the policy and click **Create**.
5. Under **Audience → Test users**, add your own Gmail address.

## 4. Add yourself as a test user (and why access lasts 7 days)

1. Under **Audience → Test users**, click **+ Add users**, enter the Gmail address you'll connect, and **Save**.
2. Leave the publishing status as **Testing**.

While the app is in Testing, Google ends Daybook's access after 7 days. When that happens, the Applications tab says so and shows **Connect Gmail**; one click reconnects. Nothing is lost: Daybook remembers every email it has already read.

*Why not publish?* "Publish app" stays greyed out until the Branding page has a public home page, a privacy-policy link and a verified domain. That's a lot to set up for a tool only you use. If you ever want it, host those two pages (for example on GitHub Pages), add them under **Branding**, then publish. You'd still see the "unverified app" warning; only the weekly reconnect goes away.

## 5. Create the credentials file

1. Go to **Clients** (or **APIs & Services → Credentials**) and click **Create client** (or **Create credentials → OAuth client ID**).
2. Application type: **Desktop app**. Name: `Daybook`. Click **Create**.
3. Click **Download JSON**.

## 6. Give the file to Daybook

1. Rename the downloaded file to `google-credentials.json`.
2. Move it into Daybook's `data` folder:

   ```text
   job-search-keeper/
     data/
       google-credentials.json   <- here
   ```

   If `data/` doesn't exist yet, start Daybook once (`npm start`) and it will be created. You can also create the folder yourself.

## 7. Connect

1. Start Daybook (`npm start`) and open <http://127.0.0.1:4321/#applications>.
2. Click **Connect Gmail**.
3. Pick your account. Google warns **"Google hasn't verified this app"**. Click **Advanced → Go to Daybook (unsafe)**. It's "unverified" only because you made it yourself in steps 1–5.
4. Allow **View your email messages and settings**.

You'll land back in Daybook. It checks the last 60 days of mail straight away and every hour after that while it's running. **Check now** on the Applications tab runs a check whenever you like.

## Disconnecting

- **Disconnect** on the Applications tab deletes Daybook's sign-in token.
- To also revoke the access on Google's side, go to <https://myaccount.google.com/permissions> and remove **Daybook**.

## If something goes wrong

- **"Google credentials file not found"**: the file isn't at `data/google-credentials.json`, or it isn't the Desktop app JSON.
- **"redirect_uri_mismatch"**: the client was created as "Web application". Create a new one as **Desktop app**.
- **"Google ended Daybook's Gmail access"**: the weekly Testing-mode expiry (step 4), or you revoked access. Click **Connect Gmail**.
- **An application is missing**: the email's wording wasn't recognised. Add it by hand. The patterns live in `src/gmail/parse.js`.

# Connect Gmail to Daybook

Daybook reads application confirmation emails ("Thank you for applying…", "Your application was sent to…") and puts them in a review tray on the Applications tab. Nothing is added until you click **Add**.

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

## 4. Stop Google from logging you out every 7 days

While the app is in "Testing", Google expires its sign-in after 7 days, so you'd have to reconnect every week.

1. Under **Audience**, click **Publish app** and confirm. The status becomes **In production**.
2. You don't need to submit for verification. It's a personal tool that only you use. The only effect is that Google shows an "unverified app" warning when you connect (step 7).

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
- **"Gmail check failed: … invalid_grant"**: the sign-in expired or was revoked. Click **Disconnect**, then **Connect Gmail** again. If it happens weekly, redo step 4.
- **An application is missing**: the email's wording wasn't recognised. Add it by hand. The patterns live in `src/gmail/parse.js`.

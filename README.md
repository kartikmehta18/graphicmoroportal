# GM Updates

A shared workspace for your team: tasks, daily updates, chat, docs, time tracking, reports and a planner for scheduled posts.

It is a Next.js app. Sign-in and data live in Firebase (project `gmupdates`), and emails go out through Gmail or Resend.

Two limits to know about:

- **Posts to Instagram, Facebook, LinkedIn and other outside platforms are not published automatically.** When such a post is due, its owner gets an email and an inbox notice with the text to copy. Only posts whose single platform is *Team channel* go out on their own.
- **Emails, scheduled posts, digests and deleting a workspace need the server settings below.** Without them the rest of the app still works.

## Try it on your computer

You need [Node.js 22](https://nodejs.org) and [Java](https://adoptium.net), which the Firebase emulators use. A current version is best: newer Firebase tools no longer accept old ones.

```
npm install -g firebase-tools
npm install
npm run dev:local
```

Open <http://localhost:3100> and sign in with any made-up name and address. Everything stays on your computer: no real accounts, no real data, no emails sent. The data is gone when you stop it.

## One-time setup

Do these steps in order. After step 5 the app works with real accounts.

### 1. Turn on Google sign-in

1. Open the [Firebase console](https://console.firebase.google.com/project/gmupdates/authentication/providers), then **Authentication > Sign-in method > Google**. Turn it on and choose a support email.
2. Under **Web SDK configuration**, paste the OAuth client ID and client secret you already have, and save. The secret belongs only there. Never put it in the code or in `.env.local`.
3. Open the same OAuth client in the [Google Cloud console](https://console.cloud.google.com/apis/credentials?project=gmupdates). Under **Authorized redirect URIs**, add exactly:

   ```
   https://gmupdates.firebaseapp.com/__/auth/handler
   ```

If a client secret was ever shared in a chat, an email or a document, create a new one in the Google Cloud console, paste it in Firebase, and delete the old one.

### 2. Allow your web address

In **Authentication > Settings > Authorized domains**, add the domain where the app will run, for example `updates.yourcompany.com`. Check that `localhost` is listed if you want to test with real accounts on your computer.

### 3. Create the database

In **Firestore Database**, choose **Create database**, pick the location closest to your team (it can't be changed later) and start in **production mode**.

### 4. Publish the access rules and indexes

The rules decide who can see what. The app does not work until they are published.

```
npx firebase-tools login
npx firebase-tools deploy --only firestore
```

Run the second command again whenever `firestore.rules` or `firestore.indexes.json` changes. New indexes can take a few minutes to become ready.

### 5. Create your settings file

Copy `.env.example` to `.env.local`. That file holds secrets and is ignored by git: never commit it or send it to anyone.

Run `npm run dev` and open <http://localhost:3000>. `TEST_DB` in `.env.local` picks the database:

| Setting | Database |
| --- | --- |
| `TEST_DB=true` | A test database on this computer. A yellow "Test database" label shows on every page, and you sign in with any made-up name. |
| `TEST_DB=false` or empty | The real Firebase project. |

The test database runs at `TEST_DB_ADDRESS` and `TEST_LOGIN_ADDRESS`, and its data is kept in `TEST_DB_FOLDER`. It starts and saves by itself, and needs Java and `npm install -g firebase-tools`. After changing any of these, press Ctrl+C and run `npm run dev` again.

With the real database: Sign in, create your workspace, and continue below for emails and scheduled work.

### 6. Service account

The server needs its own access to Firebase to send emails, publish posts and delete workspaces.

1. In the Firebase console, open **Project settings > Service accounts** and choose **Generate new private key**. A JSON file downloads.
2. Put the whole content of that file on one line after `FIREBASE_SERVICE_ACCOUNT=`, inside single quotes. This prints it on one line:

   ```
   node -p "JSON.stringify(JSON.parse(require('fs').readFileSync('path/to/key.json','utf8')))"
   ```
3. Delete the downloaded file. The key gives full access to your data.

### 7. Email

**With Gmail.** Reaches any address, and is the quickest to set up.

1. Turn on 2-step verification for the Gmail account, then create an app password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords). Your normal password does not work.
2. Put the address after `SMTP_USER=` and the app password after `SMTP_PASSWORD=`. Spaces in it don't matter.
3. Set `APP_URL` to the public address of the app. Links in emails use it.

Emails come from that Gmail address, and copies are in its Sent folder. A normal Gmail account can send to about 500 people a day. If the password was ever shared, delete it on the same Google page and make a new one.

**With Resend.** Used when `SMTP_USER` or `SMTP_PASSWORD` is empty. Better for many emails, but needs your own domain.

1. Create an account at [resend.com](https://resend.com).
2. Under **Domains**, add your domain (a subdomain such as `mail.yourcompany.com` is best) and add the DNS records it shows you. Wait until it says *Verified*.
3. Under **API keys**, create a key with **Sending access** only, limited to that domain. Put it after `RESEND_API_KEY=`.
4. Set `EMAIL_FROM` to an address on that domain, for example `"GM Updates <updates@mail.yourcompany.com>"`.
5. Set `APP_URL` to the public address of the app. Links in emails use it.

Until a domain is verified you can keep `onboarding@resend.dev` as the sender, but **it only delivers to the address of your own Resend account**. Invitations to anyone else are saved without an email. They still work: copy the link under **Settings > People** and send it yourself.

What gets sent: invitations, assigned tasks, mentions, the reminder to post a daily update, the daily digest, and notices about scheduled posts. People choose their own emails under **Settings > Notifications**. Notices about a scheduled post always go to its owner.

### 8. Scheduled posts, reminders and digests

Something has to call `/api/cron` regularly. Each call publishes posts that are due, sends reminders, and sends the daily digest once the hour set under **Settings > Workspace** has passed. At the time an admin set under **Settings > Notifications**, it also reminds everyone who has not posted a daily update. Calling it often is safe: nothing is sent twice.

While anyone has the app open, their browser also asks the server to send what is due, about every 5 minutes, and within a minute for the update reminder. That covers everything except automations with a due date. When nobody has the app open, only the scheduler below keeps the times.

First set `CRON_SECRET` to a long random text. This makes one:

```
node -p "require('crypto').randomBytes(32).toString('hex')"
```

Then choose one way to call it:

| Way | How often | Good for |
| --- | --- | --- |
| Any scheduler service | Every 1 to 5 minutes | Most teams, and the Vercel free plan |
| Vercel Pro | Every 5 minutes, after a small edit | Teams already on Pro |
| `npm run jobs` | Every minute while it runs | Your own server, or testing |

**Scheduler service.** Use any service that can call a web address on a timer. Set it to `GET https://your-address/api/cron` with the header `Authorization: Bearer <your CRON_SECRET>`.

**Vercel.** `vercel.json` calls the address once a day at 06:00 UTC, because the free (Hobby) plan [allows no more than one run a day](https://vercel.com/docs/cron-jobs/usage-and-pricing) and refuses to deploy anything more frequent. It may also start up to an hour late. **Once a day is not enough:** posts would go out hours late, and a digest set for later than that moment in your timezone would never be sent. On Pro, change `schedule` to `*/5 * * * *`. On the free plan, keep the file as it is and add a scheduler service. Vercel sends `CRON_SECRET` by itself.

**`npm run jobs`.** Reads `CRON_SECRET` and `APP_URL` from `.env.local` and calls the app every minute. Keep it running. `npm run jobs -- --once` does a single run, which is handy for checking the setup.

A post that is missed for more than 7 days, for example because nothing called the address, is not sent as a surprise later. It stays in the planner as scheduled.

### 9. Put it online

On [Vercel](https://vercel.com/new): import the repository, then add these under **Settings > Environment Variables** before the first deploy: `SMTP_USER` and `SMTP_PASSWORD` (or `RESEND_API_KEY` and `EMAIL_FROM`), `FIREBASE_SERVICE_ACCOUNT` (without the outer quotes), `CRON_SECRET`, `APP_URL`. Do not set `NEXT_PUBLIC_USE_EMULATORS`. Check that Vercel's plan allows your use: the free plan is for personal, non-commercial projects.

On your own server: run `npm run build`, then `npm start` behind HTTPS, with the same variables in `.env.local`.

Afterwards add the new address to the authorized domains (step 2).

## Who can delete

Tasks and posts can be deleted by the person who made them and by admins. A repeating task stays with whoever made the first one. Lists and spaces can also be deleted by whoever made them, unless they hold tasks made by other people: then only an admin can. Everyone on the team can still edit tasks and posts.

The owner can also clear old data by date, under **Settings > Danger zone**: finished or unfinished tasks, chat messages, daily updates, posts, time entries and notifications. It first shows how many items there are, and deletes them only after you type DELETE. This can't be undone. It needs the service account (step 6). Firebase's free plan allows 20,000 deletes a day; if a large clean-up stops there, start it again the next day.

## Notifications

The app can tell people about daily updates, posts, messages and tasks, also when its tab is closed.

**Turn it on.** Click **Turn on** in the yellow bar at the top of the app, or open **Settings > Notifications**. The browser asks for permission: choose **Allow**. Each person does this once in every browser they use. The same page has a test button, a switch for each kind of notification and quiet hours.

**If nothing appears**

- Windows has to allow it: **Settings > System > Notifications** must be on, for your browser too, and **Do not disturb** (Focus) must be off.
- The browser has to allow it: click the icon at the left of the web address and set **Notifications** to **Allow**.
- The browser has to be running. It may be in the background, but after you quit it completely nothing arrives until you open it again.
- On an iPhone or iPad, first add the app to the Home Screen from the Share menu in Safari, and open it from there.

**For whoever runs the app**

- With real accounts, sending needs `FIREBASE_SERVICE_ACCOUNT` (step 6) and the current access rules (step 4). Without them, people are only notified while the app is open in a tab. Email settings are not needed.
- Create your own web push key, because some browsers refuse the shared default one: in the Firebase console open **Project settings > Cloud Messaging > Web Push certificates**, choose **Generate key pair**, and put the key after `NEXT_PUBLIC_FIREBASE_VAPID_KEY=`. Then restart the app, or build it again.
- Notices about due tasks, scheduled posts and due-date automations are sent by the scheduled job, so that has to be running (step 8).
- Other computers and phones need the app on an address that starts with `https` (step 9). `http://localhost:3000` only works on the computer that runs it.

## When something does not work

| What you see | What to do |
| --- | --- |
| "Google sign-in is not turned on" | Step 1 |
| "This web address is not on the Firebase list" | Step 2 |
| `redirect_uri_mismatch` from Google | Add the redirect address from step 1 to the OAuth client |
| Workspaces can't be loaded | Publish the rules, step 4 |
| "The server isn't connected to Firebase yet" | Step 6 |
| "Email isn't set up", "Gmail rejected the sign-in" or "Resend refused this address" | Step 7 |
| Scheduled posts stay scheduled | Run `npm run jobs -- --once` and read the message. If it can't finish the posts job, the index from step 4 is missing or still being built |

## For developers

```
npm run typecheck
npm run lint
npm test
```

`npm test` covers the access rules, email templates and scheduled jobs. It needs the emulators, so keep `npm run dev:local` running in another window. The browser tests use installed Chrome against the same setup, for example `node tests/e2e/settings-email.mjs`.

| Folder | What is in it |
| --- | --- |
| `app` | Pages and API routes |
| `features` | One folder for each part of the workspace |
| `components` | Shared interface parts |
| `lib/data` | Every write to the database |
| `lib/server` | Emails, scheduled jobs, server access to Firebase |
| `firestore.rules` | Who can read and change what |

In local mode, emails are stored in the `devOutbox` collection of the emulator instead of being sent.

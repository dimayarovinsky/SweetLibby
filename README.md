# SweetLibby

A friendly glucose dashboard and iPhone widget for FreeStyle Libre sensors. You run your own private copy, on free accounts.

![The dashboard on a computer and a phone](docs/dashboard.png)

> [!WARNING]
> **This is not a medical device and not an alarm.** Readings can be late, missing or wrong. Never use it to decide on treatment, and keep the alerts on in your Libre app.

## What you get

- **One look tells you how it's going.** Green in range, red when high or low, grey when the signal is lost.
- **Your whole day in a ring,** with midnight at the top and noon at the bottom.
- **A chart** of the last 3, 6, 12 or 24 hours, and a week of daily rings.
- **An iPhone widget** in small, medium and large, plus the lock screen.
- **Notifications** on iPhone, Android and computers, for lows, highs, back in range and a lost signal.
- **Private by default.** Your copy, your password, your database.

![In range, high and low](docs/moods.png)

![The iPhone widget in every size](docs/widgets.png)

All readings in these pictures are invented.

## Try it first

You don't need any accounts for the demo. Install [Node.js](https://nodejs.org) (version 20 or newer), then on this page choose **Code**, **Download ZIP** and unzip it. Open Terminal, type `cd ` with a space after it, drag the unzipped folder into the window and press Return. Then run:

```bash
npm install
npm run demo
```

Open http://localhost:1340. Add `?high`, `?low` or `?stale` to the address to see the other moods, and open http://localhost:1340/widgets for the widget. Notifications only work in your own copy, not in the demo.

## Set up your own

Plan for about 20 minutes. You need:

- A FreeStyle Libre sensor that you read with a phone app, and that LibreLinkUp supports
- A Mac or Linux computer. On Windows, use [WSL](https://learn.microsoft.com/windows/wsl/install)
- [Node.js](https://nodejs.org), version 20 or newer
- A free [Vercel](https://vercel.com/signup) account, on the Hobby plan

### 1. Share your readings with LibreLinkUp

LibreLinkUp is Abbott's free app for following someone's readings. The dashboard signs in to it the way a follower does.

1. In your **Libre app**, open the menu, choose **Connected Apps**, then **LibreLinkUp**, and invite an email address you own.
2. Install the **LibreLinkUp** app, create an account with that email and accept the invitation.
3. Check that you can see your readings in LibreLinkUp. If they don't show there, they won't show here.

### 2. Put your copy online

1. On this page, choose **Code**, **Download ZIP** and unzip it. Use the ZIP, not `git clone`: on the free plan, Vercel can refuse code whose last commit was made by someone else.
2. Open Terminal, type `cd ` with a space after it, drag the unzipped folder into the window and press Return.
3. Run:

```bash
bash go-live.sh
```

It walks you through everything:

| It asks for             | What to do                                                  |
| ----------------------- | ----------------------------------------------------------- |
| Vercel sign-in          | Approve it in the browser window that opens                 |
| A project               | Choose your personal account and keep the suggested answers |
| A dashboard password    | Make up a new one, 12 characters or more                    |
| Your LibreLinkUp login  | Type the email and password from step 1                     |
| Whose readings to show  | Only if you follow more than one person                     |
| Where to store readings | Choose the place closest to you                             |
| The database terms      | Read and accept them. It uses Neon's free plan              |

At the end it prints your address. Open it and sign in with your dashboard password. The first readings can take a minute.

If something stops halfway, run the same command again. It keeps what's already done.

### 3. Add it to your phone

- **iPhone:** open your address in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open it in Chrome, then choose **Add to Home screen** in the menu.

### 4. Add the iPhone widget

1. Install [Scriptable](https://apps.apple.com/app/scriptable/id1405459188), a free app.
2. On your dashboard, scroll down, tap **iPhone widget** and copy it.
3. In Scriptable, tap **+**, paste, name it **Glucose** and tap **Done**.
4. Hold your home screen, tap **Edit**, **Add Widget**, then **Scriptable**, and pick a size.
5. Hold the new widget, tap **Edit Widget** and choose **Glucose** as the script.

**Full row on the lock screen:** add two rectangular Scriptable widgets side by side, choose **Glucose** for both, and type `left` in the **Parameter** of the first and `right` in the second. Together they draw one 12-hour graph.

**On a Mac:** in **System Settings**, **Desktop & Dock**, turn on **Use iPhone widgets**. Then right-click the desktop, choose **Edit Widgets** and find Scriptable.

> [!CAUTION]
> The copied widget contains a private key to your last 24 hours of readings. Don't share your copy. To cancel it, change your dashboard password.

## Notifications

![The notifications screen, and three messages](docs/notifications.png)

At the bottom of your dashboard, tap **Notifications**, choose what you want to hear about and tap **Turn on**. Do this on every phone or computer that should get them. On an iPhone, first add the page to your home screen and open it from there.

| Choice        | When it's sent                                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------- |
| Low           | Under 70, and again about every 30 minutes while it stays low                                      |
| High          | Over 180 for 30 minutes, or right away over 250, and again about every 2 hours while it stays high |
| Back in range | After a low or a high you were told about                                                          |
| Lost signal   | No new readings for 45 minutes                                                                     |

> [!WARNING]
> **Notifications are an extra, not an alarm.** On Vercel's free plan the background check runs every 15 minutes and can start up to 15 minutes late, on top of any delay from Libre. They can also fail to arrive. Keep the alerts on in your Libre app.

## Good to know

- **Missing readings:** a gap of up to 3 hours gets a grey dashed line between the readings on both sides. It's only a guess, and it isn't counted in the numbers.
- **Units and range:** mg/dL only for now, with a range of 70 to 180.
- **How fresh it is:** opening the page fetches new readings. In the background, it checks every 15 minutes. iOS decides when a widget refreshes, so look at the time shown on it.
- **It uses an unofficial route.** Abbott doesn't offer a public way to read LibreLinkUp, so this can stop working at any time. Check that you're comfortable with their terms.
- **Free plans have limits,** and Vercel's Hobby plan is for personal use.

## If something's wrong

| What you see                                  | What to do                                                                                |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **Lost the signal**                           | The newest reading is more than 20 minutes old. Check that LibreLinkUp shows new ones     |
| LibreLinkUp doesn't accept the login          | Sign in to the LibreLinkUp app and accept any new terms, then run `bash go-live.sh libre` |
| The wrong person's readings                   | Run `bash go-live.sh libre` and choose again                                              |
| Forgot the dashboard password                 | Run `bash go-live.sh password`                                                            |
| The widget stopped after a password change    | Copy it from the dashboard again                                                          |
| Notifications stopped after a password change | Turn them on again on each device                                                         |
| Vercel says the commit author has no access   | Use the ZIP instead of `git clone`                                                        |

## Your privacy

- Your passwords are typed into the setup, sent to your own Vercel project and stored there as encrypted settings. They are never saved in this folder.
- Your readings are stored in your own Neon database, and removed after a year. Everything except the sign-in page needs your password or your widget key.
- The iPhone widget keeps a copy of the last 24 hours inside Scriptable on the phone, so it can still show something offline.
- If you turn on notifications, they travel encrypted through Apple's, Google's, Mozilla's or Microsoft's delivery service. The number can show on your lock screen.
- There is no tracking. The page loads its font from Google Fonts.
- To remove everything, delete the project and its database in Vercel.

## For developers

- [How it works](docs/how-it-works.md) explains how the readings get here from Libre.
- `public/` is the dashboard, in plain JavaScript. `api/` and `lib/` are the service, `widget/widget.js` is the iPhone widget.
- `npm test` needs a throwaway Postgres:

```bash
docker run -d --rm --name sweetlibby-test -e POSTGRES_PASSWORD=test -p 127.0.0.1:55432:5432 postgres:16
TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:55432/postgres npm test
docker stop sweetlibby-test
```

- `npm run format` tidies the code with Prettier. Tests and the format check run on every pull request.
- Settings, stored in Vercel only: `APP_PASSWORD`, `SECRET`, `CRON_SECRET`, `LIBRE_EMAIL`, `LIBRE_PASSWORD`, `LIBRE_REGION`, `LIBRE_PATIENT_ID`, `DATABASE_URL`.

Ideas and fixes are welcome, especially mmol/L and an Android widget. Never post your own readings, address, widget script or login in an issue.

## License

[MIT](LICENSE). Not affiliated with Abbott. FreeStyle Libre and LibreLinkUp are trademarks of Abbott.

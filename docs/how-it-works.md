# How it works

SweetLibby reads your glucose straight from LibreLinkUp, Abbott's service for followers. There is no Nightscout and no other service in between.

```
Sensor -> Libre app on the phone -> Abbott's cloud (LibreView) -> your SweetLibby -> page, widget and notifications
```

Abbott doesn't document this route or offer it to the public. It can change or stop at any time. The code is in [`lib/libre.js`](../lib/libre.js).

## Reading from LibreLinkUp

1. **Sign in.** `POST /llu/auth/login` with the follower's email and password, on the regional server (`api-eu.libreview.io`, `api-us.libreview.io` and so on). If the account belongs to another region, the answer names it and the sign-in is repeated there.
2. **Keep the session.** The answer has a token and a user ID. Later requests send the token as `Authorization: Bearer`, plus an `Account-Id` header with the SHA-256 of the user ID. The token is reused until it expires.
3. **Find the person.** `GET /llu/connections` lists the people this account follows. The setup saves the one you choose.
4. **Get the readings.** `GET /llu/connections/{patientId}/graph` returns the recent history and the newest reading, with its trend arrow. Times come in UTC.

Requests also need the `product` and `version` headers that the LibreLinkUp app sends. If Abbott raises the minimum version, change it at the top of `lib/libre.js`.

## Storing and showing

- New readings are fetched at most once a minute, when the page is open, when a widget refreshes, or on the background check every 15 minutes.
- Readings are kept in your Postgres database, so the page can show a week. Ones older than a year are removed.
- A wrong LibreLinkUp password is not retried every few minutes, because that can lock the account. The wait doubles each time, from 15 minutes up to a day, and ends as soon as the login settings change.
- The LibreLinkUp session is encrypted before it's stored. The login itself is only in Vercel's encrypted settings.
- The page needs your password. The widget has its own key, which can only read the last 24 hours. Changing the password cancels both.

## Notifications

After every fetch, [`lib/alerts.js`](../lib/alerts.js) compares the newest readings with what was last said and decides if there's something new. [`lib/push.js`](../lib/push.js) sends it with the Web Push standard. The keys are created on first use and stored encrypted, and so are the device addresses. If a message reaches no device at all, it's sent again at the next check, a few times at most.

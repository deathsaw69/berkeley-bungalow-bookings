# Berkeley Bungalow

The website for the Berkeley Bungalow in Pollibetta, Coorg. Guests pick their nights, then the whole bungalow or a number of rooms. They hold them for 30 minutes, pay the advance by UPI and send the reference number. The owner checks the payment and confirms.

Until the owner has saved rates and a UPI ID, guests send a request instead. It holds no nights. The owner messages them with the price and confirms it in the booking log.

| Page | For |
|---|---|
| `index.html` | Home |
| `gallery.html` | Photos |
| `book.html` | Dates, rooms and payment |
| `admin.html` | The owner's booking log, behind a sign-in |

It is live at **berkeley-bungalow-bookings.web.app**. There is no build step: every change to the `main` branch is put live by `.github/workflows/live.yml`, on Firebase Hosting, in a minute or two.

## Everyday changes

Rates, UPI ID, WhatsApp number, check-in times and cancellation terms are all set at `/admin`, under **Rates and details**. No code is involved. There is one rate for the whole bungalow and one for a room. Guests can take one, two or three rooms. For all four they take the whole bungalow. Each room is for two guests. A guest who tries to add more is asked to say so in the notes.

The gallery shows one group of photos to a screen. To add photos, put them in `photos/` (1600 px wide or more looks best), with a copy 1200 px wide in `photos/small/` for phones, and list them in `photos.js`.

The home page is in `index.html`. Each section is half photo and half words. To add a photo to a section, add a `<figure>` to its `reel`. Two or three to a section works best, and a nudge after two seconds shows guests that they can swipe. With a mouse there is a small arrow instead. The colour behind the words is the second word in the section's `class`: `wall`, `oxide`, `tile`, `night`, `lamp`, `green` or `cream`. On phones the first page uses `above-day-tall.webp`, which is `above-day.webp` with more sky on top. The sky in both was changed: the colours and clouds come from the real sky in `yard.webp`. Browsers keep photos for a week, so give a changed photo a new file name.

## WhatsApp alerts

The owner can get a WhatsApp message for every new request or payment. `alerts/Code.gs` does this. It is not part of the website: it runs in the owner's own Google account, looks for something new every minute and passes it to [pingwa](https://pingwa.dev), which is free for 30 alerts a month. If WhatsApp doesn't take an alert, it comes by email. Alerts give the dates, rooms and number of guests, never a name or a phone number.

1. Open [script.new](https://script.new), signed in to the Google account that the Firebase project is in.
2. Under **Project Settings**, tick **Show "appsscript.json" manifest file in editor**. Then paste `alerts/appsscript.json` and `alerts/Code.gs` into the two files.
3. Put the WhatsApp number in `NUMBER`, in that copy only. This repository is public.
4. Run `start` and allow it. It emails a link. Open that link on the phone with that number, and press send.

Run `stop` to turn the alerts off. It also asks pingwa to delete the number.

## Setting it up

1. In [Firebase](https://console.firebase.google.com), create a project.
2. Create a **Realtime Database** in Singapore, in locked mode. The rules in `database.rules.json` go live with the site.
3. In **Authentication**, turn on **Email/Password** and **Anonymous**, then add a user for the owner.
4. In **Project settings**, add a web app, and put its `apiKey` and `databaseURL` in `config.js`. They are not secret; the rules protect the data.
5. In **Project settings → Service accounts**, generate a private key and save the whole file as a repository secret called `BERKELEY_PRIVATE_KEY`. This one is secret: it never goes in the code or in a message.
6. Sign in at `/admin` and fill in the rates. The email account from step 3 is made the owner when the site is first published, and the rules keep everyone else out.

There is nothing to do in **Hosting** and no command-line tool to install. The link's name is `hosting.site` in `firebase.json`, and the first publish claims it. A name can't be moved to another project later.

Firebase's free plan sends up to 360 MB a day, which is about 250 full visits from phones. Past that the site can be switched off until the next period, so move the project to the pay-as-you-go plan before any big push.

## How bookings are kept

- `settings`: rates and contact details. Anyone can read them, only the owner can change them.
- `nights/<date>/<room>`: whether a room is held, paid or booked that night. Anyone can read this. It holds no names.
  `r1` to `r4` only count the rooms. Guests choose how many, the site gives them any that are free for the whole stay, and you decide who sleeps where.
- `bookings/<guest>/<id>`: names, numbers and payment references. Only the owner, and the guest who made the booking, can read one.
- `bell`: the time of the last request or payment, so that the WhatsApp alerts know when to look. Only they can read it.

A hold is written together with its nights in one step, and the rules refuse the lot if any of those nights is taken. Two guests can't hold the same room for the same night.

Fonts are Oranienbaum and Cabin, with the rupee sign from Playfair Display (all SIL Open Font License). `vendor/` holds the Firebase web SDK (Apache 2.0) and qrcode-generator (MIT).

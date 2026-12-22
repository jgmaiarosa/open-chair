# Open Chair

A front desk demo for dental clinics: sort patient messages, open cancelled times and fill them from the waitlist. The clinic and all patients are fictional.

This is a study project, built with help from Claude (AI). It isn't ready for real patient data.

**Status:** complete (version 1.0.0, December 2026).

![The day's schedule drawn as rows of teeth, with a dark gap at 10:00 where a visit was cancelled](docs/images/schedule.jpg)

## Run it

You need Node.js 24 or newer.

```
npm start
```

Open http://localhost:3000. No account or key is needed.

On Windows PowerShell, use `npm.cmd` if `npm` is blocked.

## What it does

- **One clear next step:** a single button always shows what to do now.
- **Live schedule:** every visit lasts one hour. Approving a cancellation opens the time straight away.
- **Waitlist offers:** offer an open time to everyone who can come at that time of day. The first yes gets it, everyone else is told it is gone, and a booked patient drops out of all other offers. The visitor answers for the patients; no real text is sent.
- **Careful sorting:** when no rule matches, the message is marked "Not sure" and a person chooses the topic. Messages flagged as urgent never get a suggested reply.
- **Private demos:** each visitor gets a separate copy of the clinic, which expires after two hours.

![Three waitlist patients were offered 10:00: Sam said no, Alex and Noor can still answer yes or no](docs/images/offer.jpg)

## How it's built

Plain HTML, CSS and JavaScript in the browser, Node.js on the server and the SQLite database that ships with Node. There are no packages to install.

```
browser (public/app.js)
  -> server/app.js      checks requests, sessions and limits
  -> server/rules.js    sorts the message (or server/ai.js, if turned on)
  -> server/clinic.js   changes the schedule inside a database transaction
```

The server makes every decision that matters. The browser only shows the result.

## Check it

| Command | What it does |
|---|---|
| `npm test` | Tests the schedule, sorting, privacy between visitors and bad requests |
| `npm run eval:rules` | Measures keyword sorting on 54 made-up messages |
| `npm run eval:ai` | Measures AI sorting on 24 of those messages. Uses your Gemini quota |

On the 24 messages the rules had never seen, they sorted 5, left 19 for a person and got none wrong. Five of those 19 were urgent, which is why a person must read every message.

## AI sorting (optional)

1. Create a key at https://aistudio.google.com/apikey.
2. Copy `.env.example` to `.env` and paste the key after `GEMINI_API_KEY=`. Never commit `.env`.
3. Restart the server.

If Gemini fails or the limit is reached, the keyword rules take over. Messages the rules flag as urgent are never sent to the AI.

On the free tier, Google may use the messages to improve its products and people may read them, so use made-up messages only. Google requires the paid tier for apps offered to people in the EEA, the UK or Switzerland, and doesn't allow Gemini API use in clinical practice. See the [terms](https://aistudio.google.com/docs/terms).

On December 22, 2026, Gemini 3.5 Flash-Lite sorted all 24 test messages correctly, including the 6 urgent ones. That is a small, made-up sample, so a person still approves every reply. The free tier has a per-minute limit; an earlier, faster run left 10 messages unanswered.

## Put it online

Follow the [hosting guide](docs/hospedagem.md) (in Portuguese). It uses a free Render web service.

## Known limits

- Usage limits live in memory: they reset on restart and need a single server process.
- No calendar, phone or patient record integration.

The Archivo font is included under the SIL Open Font License (`public/fonts/LICENSE.txt`).

# Connecting real WhatsApp

This is about the bot only. How the bot and the backend talk to each other is in [BACKEND-CONTRACT.md](BACKEND-CONTRACT.md).

There are two ways. Pick one with `WHATSAPP_PROVIDER` in `.env`.

| | **Baileys** (the default) | **Meta's WhatsApp Cloud API** |
|---|---|---|
| How it links | Scan a QR code, like WhatsApp Web | Keys from a Meta business app |
| Keys needed | None | Token, phone number ID, app secret, template |
| Where it can run | Any computer, even a laptop | Online, at a public `https://` address |
| Messages after 24 hours of silence | Allowed, like a normal phone | Need an approved template |
| Approved by WhatsApp | **No.** WhatsApp can block the number | Yes |

## Option A: Baileys

### Before you start

- Use a **separate WhatsApp number** for the bot, on a phone or SIM you can spare. Never use someone's personal number: WhatsApp can block numbers that use unofficial tools.
- Send few messages. The bot already waits 3 seconds between families.
- The login is kept in `data/whatsapp-login`. **Anyone with that folder can use the number.** Never share it, upload it or show it in the video.

### Steps

1. Make a copy of `.env.example`, name it `.env`, and set:
   - `MODE=live`
   - `ADMIN_PASSWORD=` at least 10 characters
   - `WHATSAPP_PROVIDER=baileys`
2. Run `npm install`, then `npm start`.
3. Open http://localhost:3000/link and sign in. The **WhatsApp** box shows a QR code.
4. On the bot's phone, open WhatsApp, go to **Settings > Linked devices > Link a device**, and scan the code. The box turns green and shows the number.
5. From another phone, send `Hi` to the bot's number. It should welcome you.

The bot answers only while `npm start` is running and the computer is on and online. The bot's phone must go online at least once every 14 days, or WhatsApp unlinks it.

To keep it running all the time, use a host that keeps the program running (a small server, not "serverless" functions) and has a disk that is **not wiped** on restart. Set `DATA_DIR` to that disk.

| Problem | Likely cause |
|---|---|
| No QR code, "Trying again..." | The computer is offline, or WhatsApp is refusing the connection. Wait a minute |
| The QR code keeps changing | That is normal. Each one lasts less than a minute |
| It asks for a new QR code | The bot was unlinked on the phone. Scan again |
| "WhatsApp is not linked yet" when sending | Scan the QR code first |

## Option B: Meta's WhatsApp Cloud API

### 1. Ask the person handling the API for these

| Ask for | Goes in `.env` as |
|---|---|
| Access token. Ask for a **permanent** one, because the temporary ones stop working within about a day | `WHATSAPP_TOKEN` |
| Phone number ID. This is a long number, not the phone number itself | `WHATSAPP_PHONE_NUMBER_ID` |
| App secret | `WHATSAPP_APP_SECRET` |
| Name and language code of the approved template (step 4) | `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG` |

You make up two yourself: `WHATSAPP_VERIFY_TOKEN` (any long word) and `ADMIN_PASSWORD` (at least 10 characters, for the team page).

Keys are like passwords. Don't put them in a group chat, in the video or on GitHub.

### 2. Fill in `.env`

Make a copy of `.env.example`, name it `.env`, and fill in the values. Set `MODE=live` and `WHATSAPP_PROVIDER=meta`.

Run `npm install`, then `npm start`. If something is missing, it stops and tells you which one.

### 3. Put it online and connect the webhook

WhatsApp must be able to reach the bot, so it needs a public `https://` address. Any host that runs Node.js 22.18 or newer will do.

- Build command: `npm install`. Start command: `npm start`
- Put the `.env` values in the host's settings page. Don't upload the `.env` file.
- Set `DATA_DIR` to a disk that is **not wiped** on restart. On many free plans it is wiped, and you would lose the families and prices.

Then, in the WhatsApp settings of the Meta app:

1. Webhook address: `https://YOUR-ADDRESS/webhook`
2. Verify token: the same word as `WHATSAPP_VERIFY_TOKEN`
3. Subscribe to the **messages** field

### 4. Get the weekly message approved

WhatsApp lets a business write freely only within 24 hours of the person's last message. A weekly tip is usually later than that, so it needs an approved template. Ask for this early, because approval takes time.

Body of the template, with one blank:

```
Your weekly food tip from Calabar Food Tips:
{{1}}
Did this help? Reply YES or NO.
```

Without it, the bot still answers everyone who writes to it. Only tips to families who have been quiet for 24 hours will fail, and the team page says so.

| Problem | Likely cause |
|---|---|
| The webhook is not accepted | The verify token is different in the two places |
| No reply to `Hi`, and the host's log shows nothing | The app secret or phone number ID is wrong, or **messages** is not subscribed |
| "WhatsApp refused the message" | Read the reason after it. Often the token has expired, or the phone is not on the test number's allowed list |

## Try it, either way

1. From your own phone, send `Hi` to the bot's number. It should welcome you.
2. Send `JOIN`. The team page should show 1 family.
3. Enter real prices, check the tip and press Send.

(The team page is the stand-in backend's for now. The real backend will have its own.)

To try made-up prices on the **team's own phones**, set `SEND_EXAMPLES_LIVE=yes`. Set it back to `no` before any family joins.

## Using another provider

Write a function that returns a `WhatsApp` (what it must do is listed in `bot/src/whatsapp.ts`), and add it to `createWhatsApp()` in the same file. Its key names go in `bot/src/config.ts`. Nothing else changes.

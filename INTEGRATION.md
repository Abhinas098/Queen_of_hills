# Integrating Softynex Print Agent

This guide is for engineers adding silent printing to a project: both the screens your users see and
the API behind them. Your app does the thinking; the agent is a dumb pair of hands next to the printer.

A browser cannot choose a printer, and a server in the cloud cannot reach a printer in a shop. So a
small app runs on each counter, holds a connection open to your server, and prints what it is told.

```
your screens  ──▶  your server  ──▶  Print Agent (counter)  ──▶  USB / network / Bluetooth printer
                        ▲                      │
                        └──── printed/failed ──┘
```

**Your browser code never talks to the agent.** Everything goes through your server, so printing
works from a phone, from another shop, or from a laptop that has never seen the printer.

**What the agent knows:** which printers are attached, and how to draw and send a receipt.
**What the agent never knows:** what a receipt, a bill or a kitchen ticket is. That is yours.

---

# Part 0 — Decide these first

| Question | Answer in your project |
|---|---|
| What is a "counter"? | One device with printers. A shop can have many. |
| What can be printed? | A list of *uses* you define: `receipt`, `kitchen`, `invoice`, `label`… |
| Who may connect a counter? | Usually a manager. The agent itself has no user login. |
| Who may print? | Your own permissions, checked before you make a job. |

The agent stores none of this. It sends you a list of printers with ids; **you** store "use X prints
on printer id Y".

---

# Part 1 — Your screens

Three places in your app. Everything below calls **your own API**, never the agent.

## 1.1 Setting up a counter

Put this where a shop is managed (a settings tab for the store). It needs:

| Control | What it does |
|---|---|
| **Add counter** | Name it ("Counter 1"), then show the connection link |
| **Connection link + QR** | `https://your-app.example/?code=ABCD2345` with a Copy button, and the same string as a QR code |
| **Online / Offline** | Green when the agent was seen in the last minute |
| **Printer use** | Which printer prints what (see 1.2) |
| **Connect another device** | A fresh code for the same counter, if the PC is replaced |
| **Remove** | Kills the token; that device stops at its next call |

Refresh the list every few seconds while the screen is open, so "Online" appears on its own once the
person finishes connecting.

```jsx
// one field, not two: the agent pastes this whole string
const link = `${window.location.origin}/?code=${code}`;

<QRCode value={link} />
<TextField value={link} readOnly />
<Button onClick={() => navigator.clipboard.writeText(link)}>Copy</Button>
```

Two traps worth a warning on screen:

- If the manager opened your app on `localhost`, the link says `localhost` and will not work on the
  counter. Show the network address instead.
- Over the internet the link must be `https://`. The agent refuses plain `http://` unless the host
  is a private address (`10.x`, `192.168.x`, `172.16–31.x`) or localhost.

## 1.2 Choosing what each printer prints

The agent sends you the printers it can reach. Your screen maps them to your own uses:

```
Receipt         →  [ Billing        ▾ ]
Kitchen ticket  →  [ Do not print   ▾ ]
```

- Offer "Do not print" for every use, so a counter can have a printer that nothing prints to.
- When a counter has exactly one printer, assign your main use automatically. Most shops then need
  no setup at all.
- When a printer disappears from the agent's list, drop the uses pointing at it.

Keep **where the printer is** (agent) apart from **what it prints** (your app). That is what makes
the agent reusable: it has no idea what a "receipt" is.

## 1.3 Printing from the app

After the document is saved, ask your server for a print job and follow it. Printing must never be
able to fail a sale, so make the job in a **separate request**.

```js
// 1. ask for the print
const job = await post('/printing/jobs', { saleId, counterId, auto: true });

// 2. follow it until it settles (about 20 seconds at most)
let now = job;
while (['queued', 'claimed'].includes(now.status)) {
  await sleep(700);
  now = await get(`/printing/jobs/${job.id}`);
}
```

What to show the cashier:

| Status | Message |
|---|---|
| `queued` | Sending to the counter… |
| `claimed` | Printing… |
| `sent` | Sent to the printer |
| `failed` | The printer did not take it: *reason* |
| `unknown` | Not sure if it printed. Check the printer |
| `expired` | The counter did not pick it up |

Rules that keep a counter moving:

- **Remember the counter per device**, in `localStorage`, keyed by shop. Ask only the first time, and
  only when the shop has more than one counter.
- Always keep a **Print** button, not just automatic printing. Paper tears, printers jam.
- Allow reprinting as often as needed; your server marks later copies as duplicates.
- When no agent is online, fall back to the browser's print dialog so the counter is never stuck.

```js
const counterId = localStorage.getItem(`print-counter-${siteId}`);
```

## 1.4 Print history

A small table in the same settings screen: document number, status, counter, who printed, when. It
is the first thing anyone looks at when a shop says "the bill did not print", and it costs you one
query.

## 1.5 The API your screens need

This is the shape SRMS uses. Copy it or rename it; nothing here is seen by the agent.

| Call | Purpose |
|---|---|
| `GET /printing/overview?siteId=` | Counters, their printers, assignments, and the uses you support |
| `POST /printing/counters` | Add a counter |
| `POST /printing/counters/:id/pair-code` | A fresh one-time code |
| `PUT /printing/counters/:id/assignments` | `{ receipt: "<printerId>", kitchen: null }` |
| `POST /printing/counters/:id/remove` | Kill the token |
| `PUT /printing/settings` | Automatic printing on or off, per shop |
| `POST /printing/jobs` | Make a print job; returns the job |
| `GET /printing/jobs/:id` | Follow one job |
| `GET /printing/jobs?siteId=` | History |

---

# Part 2 — The connection flow

1. A manager adds a counter. You make a one-time code (8 characters, 10 minutes) and show the link.
2. The person opens the agent on the counter and pastes the link, or scans the QR code.
3. The agent calls `POST /pair` and from then on holds a long-lived token.

Rules the agent follows, so your server can rely on them:

- A code works **once**. Give a fresh code for a second device.
- **A counter is one device.** Pairing a new device to a counter must wipe that counter's printers,
  because the printers belonged to the old machine. Two tills printing at the same time are two
  counters, not one.
- On **401** the agent erases its token and asks to be connected again. Use that to kill a device.

---

# Part 3 — The four calls (server ↔ agent)

All paths sit under **`/api/v2/print-agent`** (this prefix is fixed in the agent; route it to your
own handler if your API lives elsewhere). Every call except `pair` sends:

```
Authorization: Agent <token>
```

## `POST /pair`

```jsonc
// request
{ "code": "ABCD2345", "platform": "windows", "device": "BILLING-PC", "version": "0.6.0" }
// response 201
{ "token": "…", "counter": "Counter 1", "store": "Main Street", "printers": [], "rev": 1 }
```

`platform` is `windows`, `android` or `macos`. `counter` and `store` are only shown in the agent.

## `GET /next?rev=<n>`

The heart of it. **Hold the request open** (the SRMS server waits up to 25 s) and answer as soon as
there is something. The agent gives up after 45 s and asks again, so an idle counter costs you one
open request, not a loop of them.

| Answer | Meaning |
|---|---|
| `{}` | Nothing happened. The agent asks again at once. |
| `{ "job": { "id", "printer", "blocks" } }` | Print this. |
| `{ "config": { "counter", "store", "printers", "rev" } }` | Settings changed; the agent stores them and asks again with the new `rev`. |

`rev` is a counter you raise whenever that counter's settings change. The agent sends the `rev` it
has; if yours is different, answer with `config` instead of waiting.

If you cannot hold requests open, answer `{}` at once and the agent will poll about once a second.
It works, but it is heavier on your server.

### What the agent does with your answer

Read this before writing the handler. Every row is a thing the agent does on its own.

| Your answer | The agent |
|---|---|
| `config` **with** `printers` | Replaces its whole list with yours |
| `config` **without** `printers` | Replaces its list with an **empty** one |
| `config` with the same `rev` it sent | Asks again at once; nothing changes |
| `job` | Prints it, then posts the result |
| `{}` | Asks again |
| **401** on `GET /next` | **Erases its token and asks to be connected again** |
| 4xx other than 401 | Shows the message, keeps the token, retries |
| 5xx, a timeout, no network | Waits and retries, doubling up to 15 s |

Two rules follow from that table:

- **Send the stored printers in every `config`.** The agent's list is a copy of yours, never the
  other way round.
- **Use 401 only when the token is truly dead.** A database hiccup, a restart, an expired session of
  your own, a wrong route: answer **500**, not 401, or the counter unpairs itself.

## `PUT /printers`

The agent sends everything attached to the device whenever the user saves a printer.

```jsonc
{ "printers": [
  { "printerId": "7ae64829-88a0-…", "name": "Billing",
    "connection": "installed", "target": "POS-80-Series",
    "method": "driver", "dots": 576, "cut": true, "drawer": false }
] }
```

Store the list as it comes and keep your use → `printerId` mapping beside it.
`printerId` is made by the agent the first time and never changes.

## `POST /jobs/:id/result`

```jsonc
{ "status": "sent" }                                   // it went to the printer
{ "status": "failed", "error": "The printer is off" }  // show this to the user
```

The agent repeats a result until it is accepted, so answer **200** for a job you have already
closed. `sent` means the printer took the bytes, not that paper came out: USB spoolers and Bluetooth
rarely say more than that.

---

# Part 4 — A printer

| Field | Notes |
|---|---|
| `printerId` | Made by the agent. Your mapping key. |
| `name` | Typed by the user: "Billing", "Kitchen". |
| `connection` | `installed` (in the OS), `usb`, `bluetooth`, `lan` |
| `target` | Printer name for `installed`, device id for `usb`/`bluetooth`, IP for `lan` |
| `method` | `driver`, `raster`, `columns` |
| `dots` | Printable width: `576`/`512` for 80 mm, `384` for 58 mm |
| `cut`, `drawer` | Cut the paper, kick the cash drawer |

- `driver` prints through the OS driver and works only with `installed`. Cut and drawer are then the
  printer's own settings, not ours.
- `raster` is ESC/POS `GS v 0`, the normal choice. `columns` is ESC/POS `ESC *` for older printers.
- `lan` prints to TCP port 9100.

Validate on your side too: `lan` needs a real IPv4 address, and `driver` needs `installed`.

---

# Part 5 — A receipt

A receipt is a list of blocks drawn top to bottom. The agent turns them into one black and white
image, so every printer gives the same result, including ₹ and Indian languages. You never send
ESC/POS yourself.

| Block | Fields |
|---|---|
| `text` | `text`, `align` (`left`, `center`, `right`), `size`, `weight` |
| `row` | `left`, `right`, `size`, `weight` — left wraps, right stays on one line |
| `rule` | `strong: true` for a solid line instead of dashes |
| `logo` | `url`, `fallback` (text used when the image cannot be fetched) |
| `qr` | `data`, `size` |
| `barcode` | `data` (Code 128), `size` |
| `space` | `height` |

`size` and `weight` read like the web: 24 is body text, 34 a big total; 500 is normal, 800 is bold.
Sizes are written for 80 mm and shrink by themselves on 58 mm paper.

```json
[
  { "type": "logo", "url": "https://cdn.example/logo.png", "fallback": "CHAI CHUN" },
  { "type": "text", "text": "Main Street", "align": "center", "size": 22 },
  { "type": "rule" },
  { "type": "row", "left": "Bill no.", "right": "INV001", "weight": 800 },
  { "type": "text", "text": "दार्जिलिंग चाय", "weight": 700 },
  { "type": "row", "left": "2 × ₹500.00 · GST 5%", "right": "₹1,050.00", "size": 22 },
  { "type": "rule", "strong": true },
  { "type": "row", "left": "TOTAL", "right": "₹2,782.50", "size": 34, "weight": 800 },
  { "type": "qr", "data": "upi://pay?pa=shop@bank&am=2782.50" },
  { "type": "text", "text": "Thank you. Visit again!", "align": "center", "weight": 700 }
]
```

Build these **on the server**, not in the browser, so a receipt printed from a phone looks the same
as one printed from the till. Keeping one builder also lets the same blocks feed a screen preview.

---

# Part 6 — Jobs: the rules that save you

The agent will never print the same job twice, even if the network dies mid-print. The rest is your
server's job:

| Rule | Why |
|---|---|
| A job that no agent takes within **2 minutes** becomes `expired` | A printer switched on later must not spit out old bills |
| Taken but no result within **60 seconds** becomes `unknown` | Never reprint it by itself; let a person decide |
| Print automatically **once** per document per use | Enforce with a unique index, not with a check |
| Mark later copies as duplicates | Add a "DUPLICATE" block so a reprint is not mistaken for the original |
| Keep the printer inside the job | The job stays printable even if settings change |

Suggested statuses: `queued → claimed → sent | failed`, plus `unknown` and `expired`.

---

# Part 7 — The smallest server that works

```js
import express from 'express';
const app = express.Router();
const counters = new Map();           // token -> { id, name, store, printers, rev }
const queue = new Map();              // counterId -> job[]
const waiting = new Map();            // counterId -> resolve[]

const wake = (id) => (waiting.get(id) ?? []).forEach((go) => go());

app.post('/pair', (req, res) => {
  const counter = useCode(req.body.code);           // yours: one-time, 10 minutes
  const token = crypto.randomBytes(32).toString('base64url');
  counters.set(token, counter);                     // store the HASH in a real build
  res.status(201).json({ token, counter: counter.name, store: counter.store, printers: counter.printers, rev: counter.rev });
});

app.use((req, res, next) => {
  const counter = counters.get((req.get('authorization') ?? '').replace('Agent ', ''));
  if (!counter) return res.status(401).json({ message: 'This device is not connected' });
  req.counter = counter;
  next();
});

app.get('/next', async (req, res) => {
  const { id } = req.counter;
  const answer = () => {
    if (Number(req.query.rev) !== req.counter.rev) return { config: { ...req.counter } };
    const job = (queue.get(id) ?? []).shift();
    return job ? { job } : null;
  };
  const now = answer();
  if (now) return res.json(now);
  await new Promise((go) => {
    const timer = setTimeout(go, 25000);
    waiting.set(id, [...(waiting.get(id) ?? []), () => (clearTimeout(timer), go())]);
    res.on('close', go);
  });
  res.json(answer() ?? {});
});

app.put('/printers', (req, res) => {
  req.counter.printers = req.body.printers;
  req.counter.rev += 1;
  res.json({ ok: true });
});

app.post('/jobs/:id/result', (req, res) => {
  record(req.params.id, req.body);                  // yours
  res.json({ ok: true });
});
```

To print: push `{ id, printer, blocks }` onto that counter's queue and call `wake(counterId)`.

In production, wake the waiting request from wherever the job is made. SRMS watches the jobs
collection with a MongoDB change stream, so it works even with several API processes; a Redis
pub/sub channel does the same job.

---

# Part 8 — Security

- Keep only a **hash** of the token (SHA-256 is enough; it is random, not a password).
- Scope every agent call to its own counter. An agent must never see another counter's jobs.
- Rate-limit `POST /pair` (SRMS allows 10 a minute).
- Removing a counter must clear its token, so the device stops at its next call.
- The agent keeps its token in the Windows credential store, the macOS keychain or Android's
  encrypted storage.

---

# Part 9 — What the person at the counter does

Connect with the link, then a Printers list: Add a printer, pick the paper and method, Test print,
"Did it print correctly?", Save. Nothing else, ever.

Make the agent start with the device: it installs with a Windows startup entry and sits in the tray;
on Android it runs as a foreground service and needs battery optimisation turned off.

---

# Part 10 — Checklist

**Server**
- [ ] Counter record with a one-time code and a token hash
- [ ] The four endpoints under `/api/v2/print-agent`
- [ ] `GET /next` held open, and woken when a job appears
- [ ] `rev` raised on every settings change
- [ ] Printers stored as sent, with your own use → `printerId` mapping
- [ ] Jobs with expiry, an unknown state and once-only automatic printing
- [ ] Receipt blocks built on the server

**Screens**
- [ ] Add counter, connection link and QR, Online/Offline, Remove
- [ ] Which printer prints what, with "Do not print"
- [ ] Automatic printing on or off per shop
- [ ] Print button, status and reprint wherever documents are made
- [ ] Fallback to the browser print dialog when no agent is online
- [ ] Print history with failures

---

# Part 11 — When something does not work

**Remember the one rule: the server owns the printer list, not the agent.** The agent saves what the
user typed, then replaces it with whatever the next `config` carries. So if your server does not
store the list and send it back, the agent's Printers page empties by itself.

| What the user sees | Almost always |
|---|---|
| Printers page **goes empty** after Save | `PUT /printers` was not stored, or `config` was sent back without a `printers` key. Send the saved list in `config.printers` and in the `pair` answer. |
| Printers vanish **after a server restart** | They were kept in memory. Put them in the database, next to the counter. |
| Printers vanish **now and then** | `rev` is compared wrongly, so `config` is sent on every poll with a stale or empty list. `req.query.rev` is a **string**: compare `Number(req.query.rev) !== counter.rev`. |
| Printers belong to another machine | A counter is one device. Pairing a new device must clear that counter's printers and its mapping. |
| The agent keeps asking in a tight loop | Same `rev` mistake. After the agent sends the `rev` you gave it, answer `{}` or a job, not `config` again. |
| Agent says **Offline** or "Cannot reach the server" | The link host is not reachable from the counter (`localhost` in the link), the certificate is not trusted, or `GET /next` returns 404 or 5xx. The path must be exactly `/api/v2/print-agent/...`. |
| The agent asks to be connected again, by itself | Something answered **401**. The agent erases its token on 401, so never use 401 for "token is valid but you may not do this". |
| Two counters fight; one keeps dropping out | Both devices were paired to the **same** counter. The newest token wins; the older device gets 401. Make one counter per device. |
| Nothing prints, but the status says `sent` | The job went to the printer and the printer stayed quiet: wrong `target`, the printer is off, or `dots` does not match the paper. Try `Test print` from the agent, then the other print method. |
| The print starts only after 25 seconds | Nothing woke the waiting `GET /next`. Call your wake-up from wherever the job is made. |
| The same receipt prints twice | Two jobs were made. The agent never repeats a job; make automatic printing once per document with a unique index. |

Three checks that find most of it in a minute:

1. Save a printer in the agent, then read your own database. Is the list there?
2. Call `GET /api/v2/print-agent/next?rev=0` with that counter's token. It must answer `config`
   **with the printers you just stored**.
3. Call it again with the `rev` it gave you. It must now wait, not answer `config` again.

---

# Part 12 — Testing without a printer

`tool/fake_printer.py` listens on port 9100, decodes what arrives and writes it out as a `.pbm`
image, so you can see the receipt exactly as the printer would.

```
python3 tool/fake_printer.py /tmp          # then point a 'lan' printer at 127.0.0.1
```

A working example is the SRMS codebase:

| Part | Where |
|---|---|
| Counters, jobs, agent API | `server/src/features/printing/` |
| Invoice data turned into blocks | `server/src/features/retail/receipt-layout.js` |
| Counter setup and printer use screen | `client/src/views/organization/printing/` |
| Print button and job following | `client/src/components/print/CounterPrint.jsx` |

---

# Part 13 — Builds

`flutter build apk --release`, `flutter build windows --release`, `flutter build macos --release`.
Pushing a tag that starts with `v` builds all three in GitHub Actions; the Windows installer is made
with Inno Setup. Installers are unsigned today, so Windows shows a warning on the first install.

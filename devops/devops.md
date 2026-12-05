# ServeOps — VPS DevOps Guide

Live server: `res.tallyaddons.in` (tenants: `*.res.tallyaddons.in`)
VPS OS: **AlmaLinux 8.10** (RHEL-family — uses `dnf`, `wheel`, `firewalld`, not `apt`/`sudo`/`ufw`)
VPS IP: `103.108.220.57`
SSH user: `deploy` (sudo via `wheel` group)
App location on VPS: `/home/deploy/serveops` (lowercase — see "Errors" for why this matters)
Process manager: PM2, app name `"Restaurant Management Software"`
Web server: Nginx (reverse proxy only — Node/Express does all the real work)
Database: MongoDB Atlas (unchanged from before — VPS just needed its IP whitelisted)
Previous host: cPanel (kept running as a dormant backup, not deleted)

This doc is written so a fresh session (or a teammate) can deploy this project to a brand-new VPS, or safely update the existing one, without re-discovering the mistakes made the first time.

---

## Part 1 — First-time VPS setup (from a blank AlmaLinux box)

Do these once, in order, on a brand-new server.

### 1.1 — Initial server access & security

```bash
ssh root@YOUR_VPS_IP
adduser deploy
usermod -aG wheel deploy          # AlmaLinux admin group is "wheel", not "sudo"
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy   # only if root has an SSH key set up
```

`adduser deploy` is a **one-time, whole-VPS setup step** — never repeat it for each new project. One `deploy` user manages the entire server; every project just gets its own folder underneath it (`~/serveops`, `~/xyz`, etc. — see `new-project-deployment.md`).

**If you ever forget the username:**
- Already logged in? `whoami` prints it.
- Locked out? Use your VPS provider's web-based console (root/VNC access in their dashboard) and run `ls /home/` — every real login user has a home folder listed there, `deploy` will be one of them.
- Best practice: save the VPS IP, `deploy`'s username, and its password somewhere safe (password manager) right after creating it, so you never need to rediscover it under pressure.

Firewall (AlmaLinux uses `firewalld`, not `ufw`):
```bash
dnf install -y firewalld           # may not be preinstalled on minimal images
systemctl enable --now firewalld
firewall-cmd --permanent --add-service=ssh
firewall-cmd --permanent --add-service=http
firewall-cmd --permanent --add-service=https
firewall-cmd --reload
firewall-cmd --list-all            # confirm ssh, http, https all listed
```

Verify the new user works before continuing:
```bash
exit
ssh deploy@YOUR_VPS_IP
whoami        # should print "deploy"
```

### 1.2 — Install the runtime (Node, PM2, Nginx, Certbot)

```bash
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo dnf install -y nodejs git
node -v       # must show v20.x — see Errors if it shows v10.x instead

sudo npm install -g pm2

sudo dnf install -y epel-release
sudo dnf install -y nginx certbot
sudo systemctl enable --now nginx

# Required on AlmaLinux — SELinux blocks Nginx from reaching Node otherwise
sudo setsebool -P httpd_can_network_connect 1
```

### 1.3 — Get the code onto the box

```bash
cd ~
git clone https://github.com/GAIN2002/serveops.git      # creates ~/serveops (lowercase!)
cd serveops
cd server && npm install
cd ../client && npm install       # use npm, not yarn — see Errors
cd ..
```

### 1.4 — Environment variables

`server/.env` is committed to git (private repo, so this is acceptable — see brain.md for the security tradeoff note), so it comes along with the clone automatically. Confirm it has:
```
MAIN_DOMAIN=errorpub.tallyaddons.in
ALLOWED_DOMAINS=errorpub.tallyaddons.in
```
Without this line, the main domain works but every tenant subdomain (`*.res.tallyaddons.in`) fails CORS silently. See `server/app.js`'s `isOriginAllowed()`.

**Online Orders (Zomato / Swiggy) and push notifications** — add to the VPS `server/.env` (this file is git-ignored, so it is edited on the VPS itself):
```
NODE_ENV=production
MULTI_TENANT=true                                   # the Dyno link needs company (multi-tenant) mode
PUBLIC_API_URL=https://errorpub.tallyaddons.in      # the address Dyno calls; optional in production (this is the default)
FCM_PROJECT_ID=...                                  # Firebase service account, for phone push notifications
FCM_CLIENT_EMAIL=...
FCM_PRIVATE_KEY=...                                 # copy the line exactly as it is in the working .env
```
Then `cd server && npm install` (firebase-admin) and `pm2 restart 0`. The log shows `[push] Firebase ready` and `[online-orders] Dyno link address: ...` on start.

### 1.5 — MongoDB Atlas — whitelist this VPS

```bash
curl -4 ifconfig.me     # get this VPS's public IP (use -4, see Errors for why)
```
Atlas dashboard → Network Access → Add IP Address → paste it.

### 1.6 — Build the frontend (and wire it in correctly)

```bash
cd ~/serveops/client
npm run build
mkdir -p ../server/dist
cp -r dist/* ../server/dist/
cd ..
ls server/dist        # must show index.html and assets/
```
**Critical:** `vite build` outputs to `client/dist`, but `server/app.js` only serves the frontend from `server/dist` (`path.join(__dirname, "./dist")`). Skipping the copy step means the site shows an "API is running" placeholder instead of the real app.

### 1.7 — Run it with PM2

```bash
cd ~/serveops/server
pm2 start ecosystem.config.js
pm2 logs "Restaurant Management Software" --lines 50
# look for: [AdminDB] Connected, MongoDB connected successfully, Server Running on http://0.0.0.0:5000
pm2 save
pm2 startup            # run the exact sudo command it prints
pm2 save               # run again after startup, to be safe
```

### 1.8 — Nginx reverse proxy

```bash
sudo nano /etc/nginx/conf.d/serveops.conf
```
```nginx
server {
    listen 80;
    listen [::]:80;
    server_name res.tallyaddons.in *.res.tallyaddons.in;
    client_max_body_size 30m;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
AlmaLinux note: config lives in `/etc/nginx/conf.d/*.conf` — there's no Debian-style `sites-available`/`sites-enabled`.
```bash
sudo nginx -t
sudo systemctl reload nginx
curl -4 -H "Host: res.tallyaddons.in" http://localhost/ping    # must use -4, see Errors
```

### 1.9 — DNS (in cPanel's Zone Editor, since the domain stays there)

Add two A records pointing at the VPS IP:
- `res.tallyaddons.in` → VPS IP
- `*.res.tallyaddons.in` → VPS IP (wildcard, required for tenant subdomains)

Verify: `ping res.tallyaddons.in` from your own PC should resolve to the VPS IP.

### 1.10 — Wildcard SSL certificate

```bash
sudo certbot certonly --manual --preferred-challenges dns -d "res.tallyaddons.in" -d "*.res.tallyaddons.in"
```
This pauses **twice**, each time asking you to create a DNS TXT record named `_acme-challenge.res.tallyaddons.in` with a given value.

**Do not press Enter until the record is actually created in cPanel.** Both TXT records share the same name but have different values — add them as two separate records, don't overwrite the first.

Then add the HTTPS server block to the same Nginx file:
```nginx
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name res.tallyaddons.in *.res.tallyaddons.in;

    ssl_certificate     /etc/letsencrypt/live/res.tallyaddons.in/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/res.tallyaddons.in/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;
    client_max_body_size 30m;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
server {
    listen 80;
    listen [::]:80;
    server_name res.tallyaddons.in *.res.tallyaddons.in;
    return 301 https://$host$request_uri;
}
```
```bash
sudo nginx -t && sudo systemctl reload nginx
```
**Renewal is manual** (not automatic) since this is a DNS-01 wildcard cert — repeat the certbot command before the printed expiry date. Put a calendar reminder ~10 days before expiry.

### 1.11 — Migrate old uploaded files (photos, documents)

Uploaded files (`server/uploads/`) are **not** part of git — they live only on disk. Moving to a new server means physically copying them across.

From the **old server's** terminal (cPanel Terminal, if available):
```bash
scp -r /path/to/old/server/uploads deploy@VPS_IP:~/serveops/server/
```
Verify counts match on both sides:
```bash
find /old/path/uploads -type f | wc -l
find ~/serveops/server/uploads -type f | wc -l
```
If they don't match, re-run the copy — don't move/rename folders around on the destination side more than necessary (see Errors — this is exactly how files got lost the first time).

---

## Part 2 — Errors we actually hit, and the fix (read before repeating this on a new box)

| # | Symptom | Real cause | Fix |
|---|---|---|---|
| 1 | `usermod: group 'sudo' does not exist` | AlmaLinux's admin group is `wheel`, not `sudo` | `usermod -aG wheel deploy` |
| 2 | `apt: command not found` | Wrong OS assumption — this VPS is AlmaLinux, not Ubuntu | Use `dnf` everywhere instead |
| 3 | `Failed to enable unit: firewalld.service does not exist` | Minimal image didn't have firewalld installed | `dnf install -y firewalld` first |
| 4 | `Permission denied` logging in as `deploy` | Mistyped password when creating the user (SSH shows no characters as you type) | `ssh root@IP`, then `passwd deploy` to reset it |
| 5 | `node -v` shows `v10.24.0` after installing Node 20 | AlmaLinux's own built-in "nodejs module" installed instead of NodeSource's | `dnf remove -y nodejs && dnf module reset nodejs`, then re-run the NodeSource setup script and reinstall |
| 6 | `nano: command not found` | Minimal image doesn't ship nano | `sudo dnf install -y nano` |
| 7 | `git clone` → "Password authentication is not supported" | GitHub disabled real account passwords for git years ago; repo is private | Generate a Personal Access Token (GitHub → Settings → Developer settings → Tokens classic, `repo` scope), use it as the password |
| 8 | `curl -H "Host: res.tallyaddons.in" http://localhost/ping` returns AlmaLinux's default 404 page | `curl localhost` resolved to IPv6 (`::1`) first, hitting a different default block than our IPv4-only Nginx config | Test with `curl -4 ...` to force IPv4; also added `listen [::]:80;`/`listen [::]:443 ssl;` to the real config for genuine dual-stack support |
| 9 | Certbot: "No TXT record found" after both DNS challenges | Pressed Enter through both prompts without actually creating either TXT record first | Redo the command; **stop and actually create the record in cPanel** before pressing Enter each time |
| 10 | `scp: .../uploads/: No such file or directory` | Destination folder didn't exist yet on the new server | `mkdir -p` the destination first — `scp` won't create it for you |
| 11 | `scp .../uploads/*` → "No such file or directory" | Shell wildcard `*` didn't expand as expected in that particular terminal | List each subfolder explicitly as separate arguments instead of relying on `*` |
| 12 | Uploaded photos 404 after migrating them, even though the files were confirmed on disk | **Real root cause, the big one:** PM2 was actually running the app from `/home/deploy/ServeOps/server/server.js` (capital) — a completely different folder than `/home/deploy/serveops` (lowercase) we'd been building in the whole time. Linux paths are case-sensitive, so these are two unrelated folders. | `pm2 delete "Restaurant Management Software"`, rename the stray capitalized folder aside (`mv ~/ServeOps ~/ServeOps_old_backup`, don't delete), then `cd ~/serveops/server && pm2 start ecosystem.config.js && pm2 save`. **Always verify with `pm2 show "<app name>"` → check `script path` uses the exact casing you expect.** |
| 13 | Some uploads worked, others 404'd, even after fixing #12 | Photos uploaded *during testing* went into whichever folder PM2 was actually serving from at that moment (the old capital-case one) — a casualty of issue #12, not a new bug | `cp -rn ~/ServeOps_old_backup/server/uploads/* ~/serveops/server/uploads/` to merge anything unique from the old folder into the correct one, without overwriting already-fixed files (`-n` = don't clobber existing files) |
| 14 | After a full disaster-recovery rebuild, `~/serveops/server/` only contained an `uploads` folder — `client`, `.git`, `node_modules`, `dist`, everything else gone | Never fully root-caused; likely an accidental destructive command run by hand while troubleshooting the uploads issue | Recovery: back up `uploads` (`mv ... ~/uploads_backup`), rename the broken folder aside, fresh `git clone`, restore `.env` (already in git), restore `uploads` from backup, reinstall deps, rebuild frontend, restart PM2 carefully — see Part 3 for the general "app broke, rebuild from scratch" recipe |

**Lesson carried into this doc:** whenever PM2, Nginx, or a file path "should" be working but isn't, the fastest diagnostic is almost always **"which exact absolute path is actually being used, right now"** — not "does the code look right." `pm2 show "<name>"` (check `script path` / `exec cwd`) and `nginx -T` (check the merged, actually-loaded config) tell the truth; assumptions about what folder something is "obviously" running from do not.

---

## Part 3 — Ongoing workflow: deploying a code update

`git pull` alone is never enough — it only updates source files. Rebuild/restart steps are still required:

```bash
cd ~/serveops
git pull
```

**If server code changed** (controllers, routes, models, `server/`):
```bash
cd server
npm install                                          # only needed if package.json changed
pm2 restart "Restaurant Management Software"
```

**If client code changed** (React components, pages, `client/`):
```bash
cd client
npm install                                          # only needed if package.json changed
npm run build
cp -r dist/* ../server/dist/
```
No PM2 restart needed for frontend-only changes — Express serves the new static files immediately.

**After any update, always verify:**
```bash
pm2 show "Restaurant Management Software"    # confirm script path is /home/deploy/serveops/server/server.js
pm2 logs "Restaurant Management Software" --lines 30    # confirm no red errors, DB connected
curl -I https://res.tallyaddons.in/ping
```

---

## Part 4 — How to test whether the site is actually online

Quick checks, in order of how much they prove:

**1. Is the process running at all?**
```bash
pm2 list
```
Look for `"Restaurant Management Software"` with `status: online`. `errored` or missing entirely means it's down.

**2. Is Node actually responding, bypassing Nginx entirely?**
```bash
curl -I http://127.0.0.1:5000/ping
```
`200 OK` means Node itself is healthy, regardless of Nginx/DNS/SSL.

**3. Is Nginx correctly proxying to it?**
```bash
curl -4 -H "Host: res.tallyaddons.in" http://localhost/ping
```
(Use `-4` — plain `curl localhost` can hit IPv6 and give misleading results, see Error #8.)

**4. Is the whole public path working (DNS + SSL + Nginx + Node)?**
```bash
curl -I https://res.tallyaddons.in/ping
```
From your own PC, not the VPS. `200 OK` with a valid certificate (no `-k` needed) means everything end-to-end works.

**5. Is DNS actually pointing here** (in case cPanel's old IP is still cached somewhere)?
```bash
ping res.tallyaddons.in
```
Compare the resolved IP against the VPS IP (`103.108.220.57`).

**6. Real-world proof** — open the site in an actual browser (prefer Incognito/Private mode to rule out cache) and log in.

---

## Part 5 — Checking how many projects/apps are on this VPS

This VPS currently only hosts ServeOps, but if more get added later:

**All PM2-managed processes:**
```bash
pm2 list
```
Each row is one running app, with its own name, status, memory, and uptime.

**All Nginx site configs** (roughly = number of distinct domains being served):
```bash
ls /etc/nginx/conf.d/
```
Each `.conf` file there is a separate site/domain configuration.

**What's actually listening on network ports:**
```bash
sudo ss -tlnp
```
Shows every process with an open port — useful for spotting port conflicts if a second app tries to use the same port `5000`.

**When deploying a brand-new second project on this same VPS later:**
- Give it a different PM2 app name (so `pm2 list`/`pm2 restart` can target it specifically)
- Give it a different port (e.g. `5001`, not `5000` — already taken by ServeOps)
- Give it its own `/etc/nginx/conf.d/<newproject>.conf` file with its own `server_name`
- Test it independently with the same Part 4 checklist, scoped to its own port/domain, before touching DNS

---

## Part 6 — Rollback plan

cPanel is being kept online (not deleted) specifically as a rollback safety net. If the VPS ever needs to be abandoned in an emergency:
1. In cPanel's Zone Editor, change the `res.tallyaddons.in` and `*.res.tallyaddons.in` A records back to the old cPanel IP.
2. Start the Node app again in cPanel's "Setup Node.js App" interface if it was stopped.
3. DNS propagation takes a few minutes; both old and new servers share the same MongoDB Atlas database, so there's no data conflict either direction during the switch.

Only delete anything on cPanel after the VPS has run stably under real traffic for at least 1-2 weeks.

---

## Part 7 — Decommissioning cPanel (once fully confident in the VPS)

**Never delete or cancel the cPanel account/hosting package itself — even after the VPS has proven stable for weeks.** cPanel is doing three separate jobs, and only one of them is "hosting ServeOps":

1. **DNS management** (Zone Editor) — the only access point to `res.tallyaddons.in`'s DNS, since there's no direct registrar access. Needed forever, regardless of where the app actually runs.
2. **Email** — `noreply@tallyaddons.in` / `mail.tallyaddons.in` (SMTP) runs through this same account.
3. **Other unrelated projects** on the same cPanel account: `edu.tallyaddons.in`, `lead2amc.tallyaddons.in`, `dashboard.tallyaddons.in`, `upload.tallyaddons.in`. Deleting the account or hosting plan would take all of these down too.

**What's actually safe to stop, once confident (after 1-2 weeks of stable VPS traffic):**
- cPanel → **"Setup Node.js App"** → find the `res.tallyaddons.in` entry specifically → **Stop App** (fully reversible — doesn't delete anything)
- Optionally, delete just that one app entry — never the account, never the domain, never anything else

**Optional, even later, only to free disk space:**
- Download a zip backup of `/home/tallyadd/res.tallyaddons.in/` via File Manager first
- Then delete just that one folder

**Never touch:** the cPanel account/hosting subscription, the Zone Editor/DNS records (they now correctly point at the VPS — leave them), or anything under the other domain folders (`edu.`, `lead2amc.`, `dashboard.`, `upload.`).

# Deploying a NEW, second project on the same VPS

This VPS currently hosts only ServeOps (`res.tallyaddons.in`). This doc covers how to add a completely separate project — e.g. one called `xyz` — onto the **same VPS** later, without touching or conflicting with ServeOps in any way.

See `devops.md` for the original ServeOps deployment (the first project on this box) and the list of errors hit along the way — read that first if anything below is unclear, since this doc assumes that context.

---

## The core idea

Every project on a shared VPS needs its own:
- **Folder** (e.g. `~/xyz`, never inside `~/serveops`)
- **Port** (ServeOps already owns `5000` — pick `5001`, `5002`, etc. for anything new)
- **PM2 process name** (so `pm2 list` / `pm2 restart` can target one project without touching the other)
- **Nginx config file** in `/etc/nginx/conf.d/` (so each domain routes to its own port)

Nothing else needs to be shared or duplicated — one Nginx installation and one PM2 daemon happily run many independent projects side by side.

---

## Step by step: deploying `xyz`

### 1. Decide the domain/subdomain
E.g. `xyz.tallyaddons.in`, or an entirely different domain if `xyz` isn't part of `tallyaddons.in`.

Only add a **wildcard** DNS record (`*.xyz`) if `xyz` itself needs per-client subdomains, the way ServeOps does for tenants. Most single projects won't need this — skip it unless you know you do.

### 2. DNS — in cPanel's Zone Editor
Same place as before (this is the one thing that doesn't change no matter how many projects you add — DNS always goes through cPanel's Zone Editor since that's the only DNS access available):
- A record: name `xyz`, value = **this VPS's IP** (`103.108.220.57`)

### 3. Get the code onto the VPS, in its own folder
```bash
cd ~
git clone <xyz-repo-url> xyz
```
Set up `xyz`'s own `.env`, run `npm install` for whatever it needs, build its frontend if it has one — same general pattern as ServeOps, but entirely within `~/xyz`.

**Give it a different port.** Whatever `xyz`'s server normally listens on, set it to something ServeOps doesn't already use — `5000` is taken, use `5001` or higher.

### 4. PM2 — separate process, separate name
Give `xyz` its own `ecosystem.config.js` (or just `pm2 start app.js --name "xyz-app"`), with a name that's clearly not `"Restaurant Management Software"`. This keeps `pm2 restart`, `pm2 logs`, etc. scoped correctly per project.
```bash
cd ~/xyz
pm2 start ecosystem.config.js     # or however xyz is meant to be started
pm2 save
```

### 5. Nginx — a new, separate config file
**Do not edit `/etc/nginx/conf.d/serveops.conf`.** Create a new file instead:
```bash
sudo nano /etc/nginx/conf.d/xyz.conf
```
```nginx
server {
    listen 80;
    server_name xyz.tallyaddons.in;

    location / {
        proxy_pass http://127.0.0.1:5001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
```bash
sudo nginx -t
sudo systemctl reload nginx
```

### 6. SSL — simpler this time, if `xyz` has no wildcard requirement
```bash
sudo certbot --nginx -d xyz.tallyaddons.in
```
This is the fully-automatic method (HTTP-01 challenge) — Certbot edits the Nginx config itself and sets up **automatic renewal**, unlike the manual DNS-01 wildcard dance ServeOps needed. Only fall back to the manual `--manual --preferred-challenges dns` method if `xyz` also needs a wildcard cert for its own subdomains.

### 7. Test independently before calling it done
Same checklist as `devops.md` Part 4, scoped to `xyz`:
```bash
curl -I http://127.0.0.1:5001/...          # Node itself, bypassing Nginx
curl -4 -H "Host: xyz.tallyaddons.in" http://localhost/...   # Nginx routing (use -4, see devops.md Error #8)
curl -I https://xyz.tallyaddons.in/...     # full public path
```
Then a real browser check, preferably Incognito.

---

## Sanity checks that both projects coexist cleanly

```bash
pm2 list
```
Should show **both** `"Restaurant Management Software"` and `"xyz-app"`, each `online`, independently.

```bash
ls /etc/nginx/conf.d/
```
Should show **both** `serveops.conf` and `xyz.conf` as separate files.

```bash
sudo ss -tlnp | grep -E ':5000|:5001'
```
Confirms two different Node processes are listening on two different ports, with no conflict.

**If anything about ServeOps looks different after adding `xyz`** (its port, its PM2 status, `res.tallyaddons.in` behaving oddly), stop and check — it means something in `xyz`'s setup accidentally touched shared config instead of staying in its own lane. Nothing about adding a second project should ever require editing `serveops.conf`, ServeOps's `.env`, or its PM2 entry.

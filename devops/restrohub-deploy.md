# RestroHub deploy: restrohub.tallyaddons.in

Project: `restrohub` | Domain: `restrohub.tallyaddons.in` | Port: `5010` | VPS: `103.108.220.57`
Repo: `https://github.com/Abhinas098/Queen_of_hills.git`, branch `main`

## 1. Domain (DNS)

cPanel Zone Editor me A record: `restrohub` -> `103.108.220.57`.
Apne PC se check: `nslookup restrohub.tallyaddons.in` me yahi IP aana chahiye.

## 2. Pehli baar server par

```bash
ssh deploy@103.108.220.57
node -v                 # 20 ya usse naya hona chahiye
ss -ltn | grep 5010     # kuch na aaye to port free hai
pm2 list                # "restrohub" naam pehle se nahi hona chahiye
cd ~
git clone https://github.com/Abhinas098/Queen_of_hills.git restrohub
```

Repo private ho to GitHub password ki jagah personal access token maangega.

Port 5010 busy ho to koi dusra free port lo aur use `server/.env` aur nginx file, dono me likho.

## 3. Database: wahi purana

Naya database nahi banana. `.env` ki database wali values **maujooda server ki `.env`** se aayengi, to
companies, users, menu aur bills sab wahi dikhenge. Pehle database ka backup le lo.

Agar purana server bhi chalta rahega (dono ek hi database par):

- `BACKGROUND_JOBS=false` is naye server par rakho, warna WhatsApp / email report do baar jayegi.
  Purana server band karne ke baad `true` karke restart karo.
- Live screen update (naya order turant dikhna) sirf usi server ke andar hota hai. Ek restaurant ke
  saare device ek hi domain par rakho.
- Dono par code ka version paas-paas rakho: dono usi data aur indexes ko use karte hain.

## 4. server/.env

```bash
cd ~/restrohub/server
cp <PURANE_APP_KA_FOLDER>/server/.env .env     # pm2 show <purana-app> me "exec cwd" folder batata hai
nano .env                                      # save: Ctrl+O, Enter | exit: Ctrl+X
chmod 600 .env
```

Purani file copy karne ke baad sirf ye lines badlo ya jodo:

| Key | Value |
|---|---|
| `PORT` | `5010` |
| `NODE_ENV` | `production` |
| `MAIN_DOMAIN` | `restrohub.tallyaddons.in` |
| `ALLOWED_DOMAINS` | `restrohub.tallyaddons.in` |
| `PUBLIC_API_URL` | `https://restrohub.tallyaddons.in` |
| `BACKGROUND_JOBS` | `false` jab tak purana server chal raha hai, warna `true` |

Database, `ADMIN_DB_NAME`, `JWT_SECRET`, `TALLY_API_KEY`, super admin aur provisioner wali lines waisi hi rehne do.
Purana server dusri machine par ho to file haath se banao: saari keys [`.env.example`](../server/.env.example) me hain.
`MAIN_DOMAIN` khali ya galat raha to app `restrohub` ko tenant samjhega aur "Tenant not found" dega.

### Uploads (logo, QR, banner, cheque, documents)

Ye files database me nahi, server ki disk par hoti hain. Same VPS par purana folder hi use karo:
`.env` me `UPLOADS_DIR=<PURANE_APP_KA_FOLDER>/server/uploads` (poora path). Purana app hatana ho to
pehle copy karo: `cp -a <PURANE_APP_KA_FOLDER>/server/uploads/. ~/restrohub/server/uploads/` aur
`UPLOADS_DIR` khali rakho.

## 5. Build aur start

```bash
cd ~/restrohub/server && npm ci --omit=dev
cd ~/restrohub/client && npm ci && npm run build
mkdir -p ../server/dist && cp -r dist/* ../server/dist/
cd ~/restrohub/server && pm2 start ecosystem.config.js && pm2 save
pm2 logs restrohub --lines 40
curl -I http://127.0.0.1:5010/ping
```

`client/.env` server par mat banao: web app apne hi domain ki API use karta hai.
Build "Killed" ho to: `NODE_OPTIONS=--max-old-space-size=3072 npm run build`.

Logs me `[AdminDB] Connected: ...` aur `MongoDB connected successfully` dikhna chahiye. Database na mile
to app band ho kar thodi der baad khud dobara try karta hai.

## 6. Nginx aur HTTPS

```bash
sudo cp ~/restrohub/devops/nginx/restrohub.conf /etc/nginx/conf.d/restrohub.conf
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d restrohub.tallyaddons.in
curl -I https://restrohub.tallyaddons.in/ping
```

502 aaye aur app chal raha ho (AlmaLinux SELinux): `sudo setsebool -P httpd_can_network_connect 1`.

Server par pehli baar PM2 laga ho tabhi: `pm2 startup` (jo line print kare wo chalao), phir `pm2 save`.
Is VPS par ServeOps pehle se chal raha hai, to ye ho chuka hona chahiye.

## 7. Login check

`https://restrohub.tallyaddons.in` kholo aur apne purane login se andar jao. Ek company me menu, tables,
logo aur ek test bill ka print check karo.

Har company ka apna subdomain (`abc.restrohub.tallyaddons.in`) zaroori nahi hai: main domain par login
email se company dhoond leta hai. Subdomain chahiye to DNS me `*.restrohub` record aur wildcard
certificate lagega (`devops/devops.md` wala manual DNS-challenge tarika), aur nginx `server_name` me
`*.restrohub.tallyaddons.in` jodna hoga.

## Har update

```bash
ssh deploy@103.108.220.57
cd ~/restrohub && git pull origin main
cd ~/restrohub/server && npm ci --omit=dev
cd ~/restrohub/client && npm ci && npm run build && cp -r dist/* ../server/dist/
pm2 restart restrohub
```

## .env badalne ke baad

`nano ~/restrohub/server/.env`, phir `pm2 restart restrohub --update-env && pm2 save`.

## Nginx badalne ke baad

`sudo nano /etc/nginx/conf.d/restrohub.conf`, phir `sudo nginx -t && sudo systemctl reload nginx`.

## Error dekhna

`pm2 list`, `pm2 logs restrohub --lines 50`, `sudo tail -n 50 /var/log/nginx/error.log`

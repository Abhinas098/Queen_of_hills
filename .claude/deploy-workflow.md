# Deploy Workflow — ServeOps Production & Staging

---

> **This repository deploys to restrohub.tallyaddons.in:** follow [devops/restrohub-deploy.md](../devops/restrohub-deploy.md).
> The sections below describe the other ServeOps deployments on the same VPS.

## Production Deploy (res.tallyaddons.in — PM2 id 0)

⚠️ Server must be on `main` branch. Run Step 0 only once if it was ever on `staging`.

```bash
# Step 0 — ONE TIME ONLY (switch branch if needed)
cd /home/deploy/serveops && git checkout main

# Step 1 — Pull latest main
cd /home/deploy/serveops && git pull origin main

# Step 2 — Install server deps (only if package.json changed)
cd /home/deploy/serveops/server && npm install

# Step 3 — Build client
cd /home/deploy/serveops/client && npm install && npm run build

# Step 4 — Copy build to server
cp -r /home/deploy/serveops/client/dist /home/deploy/serveops/server/dist

# Step 5 — Restart production
pm2 restart 0
```

---

## Staging Deploy (staging.tallyaddons.in — PM2 id 4)

```bash
# Step 1 — Pull latest staging
cd /home/deploy/ServeOps-Staging && git pull origin staging

# Step 2 — Install server deps (only if package.json changed)
cd /home/deploy/ServeOps-Staging/server && npm install

# Step 3 — Build client (MUST use empty API URL)
cd /home/deploy/ServeOps-Staging/client && npm install
VITE_APP_API_URL="" npm run build

# Step 4 — Copy build to server
rm -rf /home/deploy/ServeOps-Staging/server/dist
cp -r dist /home/deploy/ServeOps-Staging/server/dist

# Step 5 — Restart staging
pm2 restart 4 --update-env
```

---

## Key Rules

- **Never** run `pm2 restart 0` without first confirming `git pull origin main` succeeded in `/home/deploy/serveops`
- **Never** use `VITE_APP_API_URL=https://res.tallyaddons.in` for staging build — always empty string
- If `git pull` fails with "local changes would be overwritten": run `git stash` first, then pull
- If server crashes after restart: run `pm2 logs 0 --lines 30` immediately to find the error
- If new npm package added: always run `npm install` in `/home/deploy/serveops/server` before restart

---

## PM2 Process Map

| PM2 id | Name | Domain | Branch |
|---|---|---|---|
| 0 | Restaurant Management Software | res.tallyaddons.in | main |
| 4 | serveops-staging | staging.tallyaddons.in | staging |

# ServeOps Mobile — Developer Rules

Read this fully before you start. These rules keep the live project safe.

## 1. First-time setup (do once)

1. Clone the repo and go into it:
   ```bash
   git clone <repo-url>
   cd ServeOps
   ```
2. Switch to your branch:
   ```bash
   git checkout mobile-dev
   ```
3. Create your own `.env` file:
   ```bash
   cd mobile
   cp .env.example .env
   ```
   Then edit `API_BASE_URL` in `.env` to the server address you were given.
4. Install packages and run the app (Flutter must be installed — see `SETUP.md`):
   ```bash
   flutter pub get
   flutter run
   ```

## 2. Every working day

```bash
git checkout mobile-dev
git pull origin mobile-dev      # get the latest before you start
# ... work only inside the mobile/ folder ...
git status                      # check: every file must start with mobile/
git add mobile
git commit -m "clear message about what you changed"
git push origin mobile-dev
```

When your work is ready, tell the owner. The owner reviews and merges it.

## 3. Always do

- Work only on the `mobile-dev` branch. Check with `git branch` before you start.
- Change files only inside the `mobile/` folder.
- Stage your work with `git add mobile`.
- Write a clear commit message saying what you changed.
- Push only with `git push origin mobile-dev`.
- Run `git status` before every push and confirm every file starts with `mobile/`.

## 4. Never do

- **Never push to `main`.** Never merge into `main` yourself.
- **Never use `git add .` or `git add -A`.** They can pick up files outside `mobile/`.
- **Never edit anything in `server/` or `client/`.** If the app needs an API change, ask the owner.
- **Never commit a `.env` file** (see section 5).
- **Never commit keystores, keys or passwords** (`*.jks`, `*.keystore`, `key.properties`, any secret).
- **Never force-push** (`git push --force`).
- **Never delete branches.**
- **Never create other branches** without asking first.

## 5. Never commit a `.env` file

- A `.env` file holds your own local settings, such as the server address, and sometimes passwords or keys. It must stay on your computer only.
- It is already ignored by `mobile/.gitignore`, so a normal `git add mobile` will not pick it up. Do not bypass this with `git add -f`.
- Share settings only through `.env.example`, which has placeholder values and no real secrets.
- Before every push, run `git status`. If `.env` appears in the list, stop and tell the owner.
- If you committed one by mistake, do not try to remove it yourself with a force-push. Tell the owner straight away, because any secret inside it has to be changed.

## 6. If you are stuck or made a mistake

Do not try to fix it with force-push or by deleting things. Stop and tell the owner first.

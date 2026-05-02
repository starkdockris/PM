# WooCommerce Product Manager Engine

A Node.js + Express + vanilla HTML product manager that talks to your WooCommerce store via the REST API. Add / edit / delete products, manage variations, upload images, and keep a local audit trail of every price/stock change.

---

## 1. Quick Start

```bash
# 1. Go to project root
cd /app

# 2. Install dependencies (only first time, or after package.json changes)
yarn install            # OR: npm install

# 3. Configure env vars
cp .env.example .env
nano .env               # fill in WC_BASE_URL, keys, etc.

# 4. Start the app
sudo supervisorctl restart backend frontend
```

Open: `http://localhost:3000` (or your preview URL) → log in with `admin / admin123`.

---

## 2. Environment File

`.env` lives at the project root: **`/app/.env`**.
A documented template is at **`/app/.env.example`** — copy it and fill in the values:

```bash
cp /app/.env.example /app/.env
```

| Variable | Required | Where to get it |
|---|---|---|
| `WC_BASE_URL` | yes | Your WooCommerce site URL |
| `WC_CONSUMER_KEY` / `WC_CONSUMER_SECRET` | yes | WP Admin → WooCommerce → Settings → Advanced → **REST API → Add Key** (Read/Write) |
| `WP_USERNAME` / `WP_APP_PASSWORD` | yes (for image uploads) | WP Admin → Users → Profile → **Application Passwords** |
| `LOGIN_USERNAME` / `LOGIN_PASSWORD` | yes | Pick anything – this is the app login |
| `SESSION_SECRET` | yes | Random string, e.g. `openssl rand -hex 32` |
| `GOOGLE_CLIENT_ID` | optional | [Google Cloud Console](https://console.cloud.google.com/apis/credentials) |
| `ALLOWED_LOGIN_EMAIL` | optional | Only this Google email can log in |
| `ENFORCE_SAME_ORIGIN` | optional | `true` in production |

---

## 3. Run Commands

### A. Inside Emergent / supervisor (recommended)

```bash
# Status
sudo supervisorctl status

# Restart after .env or code changes
sudo supervisorctl restart backend         # Node Express on :8001
sudo supervisorctl restart frontend        # Reverse proxy on :3000
sudo supervisorctl restart backend frontend

# Tail logs
tail -f /var/log/supervisor/backend.out.log
tail -f /var/log/supervisor/backend.err.log
tail -f /var/log/supervisor/frontend.out.log
```

### B. Local / non-supervisor (any machine with Node 18+)

```bash
# 1. Install deps
yarn install                       # or: npm install

# 2. Run backend (serves API + static HTML)
node server.js                     # listens on PORT in .env (default 8001)

# 3. (Optional) run the reverse proxy
PORT=3000 PROXY_TARGET=http://localhost:8001 node proxy.js

# Or in one terminal each:
node server.js &
node proxy.js &
```

Open: `http://localhost:8001` (direct) — or `http://localhost:3000` (via proxy).

### C. Run the test suite

```bash
# Make sure backend is running first
pip install pytest requests
TEST_BASE_URL=http://localhost:8001 \
TEST_USERNAME=admin \
TEST_PASSWORD=admin123 \
  pytest /app/backend/tests/backend_test.py -v
```

---

## 4. URLs

| Page | Path |
|---|---|
| Login | `/login.html` |
| Dashboard (stats + recent activity) | `/index.html` |
| Products list (filter, bulk actions) | `/products.html` |
| Add / Edit product (9 tabs) | `/product-form.html` (or `/product-form.html?id=123`) |
| Product detail view | `/product-view.html?id=123` |
| Price / data history | `/history.html` |

---

## 5. Project Structure

```
/app/
├── server.js                 # Main Express server (API + static HTML)
├── proxy.js                  # Port 3000 reverse proxy → 8001
├── package.json
├── .env                      # Real credentials (gitignored)
├── .env.example              # Template
├── schemas/
│   └── productSchema.js      # Zod schema (all WooCommerce fields)
├── data/
│   └── history.json          # Local audit trail (auto-created)
├── logs/
│   └── app.log               # Server log file
└── public/                   # Static frontend
    ├── login.html
    ├── index.html
    ├── products.html
    ├── product-form.html
    ├── product-view.html
    ├── history.html
    ├── css/styles.css
    └── js/
        ├── app.js            # API client, sidebar, helpers
        └── product-form.js   # 9-tab form logic
```

---

## 6. Common Issues

| Symptom | Fix |
|---|---|
| `Could not load stats: fetch failed` on dashboard | `.env` has placeholder/invalid `WC_*` keys → set real values & `restart backend` |
| Login redirects in a loop | Browser blocked cookies or `SESSION_SECRET` is empty — set it & restart |
| Image upload fails with `Missing WordPress upload credentials` | Add `WP_USERNAME` + `WP_APP_PASSWORD` to `.env` |
| 401 on `/api/*` after login | Cookie wasn't set — confirm you're hitting the same hostname for login + API |

---

## 7. API Endpoints (cheat sheet)

```
GET    /api/health
GET    /api/auth/config           POST /api/auth/login          GET /api/auth/me
POST   /api/auth/google/token     POST /api/auth/logout
GET    /api/dashboard/stats       GET  /api/categories
GET    /api/products              GET  /api/products/:id
POST   /api/products              PUT  /api/products/:id        DELETE /api/products/:id
POST   /api/products/bulk         { action: publish|draft|delete, ids:[...] }
POST   /api/sku/generate
GET    /api/media                 GET  /api/media/:id           POST /api/media/upload (multipart)
GET    /api/history               DELETE /api/history
GET    /api/logs
```

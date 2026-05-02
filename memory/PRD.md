# WooCommerce Product Manager Engine - PRD

## Original Problem Statement
Build a `server.js` + HTML product manager engine that can add, edit, delete and manage all products in WordPress WooCommerce using REST API. Provide end-to-end frontend with all fields, plus full manager-level engine. Include local data history (price/stock changes) so old data is preserved.

## Tech Stack
- **Backend**: Node.js + Express (port 8001)
- **Frontend**: Vanilla HTML/CSS/JS (port 3000 → reverse proxy to 8001)
- **Validation**: Zod (`/app/schemas/productSchema.js`)
- **Auth**: Username/Password + Google OAuth (both supported)
- **History**: Local JSON file (`/app/data/history.json`)

## File Structure
```
/app/
├── server.js                 # Main Express server (all /api routes + static)
├── proxy.js                  # Port 3000 reverse proxy to 8001
├── package.json
├── .env                      # WC creds, session secret, login creds
├── schemas/productSchema.js  # Zod schema with all WC fields
├── data/history.json         # Local audit trail (price/stock changes)
├── public/
│   ├── login.html            # Login (password + Google OAuth)
│   ├── index.html            # Dashboard (stats + recent activity + logs)
│   ├── products.html         # Product list with filters/bulk actions
│   ├── product-form.html     # Add/Edit (9 tabs, all fields)
│   ├── product-view.html     # Product detail view
│   ├── history.html          # Price/data history audit trail
│   ├── css/styles.css
│   └── js/app.js             # API client + helpers + sidebar
│   └── js/product-form.js    # Form logic (all WC fields)
```

## Implemented Features
- **Auth**: Username/Password (admin/admin123) + Google OAuth (configurable)
- **Dashboard**: 6 stat tiles, recent activity, server logs
- **Products List**: search, filters (status/type/stock/featured/category/price), bulk publish/draft/delete, pagination
- **Product Form** (9 tabs): General, Pricing & Inventory, Content (key features, specs, FAQs), Images (upload + media library), Attributes & Variations, Categories & Tags, Shipping, SEO, Advanced
- **Product View**: full details with variations, images, SEO, FAQs, specs
- **Single + Bulk Delete** endpoints
- **SKU Auto-generator**: SD####S00 (simple) / SD####V## (variations)
- **Price History**: every create/update/delete recorded with diff (name, sku, regularPrice, salePrice, stockStatus, stockQuantity, status, featured)

## Endpoints
- `POST /api/auth/login`, `POST /api/auth/google/token`, `GET /api/auth/me`, `POST /api/auth/logout`, `GET /api/auth/config`
- `GET /api/products`, `GET /api/products/:id`, `POST /api/products`, `PUT /api/products/:id`, `DELETE /api/products/:id`
- `POST /api/products/bulk` (publish/draft/delete)
- `GET /api/categories`, `GET /api/media`, `GET /api/media/:id`, `POST /api/media/upload`
- `GET /api/dashboard/stats`, `GET /api/logs`
- `GET /api/history`, `DELETE /api/history`
- `POST /api/sku/generate`

## Configuration (set in /app/.env)
- `WC_BASE_URL`, `WC_CONSUMER_KEY`, `WC_CONSUMER_SECRET` (REQUIRED to talk to WooCommerce)
- `WP_USERNAME`, `WP_APP_PASSWORD` (REQUIRED for media uploads)
- `LOGIN_USERNAME`, `LOGIN_PASSWORD` (default: admin / admin123)
- `GOOGLE_CLIENT_ID`, `ALLOWED_LOGIN_EMAIL` (optional Google OAuth)
- `SESSION_SECRET`

## Backlog / Next Items
- Inline image cropping/resizing
- CSV import/export of products
- WebSocket-based live update notifications
- Visual rich-text editor for descriptions
- Restore deleted product from history
- Multi-user roles & granular permissions

const fs = require("fs");
const path = require("path");
const express = require("express");
const dotenv = require("dotenv");
const morgan = require("morgan");
const multer = require("multer");
const helmet = require("helmet");
const compression = require("compression");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const { OAuth2Client } = require("google-auth-library");
const { productSchema } = require("./schemas/productSchema");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8001;
const WC_BASE_URL = process.env.WC_BASE_URL;
const WC_CONSUMER_KEY = process.env.WC_CONSUMER_KEY;
const WC_CONSUMER_SECRET = process.env.WC_CONSUMER_SECRET;
const WP_USERNAME = process.env.WP_USERNAME;
const WP_APP_PASSWORD = process.env.WP_APP_PASSWORD;
const ENFORCE_SAME_ORIGIN = String(process.env.ENFORCE_SAME_ORIGIN || "false").toLowerCase() === "true";
const SESSION_SECRET = process.env.SESSION_SECRET || "dev-session-secret-change-me";
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const ALLOWED_LOGIN_EMAIL = (process.env.ALLOWED_LOGIN_EMAIL || "").toLowerCase();
// Always provide a working username/password so the admin is never locked out.
// Override via LOGIN_USERNAME / LOGIN_PASSWORD in .env.
const LOGIN_USERNAME = (String(process.env.LOGIN_USERNAME || "").trim()) || "admin";
const LOGIN_PASSWORD = (String(process.env.LOGIN_PASSWORD || "")) || "admin123";
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID || undefined);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 }
});

const dataDir = path.join(__dirname, "data");
const logDir = path.join(__dirname, "logs");
const logFile = path.join(logDir, "app.log");
const historyFile = path.join(dataDir, "history.json");
if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(historyFile)) fs.writeFileSync(historyFile, "[]");

const runtimeLogs = [];
const memoryCache = new Map();

function getCache(key) {
  const row = memoryCache.get(key);
  if (!row) return null;
  if (Date.now() > row.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return row.value;
}
function setCache(key, value, ttlMs) {
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}
function clearOperationalCaches() {
  memoryCache.delete("dashboard_stats");
  memoryCache.delete("categories_all");
}

function addLog(level, message, meta = {}) {
  const entry = { at: new Date().toISOString(), level, message, meta };
  runtimeLogs.unshift(entry);
  if (runtimeLogs.length > 400) runtimeLogs.pop();
  const line = `${entry.at} [${level.toUpperCase()}] ${message} ${JSON.stringify(meta)}\n`;
  fs.appendFile(logFile, line, () => {});
  if (level === "error") console.error(message, meta);
  else console.log(message, meta);
}

// ----------- Local price/data history -----------
function readHistory() {
  try {
    const raw = fs.readFileSync(historyFile, "utf8");
    return JSON.parse(raw || "[]");
  } catch (e) {
    return [];
  }
}
function writeHistory(rows) {
  fs.writeFileSync(historyFile, JSON.stringify(rows, null, 2));
}
function recordHistory(productId, action, before, after, user) {
  const entries = readHistory();
  const changes = {};
  const trackKeys = [
    "name",
    "sku",
    "regularPrice",
    "salePrice",
    "stockStatus",
    "stockQuantity",
    "status",
    "featured"
  ];
  trackKeys.forEach((k) => {
    const b = before ? before[k] : undefined;
    const a = after ? after[k] : undefined;
    if (JSON.stringify(b) !== JSON.stringify(a)) {
      changes[k] = { from: b ?? null, to: a ?? null };
    }
  });

  if (action === "delete" && before) {
    changes.__deleted__ = { from: false, to: true };
  }

  if (action !== "create" && Object.keys(changes).length === 0) return;

  entries.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
    productId,
    productName: (after && after.name) || (before && before.name) || `#${productId}`,
    action,
    user: user || "system",
    changes,
    snapshot: action === "delete" ? before : after
  });
  if (entries.length > 5000) entries.length = 5000;
  writeHistory(entries);
}
// -------------------------------------------------

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(
  session({
    name: "pm.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: "auto",
      maxAge: 7 * 24 * 60 * 60 * 1000
    }
  })
);
app.use(
  helmet({
    crossOriginResourcePolicy: false,
    contentSecurityPolicy: false
  })
);
app.use(compression());
app.use(express.json({ limit: "2mb" }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 360,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please try again shortly" }
});

app.use("/api", apiLimiter);
app.use("/api", (req, res, next) => {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  if (!ENFORCE_SAME_ORIGIN) return next();
  const origin = req.get("origin");
  if (!origin) return next();
  const hostUrl = `${req.protocol}://${req.get("host")}`;
  if (origin !== hostUrl) return res.status(403).json({ message: "Forbidden by same-origin policy" });
  return next();
});

app.use(
  morgan("dev", {
    stream: { write: (line) => addLog("http", line.trim()) }
  })
);

function requireLogin(req, res, next) {
  if (req.session?.user?.email) return next();
  const fullPath = req.originalUrl || req.url || "";
  if (fullPath.startsWith("/api")) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  const nextUrl = encodeURIComponent(fullPath || "/");
  return res.redirect(`/login.html?next=${nextUrl}`);
}

// Auth routes (also exposed under /api/auth so they reach port 8001 in proxied env)
function registerAuthRoutes(prefix) {
  app.get(`${prefix}/auth/config`, (req, res) => {
    res.json({
      googleClientId: GOOGLE_CLIENT_ID,
      allowedEmail: ALLOWED_LOGIN_EMAIL,
      googleEnabled: Boolean(GOOGLE_CLIENT_ID),
      passwordEnabled: Boolean(LOGIN_USERNAME && LOGIN_PASSWORD)
    });
  });

  app.get(`${prefix}/auth/me`, (req, res) => {
    if (!req.session?.user?.email) return res.json({ authenticated: false });
    return res.json({ authenticated: true, user: req.session.user });
  });

  app.post(`${prefix}/auth/google/token`, async (req, res) => {
    try {
      if (!GOOGLE_CLIENT_ID) return res.status(500).json({ message: "Missing GOOGLE_CLIENT_ID on server" });
      const credential = String(req.body?.credential || "");
      if (!credential) return res.status(400).json({ message: "Missing google credential" });
      const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
      const payload = ticket.getPayload();
      const email = String(payload?.email || "").toLowerCase();
      if (!email || (ALLOWED_LOGIN_EMAIL && email !== ALLOWED_LOGIN_EMAIL)) {
        addLog("warn", "Blocked login attempt", { email });
        return res.status(403).json({ message: "Access denied for this account" });
      }
      req.session.user = { email, name: payload?.name || email, picture: payload?.picture || "", provider: "google" };
      addLog("info", "User logged in", { email });
      return res.json({ authenticated: true, user: req.session.user });
    } catch (error) {
      addLog("error", "Google login failed", { message: error.message });
      return res.status(401).json({ message: "Invalid Google login credential" });
    }
  });

  app.post(`${prefix}/auth/login`, (req, res) => {
    try {
      if (!LOGIN_USERNAME || !LOGIN_PASSWORD) return res.status(500).json({ message: "Username/password login is not configured" });
      const username = String(req.body?.username || "").trim();
      const password = String(req.body?.password || "");
      const remember = Boolean(req.body?.remember);
      if (!username || !password) return res.status(400).json({ message: "Username and password are required" });
      if (username !== LOGIN_USERNAME || password !== LOGIN_PASSWORD) {
        addLog("warn", "Blocked password login attempt", { username });
        return res.status(401).json({ message: "Invalid username or password" });
      }
      req.session.user = { email: `${LOGIN_USERNAME}@local`, name: LOGIN_USERNAME, provider: "password" };
      req.session.cookie.maxAge = remember ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
      addLog("info", "User logged in", { username: LOGIN_USERNAME, provider: "password" });
      return res.json({ authenticated: true, user: req.session.user });
    } catch (error) {
      addLog("error", "Password login failed", { message: error.message });
      return res.status(500).json({ message: "Could not complete login" });
    }
  });

  app.post(`${prefix}/auth/logout`, (req, res) => {
    const email = req.session?.user?.email;
    req.session.destroy(() => {
      if (email) addLog("info", "User logged out", { email });
      res.json({ ok: true });
    });
  });
}
registerAuthRoutes(""); // /auth/*
registerAuthRoutes("/api"); // /api/auth/*

// HTML page protection
app.use((req, res, next) => {
  const protectedPaths = new Set(["/", "/index.html", "/products.html", "/product-form.html", "/product-view.html", "/history.html"]);
  if (protectedPaths.has(req.path)) return requireLogin(req, res, next);
  if (req.path.endsWith(".html") && req.path !== "/login.html") return requireLogin(req, res, next);
  return next();
});

// API protection (allow health + auth without auth)
app.use("/api", (req, res, next) => {
  if (req.path === "/health") return next();
  if (req.path.startsWith("/auth")) return next();
  return requireLogin(req, res, next);
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.redirect("/index.html");
});

function assertConfig() {
  if (!WC_BASE_URL || !WC_CONSUMER_KEY || !WC_CONSUMER_SECRET) {
    throw new Error("Missing WooCommerce credentials in .env");
  }
}

function parseIds(items = []) {
  return (items || []).map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0);
}

async function wcRequest(endpoint, options = {}) {
  assertConfig();
  const url = new URL(`/wp-json/wc/v3${endpoint}`, WC_BASE_URL);
  url.searchParams.set("consumer_key", WC_CONSUMER_KEY);
  url.searchParams.set("consumer_secret", WC_CONSUMER_SECRET);
  if (options.query) {
    Object.entries(options.query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    });
  }
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: { "Content-Type": "application/json" },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) {
    const error = new Error("WooCommerce API request failed");
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return { data, headers: response.headers };
}

async function resolveTermIds(taxonomy, names = []) {
  const cleanNames = [...new Set((names || []).map((v) => String(v || "").trim()).filter(Boolean))];
  const ids = [];
  for (const name of cleanNames) {
    const list = await wcRequest(`/products/${taxonomy}`, { query: { search: name, per_page: 100 } });
    const exact = (list.data || []).find((term) => term?.name?.toLowerCase() === name.toLowerCase());
    if (exact?.id) { ids.push(exact.id); continue; }
    const created = await wcRequest(`/products/${taxonomy}`, { method: "POST", body: { name } });
    if (created.data?.id) ids.push(created.data.id);
  }
  return ids;
}

function toMetaData(input) {
  const mapped = [
    ["_meta_title", input.metaTitle],
    ["_meta_description", input.metaDescription],
    ["_focus_keyword", input.focusKeyword],
    ["_url_slug", input.urlSlug],
    ["_key_features", JSON.stringify(input.keyFeatures || [])],
    ["_specifications", JSON.stringify(input.specifications || [])],
    ["_faqs", JSON.stringify(input.faqs || [])],
    ["_brand", input.brand],
    ["_currency", input.currency],
    ["_gtin", input.gtin],
    ["_internal_flags", JSON.stringify(input.internalFlags || [])],
    ["_trust_badges", JSON.stringify(input.trustBadges || [])],
    ["_product_mapping", input.productIdMapping],
    ["_facebook_pixel_data", input.facebookPixelData],
    ["_ga_tag", input.googleAnalyticsTag],
    ["_alt_text", input.altText],
    ["_live_preview_url", input.livePreviewUrl]
  ]
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => ({ key, value: String(value) }));
  if (Array.isArray(input.metaData) && input.metaData.length) return [...mapped, ...input.metaData];
  return mapped;
}

async function buildWooPayload(input) {
  const categoryIds = await resolveTermIds("categories", input.categories || []);
  const tagIds = await resolveTermIds("tags", input.tags || []);
  const parentHasPrice = input.type !== "variable";
  return {
    name: input.name,
    slug: input.slug,
    sku: input.sku,
    type: input.type,
    status: input.status,
    featured: input.featured,
    short_description: input.shortDescription,
    description: input.fullDescription,
    regular_price: parentHasPrice && input.regularPrice !== undefined ? String(input.regularPrice) : undefined,
    sale_price: parentHasPrice && input.salePrice !== undefined ? String(input.salePrice) : undefined,
    date_on_sale_from: input.saleStartDate,
    date_on_sale_to: input.saleEndDate,
    stock_status: input.stockStatus,
    manage_stock: true,
    stock_quantity: input.stockQuantity,
    low_stock_amount: input.lowStockThreshold,
    backorders: input.backorders,
    sold_individually: input.soldIndividually,
    weight: input.weight,
    dimensions: { length: input.length, width: input.width, height: input.height },
    shipping_class: input.shippingClass,
    categories: categoryIds.map((id) => ({ id })),
    tags: tagIds.map((id) => ({ id })),
    attributes: (input.attributes || []).map((attribute) => ({
      name: attribute.name,
      options: attribute.options,
      visible: attribute.visible,
      variation: attribute.variation
    })),
    upsell_ids: parseIds(input.upsells),
    cross_sell_ids: parseIds(input.crossSells),
    grouped_products: parseIds(input.groupedProducts),
    images: (input.productImageMediaIds || []).map((id) => ({ id, alt: input.altText || "" })),
    downloadable: Boolean(input.downloadFile),
    downloads: input.downloadFile ? [{ name: input.name || "Download", file: input.downloadFile }] : undefined,
    download_limit: input.downloadLimit,
    external_url: input.externalUrl,
    button_text: input.buttonText,
    reviews_allowed: input.reviewsEnabled,
    purchase_note: input.purchaseNote,
    meta_data: toMetaData(input)
  };
}

async function syncVariations(productId, variations = []) {
  for (const variation of variations) {
    const payload = {
      sku: variation.sku,
      regular_price: variation.regularPrice !== undefined ? String(variation.regularPrice) : undefined,
      sale_price: variation.salePrice !== undefined ? String(variation.salePrice) : undefined,
      stock_quantity: variation.stockQuantity,
      manage_stock: true,
      image: variation.imageMediaId ? { id: variation.imageMediaId } : undefined,
      attributes: (variation.attributes || []).map((attr) => ({ name: attr.name, option: attr.option }))
    };
    if (variation.id) {
      await wcRequest(`/products/${productId}/variations/${variation.id}`, { method: "PUT", body: payload });
    } else {
      await wcRequest(`/products/${productId}/variations`, { method: "POST", body: payload });
    }
  }
}

function normalizeVariableVariationPricing(input) {
  if (input.type !== "variable" || !Array.isArray(input.variations) || !input.variations.length) return input;
  const regularSet = new Set(input.variations.map((v) => Number(v.regularPrice ?? 0)));
  const saleSet = new Set(input.variations.map((v) => (v.salePrice === undefined ? "__none__" : String(v.salePrice))));
  const variations = input.variations.map((v) => ({ ...v }));
  if (regularSet.size <= 1 && input.regularPrice !== undefined) variations.forEach((v) => { v.regularPrice = input.regularPrice; });
  if (saleSet.size <= 1) variations.forEach((v) => { v.salePrice = input.salePrice; });
  return { ...input, variations };
}

async function loadMappedProduct(productId) {
  const productResult = await wcRequest(`/products/${productId}`);
  const variationResult = await wcRequest(`/products/${productId}/variations`, { query: { per_page: 100 } });
  const mapped = mapWooToForm(productResult.data);
  mapped.variations = (variationResult.data || []).map((v) => ({
    id: v.id,
    sku: v.sku,
    regularPrice: Number(v.regular_price || 0),
    salePrice: v.sale_price ? Number(v.sale_price) : undefined,
    stockQuantity: Number(v.stock_quantity || 0),
    imageMediaId: v.image?.id,
    imageSrc: v.image?.src,
    attributes: (v.attributes || []).map((a) => ({ name: a.name, option: a.option }))
  }));
  return mapped;
}

async function ensureVariableUpdateCompleteness(productId, input, rawInput = {}) {
  if (input.type !== "variable") return input;
  const out = { ...input, variations: Array.isArray(input.variations) ? input.variations.map((v) => ({ ...v })) : [] };
  if (!out.variations.length) {
    const existing = await loadMappedProduct(productId);
    out.variations = Array.isArray(existing.variations) ? existing.variations.map((v) => ({ ...v })) : [];
  }
  const hasRegularPrice = Object.prototype.hasOwnProperty.call(rawInput, "regularPrice");
  const hasSalePrice = Object.prototype.hasOwnProperty.call(rawInput, "salePrice");
  const hasVariationPayload = Object.prototype.hasOwnProperty.call(rawInput, "variations");
  if (hasRegularPrice && !hasVariationPayload) {
    const base = Number(input.regularPrice ?? 0);
    out.variations = out.variations.map((v) => ({ ...v, regularPrice: Number.isFinite(base) ? base : Number(v.regularPrice || 0) }));
  }
  if (hasSalePrice && !hasVariationPayload) {
    out.variations = out.variations.map((v) => ({ ...v, salePrice: input.salePrice }));
  }
  return out;
}

const SKU_PATTERN = /^SD(\d{4})([SV])(\d{2})$/i;
function parseSkuParts(sku) {
  const value = String(sku || "").trim();
  const match = value.match(SKU_PATTERN);
  if (!match) return null;
  return { full: value, block: Number(match[1]), typeChar: String(match[2]).toUpperCase(), suffix: Number(match[3]) };
}
function formatSku(block, typeChar, suffix) {
  return `SD${String(block).padStart(4, "0")}${typeChar}${String(suffix).padStart(2, "0")}`;
}
async function getCurrentSkuMaxBlock() {
  let maxBlock = 0;
  let page = 1;
  const perPage = 100;
  while (page <= 25) {
    const list = await wcRequest("/products", { query: { per_page: perPage, page } });
    const products = list.data || [];
    if (!products.length) break;
    for (const product of products) {
      const productSku = parseSkuParts(product.sku);
      if (productSku) maxBlock = Math.max(maxBlock, productSku.block);
      if (product.type === "variable") {
        const variationList = await wcRequest(`/products/${product.id}/variations`, { query: { per_page: 100 } });
        for (const variation of variationList.data || []) {
          const variationSku = parseSkuParts(variation.sku);
          if (variationSku) maxBlock = Math.max(maxBlock, variationSku.block);
        }
      }
    }
    if (products.length < perPage) break;
    page += 1;
  }
  return maxBlock;
}
async function getNextSkuBlock({ reserve = true } = {}) {
  let nextBlock = Number(getCache("sku_next_block") || 0);
  if (!nextBlock) { const max = await getCurrentSkuMaxBlock(); nextBlock = max + 1; }
  if (reserve) setCache("sku_next_block", Number(nextBlock) + 1, 24 * 60 * 60 * 1000);
  return Number(nextBlock);
}
function bumpSkuBlockCache(block) {
  const current = Number(getCache("sku_next_block") || 0);
  if (block + 1 > current) setCache("sku_next_block", block + 1, 24 * 60 * 60 * 1000);
}
async function ensureGeneratedSku(input, { reserve = true } = {}) {
  const out = { ...input, sku: String(input.sku || "").trim(), variations: Array.isArray(input.variations) ? input.variations.map((v) => ({ ...v })) : input.variations };
  const generatedSkus = [];
  if (out.type === "simple" || (out.type !== "variable")) {
    const parsed = parseSkuParts(out.sku);
    if (parsed) bumpSkuBlockCache(parsed.block);
    if (!out.sku) {
      const block = await getNextSkuBlock({ reserve });
      out.sku = formatSku(block, "S", 0);
      generatedSkus.push(out.sku);
    }
    return { input: out, generatedSkus };
  }
  let block = null;
  const parentParsed = parseSkuParts(out.sku);
  if (parentParsed && parentParsed.typeChar === "V") block = parentParsed.block;
  if (!block && Array.isArray(out.variations)) {
    for (const v of out.variations) {
      const parsed = parseSkuParts(v.sku);
      if (parsed && parsed.typeChar === "V") { block = parsed.block; break; }
    }
  }
  if (!block) block = await getNextSkuBlock({ reserve });
  bumpSkuBlockCache(block);
  if (!out.sku) { out.sku = formatSku(block, "V", 0); generatedSkus.push(out.sku); }
  if (Array.isArray(out.variations)) {
    const usedSuffixes = new Set();
    out.variations.forEach((v) => {
      const parsed = parseSkuParts(v.sku);
      if (parsed && parsed.typeChar === "V" && parsed.block === block) usedSuffixes.add(parsed.suffix);
    });
    let nextSuffix = 1;
    out.variations = out.variations.map((v) => {
      const currentSku = String(v.sku || "").trim();
      if (currentSku) return v;
      while (usedSuffixes.has(nextSuffix) && nextSuffix <= 99) nextSuffix += 1;
      if (nextSuffix > 99) throw new Error("SKU suffix limit reached for this variable product block");
      const generated = formatSku(block, "V", nextSuffix);
      usedSuffixes.add(nextSuffix);
      nextSuffix += 1;
      generatedSkus.push(generated);
      return { ...v, sku: generated };
    });
  }
  return { input: out, generatedSkus };
}

// ============== ROUTES ==============

app.get("/api/health", (req, res) => res.json({ ok: true, service: "woocommerce-product-manager" }));
app.get("/api/logs", (req, res) => res.json({ logs: runtimeLogs.slice(0, 150) }));

app.get("/api/history", (req, res) => {
  const { productId = "", limit = 200 } = req.query;
  let rows = readHistory();
  if (productId) rows = rows.filter((r) => String(r.productId) === String(productId));
  rows = rows.slice(0, Number(limit) || 200);
  res.json({ items: rows });
});

app.delete("/api/history", (req, res) => {
  writeHistory([]);
  res.json({ ok: true });
});

app.post("/api/sku/generate", async (req, res) => {
  try {
    const parsed = productSchema.parse(req.body || {});
    const normalized = normalizeVariableVariationPricing(parsed);
    const skuReady = await ensureGeneratedSku(normalized, { reserve: false });
    res.json({
      item: { sku: skuReady.input.sku, type: skuReady.input.type, variations: skuReady.input.variations || [] },
      feedback: { generatedSkus: skuReady.generatedSkus }
    });
  } catch (error) {
    res.status(400).json({ message: "Could not generate SKU", detail: error.issues || error.message });
  }
});

function parseMetaArray(value) {
  if (!value || !Array.isArray(value)) return [];
  return value.map((item) => ({ key: String(item.key || ""), value: String(item.value || "") })).filter((item) => item.key);
}
function parseMetaValue(product, key, fallback = "") {
  const row = (product.meta_data || []).find((item) => item.key === key);
  return row ? row.value : fallback;
}
function safeJsonParse(value, fallback) {
  try {
    if (typeof value !== "string") return fallback;
    return JSON.parse(value);
  } catch (e) {
    return fallback;
  }
}
function withBaseUrl(inputPath) { return new URL(inputPath, WC_BASE_URL).toString(); }
function getWpAuthHeaders() {
  if (!WP_USERNAME || !WP_APP_PASSWORD) return {};
  const token = Buffer.from(`${WP_USERNAME}:${WP_APP_PASSWORD}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}
async function wpMediaRequest(inputPath, query = {}) {
  assertConfig();
  const url = new URL(withBaseUrl(inputPath));
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  });
  const response = await fetch(url, { method: "GET", headers: { ...getWpAuthHeaders() } });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) { const error = new Error("WordPress media API request failed"); error.status = response.status; error.data = data; throw error; }
  return { data, headers: response.headers };
}

function mapWooToForm(product) {
  const dimensions = product.dimensions || {};
  return {
    updateProductId: product.id,
    editFlow: true,
    name: product.name || "",
    slug: product.slug || "",
    sku: product.sku || "",
    type: product.type || "simple",
    status: product.status || "draft",
    featured: !!product.featured,
    shortDescription: product.short_description || "",
    fullDescription: product.description || "",
    keyFeatures: safeJsonParse(parseMetaValue(product, "_key_features", "[]"), []),
    specifications: safeJsonParse(parseMetaValue(product, "_specifications", "[]"), []),
    faqs: safeJsonParse(parseMetaValue(product, "_faqs", "[]"), []),
    regularPrice: product.regular_price ? Number(product.regular_price) : undefined,
    salePrice: product.sale_price ? Number(product.sale_price) : undefined,
    saleStartDate: product.date_on_sale_from || "",
    saleEndDate: product.date_on_sale_to || "",
    currency: parseMetaValue(product, "_currency", "INR"),
    stockStatus: product.stock_status || "instock",
    stockQuantity: Number(product.stock_quantity || 0),
    lowStockThreshold: product.low_stock_amount ? Number(product.low_stock_amount) : undefined,
    backorders: product.backorders || "no",
    soldIndividually: !!product.sold_individually,
    weight: product.weight || "",
    length: dimensions.length || "",
    width: dimensions.width || "",
    height: dimensions.height || "",
    shippingClass: product.shipping_class || "",
    altText: parseMetaValue(product, "_alt_text", ""),
    categories: (product.categories || []).map((c) => c.name),
    tags: (product.tags || []).map((t) => t.name),
    brand: parseMetaValue(product, "_brand", ""),
    attributes: product.attributes || [],
    upsells: (product.upsell_ids || []).map(String),
    crossSells: (product.cross_sell_ids || []).map(String),
    groupedProducts: (product.grouped_products || []).map(String),
    productImageMediaIds: (product.images || []).map((img) => img.id),
    productImages: (product.images || []).map((img) => ({ id: img.id, src: img.src, name: img.name || "", alt: img.alt || "" })),
    downloadFile: product.downloads?.[0]?.file || "",
    downloadLimit: product.download_limit || undefined,
    externalUrl: product.external_url || undefined,
    livePreviewUrl: parseMetaValue(product, "_live_preview_url", ""),
    buttonText: product.button_text || "",
    metaTitle: parseMetaValue(product, "_meta_title", ""),
    metaDescription: parseMetaValue(product, "_meta_description", ""),
    focusKeyword: parseMetaValue(product, "_focus_keyword", ""),
    urlSlug: parseMetaValue(product, "_url_slug", ""),
    metaData: parseMetaArray(product.meta_data),
    gtin: parseMetaValue(product, "_gtin", ""),
    internalFlags: safeJsonParse(parseMetaValue(product, "_internal_flags", "[]"), []),
    reviewsEnabled: product.reviews_allowed !== false,
    purchaseNote: product.purchase_note || "",
    trustBadges: safeJsonParse(parseMetaValue(product, "_trust_badges", "[]"), []),
    productIdMapping: parseMetaValue(product, "_product_mapping", ""),
    facebookPixelData: parseMetaValue(product, "_facebook_pixel_data", ""),
    googleAnalyticsTag: parseMetaValue(product, "_ga_tag", ""),
    permalink: product.permalink || "",
    dateModified: product.date_modified_gmt || product.date_modified || ""
  };
}

function buildVariationLabel(variation, index) {
  const attrs = (variation.attributes || []).map((attr) => `${attr.name || ""}: ${attr.option || ""}`.trim()).filter(Boolean).join(" | ");
  return attrs || `Variation ${index + 1}`;
}
async function getVariationSummaryForProduct(productId) {
  const result = await wcRequest(`/products/${productId}/variations`, { query: { per_page: 100 } });
  return (result.data || []).map((variation, index) => ({
    id: variation.id,
    sku: variation.sku || "",
    name: buildVariationLabel(variation, index),
    regularPrice: Number(variation.regular_price || 0),
    salePrice: variation.sale_price ? Number(variation.sale_price) : undefined
  }));
}

app.get("/api/products", async (req, res) => {
  try {
    const { page = 1, perPage = 10, search = "", status = "", type = "", stockStatus = "", featured = "", category = "", minPrice = "", maxPrice = "", includeVariations = "false" } = req.query;
    const result = await wcRequest("/products", {
      query: { page, per_page: perPage, search, status, type, stock_status: stockStatus, featured, category, min_price: minPrice, max_price: maxPrice, orderby: "date", order: "desc" }
    });
    const total = Number(result.headers.get("x-wp-total") || 0);
    const totalPages = Number(result.headers.get("x-wp-totalpages") || 1);
    let items = result.data || [];
    if (String(includeVariations).toLowerCase() === "true") {
      items = await Promise.all(items.map(async (item) => {
        if (item.type !== "variable") return item;
        const variationSummary = await getVariationSummaryForProduct(item.id);
        return { ...item, variationSummary };
      }));
    }
    res.json({ items, total, totalPages, page: Number(page) });
  } catch (error) {
    addLog("error", "Failed to fetch products", { status: error.status, data: error.data });
    res.status(error.status || 500).json({ message: "Could not fetch products", detail: error.data || error.message });
  }
});

app.get("/api/dashboard/stats", async (req, res) => {
  try {
    const cached = getCache("dashboard_stats");
    if (cached) return res.json(cached);
    const [all, published, draft, inStock, outOfStock, featured] = await Promise.all([
      wcRequest("/products", { query: { per_page: 1 } }),
      wcRequest("/products", { query: { per_page: 1, status: "publish" } }),
      wcRequest("/products", { query: { per_page: 1, status: "draft" } }),
      wcRequest("/products", { query: { per_page: 1, stock_status: "instock" } }),
      wcRequest("/products", { query: { per_page: 1, stock_status: "outofstock" } }),
      wcRequest("/products", { query: { per_page: 1, featured: true } })
    ]);
    const getTotal = (r) => Number(r.headers.get("x-wp-total") || 0);
    const stats = {
      totalProducts: getTotal(all),
      publishedProducts: getTotal(published),
      draftProducts: getTotal(draft),
      inStockProducts: getTotal(inStock),
      outOfStockProducts: getTotal(outOfStock),
      featuredProducts: getTotal(featured)
    };
    setCache("dashboard_stats", stats, 15000);
    res.json(stats);
  } catch (error) {
    addLog("error", "Failed to fetch dashboard stats", { status: error.status, data: error.data });
    res.status(error.status || 500).json({ message: "Could not fetch dashboard stats", detail: error.data || error.message });
  }
});

app.post("/api/products/bulk", async (req, res) => {
  try {
    const action = String(req.body?.action || "");
    const ids = (req.body?.ids || []).map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0);
    if (!ids.length) return res.status(400).json({ message: "No products selected" });
    if (!["publish", "draft", "delete"].includes(action)) return res.status(400).json({ message: "Invalid bulk action" });

    const userEmail = req.session?.user?.email || "system";
    if (action === "delete") {
      await Promise.all(ids.map(async (id) => {
        try {
          const before = await loadMappedProduct(id);
          await wcRequest(`/products/${id}`, { method: "DELETE", query: { force: true } });
          recordHistory(id, "delete", before, null, userEmail);
        } catch (e) {
          addLog("error", "Bulk delete failed for product", { productId: id, message: e.message });
        }
      }));
    } else {
      await Promise.all(ids.map(async (id) => {
        const before = await loadMappedProduct(id).catch(() => null);
        await wcRequest(`/products/${id}`, { method: "PUT", body: { status: action } });
        const after = await loadMappedProduct(id).catch(() => null);
        if (before && after) recordHistory(id, "update", before, after, userEmail);
      }));
    }
    clearOperationalCaches();
    addLog("info", "Bulk action executed", { action, count: ids.length });
    res.json({ ok: true, action, count: ids.length });
  } catch (error) {
    addLog("error", "Failed to execute bulk action", { status: error.status, data: error.data });
    res.status(error.status || 500).json({ message: "Could not execute bulk action", detail: error.data || error.message });
  }
});

app.get("/api/categories", async (req, res) => {
  try {
    const cached = getCache("categories_all");
    if (cached) return res.json(cached);
    const all = []; let page = 1; const perPage = 100;
    while (page <= 10) {
      const result = await wcRequest("/products/categories", { query: { per_page: perPage, page, orderby: "name", order: "asc" } });
      const rows = result.data || [];
      all.push(...rows);
      if (rows.length < perPage) break;
      page += 1;
    }
    const items = all.map((item) => ({ id: item.id, name: item.name }));
    const payload = { items };
    setCache("categories_all", payload, 120000);
    res.json(payload);
  } catch (error) {
    addLog("error", "Failed to fetch categories", { status: error.status, data: error.data });
    res.status(error.status || 500).json({ message: "Could not fetch categories", detail: error.data || error.message });
  }
});

app.get("/api/products/:id", async (req, res) => {
  try {
    const mapped = await loadMappedProduct(req.params.id);
    res.json({ item: mapped });
  } catch (error) {
    addLog("error", "Failed to fetch product", { productId: req.params.id, status: error.status, data: error.data });
    res.status(error.status || 500).json({ message: "Could not fetch product", detail: error.data || error.message });
  }
});

app.get("/api/media", async (req, res) => {
  try {
    const { search = "", page = 1, perPage = 24 } = req.query;
    const result = await wpMediaRequest("/wp-json/wp/v2/media", { search, page, per_page: perPage, orderby: "date", order: "desc" });
    const total = Number(result.headers.get("x-wp-total") || 0);
    const totalPages = Number(result.headers.get("x-wp-totalpages") || 1);
    const items = (result.data || []).map((item) => ({
      id: item.id,
      title: item.title?.rendered || `Media ${item.id}`,
      src: item.source_url,
      thumb: item.media_details?.sizes?.thumbnail?.source_url || item.media_details?.sizes?.medium?.source_url || item.source_url,
      mime: item.mime_type
    }));
    res.json({ items, total, totalPages, page: Number(page) });
  } catch (error) {
    addLog("error", "Failed to fetch media", { status: error.status, data: error.data });
    res.status(error.status || 500).json({ message: "Could not fetch media", detail: error.data || error.message });
  }
});

app.get("/api/media/:id", async (req, res) => {
  try {
    const result = await wpMediaRequest(`/wp-json/wp/v2/media/${req.params.id}`);
    const item = result.data;
    res.json({
      item: {
        id: item.id,
        title: item.title?.rendered || `Media ${item.id}`,
        src: item.source_url,
        thumb: item.media_details?.sizes?.thumbnail?.source_url || item.media_details?.sizes?.medium?.source_url || item.source_url,
        mime: item.mime_type
      }
    });
  } catch (error) {
    addLog("error", "Failed to fetch media item", { mediaId: req.params.id, status: error.status, data: error.data });
    res.status(error.status || 500).json({ message: "Could not fetch media item", detail: error.data || error.message });
  }
});

app.post("/api/media/upload", upload.single("file"), async (req, res) => {
  try {
    if (!WP_USERNAME || !WP_APP_PASSWORD) return res.status(400).json({ message: "Missing WordPress upload credentials", detail: "Set WP_USERNAME and WP_APP_PASSWORD in .env" });
    if (!req.file) return res.status(400).json({ message: "No file received" });
    const uploadUrl = new URL(withBaseUrl("/wp-json/wp/v2/media"));
    const response = await fetch(uploadUrl, {
      method: "POST",
      headers: { ...getWpAuthHeaders(), "Content-Type": req.file.mimetype || "application/octet-stream", "Content-Disposition": `attachment; filename="${req.file.originalname}"` },
      body: req.file.buffer
    });
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json") ? await response.json() : await response.text();
    if (!response.ok) { const error = new Error("WordPress media upload failed"); error.status = response.status; error.data = data; throw error; }
    addLog("info", "Media uploaded", { mediaId: data.id, filename: req.file.originalname, bytes: req.file.size });
    return res.status(201).json({
      item: {
        id: data.id,
        title: data.title?.rendered || req.file.originalname,
        src: data.source_url,
        thumb: data.media_details?.sizes?.thumbnail?.source_url || data.media_details?.sizes?.medium?.source_url || data.source_url,
        mime: data.mime_type
      }
    });
  } catch (error) {
    addLog("error", "Failed to upload media", { status: error.status, data: error.data });
    return res.status(error.status || 500).json({ message: "Could not upload media", detail: error.data || error.message });
  }
});

app.post("/api/products", async (req, res) => {
  try {
    const parsed = productSchema.parse(req.body || {});
    const normalized = normalizeVariableVariationPricing(parsed);
    const skuReady = await ensureGeneratedSku(normalized);
    const input = skuReady.input;
    const payload = await buildWooPayload(input);
    const created = await wcRequest("/products", { method: "POST", body: payload });
    if (input.type === "variable" && input.variations?.length) await syncVariations(created.data.id, input.variations);
    const mapped = await loadMappedProduct(created.data.id);
    clearOperationalCaches();
    recordHistory(created.data.id, "create", null, mapped, req.session?.user?.email || "system");
    addLog("info", "Product created", { productId: created.data.id, name: input.name });
    res.status(201).json({ item: mapped, feedback: { generatedSkus: skuReady.generatedSkus, message: "Product created successfully" } });
  } catch (error) {
    addLog("error", "Failed to create product", { status: error.status, data: error.data, issues: error.issues });
    res.status(error.status || 400).json({ message: "Could not create product", detail: error.data || error.issues || error.message });
  }
});

app.put("/api/products/:id", async (req, res) => {
  try {
    const before = await loadMappedProduct(req.params.id).catch(() => null);
    const parsed = productSchema.parse(req.body || {});
    const normalized = normalizeVariableVariationPricing(parsed);
    const completed = await ensureVariableUpdateCompleteness(req.params.id, normalized, req.body || {});
    const skuReady = await ensureGeneratedSku(completed);
    const input = skuReady.input;
    const payload = await buildWooPayload(input);
    await wcRequest(`/products/${req.params.id}`, { method: "PUT", body: payload });
    if (input.type === "variable" && input.variations?.length) await syncVariations(req.params.id, input.variations);
    const mapped = await loadMappedProduct(req.params.id);
    clearOperationalCaches();
    recordHistory(req.params.id, "update", before, mapped, req.session?.user?.email || "system");
    addLog("info", "Product updated", { productId: req.params.id, name: input.name });
    res.json({ item: mapped, feedback: { generatedSkus: skuReady.generatedSkus, message: "Product updated successfully" } });
  } catch (error) {
    addLog("error", "Failed to update product", { productId: req.params.id, status: error.status, data: error.data, issues: error.issues });
    res.status(error.status || 400).json({ message: "Could not update product", detail: error.data || error.issues || error.message });
  }
});

app.delete("/api/products/:id", async (req, res) => {
  try {
    const before = await loadMappedProduct(req.params.id).catch(() => null);
    await wcRequest(`/products/${req.params.id}`, { method: "DELETE", query: { force: req.query.force || true } });
    clearOperationalCaches();
    if (before) recordHistory(req.params.id, "delete", before, null, req.session?.user?.email || "system");
    addLog("info", "Product deleted", { productId: req.params.id });
    res.json({ ok: true });
  } catch (error) {
    addLog("error", "Failed to delete product", { productId: req.params.id, status: error.status, data: error.data });
    res.status(error.status || 500).json({ message: "Could not delete product", detail: error.data || error.message });
  }
});

// 404 for /api
app.use("/api", (req, res) => res.status(404).json({ message: "Endpoint not found" }));

app.listen(PORT, "0.0.0.0", () => {
  addLog("info", "Server started", { port: PORT });
  addLog("info", "Open dashboard", { url: `http://localhost:${PORT}` });
});

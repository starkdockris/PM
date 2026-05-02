// Common app helpers

const API = {
  async req(url, options = {}) {
    const opts = {
      method: options.method || "GET",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      credentials: "include"
    };
    if (options.body) opts.body = JSON.stringify(options.body);
    const res = await fetch(url, opts);
    const ct = res.headers.get("content-type") || "";
    const data = ct.includes("application/json") ? await res.json() : await res.text();
    if (!res.ok) {
      const err = new Error(data?.message || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },
  get: (url) => API.req(url, { method: "GET" }),
  post: (url, body) => API.req(url, { method: "POST", body }),
  put: (url, body) => API.req(url, { method: "PUT", body }),
  del: (url) => API.req(url, { method: "DELETE" })
};

function toast(message, type = "info", timeout = 3500) {
  let wrap = document.querySelector(".toast-wrap");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "toast-wrap";
    document.body.appendChild(wrap);
  }
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(20px)";
    setTimeout(() => el.remove(), 250);
  }, timeout);
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function fmtCurrency(value, currency = "INR") {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "-";
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR", maximumFractionDigits: 2 }).format(n); }
  catch (e) { return `${currency} ${n.toFixed(2)}`; }
}

function fmtDate(s) {
  if (!s) return "-";
  try { return new Date(s).toLocaleString(); } catch (e) { return String(s); }
}

function statusBadge(status) {
  const map = {
    publish: ["badge-green", "Published"],
    draft: ["badge-grey", "Draft"],
    pending: ["badge-yellow", "Pending"],
    private: ["badge-blue", "Private"],
    instock: ["badge-green", "In Stock"],
    outofstock: ["badge-red", "Out of Stock"],
    onbackorder: ["badge-yellow", "Backorder"]
  };
  const [cls, label] = map[status] || ["badge-grey", status || "-"];
  return `<span class="badge ${cls}">${label}</span>`;
}

async function ensureAuth() {
  try {
    const r = await API.get("/api/auth/me");
    if (!r.authenticated) {
      window.location.href = "/login.html?next=" + encodeURIComponent(location.pathname + location.search);
      return null;
    }
    return r.user;
  } catch (e) {
    window.location.href = "/login.html";
    return null;
  }
}

function renderSidebar(active = "dashboard", user = {}) {
  const items = [
    { id: "dashboard", href: "/index.html", label: "Dashboard", icon: "fa-chart-line" },
    { id: "products", href: "/products.html", label: "Products", icon: "fa-box" },
    { id: "new", href: "/product-form.html", label: "New Product", icon: "fa-plus-circle" },
    { id: "history", href: "/history.html", label: "Price History", icon: "fa-clock-rotate-left" }
  ];
  const initial = (user?.name || user?.email || "U").charAt(0).toUpperCase();
  return `
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-logo">W</div>
        <div>
          <div class="brand-name">Woo Manager</div>
          <div class="brand-sub">Product Engine</div>
        </div>
      </div>
      <nav class="nav">
        ${items.map((it) => `<a href="${it.href}" class="${active === it.id ? "active" : ""}" data-testid="nav-${it.id}">
          <i class="fa-solid ${it.icon}"></i><span>${it.label}</span>
        </a>`).join("")}
      </nav>
      <div class="user-card">
        <div class="user-avatar">${initial}</div>
        <div style="flex:1; min-width:0;">
          <div class="user-name">${escapeHtml(user?.name || "User")}</div>
          <div class="user-email" style="overflow:hidden; text-overflow:ellipsis;">${escapeHtml(user?.email || "")}</div>
        </div>
        <button class="btn btn-ghost btn-icon" data-testid="logout-btn" title="Logout" onclick="logoutUser()">
          <i class="fa-solid fa-right-from-bracket"></i>
        </button>
      </div>
    </aside>
  `;
}

async function logoutUser() {
  try { await API.post("/api/auth/logout", {}); } catch (e) {}
  window.location.href = "/login.html";
}

function debounce(fn, ms = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function qs(name) { return new URLSearchParams(location.search).get(name) || ""; }

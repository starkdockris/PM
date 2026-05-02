// Product Form (Add / Edit) - all WooCommerce fields

(async () => {
  const user = await ensureAuth();
  if (!user) return;
  const productId = qs("id");
  const isEdit = !!productId;
  const root = document.getElementById("app");

  // Default form data
  let form = {
    name: "", slug: "", sku: "", type: "simple", status: "draft", featured: false,
    shortDescription: "", fullDescription: "",
    keyFeatures: [], specifications: [], faqs: [],
    regularPrice: "", salePrice: "", saleStartDate: "", saleEndDate: "", currency: "INR",
    stockStatus: "instock", stockQuantity: 0, lowStockThreshold: "", backorders: "no", soldIndividually: false,
    weight: "", length: "", width: "", height: "", shippingClass: "",
    altText: "", categories: [], tags: [], brand: "",
    attributes: [], variations: [],
    upsells: [], crossSells: [], groupedProducts: [],
    productImageMediaIds: [], productImages: [],
    downloadFile: "", downloadLimit: "", externalUrl: "", livePreviewUrl: "", buttonText: "",
    metaTitle: "", metaDescription: "", focusKeyword: "", urlSlug: "",
    gtin: "", internalFlags: [], reviewsEnabled: true, purchaseNote: "",
    trustBadges: [], productIdMapping: "", facebookPixelData: "", googleAnalyticsTag: "",
    metaData: []
  };

  root.innerHTML = `
    ${renderSidebar(isEdit ? "products" : "new", user)}
    <main class="main" data-testid="product-form-page">
      <div class="topbar">
        <div>
          <div class="crumbs">${isEdit ? "Edit Product" : "New Product"}</div>
          <h1 id="formTitle">${isEdit ? "Loading..." : "Create Product"}</h1>
        </div>
        <div class="row">
          <a href="/products.html" class="btn"><i class="fa-solid fa-arrow-left"></i> Back</a>
          <button class="btn btn-accent" id="saveBtn" data-testid="save-product-btn"><i class="fa-solid fa-floppy-disk"></i> Save</button>
        </div>
      </div>

      <div class="tabs" id="tabs">
        <div class="tab active" data-tab="general" data-testid="tab-general">General</div>
        <div class="tab" data-tab="pricing" data-testid="tab-pricing">Pricing & Inventory</div>
        <div class="tab" data-tab="content" data-testid="tab-content">Content</div>
        <div class="tab" data-tab="images" data-testid="tab-images">Images</div>
        <div class="tab" data-tab="attributes" data-testid="tab-attributes">Attributes & Variations</div>
        <div class="tab" data-tab="categories" data-testid="tab-categories">Categories & Tags</div>
        <div class="tab" data-tab="shipping" data-testid="tab-shipping">Shipping</div>
        <div class="tab" data-tab="seo" data-testid="tab-seo">SEO</div>
        <div class="tab" data-tab="advanced" data-testid="tab-advanced">Advanced</div>
      </div>

      <div id="tabContent"></div>
    </main>
  `;

  if (isEdit) {
    try {
      const r = await API.get(`/api/products/${productId}`);
      form = { ...form, ...r.item, regularPrice: r.item.regularPrice ?? "", salePrice: r.item.salePrice ?? "" };
      document.getElementById("formTitle").textContent = `Edit: ${form.name}`;
    } catch (e) { toast(e.message, "error"); }
  }

  function renderTabs() {
    const html = `
      <div class="tab-panel active" data-panel="general">
        <div class="card">
          <div class="grid grid-2">
            <div class="field-group">
              <label>Product Name *</label>
              <input type="text" id="f-name" data-testid="f-name" value="${escapeHtml(form.name)}" />
            </div>
            <div class="field-group">
              <label>Slug</label>
              <input type="text" id="f-slug" data-testid="f-slug" value="${escapeHtml(form.slug)}" placeholder="auto-generated if empty" />
            </div>
            <div class="field-group">
              <label>SKU (auto if empty: SD####S00)</label>
              <input type="text" id="f-sku" data-testid="f-sku" value="${escapeHtml(form.sku)}" />
            </div>
            <div class="field-group">
              <label>Brand</label>
              <input type="text" id="f-brand" data-testid="f-brand" value="${escapeHtml(form.brand)}" />
            </div>
            <div class="field-group">
              <label>Product Type</label>
              <select id="f-type" data-testid="f-type">
                ${["simple","variable","grouped","external"].map(t=>`<option value="${t}" ${form.type===t?"selected":""}>${t}</option>`).join("")}
              </select>
            </div>
            <div class="field-group">
              <label>Status</label>
              <select id="f-status" data-testid="f-status">
                ${["publish","draft","pending","private"].map(s=>`<option value="${s}" ${form.status===s?"selected":""}>${s}</option>`).join("")}
              </select>
            </div>
            <div class="field-group">
              <label>Currency</label>
              <input type="text" id="f-currency" data-testid="f-currency" value="${escapeHtml(form.currency)}" />
            </div>
            <div class="field-group">
              <label class="checkbox-row" style="text-transform:none;letter-spacing:0;"><input type="checkbox" id="f-featured" data-testid="f-featured" ${form.featured?"checked":""}/> Featured product</label>
            </div>
          </div>
        </div>
      </div>

      <div class="tab-panel" data-panel="pricing">
        <div class="card">
          <div class="grid grid-3">
            <div class="field-group"><label>Regular Price</label><input type="number" step="0.01" id="f-regularPrice" data-testid="f-regularPrice" value="${form.regularPrice}" /></div>
            <div class="field-group"><label>Sale Price</label><input type="number" step="0.01" id="f-salePrice" data-testid="f-salePrice" value="${form.salePrice}" /></div>
            <div class="field-group"><label>Stock Status</label><select id="f-stockStatus" data-testid="f-stockStatus">${["instock","outofstock","onbackorder"].map(s=>`<option value="${s}" ${form.stockStatus===s?"selected":""}>${s}</option>`).join("")}</select></div>
            <div class="field-group"><label>Sale Start</label><input type="datetime-local" id="f-saleStartDate" value="${(form.saleStartDate||'').slice(0,16)}" /></div>
            <div class="field-group"><label>Sale End</label><input type="datetime-local" id="f-saleEndDate" value="${(form.saleEndDate||'').slice(0,16)}" /></div>
            <div class="field-group"><label>Stock Quantity</label><input type="number" id="f-stockQuantity" data-testid="f-stockQuantity" value="${form.stockQuantity ?? 0}" /></div>
            <div class="field-group"><label>Low Stock Threshold</label><input type="number" id="f-lowStockThreshold" value="${form.lowStockThreshold ?? ''}" /></div>
            <div class="field-group"><label>Backorders</label><select id="f-backorders">${["no","notify","yes"].map(s=>`<option value="${s}" ${form.backorders===s?"selected":""}>${s}</option>`).join("")}</select></div>
            <div class="field-group"><label class="checkbox-row" style="text-transform:none;letter-spacing:0;"><input type="checkbox" id="f-soldIndividually" ${form.soldIndividually?"checked":""}/> Sold individually</label></div>
          </div>
          <button class="btn btn-sm" id="generateSku" data-testid="generate-sku-btn"><i class="fa-solid fa-wand-magic-sparkles"></i> Generate SKU</button>
        </div>
      </div>

      <div class="tab-panel" data-panel="content">
        <div class="card">
          <div class="field-group"><label>Short Description</label><textarea id="f-shortDescription" data-testid="f-shortDescription">${escapeHtml(form.shortDescription)}</textarea></div>
          <div class="field-group"><label>Full Description (HTML supported)</label><textarea id="f-fullDescription" data-testid="f-fullDescription" style="min-height:180px;">${escapeHtml(form.fullDescription)}</textarea></div>
          <div class="field-group"><label>Purchase Note</label><textarea id="f-purchaseNote">${escapeHtml(form.purchaseNote)}</textarea></div>

          <div class="card-title" style="margin-top:18px;">Key Features</div>
          <div id="keyFeaturesList"></div>
          <button class="btn btn-sm" id="addKeyFeature"><i class="fa-solid fa-plus"></i> Add feature</button>

          <div class="card-title" style="margin-top:18px;">Specifications</div>
          <div id="specsList"></div>
          <button class="btn btn-sm" id="addSpec"><i class="fa-solid fa-plus"></i> Add spec</button>

          <div class="card-title" style="margin-top:18px;">FAQs</div>
          <div id="faqsList"></div>
          <button class="btn btn-sm" id="addFaq"><i class="fa-solid fa-plus"></i> Add FAQ</button>
        </div>
      </div>

      <div class="tab-panel" data-panel="images">
        <div class="card">
          <div class="row" style="margin-bottom: 12px;">
            <input type="file" id="imageUpload" accept="image/*" multiple data-testid="image-upload" />
            <input type="text" id="f-altText" placeholder="Alt text for images" value="${escapeHtml(form.altText)}" style="flex:1;" />
          </div>
          <div class="image-grid" id="imageGrid"></div>
        </div>
      </div>

      <div class="tab-panel" data-panel="attributes">
        <div class="card">
          <div class="card-title">Attributes</div>
          <div id="attrsList"></div>
          <button class="btn btn-sm" id="addAttr"><i class="fa-solid fa-plus"></i> Add attribute</button>

          <div class="card-title" style="margin-top:18px;">Variations (for variable products)</div>
          <div id="varsList"></div>
          <button class="btn btn-sm" id="addVar" data-testid="add-variation-btn"><i class="fa-solid fa-plus"></i> Add variation</button>
        </div>
      </div>

      <div class="tab-panel" data-panel="categories">
        <div class="card">
          <div class="grid grid-2">
            <div class="field-group">
              <label>Categories (comma separated)</label>
              <input type="text" id="f-categories" data-testid="f-categories" value="${escapeHtml((form.categories || []).join(", "))}" placeholder="Electronics, Phones" />
              <div id="catSuggestions" style="margin-top:6px; font-size:11px; color: var(--muted);"></div>
            </div>
            <div class="field-group">
              <label>Tags (comma separated)</label>
              <input type="text" id="f-tags" data-testid="f-tags" value="${escapeHtml((form.tags || []).join(", "))}" placeholder="new, summer-sale" />
            </div>
            <div class="field-group">
              <label>Upsell Product IDs (comma)</label>
              <input type="text" id="f-upsells" value="${(form.upsells||[]).join(", ")}" />
            </div>
            <div class="field-group">
              <label>Cross-sell Product IDs (comma)</label>
              <input type="text" id="f-crossSells" value="${(form.crossSells||[]).join(", ")}" />
            </div>
            <div class="field-group">
              <label>Grouped Product IDs (comma) — for grouped type</label>
              <input type="text" id="f-groupedProducts" value="${(form.groupedProducts||[]).join(", ")}" />
            </div>
          </div>
        </div>
      </div>

      <div class="tab-panel" data-panel="shipping">
        <div class="card">
          <div class="grid grid-3">
            <div class="field-group"><label>Weight</label><input type="text" id="f-weight" value="${escapeHtml(form.weight)}" /></div>
            <div class="field-group"><label>Length</label><input type="text" id="f-length" value="${escapeHtml(form.length)}" /></div>
            <div class="field-group"><label>Width</label><input type="text" id="f-width" value="${escapeHtml(form.width)}" /></div>
            <div class="field-group"><label>Height</label><input type="text" id="f-height" value="${escapeHtml(form.height)}" /></div>
            <div class="field-group"><label>Shipping Class</label><input type="text" id="f-shippingClass" value="${escapeHtml(form.shippingClass)}" /></div>
            <div class="field-group"><label>GTIN/UPC/EAN</label><input type="text" id="f-gtin" value="${escapeHtml(form.gtin)}" /></div>
          </div>
        </div>
      </div>

      <div class="tab-panel" data-panel="seo">
        <div class="card">
          <div class="grid grid-2">
            <div class="field-group"><label>Meta Title</label><input type="text" id="f-metaTitle" data-testid="f-metaTitle" value="${escapeHtml(form.metaTitle)}" /></div>
            <div class="field-group"><label>Focus Keyword</label><input type="text" id="f-focusKeyword" value="${escapeHtml(form.focusKeyword)}" /></div>
            <div class="field-group" style="grid-column:1/-1;"><label>Meta Description</label><textarea id="f-metaDescription">${escapeHtml(form.metaDescription)}</textarea></div>
            <div class="field-group"><label>URL Slug (SEO)</label><input type="text" id="f-urlSlug" value="${escapeHtml(form.urlSlug)}" /></div>
            <div class="field-group"><label>Live Preview URL</label><input type="url" id="f-livePreviewUrl" value="${escapeHtml(form.livePreviewUrl)}" /></div>
          </div>
        </div>
      </div>

      <div class="tab-panel" data-panel="advanced">
        <div class="card">
          <div class="grid grid-2">
            <div class="field-group"><label>External URL (for external type)</label><input type="url" id="f-externalUrl" value="${escapeHtml(form.externalUrl||'')}" /></div>
            <div class="field-group"><label>Button Text</label><input type="text" id="f-buttonText" value="${escapeHtml(form.buttonText)}" /></div>
            <div class="field-group"><label>Download File URL</label><input type="url" id="f-downloadFile" value="${escapeHtml(form.downloadFile)}" /></div>
            <div class="field-group"><label>Download Limit</label><input type="number" id="f-downloadLimit" value="${form.downloadLimit||''}" /></div>
            <div class="field-group"><label>Product ID Mapping</label><input type="text" id="f-productIdMapping" value="${escapeHtml(form.productIdMapping)}" /></div>
            <div class="field-group"><label>Facebook Pixel Data</label><input type="text" id="f-facebookPixelData" value="${escapeHtml(form.facebookPixelData)}" /></div>
            <div class="field-group"><label>Google Analytics Tag</label><input type="text" id="f-googleAnalyticsTag" value="${escapeHtml(form.googleAnalyticsTag)}" /></div>
            <div class="field-group"><label>Internal Flags (comma)</label><input type="text" id="f-internalFlags" value="${(form.internalFlags||[]).join(', ')}" /></div>
            <div class="field-group"><label>Trust Badges (comma)</label><input type="text" id="f-trustBadges" value="${(form.trustBadges||[]).join(', ')}" /></div>
            <div class="field-group"><label class="checkbox-row" style="text-transform:none;letter-spacing:0;"><input type="checkbox" id="f-reviewsEnabled" ${form.reviewsEnabled?"checked":""}/> Reviews enabled</label></div>
          </div>
        </div>
      </div>
    `;
    document.getElementById("tabContent").innerHTML = html;
    renderDynamicLists();
    renderImages();
    loadCategorySuggestions();
  }

  function renderDynamicLists() {
    const kf = document.getElementById("keyFeaturesList");
    kf.innerHTML = (form.keyFeatures || []).map((f, i) => {
      const txt = typeof f === "string" ? f : (f.title || f.text || "");
      return `<div class="list-row"><input type="text" data-kf="${i}" value="${escapeHtml(txt)}" placeholder="Feature description" /><span class="remove" data-rm-kf="${i}"><i class="fa-solid fa-xmark"></i></span></div>`;
    }).join("");

    const sp = document.getElementById("specsList");
    sp.innerHTML = (form.specifications || []).map((s, i) =>
      `<div class="list-row">
        <input type="text" data-spec-label="${i}" value="${escapeHtml(s.label||'')}" placeholder="Label" style="max-width: 250px;" />
        <input type="text" data-spec-value="${i}" value="${escapeHtml(s.value||'')}" placeholder="Value" />
        <span class="remove" data-rm-spec="${i}"><i class="fa-solid fa-xmark"></i></span>
      </div>`).join("");

    const fq = document.getElementById("faqsList");
    fq.innerHTML = (form.faqs || []).map((f, i) =>
      `<div class="list-row" style="flex-direction:column; align-items:stretch;">
        <input type="text" data-faq-q="${i}" value="${escapeHtml(f.question||'')}" placeholder="Question" />
        <textarea data-faq-a="${i}" placeholder="Answer">${escapeHtml(f.answer||'')}</textarea>
        <button class="btn btn-sm btn-danger" data-rm-faq="${i}" style="align-self:flex-end;"><i class="fa-solid fa-xmark"></i> Remove</button>
      </div>`).join("");

    const at = document.getElementById("attrsList");
    at.innerHTML = (form.attributes || []).map((a, i) =>
      `<div class="list-row" style="flex-direction:column; align-items:stretch;">
        <div class="row">
          <input type="text" data-attr-name="${i}" value="${escapeHtml(a.name||'')}" placeholder="Attribute name (e.g. Color)" />
          <label class="checkbox-row" style="text-transform:none;letter-spacing:0;"><input type="checkbox" data-attr-vis="${i}" ${a.visible!==false?"checked":""}/> Visible</label>
          <label class="checkbox-row" style="text-transform:none;letter-spacing:0;"><input type="checkbox" data-attr-var="${i}" ${a.variation?"checked":""}/> Used for variations</label>
          <button class="btn btn-sm btn-danger" data-rm-attr="${i}"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <input type="text" data-attr-opts="${i}" value="${escapeHtml((a.options||a.option||[]).join(', '))}" placeholder="Options (comma): Red, Blue, Green" />
      </div>`).join("");

    const vs = document.getElementById("varsList");
    vs.innerHTML = (form.variations || []).map((v, i) =>
      `<div class="list-row" style="flex-direction:column; align-items:stretch; gap:6px;">
        <div class="row">
          <input type="text" data-var-sku="${i}" value="${escapeHtml(v.sku||'')}" placeholder="Variation SKU (auto)" />
          <input type="number" step="0.01" data-var-reg="${i}" value="${v.regularPrice ?? ''}" placeholder="Regular price" />
          <input type="number" step="0.01" data-var-sale="${i}" value="${v.salePrice ?? ''}" placeholder="Sale price" />
          <input type="number" data-var-stock="${i}" value="${v.stockQuantity ?? ''}" placeholder="Stock" />
          <button class="btn btn-sm btn-danger" data-rm-var="${i}"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <input type="text" data-var-attrs="${i}" value='${escapeHtml(JSON.stringify(v.attributes||[]))}' placeholder='Attributes JSON: [{"name":"Color","option":"Red"}]' />
      </div>`).join("");
  }

  async function loadCategorySuggestions() {
    try {
      const c = await API.get("/api/categories");
      const list = (c.items||[]).slice(0, 30).map(it => it.name);
      document.getElementById("catSuggestions").innerHTML = "Existing: " + list.map(n => `<span class="tag-chip" style="cursor:pointer; margin: 2px;" onclick="window.__addCat('${n.replace(/'/g,"\\'")}')">${escapeHtml(n)}</span>`).join("");
    } catch (e) {}
  }
  window.__addCat = (name) => {
    const el = document.getElementById("f-categories");
    const set = new Set(el.value.split(",").map(s=>s.trim()).filter(Boolean));
    set.add(name);
    el.value = Array.from(set).join(", ");
  };

  function renderImages() {
    const grid = document.getElementById("imageGrid");
    if (!grid) return;
    if (!form.productImages?.length) {
      grid.innerHTML = `<div class="dropzone" style="grid-column:1/-1;">No images yet. Use Upload above to add product images.</div>`;
      return;
    }
    grid.innerHTML = form.productImages.map((im, i) =>
      `<div class="image-thumb"><img src="${escapeHtml(im.src||'')}" /><button class="remove" data-rm-img="${i}"><i class="fa-solid fa-xmark"></i></button></div>`
    ).join("");
  }

  // tab switching
  document.getElementById("tabs").addEventListener("click", (e) => {
    const t = e.target.closest(".tab");
    if (!t) return;
    document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(x=>x.classList.remove("active"));
    t.classList.add("active");
    document.querySelector(`[data-panel="${t.dataset.tab}"]`).classList.add("active");
  });

  // dynamic events
  document.body.addEventListener("click", async (e) => {
    if (e.target.closest("#addKeyFeature")) { form.keyFeatures = [...(form.keyFeatures||[]), ""]; renderDynamicLists(); }
    if (e.target.closest("#addSpec")) { form.specifications = [...(form.specifications||[]), { label: "", value: "" }]; renderDynamicLists(); }
    if (e.target.closest("#addFaq")) { form.faqs = [...(form.faqs||[]), { question: "", answer: "" }]; renderDynamicLists(); }
    if (e.target.closest("#addAttr")) { form.attributes = [...(form.attributes||[]), { name: "", options: [], visible: true, variation: false }]; renderDynamicLists(); }
    if (e.target.closest("#addVar")) { form.variations = [...(form.variations||[]), { sku: "", regularPrice: "", salePrice: "", stockQuantity: 0, attributes: [] }]; renderDynamicLists(); }

    const rmKf = e.target.closest("[data-rm-kf]"); if (rmKf) { form.keyFeatures.splice(Number(rmKf.dataset.rmKf), 1); renderDynamicLists(); }
    const rmSpec = e.target.closest("[data-rm-spec]"); if (rmSpec) { form.specifications.splice(Number(rmSpec.dataset.rmSpec), 1); renderDynamicLists(); }
    const rmFaq = e.target.closest("[data-rm-faq]"); if (rmFaq) { form.faqs.splice(Number(rmFaq.dataset.rmFaq), 1); renderDynamicLists(); }
    const rmAttr = e.target.closest("[data-rm-attr]"); if (rmAttr) { form.attributes.splice(Number(rmAttr.dataset.rmAttr), 1); renderDynamicLists(); }
    const rmVar = e.target.closest("[data-rm-var]"); if (rmVar) { form.variations.splice(Number(rmVar.dataset.rmVar), 1); renderDynamicLists(); }
    const rmImg = e.target.closest("[data-rm-img]"); if (rmImg) {
      const i = Number(rmImg.dataset.rmImg);
      form.productImages.splice(i, 1);
      form.productImageMediaIds.splice(i, 1);
      renderImages();
    }

    if (e.target.closest("#generateSku")) {
      try {
        collectForm();
        const r = await API.post("/api/sku/generate", form);
        form.sku = r.item.sku;
        form.variations = r.item.variations || form.variations;
        document.getElementById("f-sku").value = form.sku;
        renderDynamicLists();
        toast(`Generated SKU: ${form.sku}`, "success");
      } catch (err) { toast(err.message || "Failed to generate", "error"); }
    }

    if (e.target.closest("#saveBtn")) saveProduct();
  });

  // image upload
  document.body.addEventListener("change", async (e) => {
    if (e.target.id !== "imageUpload") return;
    const files = Array.from(e.target.files || []);
    for (const f of files) {
      try {
        const fd = new FormData();
        fd.append("file", f);
        const res = await fetch("/api/media/upload", { method: "POST", body: fd, credentials: "include" });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.message || "Upload failed");
        form.productImages.push({ id: data.item.id, src: data.item.src, name: data.item.title, alt: form.altText || "" });
        form.productImageMediaIds.push(data.item.id);
        toast(`Uploaded ${f.name}`, "success");
      } catch (err) { toast(err.message, "error"); }
    }
    e.target.value = "";
    renderImages();
  });

  function collectForm() {
    const get = (id) => document.getElementById(id);
    const numOrUndef = (v) => v === "" || v === null || v === undefined ? undefined : Number(v);
    const csv = (id) => (get(id)?.value || "").split(",").map(s => s.trim()).filter(Boolean);

    form.name = get("f-name").value.trim();
    form.slug = get("f-slug").value.trim();
    form.sku = get("f-sku").value.trim();
    form.brand = get("f-brand").value.trim();
    form.type = get("f-type").value;
    form.status = get("f-status").value;
    form.currency = get("f-currency").value.trim() || "INR";
    form.featured = get("f-featured").checked;

    form.regularPrice = numOrUndef(get("f-regularPrice").value);
    form.salePrice = numOrUndef(get("f-salePrice").value);
    form.saleStartDate = get("f-saleStartDate").value || "";
    form.saleEndDate = get("f-saleEndDate").value || "";
    form.stockStatus = get("f-stockStatus").value;
    form.stockQuantity = numOrUndef(get("f-stockQuantity").value);
    form.lowStockThreshold = numOrUndef(get("f-lowStockThreshold").value);
    form.backorders = get("f-backorders").value;
    form.soldIndividually = get("f-soldIndividually").checked;

    form.shortDescription = get("f-shortDescription").value;
    form.fullDescription = get("f-fullDescription").value;
    form.purchaseNote = get("f-purchaseNote").value;
    form.altText = get("f-altText").value;

    form.weight = get("f-weight").value;
    form.length = get("f-length").value;
    form.width = get("f-width").value;
    form.height = get("f-height").value;
    form.shippingClass = get("f-shippingClass").value;
    form.gtin = get("f-gtin").value;

    form.metaTitle = get("f-metaTitle").value;
    form.metaDescription = get("f-metaDescription").value;
    form.focusKeyword = get("f-focusKeyword").value;
    form.urlSlug = get("f-urlSlug").value;
    form.livePreviewUrl = get("f-livePreviewUrl").value;

    form.externalUrl = get("f-externalUrl").value || undefined;
    form.buttonText = get("f-buttonText").value;
    form.downloadFile = get("f-downloadFile").value;
    form.downloadLimit = numOrUndef(get("f-downloadLimit").value);

    form.productIdMapping = get("f-productIdMapping").value;
    form.facebookPixelData = get("f-facebookPixelData").value;
    form.googleAnalyticsTag = get("f-googleAnalyticsTag").value;
    form.internalFlags = csv("f-internalFlags");
    form.trustBadges = csv("f-trustBadges");
    form.reviewsEnabled = get("f-reviewsEnabled").checked;

    form.categories = csv("f-categories");
    form.tags = csv("f-tags");
    form.upsells = csv("f-upsells");
    form.crossSells = csv("f-crossSells");
    form.groupedProducts = csv("f-groupedProducts");

    // dynamic lists
    form.keyFeatures = Array.from(document.querySelectorAll("[data-kf]")).map(el => el.value).filter(Boolean);
    form.specifications = Array.from(document.querySelectorAll("[data-spec-label]")).map((el, i) => ({
      label: el.value,
      value: document.querySelector(`[data-spec-value="${i}"]`)?.value || ""
    })).filter(s => s.label || s.value);
    form.faqs = Array.from(document.querySelectorAll("[data-faq-q]")).map((el, i) => ({
      question: el.value,
      answer: document.querySelector(`[data-faq-a="${i}"]`)?.value || ""
    })).filter(s => s.question || s.answer);

    form.attributes = Array.from(document.querySelectorAll("[data-attr-name]")).map((el, i) => ({
      name: el.value,
      options: (document.querySelector(`[data-attr-opts="${i}"]`)?.value || "").split(",").map(s=>s.trim()).filter(Boolean),
      visible: document.querySelector(`[data-attr-vis="${i}"]`)?.checked ?? true,
      variation: document.querySelector(`[data-attr-var="${i}"]`)?.checked ?? false
    })).filter(a => a.name);

    form.variations = Array.from(document.querySelectorAll("[data-var-sku]")).map((el, i) => {
      let attrs = [];
      try { attrs = JSON.parse(document.querySelector(`[data-var-attrs="${i}"]`)?.value || "[]"); } catch (e) { attrs = []; }
      return {
        id: form.variations[i]?.id,
        sku: el.value,
        regularPrice: numOrUndef(document.querySelector(`[data-var-reg="${i}"]`)?.value),
        salePrice: numOrUndef(document.querySelector(`[data-var-sale="${i}"]`)?.value),
        stockQuantity: numOrUndef(document.querySelector(`[data-var-stock="${i}"]`)?.value),
        attributes: attrs
      };
    });
  }

  async function saveProduct() {
    collectForm();
    if (!form.name) { toast("Product name is required", "error"); return; }
    const btn = document.getElementById("saveBtn");
    btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Saving...`;
    try {
      let res;
      if (isEdit) res = await API.put(`/api/products/${productId}`, form);
      else res = await API.post(`/api/products`, form);
      toast(res.feedback?.message || "Saved", "success");
      if (!isEdit && res.item?.updateProductId) {
        setTimeout(() => location.href = `/product-form.html?id=${res.item.updateProductId}`, 600);
      } else {
        // refresh from server
        const r = await API.get(`/api/products/${res.item.updateProductId || productId}`);
        form = { ...form, ...r.item };
        renderTabs();
      }
    } catch (err) {
      console.error(err);
      const detail = err.data?.detail ? JSON.stringify(err.data.detail) : "";
      toast(`${err.message}${detail ? " — " + detail.slice(0, 200) : ""}`, "error", 6000);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-floppy-disk"></i> Save`;
    }
  }

  renderTabs();
})();

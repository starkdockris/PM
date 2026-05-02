const { z } = require("zod");

const optionalString = z
  .string()
  .trim()
  .optional()
  .or(z.literal(""))
  .transform((v) => (v === "" ? undefined : v));

const optionalNumber = z
  .union([z.number(), z.string()])
  .optional()
  .transform((v) => {
    if (v === undefined || v === "" || v === null) return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  });

const variationSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  sku: optionalString,
  regularPrice: optionalNumber,
  salePrice: optionalNumber,
  stockQuantity: optionalNumber,
  imageMediaId: optionalNumber,
  imageSrc: optionalString,
  attributes: z
    .array(
      z.object({
        name: z.string(),
        option: z.string()
      })
    )
    .optional()
    .default([])
});

const attributeSchema = z.object({
  name: z.string(),
  options: z.array(z.string()).default([]),
  visible: z.boolean().optional().default(true),
  variation: z.boolean().optional().default(false)
});

const metaRowSchema = z.object({
  key: z.string(),
  value: z.union([z.string(), z.number(), z.boolean()]).transform((v) => String(v))
});

const productImageSchema = z.object({
  id: z.union([z.number(), z.string()]),
  src: optionalString,
  name: optionalString,
  alt: optionalString
});

const keyFeatureSchema = z.union([
  z.string(),
  z.object({ title: z.string().optional(), text: z.string().optional() })
]);

const specificationSchema = z.object({
  label: z.string().optional(),
  value: z.string().optional()
});

const faqSchema = z.object({
  question: z.string().optional(),
  answer: z.string().optional()
});

const productSchema = z
  .object({
    updateProductId: z.union([z.number(), z.string()]).optional(),
    editFlow: z.boolean().optional(),

    name: z.string().min(1, "Product name is required"),
    slug: optionalString,
    sku: optionalString,
    type: z.enum(["simple", "variable", "grouped", "external"]).default("simple"),
    status: z.enum(["publish", "draft", "pending", "private"]).default("draft"),
    featured: z.boolean().optional().default(false),

    shortDescription: optionalString,
    fullDescription: optionalString,

    keyFeatures: z.array(keyFeatureSchema).optional().default([]),
    specifications: z.array(specificationSchema).optional().default([]),
    faqs: z.array(faqSchema).optional().default([]),

    regularPrice: optionalNumber,
    salePrice: optionalNumber,
    saleStartDate: optionalString,
    saleEndDate: optionalString,
    currency: optionalString,

    stockStatus: z.enum(["instock", "outofstock", "onbackorder"]).optional().default("instock"),
    stockQuantity: optionalNumber,
    lowStockThreshold: optionalNumber,
    backorders: z.enum(["no", "notify", "yes"]).optional().default("no"),
    soldIndividually: z.boolean().optional().default(false),

    weight: optionalString,
    length: optionalString,
    width: optionalString,
    height: optionalString,
    shippingClass: optionalString,

    altText: optionalString,
    categories: z.array(z.string()).optional().default([]),
    tags: z.array(z.string()).optional().default([]),
    brand: optionalString,

    attributes: z.array(attributeSchema).optional().default([]),
    variations: z.array(variationSchema).optional().default([]),

    upsells: z.array(z.union([z.string(), z.number()])).optional().default([]),
    crossSells: z.array(z.union([z.string(), z.number()])).optional().default([]),
    groupedProducts: z.array(z.union([z.string(), z.number()])).optional().default([]),

    productImageMediaIds: z.array(z.union([z.string(), z.number()])).optional().default([]),
    productImages: z.array(productImageSchema).optional().default([]),

    downloadFile: optionalString,
    downloadLimit: optionalNumber,
    externalUrl: optionalString,
    livePreviewUrl: optionalString,
    buttonText: optionalString,

    metaTitle: optionalString,
    metaDescription: optionalString,
    focusKeyword: optionalString,
    urlSlug: optionalString,
    metaData: z.array(metaRowSchema).optional().default([]),

    gtin: optionalString,
    internalFlags: z.array(z.string()).optional().default([]),
    reviewsEnabled: z.boolean().optional().default(true),
    purchaseNote: optionalString,
    trustBadges: z.array(z.string()).optional().default([]),
    productIdMapping: optionalString,
    facebookPixelData: optionalString,
    googleAnalyticsTag: optionalString
  })
  .passthrough();

module.exports = { productSchema };

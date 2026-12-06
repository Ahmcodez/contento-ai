const { z } = require('zod');

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

// Only https images: the page links to them, and a mixed-content or javascript: URL must never get in.
const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .url()
  .refine((u) => u.startsWith('https://'), 'Must be an https:// URL')
  .optional()
  .nullable()
  .or(z.literal(''))
  .transform((v) => (v ? v : null));

const postBody = z.object({
  title: z.string().trim().min(3, 'Give the post a title').max(200),
  // Optional: made from the title when left out.
  slug: z.string().trim().toLowerCase().max(100).regex(SLUG, 'Lowercase letters, numbers and single hyphens only').optional().or(z.literal('')),
  excerpt: z.string().trim().max(400).default(''),
  contentMd: z.string().max(200000).default(''),
  metaTitle: optionalText(120),
  metaDescription: optionalText(200),
  primaryKeyword: optionalText(120),
  keywords: z
    .array(z.string().trim().min(1).max(80))
    .max(20)
    .default([])
    .transform((list) => [...new Set(list)]),
  coverImageUrl: httpsUrl,
  coverImageAlt: optionalText(200),
  authorName: z.string().trim().min(1).max(80).default('The Contento Team'),
  status: z.enum(['draft', 'published']).default('draft'),
  // ISO date-time. Leave out to publish now; a future time schedules the post.
  publishedAt: z.string().datetime({ offset: true }).optional().nullable().or(z.literal('')),
});

const createBody = z.object({ body: postBody });
const updateBody = z.object({ body: postBody, params: z.object({ id: z.string().uuid() }) });
const idParam = z.object({ params: z.object({ id: z.string().uuid() }) });
const slugParam = z.object({ params: z.object({ slug: z.string().regex(SLUG).max(100) }) });
const listQuery = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(12),
  }),
});

module.exports = { createBody, updateBody, idParam, slugParam, listQuery, SLUG };

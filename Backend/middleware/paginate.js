/**
 * paginate(key) — opt-in pagination for list endpoints.
 *
 * Only active when the request has ?page=N (1-based). Optional ?limit=M
 * (default 20, max 100). Slices body[key] and adds:
 *   pagination: { page, limit, total, pages, hasNext, hasPrev }
 * Without ?page the response is unchanged, so existing callers keep working.
 *
 *   router.get("/files", paginate("files"), handler)
 */
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export function pageParams(req) {
  if (req.query.page === undefined) return null;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));
  return { page, limit, skip: (page - 1) * limit };
}

export function pageMeta({ page, limit }, total) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, pages, hasNext: page < pages, hasPrev: page > 1 };
}

/**
 * paginate(key, { filter, extra })
 *   filter(req, item) → keep item?   (server-side search/filters, applied before paging)
 *   extra(req, fullList) → object merged into the response (totals/counts over all rows)
 */
export function paginate(key, opts = {}) {
  return (req, res, next) => {
    const p = pageParams(req);
    if (!p) return next();
    const json = res.json.bind(res);
    res.json = (body) => {
      const list = body && Array.isArray(body[key]) ? body[key] : null;
      if (!list || res.statusCode >= 400) return json(body);
      const filtered = opts.filter ? list.filter((x) => opts.filter(req, x)) : list;
      return json({
        ...body,
        ...(opts.extra ? opts.extra(req, list) : {}),
        [key]: filtered.slice(p.skip, p.skip + p.limit),
        pagination: pageMeta(p, filtered.length),
      });
    };
    next();
  };
}

/** case-insensitive "q" search over the given fields */
export const matchQ = (req, item, fields) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  return !q || fields.map((f) => String(item[f] ?? "")).join(" ").toLowerCase().includes(q);
};

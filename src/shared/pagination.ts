/**
 * Server-side pagination helpers (Challenge 4).
 *
 * The frontend sends `?page=&limit=&sortBy=&sortOrder=` and reads
 * `meta.{page,limit,total,totalPages,hasMore}` from the envelope. Everything
 * here exists so `.skip()` / `.limit()` and the `meta` block stay identical
 * across every list endpoint.
 */

import type { ApiMeta } from "./api-response.js";

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 12;
/** Hard ceiling — never let a client request an unbounded page. */
export const MAX_LIMIT = 50;

export type PaginationInput = {
  page?: unknown;
  limit?: unknown;
};

export type Pagination = {
  page: number;
  limit: number;
  skip: number;
};

/** Coerce untrusted query params into a safe, positive pagination triple. */
export function parsePagination(input: PaginationInput = {}): Pagination {
  const page = toPositiveInt(input.page, DEFAULT_PAGE);
  const limit = Math.min(toPositiveInt(input.limit, DEFAULT_LIMIT), MAX_LIMIT);

  return { page, limit, skip: (page - 1) * limit };
}

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
}

/** Build the `meta` block from a total record count. */
export function buildMeta(total: number, pagination: Pagination): ApiMeta {
  const totalPages = Math.max(1, Math.ceil(total / pagination.limit));

  return {
    page: pagination.page,
    limit: pagination.limit,
    total,
    totalPages,
    hasMore: pagination.page < totalPages,
  };
}

/**
 * Stable sort: append `_id` as the tiebreaker so equal `sortBy` values keep a
 * deterministic order across pages (otherwise records can repeat or vanish
 * between page 1 and page 2).
 */
export function buildSort(
  sortBy: string | undefined,
  sortOrder: string | undefined,
  allowed: readonly string[],
  fallback: string,
): Record<string, 1 | -1> {
  const field = sortBy && allowed.includes(sortBy) ? sortBy : fallback;
  const direction: 1 | -1 = sortOrder === "asc" ? 1 : -1;
  return { [field]: direction, _id: 1 };
}

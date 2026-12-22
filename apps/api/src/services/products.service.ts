// База продуктов (ФТ.03, ФТ.04) и поиск по штрих-коду (ТЗ, п. 4.6).
import {
  assessNutrition,
  findConsensus,
  normalizeBarcode,
  type Nutrients,
  type ProductCreateInput,
  type ScannedCodeType,
} from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import { Prisma } from "../db.ts";
import type { Product } from "../generated/prisma/client.ts";
import { num } from "../lib/convert.ts";
import { badRequest, conflict, forbidden, notFound, unprocessable } from "../lib/http.ts";

export const SEARCH_PAGE_SIZE = 20;
/** Повторно спрашивать OFF о товаре без КБЖУ не чаще раза в неделю. */
const OFF_RECHECK_MS = 7 * 24 * 60 * 60 * 1000;

export function serializeProduct(p: Product, userId?: string) {
  return {
    id: p.id,
    name: p.name,
    brand: p.brand,
    barcode: p.barcode,
    kcal: num(p.kcal),
    protein: num(p.protein),
    fat: num(p.fat),
    carbs: num(p.carbs),
    pieceWeightG: num(p.pieceWeightG),
    packageSize: p.packageSize,
    source: p.source,
    status: p.status,
    quality: p.quality,
    rejectReason: p.rejectReason,
    isOwn: userId != null && p.createdById === userId,
  };
}

export function perHundred(p: Product): Nutrients | null {
  if (p.kcal == null || p.protein == null || p.fat == null || p.carbs == null) return null;
  return { kcal: num(p.kcal), protein: num(p.protein), fat: num(p.fat), carbs: num(p.carbs) };
}

/** Продукты, которые видит пользователь: общая база и свои. */
export const visibleTo = (userId: string): Prisma.ProductWhereInput => ({
  deletedAt: null,
  OR: [{ status: "approved" }, { createdById: userId }],
});

export async function getVisibleProduct(deps: Deps, userId: string, id: string) {
  const product = await deps.db.product.findFirst({ where: { id, ...visibleTo(userId) } });
  if (!product) throw notFound("Продукт не найден", "product_not_found");
  return product;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Грубое отсечение окончаний, чтобы «гречка» находила «гречневая», а «яйца» — «яйцо». */
export function searchStem(term: string): string {
  if (term.length >= 6) return term.slice(0, -2);
  if (term.length >= 4) return term.slice(0, -1);
  return term;
}

export async function searchProducts(deps: Deps, userId: string, q: string, page: number) {
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 6);
  const nameFilters = terms.map((t) => Prisma.sql`AND name ILIKE ${`%${escapeLike(searchStem(t))}%`}`);
  const offset = (page - 1) * SEARCH_PAGE_SIZE;

  const rows = await deps.db.$queryRaw<{ id: string }[]>`
    SELECT id FROM products
    WHERE deleted_at IS NULL AND kcal IS NOT NULL
      AND (status = 'approved' OR created_by_id = ${userId}::uuid)
      ${Prisma.join(nameFilters, " ")}
    ORDER BY created_by_id = ${userId}::uuid IS TRUE DESC,
      (lower(name) LIKE ${`${escapeLike(q.toLowerCase())}%`}) DESC,
      source = 'base' DESC,
      similarity(name, ${q}) DESC,
      length(name), name
    LIMIT ${SEARCH_PAGE_SIZE + 1} OFFSET ${offset}`;

  const ids = rows.slice(0, SEARCH_PAGE_SIZE).map((r) => r.id);
  const products = await deps.db.product.findMany({ where: { id: { in: ids } } });
  const byId = new Map(products.map((p) => [p.id, p]));
  return {
    items: ids.flatMap((id) => (byId.has(id) ? [serializeProduct(byId.get(id)!, userId)] : [])),
    page,
    hasMore: rows.length > SEARCH_PAGE_SIZE,
  };
}

/** Продукты, созданные пользователем (раздел «Свои продукты»). */
export async function myProducts(deps: Deps, userId: string) {
  const products = await deps.db.product.findMany({
    where: { createdById: userId, deletedAt: null },
    orderBy: { updatedAt: "desc" },
  });
  return products.map((p) => serializeProduct(p, userId));
}

export async function recentProducts(deps: Deps, userId: string) {
  const rows = await deps.db.diaryEntry.groupBy({
    by: ["productId"],
    where: { userId, deletedAt: null, productId: { not: null } },
    _max: { createdAt: true },
    orderBy: { _max: { createdAt: "desc" } },
    take: 20,
  });
  const ids = rows.map((r) => r.productId!).filter(Boolean);
  const products = await deps.db.product.findMany({ where: { id: { in: ids }, ...visibleTo(userId) } });
  const byId = new Map(products.map((p) => [p.id, p]));
  return ids.flatMap((id) => (byId.has(id) ? [serializeProduct(byId.get(id)!, userId)] : []));
}

// --- Поиск по штрих-коду ---

/** Результат: найденный продукт или 404 с данными для формы создания. */
export async function lookupBarcode(deps: Deps, userId: string, raw: string, type: ScannedCodeType) {
  const normalized = normalizeBarcode(raw, type);
  if (normalized.status === "invalid") {
    throw badRequest("Код не распознан, попробуйте еще раз", { reason: normalized.reason });
  }
  if (normalized.status === "in_store") {
    throw unprocessable("Это весовой товар магазина — найдите продукт через поиск", "in_store_barcode");
  }
  const barcode = normalized.code;

  // 1. База NutriBalance: сначала общий продукт, затем собственный
  const candidates = await deps.db.product.findMany({
    where: { barcode, ...visibleTo(userId) },
    orderBy: { updatedAt: "desc" },
  });
  const shared = candidates.find((p) => p.status === "approved");
  const own = candidates.find((p) => p.createdById === userId && perHundred(p));
  const usable = shared && perHundred(shared) ? shared : own;
  if (usable) return { product: serializeProduct(usable, userId), from: "database" as const };

  // 2. Open Food Facts (если о товаре без КБЖУ не спрашивали недавно)
  const recentlyChecked =
    shared?.offSyncedAt && deps.now().getTime() - shared.offSyncedAt.getTime() < OFF_RECHECK_MS;
  let offUnavailable = false;
  let prefillName = shared?.name ?? null;
  let prefillBrand = shared?.brand ?? null;

  if (!recentlyChecked) {
    const result = await deps.off.fetchProduct(barcode);
    if (result.status === "unavailable") offUnavailable = true;
    if (result.status === "found") {
      const off = result.product;
      const saved = await saveOffProduct(deps, barcode, off, shared);
      if (saved && perHundred(saved)) return { product: serializeProduct(saved, userId), from: "open_food_facts" as const };
      prefillName = off.name ?? prefillName;
      prefillBrand = off.brand ?? prefillBrand;
    } else if (result.status === "not_found" && shared) {
      await deps.db.product.update({ where: { id: shared.id }, data: { offSyncedAt: deps.now() } });
    }
  }

  throw notFound("Продукт не найден в базе. Хотите добавить его?", "product_not_found", {
    prefill: { barcode, name: prefillName, brand: prefillBrand },
    offUnavailable,
  });
}

/** Сохраняет товар OFF в общую базу (или дополняет запись без КБЖУ). */
async function saveOffProduct(
  deps: Deps,
  barcode: string,
  off: { name: string | null; brand: string | null; nutrients: Nutrients | null; packageSize: string | null },
  existing: Product | undefined,
) {
  if (!off.name && !off.nutrients) return null;
  const data = {
    name: off.name ?? existing?.name ?? `Товар ${barcode}`,
    brand: off.brand,
    packageSize: off.packageSize,
    offSyncedAt: deps.now(),
    ...(off.nutrients
      ? {
          ...off.nutrients,
          quality: assessNutrition(off.nutrients).quality,
        }
      : {}),
  };
  if (existing) return deps.db.product.update({ where: { id: existing.id }, data });
  return deps.db.product.create({ data: { ...data, barcode, source: "off", status: "approved" } });
}

// --- Пользовательские продукты ---

function normalizeOptionalBarcode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const r = normalizeBarcode(raw);
  if (r.status === "invalid") throw badRequest("Некорректный штрих-код", { fields: { barcode: "Некорректный штрих-код" } });
  // Внутренние коды магазинов не уникальны — не сохраняем их
  return r.status === "ok" ? r.code : null;
}

function productData(input: ProductCreateInput) {
  const nutrients = { kcal: input.kcal, protein: input.protein, fat: input.fat, carbs: input.carbs };
  return {
    name: input.name,
    brand: input.brand ?? null,
    pieceWeightG: input.pieceWeightG ?? null,
    ...nutrients,
    quality: assessNutrition(nutrients).quality,
  };
}

export async function createProduct(deps: Deps, userId: string, input: ProductCreateInput) {
  const barcode = normalizeOptionalBarcode(input.barcode);
  const product = await deps.db.product.create({
    data: { ...productData(input), barcode, source: "user", status: "private", createdById: userId },
  });
  // Ввод с штрих-кодом считается независимым подтверждением (ФТ.04)
  if (barcode) {
    await recordSubmission(deps, userId, product);
    await runAutoApproval(deps, barcode);
  }
  return serializeProduct(product, userId);
}

async function getOwnProduct(deps: Deps, userId: string, id: string) {
  const product = await deps.db.product.findFirst({ where: { id, deletedAt: null } });
  if (!product) throw notFound("Продукт не найден", "product_not_found");
  if (product.createdById !== userId) throw forbidden("Можно изменять только свои продукты");
  return product;
}

export async function updateProduct(deps: Deps, userId: string, id: string, input: ProductCreateInput) {
  const product = await getOwnProduct(deps, userId, id);
  if (product.status === "approved") throw conflict("Продукт уже в общей базе — изменить его может администратор");
  const updated = await deps.db.product.update({
    where: { id },
    data: {
      ...productData(input),
      barcode: normalizeOptionalBarcode(input.barcode),
      // Измененный продукт снова личный: на модерацию его нужно отправить заново
      status: "private",
      rejectReason: null,
    },
  });
  return serializeProduct(updated, userId);
}

export async function submitProduct(deps: Deps, userId: string, id: string) {
  const product = await getOwnProduct(deps, userId, id);
  if (product.status === "approved" || product.status === "pending") {
    throw conflict("Продукт уже отправлен или находится в общей базе");
  }
  const updated = await deps.db.product.update({ where: { id }, data: { status: "pending", rejectReason: null } });
  await recordSubmission(deps, userId, updated);
  if (updated.barcode) await runAutoApproval(deps, updated.barcode);
  const fresh = await deps.db.product.findUniqueOrThrow({ where: { id } });
  return serializeProduct(fresh, userId);
}

async function recordSubmission(deps: Deps, userId: string, p: Product) {
  const n = perHundred(p);
  if (!n) return;
  await deps.db.productSubmission.create({
    data: { userId, productId: p.id, barcode: p.barcode, name: p.name, ...n },
  });
}

/**
 * Автоподтверждение (ФТ.04): 3 разных пользователя ввели продукт с одним штрих-кодом и совпадающими КБЖУ —
 * в общую базу попадает продукт с медианными значениями.
 */
export async function runAutoApproval(deps: Deps, barcode: string) {
  const existing = await deps.db.product.findFirst({
    where: { barcode, status: "approved", deletedAt: null },
  });
  if (existing && perHundred(existing)) return null;

  const submissions = await deps.db.productSubmission.findMany({
    where: { barcode },
    orderBy: { createdAt: "asc" },
  });
  const consensus = findConsensus(
    submissions.map((s) => ({
      userId: s.userId,
      kcal: num(s.kcal),
      protein: num(s.protein),
      fat: num(s.fat),
      carbs: num(s.carbs),
    })),
  );
  if (!consensus) return null;

  const latest = submissions[submissions.length - 1]!;
  const values = {
    ...consensus,
    quality: assessNutrition(consensus).quality,
  };

  return deps.db.$transaction(async (tx) => {
    const approved = existing
      ? await tx.product.update({ where: { id: existing.id }, data: values })
      : await tx.product.create({
          data: { ...values, name: latest.name, barcode, source: "user", status: "approved" },
        });
    // Заявки с этим штрих-кодом больше не нужны модератору — продукты остаются личными у авторов
    await tx.product.updateMany({ where: { barcode, status: "pending" }, data: { status: "private" } });
    return approved;
  });
}

// --- Избранное ---

export async function listFavorites(deps: Deps, userId: string) {
  const favorites = await deps.db.favorite.findMany({
    where: { userId, product: visibleTo(userId) },
    include: { product: true },
    orderBy: { createdAt: "desc" },
  });
  return favorites.map((f) => serializeProduct(f.product, userId));
}

export async function addFavorite(deps: Deps, userId: string, productId: string) {
  await getVisibleProduct(deps, userId, productId);
  await deps.db.favorite.upsert({
    where: { userId_productId: { userId, productId } },
    create: { userId, productId },
    update: {},
  });
}

export async function removeFavorite(deps: Deps, userId: string, productId: string) {
  await deps.db.favorite.deleteMany({ where: { userId, productId } });
}

// --- Модерация ---

export async function listForModeration(deps: Deps, status: "pending" | "approved" | "rejected", page: number) {
  const where = { status, deletedAt: null, source: "user" as const };
  const [items, total] = await Promise.all([
    deps.db.product.findMany({
      where,
      include: { createdBy: { select: { email: true } } },
      orderBy: { updatedAt: "asc" },
      skip: (page - 1) * SEARCH_PAGE_SIZE,
      take: SEARCH_PAGE_SIZE,
    }),
    deps.db.product.count({ where }),
  ]);
  return {
    items: items.map((p) => ({ ...serializeProduct(p), authorEmail: p.createdBy?.email ?? null })),
    page,
    total,
  };
}

async function getForModeration(deps: Deps, id: string) {
  const product = await deps.db.product.findFirst({ where: { id, deletedAt: null } });
  if (!product) throw notFound("Продукт не найден", "product_not_found");
  return product;
}

export async function approveProduct(deps: Deps, id: string) {
  const product = await getForModeration(deps, id);
  if (product.barcode) {
    const duplicate = await deps.db.product.findFirst({
      where: { barcode: product.barcode, status: "approved", deletedAt: null, id: { not: id } },
    });
    if (duplicate) {
      throw conflict("В общей базе уже есть продукт с этим штрих-кодом — сначала скройте его", "barcode_taken");
    }
  }
  const updated = await deps.db.product.update({ where: { id }, data: { status: "approved", rejectReason: null } });
  return serializeProduct(updated);
}

export async function rejectProduct(deps: Deps, id: string, reason: string) {
  await getForModeration(deps, id);
  const updated = await deps.db.product.update({ where: { id }, data: { status: "rejected", rejectReason: reason } });
  return serializeProduct(updated);
}

export async function adminUpdateProduct(deps: Deps, id: string, input: ProductCreateInput) {
  await getForModeration(deps, id);
  const updated = await deps.db.product.update({
    where: { id },
    data: { ...productData(input), barcode: normalizeOptionalBarcode(input.barcode) },
  });
  return serializeProduct(updated);
}

/** Скрыть ошибочный продукт: мягкое удаление, история дневника не меняется. */
export async function hideProduct(deps: Deps, id: string) {
  await getForModeration(deps, id);
  await deps.db.product.update({ where: { id }, data: { deletedAt: deps.now() } });
}

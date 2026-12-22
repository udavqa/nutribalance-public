// Запросы, которым нужен интернет (RTK Query). Записи дневника, воды, активности и веса
// идут через локальную базу и очередь синхронизации (src/local).
import { createApi, type BaseQueryFn } from "@reduxjs/toolkit/query/react";
import type { ProductCreateInput, ProfileInput, ScannedCodeType } from "@nutribalance/shared";
import { ApiError, apiRequest, type RequestOptions } from "./client";
import type {
  ActivityType,
  BarcodeResponse,
  CaloriesStats,
  ModerationList,
  Period,
  Product,
  ProfileResponse,
  SearchResponse,
  StatsSummary,
  WeightEntry,
} from "./types";

type Args = { path: string } & RequestOptions;
export interface QueryError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

const baseQuery: BaseQueryFn<Args, unknown, QueryError> = async ({ path, ...opts }) => {
  try {
    return { data: await apiRequest(path, opts) };
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError(0, "network", "Нет соединения с сервером");
    return { error: { status: err.status, code: err.code, message: err.message, details: err.details } };
  }
};

export const api = createApi({
  reducerPath: "api",
  baseQuery,
  tagTypes: ["Profile", "Products", "Favorites", "Mine", "Stats", "Weight", "Moderation"],
  endpoints: (b) => ({
    profile: b.query<ProfileResponse, void>({ query: () => ({ path: "/profile" }), providesTags: ["Profile"] }),
    saveProfile: b.mutation<ProfileResponse, ProfileInput>({
      query: (body) => ({ path: "/profile", method: "PUT", body }),
      invalidatesTags: ["Profile", "Stats", "Weight"],
    }),

    // Страницы одного запроса склеиваются в один список (бесконечная прокрутка)
    searchProducts: b.query<SearchResponse, { q: string; page: number }>({
      query: ({ q, page }) => ({ path: `/products/search?q=${encodeURIComponent(q)}&page=${page}` }),
      serializeQueryArgs: ({ queryArgs }) => queryArgs.q,
      merge: (current, incoming) => {
        if (incoming.page === 1) return incoming;
        return { ...incoming, items: [...current.items, ...incoming.items] };
      },
      forceRefetch: ({ currentArg, previousArg }) => currentArg?.page !== previousArg?.page,
      providesTags: ["Products"],
    }),
    recentProducts: b.query<{ items: Product[] }, void>({
      query: () => ({ path: "/products/recent" }),
      providesTags: ["Products"],
    }),
    myProducts: b.query<{ items: Product[] }, void>({ query: () => ({ path: "/products/mine" }), providesTags: ["Mine"] }),
    product: b.query<Product, string>({ query: (id) => ({ path: `/products/${id}` }), providesTags: ["Products"] }),
    lookupBarcode: b.mutation<BarcodeResponse, { code: string; type: ScannedCodeType }>({
      query: ({ code, type }) => ({ path: `/products/barcode/${encodeURIComponent(code)}?type=${type}` }),
    }),
    createProduct: b.mutation<Product, ProductCreateInput>({
      query: (body) => ({ path: "/products", method: "POST", body }),
      invalidatesTags: ["Products", "Mine"],
    }),
    updateProduct: b.mutation<Product, { id: string; body: ProductCreateInput }>({
      query: ({ id, body }) => ({ path: `/products/${id}`, method: "PUT", body }),
      invalidatesTags: ["Products", "Mine"],
    }),
    submitProduct: b.mutation<Product, string>({
      query: (id) => ({ path: `/products/${id}/submit`, method: "POST" }),
      invalidatesTags: ["Products", "Mine"],
    }),

    favorites: b.query<{ items: Product[] }, void>({ query: () => ({ path: "/favorites" }), providesTags: ["Favorites"] }),
    addFavorite: b.mutation<void, string>({
      query: (productId) => ({ path: "/favorites", method: "POST", body: { productId } }),
      invalidatesTags: ["Favorites"],
    }),
    removeFavorite: b.mutation<void, string>({
      query: (productId) => ({ path: `/favorites/${productId}`, method: "DELETE" }),
      invalidatesTags: ["Favorites"],
    }),

    activityTypes: b.query<{ items: ActivityType[] }, void>({ query: () => ({ path: "/activity-types" }) }),

    weight: b.query<{ entries: WeightEntry[] }, Period>({
      query: (period) => ({ path: `/weight?period=${period}` }),
      providesTags: ["Weight"],
    }),
    caloriesStats: b.query<CaloriesStats, Period>({
      query: (period) => ({ path: `/stats/calories?period=${period}` }),
      providesTags: ["Stats"],
    }),
    statsSummary: b.query<StatsSummary, Period>({
      query: (period) => ({ path: `/stats/summary?period=${period}` }),
      providesTags: ["Stats"],
    }),

    moderation: b.query<ModerationList, void>({
      query: () => ({ path: "/admin/products?status=pending" }),
      providesTags: ["Moderation"],
    }),
    approve: b.mutation<Product, string>({
      query: (id) => ({ path: `/admin/products/${id}/approve`, method: "POST" }),
      invalidatesTags: ["Moderation", "Products"],
    }),
    adminUpdateProduct: b.mutation<Product, { id: string; body: ProductCreateInput }>({
      query: ({ id, body }) => ({ path: `/admin/products/${id}`, method: "PUT", body }),
      invalidatesTags: ["Moderation", "Products"],
    }),
    hideProduct: b.mutation<void, string>({
      query: (id) => ({ path: `/admin/products/${id}`, method: "DELETE" }),
      invalidatesTags: ["Moderation", "Products"],
    }),
    reject: b.mutation<Product, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ path: `/admin/products/${id}/reject`, method: "POST", body: { reason } }),
      invalidatesTags: ["Moderation"],
    }),
  }),
});

export const {
  useProfileQuery,
  useSaveProfileMutation,
  useSearchProductsQuery,
  useRecentProductsQuery,
  useMyProductsQuery,
  useProductQuery,
  useLookupBarcodeMutation,
  useCreateProductMutation,
  useUpdateProductMutation,
  useSubmitProductMutation,
  useFavoritesQuery,
  useAddFavoriteMutation,
  useRemoveFavoriteMutation,
  useActivityTypesQuery,
  useWeightQuery,
  useCaloriesStatsQuery,
  useStatsSummaryQuery,
  useModerationQuery,
  useApproveMutation,
  useRejectMutation,
  useAdminUpdateProductMutation,
  useHideProductMutation,
} = api;

/** Сообщение об ошибке для пользователя. */
export function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) return String((error as { message: string }).message);
  return "Что-то пошло не так";
}

import type { RequestHandler } from "express";
import { z } from "zod";
import {
  favoriteSchema,
  moderationListSchema,
  productCreateSchema,
  rejectSchema,
  searchQuerySchema,
} from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import { parse } from "../lib/http.ts";
import { currentUser } from "../middleware/auth.ts";
import * as products from "../services/products.service.ts";

const idParam = z.object({ id: z.uuid("Некорректный идентификатор") });
const barcodeParams = z.object({
  code: z.string().min(1).max(200),
  type: z.enum(["ean13", "ean8", "upc_a", "upc_e", "datamatrix", "unknown"]).default("unknown"),
});

export function productsController(deps: Deps) {
  return {
    search: (async (req, res) => {
      const { q, page } = parse(searchQuerySchema, req.query);
      res.json(await products.searchProducts(deps, currentUser(req).id, q, page));
    }) satisfies RequestHandler,

    mine: (async (req, res) => {
      res.json({ items: await products.myProducts(deps, currentUser(req).id) });
    }) satisfies RequestHandler,

    recent: (async (req, res) => {
      res.json({ items: await products.recentProducts(deps, currentUser(req).id) });
    }) satisfies RequestHandler,

    barcode: (async (req, res) => {
      const { code, type } = parse(barcodeParams, { code: req.params.code, type: req.query.type });
      res.json(await products.lookupBarcode(deps, currentUser(req).id, code, type));
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      const { id } = parse(idParam, req.params);
      const userId = currentUser(req).id;
      res.json(products.serializeProduct(await products.getVisibleProduct(deps, userId, id), userId));
    }) satisfies RequestHandler,

    create: (async (req, res) => {
      res.status(201).json(await products.createProduct(deps, currentUser(req).id, parse(productCreateSchema, req.body)));
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await products.updateProduct(deps, currentUser(req).id, id, parse(productCreateSchema, req.body)));
    }) satisfies RequestHandler,

    submit: (async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await products.submitProduct(deps, currentUser(req).id, id));
    }) satisfies RequestHandler,

    favorites: (async (req, res) => {
      res.json({ items: await products.listFavorites(deps, currentUser(req).id) });
    }) satisfies RequestHandler,

    addFavorite: (async (req, res) => {
      await products.addFavorite(deps, currentUser(req).id, parse(favoriteSchema, req.body).productId);
      res.status(204).end();
    }) satisfies RequestHandler,

    removeFavorite: (async (req, res) => {
      const { productId } = parse(favoriteSchema, req.params);
      await products.removeFavorite(deps, currentUser(req).id, productId);
      res.status(204).end();
    }) satisfies RequestHandler,
  };
}

export function adminController(deps: Deps) {
  return {
    list: (async (req, res) => {
      const { status, page } = parse(moderationListSchema, req.query);
      res.json(await products.listForModeration(deps, status, page));
    }) satisfies RequestHandler,

    approve: (async (req, res) => {
      res.json(await products.approveProduct(deps, parse(idParam, req.params).id));
    }) satisfies RequestHandler,

    reject: (async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await products.rejectProduct(deps, id, parse(rejectSchema, req.body).reason));
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await products.adminUpdateProduct(deps, id, parse(productCreateSchema, req.body)));
    }) satisfies RequestHandler,

    hide: (async (req, res) => {
      await products.hideProduct(deps, parse(idParam, req.params).id);
      res.status(204).end();
    }) satisfies RequestHandler,
  };
}

// Маршруты REST API /api/v1 (ТЗ, п. 4.5)
import { Router } from "express";
import type { Deps } from "../deps.ts";
import { authController, profileController } from "../controllers/auth.controller.ts";
import { diaryController, trackingController } from "../controllers/diary.controller.ts";
import { adminController, productsController } from "../controllers/products.controller.ts";
import { requireAdmin, requireAuth } from "../middleware/auth.ts";

export function apiRouter(deps: Deps): Router {
  const router = Router();
  const auth = authController(deps);
  const profile = profileController(deps);
  const products = productsController(deps);
  const admin = adminController(deps);
  const diary = diaryController(deps);
  const tracking = trackingController(deps);

  router.get("/health", (_req, res) => {
    const revision = process.env.RENDER_GIT_COMMIT;
    res.json({
      status: "ok",
      ...(revision && /^[0-9a-f]{40}$/i.test(revision) ? { revision: revision.slice(0, 12) } : {}),
    });
  });

  // Авторизация — без токена
  router.post("/auth/register", auth.register);
  router.post("/auth/login", auth.login);
  router.post("/auth/refresh", auth.refresh);
  router.post("/auth/logout", auth.logout);

  router.use(requireAuth(deps));

  router.get("/profile", profile.get);
  router.put("/profile", profile.save);
  router.delete("/profile", profile.remove);

  router.get("/products/search", products.search);
  router.get("/products/recent", products.recent);
  router.get("/products/mine", products.mine);
  router.get("/products/barcode/:code", products.barcode);
  router.get("/products/:id", products.get);
  router.post("/products", products.create);
  router.put("/products/:id", products.update);
  router.post("/products/:id/submit", products.submit);

  router.get("/favorites", products.favorites);
  router.post("/favorites", products.addFavorite);
  router.delete("/favorites/:productId", products.removeFavorite);

  router.get("/diary", diary.list);
  router.get("/diary/summary", diary.summary);
  router.post("/diary/entries", diary.create);
  router.patch("/diary/entries/:id", diary.update);
  router.delete("/diary/entries/:id", diary.remove);
  router.post("/diary/copy", diary.copy);

  router.get("/water", tracking.water);
  router.post("/water", tracking.addWater);
  router.delete("/water/:id", tracking.removeWater);

  router.get("/activity-types", tracking.activityTypes);
  router.get("/activities", tracking.activities);
  router.post("/activities", tracking.addActivity);
  router.delete("/activities/:id", tracking.removeActivity);

  router.get("/weight", tracking.weight);
  router.post("/weight", tracking.addWeight);
  router.delete("/weight/:id", tracking.removeWeight);

  router.get("/stats/calories", tracking.calories);
  router.get("/stats/summary", tracking.statsSummary);

  router.get("/admin/products", requireAdmin, admin.list);
  router.post("/admin/products/:id/approve", requireAdmin, admin.approve);
  router.post("/admin/products/:id/reject", requireAdmin, admin.reject);
  router.put("/admin/products/:id", requireAdmin, admin.update);
  router.delete("/admin/products/:id", requireAdmin, admin.hide);

  return router;
}

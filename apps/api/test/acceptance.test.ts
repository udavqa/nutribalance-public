import { afterAll, expect, it } from "vitest";
import request from "supertest";
import { auth, createTestApp, db, createApprovedProduct, makeAdmin, registerUser, PROFILE_30M, onboardedUser, resetDb, TODAY } from "./helpers.ts";

afterAll(() => db.$disconnect());

it("отклоняет отрицательный вес и не меняет профиль", async () => {
  await resetDb();
  const { app } = createTestApp();
  const { token } = await onboardedUser(app);
  const res = await request(app).post("/api/v1/weight").set(auth(token))
    .send({ id: crypto.randomUUID(), date: TODAY, weightKg: -1 });
  expect(res.status).toBe(400);
  const profile = await request(app).get("/api/v1/profile").set(auth(token));
  expect(profile.body.profile.weightKg).toBe(80);
});

// Измеряем локальный HTTP-запрос целиком, без камеры, внешней сети и отрисовки.
it("поиск в каталоге из 37 000 тестовых карточек", async () => {
  await resetDb();
  const { app, off } = createTestApp();
  const { token } = await onboardedUser(app);
  await db.$executeRaw`
    INSERT INTO products (id, name, barcode, kcal, protein, fat, carbs, source, status, updated_at)
    SELECT gen_random_uuid(), CASE WHEN n % 100 = 0 THEN 'Гречка ' ELSE 'Продукт ' END || n,
      CASE WHEN n = 37000 THEN '4607024590690' ELSE n::text END, 110, 4, 1, 21, 'off', 'approved', now()
    FROM generate_series(1,37000) n
  `;
  await db.$executeRaw`ANALYZE products`;
  for (const [path, limit] of [["search?q=греч", 1000], ["barcode/4607024590690", 2000]] as const) {
    const times: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      const response = await request(app).get("/api/v1/products/" + path).set(auth(token));
      times.push(performance.now() - start);
      expect(response.status).toBe(200);
      if (limit === 1000) expect(response.body.items[0].name).toContain("Гречка");
      else expect(response.body.product.name).toBe("Гречка 37000");
    }
    console.log(path, times.map((v) => v.toFixed(1)).join(" "), "ms");
    expect(Math.max(...times)).toBeLessThanOrEqual(limit);
  }
  expect(off.calls).toHaveLength(0);
}, 90000);

it("смена объёма стакана и цели воды отражается в профиле и сводке", async () => {
  await resetDb();
  const { app } = createTestApp();
  const { token } = await onboardedUser(app);
  const res = await request(app).put("/api/v1/profile").set(auth(token))
    .send({ ...PROFILE_30M, glassMl: 300, waterTargetMl: 2100 });
  expect(res.body.profile).toMatchObject({ glassMl: 300, waterTargetMl: 2100 });
  const day = await request(app).get("/api/v1/diary/summary?date=" + TODAY).set(auth(token));
  expect(day.body.waterTargetMl).toBe(2100);
});

it("администратор меняет и скрывает продукт, история пользователя сохраняется", async () => {
  await resetDb();
  const { app } = createTestApp();
  const user = await onboardedUser(app);
  const admin = await registerUser(app);
  await makeAdmin(admin.userId);
  const login = await request(app).post("/api/v1/auth/login").send({ email: admin.email, password: admin.password });
  const credentials = auth(login.body.accessToken);
  const data = { name: "Печенье", protein: 10, fat: 5, carbs: 20, kcal: 165 };
  const product = await createApprovedProduct(data);
  const saved = await request(app).post("/api/v1/diary/entries").set(auth(user.token))
    .send({ id: crypto.randomUUID(), date: TODAY, mealType: "snack", productId: product.id, quantity: 100, unit: "g" });
  expect(saved.status).toBe(201);
  const path = "/api/v1/admin/products/" + product.id;
  const edited = await request(app).put(path).set(credentials).send({ ...data, kcal: 175 });
  expect(edited.body.kcal).toBe(175);
  expect((await request(app).delete(path).set(credentials)).status).toBe(204);
  const search = await request(app).get("/api/v1/products/search?q=печенье").set(auth(user.token));
  expect(search.body.items).toHaveLength(0);
  const diary = await request(app).get("/api/v1/diary?date=" + TODAY).set(auth(user.token));
  expect(diary.body.entries).toMatchObject([{ id: saved.body.id, kcal: 165 }]);
});

it("удаляет активность из списка и возвращает исходный лимит", async () => {
  await resetDb();
  const { app } = createTestApp();
  const { token } = await onboardedUser(app);
  const id = crypto.randomUUID();
  const day = async () => (await request(app).get("/api/v1/diary/summary?date=" + TODAY).set(auth(token))).body;
  const list = async () => (await request(app).get("/api/v1/activities?date=" + TODAY).set(auth(token))).body.items;
  const added = await request(app).post("/api/v1/activities").set(auth(token))
    .send({ id, date: TODAY, activityTypeId: "running", intensity: "moderate", durationMin: 30 });
  expect(added.status).toBe(201);
  expect(await list()).toMatchObject([{ id, kcal: 352 }]);
  expect((await day()).targetKcal).toBeCloseTo(2561, 6);
  expect((await request(app).delete("/api/v1/activities/" + id).set(auth(token))).status).toBe(204);
  expect(await list()).toHaveLength(0);
  const after = await day();
  expect(after.burnedKcal).toBe(0);
  expect(after.targetKcal).toBeCloseTo(2209, 6);
});

import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { roundKcal } from "@nutribalance/shared";
import { auth, createApprovedProduct, createTestApp, db, onboardedUser, resetDb, TODAY } from "./helpers.ts";

let ctx = createTestApp();
let token: string;
let userId: string;
let productId: string;

beforeEach(async () => {
  await resetDb();
  ctx = createTestApp();
  const user = await onboardedUser(ctx.app);
  token = user.token;
  userId = user.userId;
  productId = (await createApprovedProduct({ name: "Сырники", kcal: 250, protein: 10, fat: 20, carbs: 8 })).id;
});
afterAll(() => db.$disconnect());

const addEntry = (body: Record<string, unknown>) =>
  request(ctx.app)
    .post("/api/v1/diary/entries")
    .set(auth(token))
    .send({ id: randomUUID(), date: TODAY, mealType: "breakfast", ...body });

const summary = async (date = TODAY) =>
  (await request(ctx.app).get(`/api/v1/diary/summary?date=${date}`).set(auth(token))).body;

describe("дневник", () => {
  it("тест-кейс «Добавление продукта через поиск»: 150 г × 250 ккал/100 г = 375 ккал", async () => {
    const res = await addEntry({ productId, quantity: 150, unit: "g" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ grams: 150, kcal: 375, protein: 15, fat: 30, carbs: 12, name: "Сырники" });

    const s = await summary();
    expect(s.eaten.kcal).toBe(375);
    expect(s.targetKcal).toBeCloseTo(2209, 6);
    expect(s.remainingKcal).toBeCloseTo(1834, 6);
    expect(s.status.kcal).toBe("ok");
    expect(s.streak).toBe(1);
  });

  it("тест-кейс «Порция в штуках»", async () => {
    const egg = await createApprovedProduct({ name: "Яйцо", kcal: 157, protein: 12.7, fat: 11.5, carbs: 0.7, pieceWeightG: 55 });
    const res = await addEntry({ productId: egg.id, quantity: 2, unit: "pcs" });
    expect(res.body.grams).toBe(110);

    const noPiece = await addEntry({ productId, quantity: 2, unit: "pcs" });
    expect(noPiece.status).toBe(422);
    expect(noPiece.body.error.code).toBe("piece_weight_missing");
  });

  it("быстрое добавление калорий", async () => {
    const res = await addEntry({ mealType: "snack", quick: { kcal: 300 } });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Быстрое добавление", kcal: 300, productId: null });
  });

  it("ФТ.03: исправление на 100 г действует только на выбранную запись, включая повтор, правку и копирование", async () => {
    const product = await createApprovedProduct({ name: "Печенье", kcal: 500, protein: 10, fat: 5, carbs: 20, pieceWeightG: 25 });
    const per100Override = { kcal: 165, protein: 10, fat: 5, carbs: 20 };
    const body = { id: randomUUID(), productId: product.id, quantity: 2, unit: "pcs", per100Override };
    const first = await addEntry(body);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ productId: product.id, grams: 50, kcal: 82.5, protein: 5, fat: 2.5, carbs: 10 });
    expect((await addEntry(body)).status).toBe(200);
    expect((await summary()).eaten.kcal).toBe(82.5);
    const patched = await request(ctx.app).patch(`/api/v1/diary/entries/${body.id}`).set(auth(token)).send({ quantity: 4 });
    expect(patched.body).toMatchObject({ grams: 100, ...per100Override });
    const copy = await addEntry({ productId: product.id, quantity: 4, unit: "pcs", copyFromEntryId: body.id, mealType: "lunch" });
    expect(copy.body).toMatchObject({ grams: 100, ...per100Override });
    const original = await addEntry({ productId: product.id, quantity: 100, unit: "ml" });
    expect(original.body.kcal).toBe(500);
    expect((await summary()).eaten.kcal).toBe(830);
  });

  it("отклоняет некорректные данные на 100 г и попытку применить их к быстрой записи", async () => {
    const base = { kcal: 165, protein: 10, fat: 5, carbs: 20 };
    for (const per100Override of [{ ...base, fat: -1 }, { ...base, carbs: 86 }, { ...base, kcal: 901 }, { kcal: 1 }]) {
      expect((await addEntry({ productId, quantity: 100, unit: "g", per100Override })).status).toBe(400);
    }
    expect((await addEntry({ quick: { kcal: 1 }, per100Override: base })).status).toBe(400);
    expect((await summary()).eaten.kcal).toBe(0);
  });

  it("не копирует снимок КБЖУ из чужого дневника", async () => {
    const original = await addEntry({ productId, quantity: 100, unit: "g" });
    const other = await onboardedUser(ctx.app);
    const res = await request(ctx.app).post("/api/v1/diary/entries").set(auth(other.token))
      .send({ id: randomUUID(), date: TODAY, mealType: "lunch", productId, quantity: 100, unit: "g", copyFromEntryId: original.body.id });
    expect(res.status).toBe(404);
  });

  it("в будущие даты добавлять нельзя, в прошлые — можно", async () => {
    expect((await addEntry({ date: "2026-10-24", productId, quantity: 100, unit: "g" })).status).toBe(422);
    expect((await addEntry({ date: "2026-10-20", productId, quantity: 100, unit: "g" })).status).toBe(201);
  });

  it("суммирует 3 × 33,166 без промежуточного округления в дневнике и статистике", async () => {
    const p = await createApprovedProduct({ name: "Тест", kcal: 165.83, protein: 10.02, fat: 5.01, carbs: 20.03 });
    for (let i = 0; i < 3; i++) {
      const res = await addEntry({ productId: p.id, quantity: 20, unit: "g" });
      expect(res.status).toBe(201);
    }
    const { eaten } = await summary();
    expect(eaten.kcal).toBeCloseTo(99.498, 10);
    expect(roundKcal(eaten.kcal)).toBe(99);
    expect(eaten.protein).toBeCloseTo(6.012, 10);
    expect(eaten.fat).toBeCloseTo(3.006, 10);
    expect(eaten.carbs).toBeCloseTo(12.018, 10);
    const stats = await request(ctx.app).get("/api/v1/stats/summary?period=week").set(auth(token));
    expect(stats.body.average.kcal).toBeCloseTo(99.498, 10);
  });

  it("сохраняет дробные значения при изменении порции, копировании и быстром вводе", async () => {
    const res = await addEntry({ productId, quantity: 0.125, unit: "g" });
    expect(res.body).toMatchObject({ quantity: 0.125, grams: 0.125, kcal: 0.3125 });
    const patch = await request(ctx.app).patch(`/api/v1/diary/entries/${res.body.id}`).set(auth(token)).send({ quantity: 0.375 });
    expect(patch.body).toMatchObject({ grams: 0.375, kcal: 0.9375 });
    const copy = await addEntry({ productId, quantity: 0.375, unit: "g", copyFromEntryId: res.body.id, mealType: "lunch" });
    expect(copy.body.kcal).toBe(0.9375);
    const quick = await addEntry({ quick: { kcal: 10.125, protein: 0.123 } });
    expect(quick.body).toMatchObject({ kcal: 10.125, protein: 0.123 });
  });

  it("тест-кейс «Округление»: 3 × 33,33 г → итог 100 ккал", async () => {
    const p = await createApprovedProduct({ name: "Каша", kcal: 100, protein: 3, fat: 2, carbs: 18 });
    for (let i = 0; i < 3; i++) await addEntry({ productId: p.id, quantity: 33.33, unit: "g" });
    const s = await summary();
    expect(s.eaten.kcal).toBeCloseTo(99.99, 6);
    expect(roundKcal(s.eaten.kcal)).toBe(100);
  });

  it("история не меняется, если продукт изменили в базе; порция пересчитывается из снимка", async () => {
    const created = await addEntry({ productId, quantity: 100, unit: "g" });
    await db.product.update({ where: { id: productId }, data: { kcal: 999 } });

    const list = await request(ctx.app).get(`/api/v1/diary?date=${TODAY}`).set(auth(token));
    expect(list.body.entries[0].kcal).toBe(250);

    const patched = await request(ctx.app)
      .patch(`/api/v1/diary/entries/${created.body.id}`)
      .set(auth(token))
      .send({ quantity: 200 });
    expect(patched.body).toMatchObject({ grams: 200, kcal: 500 });
  });

  it("удаление записи и запрет на чужие записи", async () => {
    const created = await addEntry({ productId, quantity: 100, unit: "g" });
    const other = await onboardedUser(ctx.app);
    const foreign = await request(ctx.app).delete(`/api/v1/diary/entries/${created.body.id}`).set(auth(other.token));
    expect(foreign.status).toBe(404);

    expect((await request(ctx.app).delete(`/api/v1/diary/entries/${created.body.id}`).set(auth(token))).status).toBe(204);
    expect((await summary()).eaten.kcal).toBe(0);
  });

  it("тест-кейс «Копирование приема пищи»", async () => {
    await addEntry({ date: "2026-10-22", productId, quantity: 100, unit: "g" });
    await addEntry({ date: "2026-10-22", productId, quantity: 50, unit: "g" });
    const res = await request(ctx.app)
      .post("/api/v1/diary/copy")
      .set(auth(token))
      .send({ fromDate: "2026-10-22", fromMeal: "breakfast", toDate: TODAY, toMeal: "breakfast" });
    expect(res.status).toBe(201);
    expect(res.body.entries).toHaveLength(2);
    expect((await summary()).eaten.kcal).toBe(375);
  });
});

describe("офлайн-синхронизация", () => {
  it("повторная отправка записи с тем же id не создает дубликат", async () => {
    const id = randomUUID();
    const body = { id, productId, quantity: 100, unit: "g", updatedAt: "2026-10-23T08:00:00.000Z" };
    expect((await addEntry(body)).status).toBe(201);
    expect((await addEntry(body)).status).toBe(200);
    expect(await db.diaryEntry.count({ where: { userId } })).toBe(1);
  });

  it("тест-кейс «Проверка конфликта»: сохраняется более поздняя версия", async () => {
    const id = randomUUID();
    await addEntry({ id, productId, quantity: 100, unit: "g", updatedAt: "2026-10-23T08:00:00.000Z" });
    // Устройство Б изменило запись позже
    await addEntry({ id, productId, quantity: 300, unit: "g", updatedAt: "2026-10-23T08:30:00.000Z" });
    // Устройство А присылает устаревшую правку
    await request(ctx.app)
      .patch(`/api/v1/diary/entries/${id}`)
      .set(auth(token))
      .send({ quantity: 50, updatedAt: "2026-10-23T08:10:00.000Z" });

    const entry = await db.diaryEntry.findUniqueOrThrow({ where: { id } });
    expect(entry.grams.toNumber()).toBe(300);
  });
});

describe("активность, вода и вес", () => {
  it("сохраняет результат расчёта активности до округления для экрана", async () => {
    const res = await request(ctx.app).post("/api/v1/activities").set(auth(token))
      .send({ id: randomUUID(), date: TODAY, activityTypeId: "running", intensity: "moderate", durationMin: 1 });
    expect(res.body.kcal).toBeCloseTo(352 / 30, 10);
    expect((await summary()).burnedKcal).toBeCloseTo(352 / 30, 10);
  });

  it("тест-кейс «Добавление активности»: бег 30 мин = 352 ккал и рост лимита", async () => {
    const res = await request(ctx.app)
      .post("/api/v1/activities")
      .set(auth(token))
      .send({ id: randomUUID(), date: TODAY, activityTypeId: "running", intensity: "moderate", durationMin: 30 });
    expect(res.status).toBe(201);
    expect(res.body.kcal).toBe(352);

    let s = await summary();
    expect(s.burnedKcal).toBe(352);
    expect(s.targetKcal).toBeCloseTo(2561, 6);

    await db.profile.update({ where: { userId }, data: { countActivity: false } });
    s = await summary();
    expect(s.targetKcal).toBeCloseTo(2209, 6);
  });

  it("вода: стакан, ручной ввод и отмена", async () => {
    const glass = await request(ctx.app)
      .post("/api/v1/water")
      .set(auth(token))
      .send({ id: randomUUID(), date: TODAY, amountMl: 250 });
    await request(ctx.app).post("/api/v1/water").set(auth(token)).send({ id: randomUUID(), date: TODAY, amountMl: 400 });
    expect((await summary()).waterMl).toBe(650);

    await request(ctx.app).delete(`/api/v1/water/${glass.body.id}`).set(auth(token));
    const s = await summary();
    expect(s.waterMl).toBe(400);
    expect(s.waterTargetMl).toBe(2400);
  });

  it("тест-кейс «Запись веса и график»: новое взвешивание пересчитывает норму", async () => {
    await request(ctx.app).post("/api/v1/weight").set(auth(token)).send({ id: randomUUID(), date: TODAY, weightKg: 78 });
    const weight = await request(ctx.app).get("/api/v1/weight?period=week").set(auth(token));
    expect(weight.body.entries).toEqual([expect.objectContaining({ date: TODAY, weightKg: 78 })]);

    const profile = await request(ctx.app).get("/api/v1/profile").set(auth(token));
    expect(profile.body.profile.weightKg).toBe(78);
    // BMR = 780 + 1125 − 150 + 5 = 1760; TDEE = 2728; норма = 2178
    expect(profile.body.norms.kcal).toBeCloseTo(2178, 6);
  });
});

describe("статистика", () => {
  it("калории по дням за неделю, средние и стрик", async () => {
    await addEntry({ date: "2026-10-21", productId, quantity: 400, unit: "g" });
    await addEntry({ date: "2026-10-22", productId, quantity: 800, unit: "g" });
    await addEntry({ date: TODAY, productId, quantity: 600, unit: "g" });

    const calories = await request(ctx.app).get("/api/v1/stats/calories?period=week").set(auth(token));
    expect(calories.body.days).toHaveLength(7);
    expect(calories.body.days.at(-1)).toEqual({ date: TODAY, kcal: 1500 });
    expect(calories.body.days.at(-3)).toEqual({ date: "2026-10-21", kcal: 1000 });
    expect(calories.body.days[0].kcal).toBe(0);
    expect(calories.body.normKcal).toBeCloseTo(2209, 6);

    const s = await request(ctx.app).get("/api/v1/stats/summary?period=week").set(auth(token));
    expect(s.body).toMatchObject({ daysLogged: 3, streak: 3 });
    expect(s.body.average.kcal).toBeCloseTo(1500, 6);
  });
});

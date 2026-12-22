import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { gtinCheckDigit } from "@nutribalance/shared";
import {
  auth,
  createApprovedProduct,
  createTestApp,
  db,
  makeAdmin,
  onboardedUser,
  registerUser,
} from "./helpers.ts";
import { resetDb } from "./helpers.ts";

let ctx = createTestApp();
beforeEach(async () => {
  await resetDb();
  ctx = createTestApp();
});
afterAll(() => db.$disconnect());

const BARCODE = "4607024590690";
const withCheck = (body: string) => body + gtinCheckDigit(body);

describe("поиск по названию", () => {
  it("находит по части слова, начало названия — выше", async () => {
    await createApprovedProduct({ name: "Каша гречневая", kcal: 110, protein: 4, fat: 1, carbs: 21 });
    await createApprovedProduct({ name: "Гречка отварная", kcal: 110, protein: 4, fat: 1, carbs: 21 });
    await createApprovedProduct({ name: "Рис отварной", kcal: 116, protein: 2, fat: 0.5, carbs: 25 });
    const user = await registerUser(ctx.app);

    const res = await request(ctx.app).get("/api/v1/products/search?q=греч").set(auth(user.token));
    expect(res.status).toBe(200);
    expect(res.body.items.map((p: { name: string }) => p.name)).toEqual(["Гречка отварная", "Каша гречневая"]);

    const multi = await request(ctx.app).get("/api/v1/products/search?q=отвар греч").set(auth(user.token));
    expect(multi.body.items).toHaveLength(1);
  });

  it("находит другие формы слова: «гречка» → «Гречневая крупа», «яйца» → «Яйцо»", async () => {
    await createApprovedProduct({ name: "Гречневая крупа", kcal: 313, protein: 12.6, fat: 3.3, carbs: 62.1 });
    await createApprovedProduct({ name: "Яйцо куриное", kcal: 157, protein: 12.7, fat: 11.5, carbs: 0.7 });
    const user = await registerUser(ctx.app);
    const search = async (q: string) =>
      (await request(ctx.app).get(`/api/v1/products/search?q=${encodeURIComponent(q)}`).set(auth(user.token))).body.items.map(
        (p: { name: string }) => p.name,
      );
    expect(await search("гречка")).toEqual(["Гречневая крупа"]);
    expect(await search("яйца")).toEqual(["Яйцо куриное"]);
  });

  it("запрос короче 2 символов отклоняется", async () => {
    const user = await registerUser(ctx.app);
    const res = await request(ctx.app).get("/api/v1/products/search?q=г").set(auth(user.token));
    expect(res.status).toBe(400);
  });

  it("тест-кейс «Создание пользовательского продукта»: личный продукт виден только автору", async () => {
    const a = await registerUser(ctx.app);
    const b = await registerUser(ctx.app);
    const created = await request(ctx.app)
      .post("/api/v1/products")
      .set(auth(a.token))
      .send({ name: "Бабушкины сырники", kcal: 220, protein: 14, fat: 10, carbs: 19 });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("private");

    const own = await request(ctx.app).get("/api/v1/products/search?q=сырники").set(auth(a.token));
    expect(own.body.items).toHaveLength(1);
    const mine = await request(ctx.app).get("/api/v1/products/mine").set(auth(a.token));
    expect(mine.body.items.map((p: { name: string }) => p.name)).toEqual(["Бабушкины сырники"]);
    expect((await request(ctx.app).get("/api/v1/products/mine").set(auth(b.token))).body.items).toHaveLength(0);
    const other = await request(ctx.app).get("/api/v1/products/search?q=сырники").set(auth(b.token));
    expect(other.body.items).toHaveLength(0);
  });

  it("тест-кейс «Качество данных»: несогласованные КБЖУ помечаются", async () => {
    const user = await registerUser(ctx.app);
    const res = await request(ctx.app)
      .post("/api/v1/products")
      .set(auth(user.token))
      .send({ name: "Странный продукт", kcal: 500, protein: 10, fat: 5, carbs: 50 });
    expect(res.body.quality).toBe("suspicious");
  });
});

describe("поиск по штрих-коду", () => {
  it("тест-кейс «Сканирование: продукт есть в базе» — без обращения к OFF", async () => {
    await createApprovedProduct({ name: "Хлебцы", kcal: 300, protein: 10, fat: 3, carbs: 58, barcode: BARCODE });
    const user = await registerUser(ctx.app);
    const res = await request(ctx.app).get(`/api/v1/products/barcode/${BARCODE}`).set(auth(user.token));
    expect(res.status).toBe(200);
    expect(res.body.from).toBe("database");
    expect(ctx.off.calls).toHaveLength(0);
  });

  it("тест-кейс «Сканирование: продукт есть только в Open Food Facts» — сохраняется в базу", async () => {
    ctx.off.responses.set(BARCODE, {
      status: "found",
      product: {
        barcode: BARCODE,
        name: "Хлебцы цельнозерновые",
        brand: "Молодцы",
        nutrients: { kcal: 300, protein: 10, fat: 3.125, carbs: 58 },
        packageSize: "100 г",
      },
    });
    const user = await registerUser(ctx.app);
    const first = await request(ctx.app).get(`/api/v1/products/barcode/${BARCODE}`).set(auth(user.token));
    expect(first.status).toBe(200);
    expect(first.body.from).toBe("open_food_facts");
    expect(first.body.product).toMatchObject({ name: "Хлебцы цельнозерновые", source: "off", kcal: 300 });

    const second = await request(ctx.app).get(`/api/v1/products/barcode/${BARCODE}`).set(auth(user.token));
    expect(second.body.from).toBe("database");
    expect(second.body.product.fat).toBe(3.125);
    expect(ctx.off.calls).toHaveLength(1);
  });

  it("тест-кейс «Сканирование: продукт не найден» — 404 с данными для формы", async () => {
    const user = await registerUser(ctx.app);
    const res = await request(ctx.app).get(`/api/v1/products/barcode/${BARCODE}`).set(auth(user.token));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("product_not_found");
    expect(res.body.error.details.prefill.barcode).toBe(BARCODE);
    expect(res.body.error.details.offUnavailable).toBe(false);
  });

  it("товар в OFF без КБЖУ — название подставляется в форму создания", async () => {
    ctx.off.responses.set(BARCODE, {
      status: "found",
      product: { barcode: BARCODE, name: "Хлебцы ржаные", brand: null, nutrients: null, packageSize: null },
    });
    const user = await registerUser(ctx.app);
    const res = await request(ctx.app).get(`/api/v1/products/barcode/${BARCODE}`).set(auth(user.token));
    expect(res.status).toBe(404);
    expect(res.body.error.details.prefill.name).toBe("Хлебцы ржаные");
  });

  it("тест-кейс «Недоступность Open Food Facts»", async () => {
    ctx.off.responses.set(BARCODE, { status: "unavailable" });
    const user = await registerUser(ctx.app);
    const res = await request(ctx.app).get(`/api/v1/products/barcode/${BARCODE}`).set(auth(user.token));
    expect(res.status).toBe(404);
    expect(res.body.error.details.offUnavailable).toBe(true);
  });

  it("тест-кейс «DataMatrix»: код маркировки находит тот же продукт", async () => {
    await createApprovedProduct({ name: "Молоко", kcal: 52, protein: 2.8, fat: 2.5, carbs: 4.7, barcode: BARCODE });
    const user = await registerUser(ctx.app);
    const code = encodeURIComponent(`010${BARCODE}215Kj7Ub\u001d93dGVz`);
    const res = await request(ctx.app).get(`/api/v1/products/barcode/${code}?type=datamatrix`).set(auth(user.token));
    expect(res.status).toBe(200);
    expect(res.body.product.name).toBe("Молоко");
  });

  it("тест-кейсы «Весовой товар» и «Неверная контрольная цифра»", async () => {
    const user = await registerUser(ctx.app);
    const weighted = await request(ctx.app)
      .get(`/api/v1/products/barcode/${withCheck("229876500150")}`)
      .set(auth(user.token));
    expect(weighted.status).toBe(422);
    expect(weighted.body.error.code).toBe("in_store_barcode");

    const broken = await request(ctx.app).get("/api/v1/products/barcode/4607024590691").set(auth(user.token));
    expect(broken.status).toBe(400);
    expect(ctx.off.calls).toHaveLength(0);
  });
});

describe("автоподтверждение и модерация", () => {
  const product = (kcal: number) => ({ name: "Сырок глазированный", barcode: BARCODE, kcal, protein: 8, fat: 25, carbs: 30 });

  it("тест-кейс «Автоподтверждение»: 3 совпадающих ввода — продукт в общей базе", async () => {
    const users = await Promise.all([registerUser(ctx.app), registerUser(ctx.app), registerUser(ctx.app)]);
    for (const [i, u] of users.entries()) {
      await request(ctx.app).post("/api/v1/products").set(auth(u.token)).send(product(400 + i * 5));
    }
    const approved = await db.product.findMany({ where: { barcode: BARCODE, status: "approved" } });
    expect(approved).toHaveLength(1);
    expect(approved[0]!.kcal!.toNumber()).toBe(405);

    const stranger = await registerUser(ctx.app);
    const res = await request(ctx.app).get(`/api/v1/products/barcode/${BARCODE}`).set(auth(stranger.token));
    expect(res.status).toBe(200);
    expect(res.body.product.kcal).toBe(405);
  });

  it("разброс 1 / 1 / 1,4 г не допускает автоподтверждение, заявка остаётся у модератора", async () => {
    for (const [i, fat] of [1, 1, 1.4].entries()) {
      const { token } = await registerUser(ctx.app);
      const res = await request(ctx.app).post("/api/v1/products").set(auth(token))
        .send({ ...product(165), protein: 9, fat, carbs: 30 });
      expect(res.status).toBe(201);
      if (i === 0) {
        const submitted = await request(ctx.app).post(`/api/v1/products/${res.body.id}/submit`).set(auth(token));
        expect(submitted.body.status).toBe("pending");
      }
    }
    expect(await db.product.count({ where: { barcode: BARCODE, status: "approved" } })).toBe(0);
    expect(await db.product.count({ where: { barcode: BARCODE, status: "pending" } })).toBe(1);
  });

  it("проверяет границу 10 % до округления значений продукта", async () => {
    for (const fat of [1, 1, 1.101]) {
      const { token } = await registerUser(ctx.app);
      const res = await request(ctx.app).post("/api/v1/products").set(auth(token))
        .send({ ...product(165), protein: 9, fat, carbs: 30 });
      expect(res.body.fat).toBe(fat);
    }
    expect(await db.product.count({ where: { barcode: BARCODE, status: "approved" } })).toBe(0);
  });

  it("расхождение больше 10 % — автоподтверждения нет, продукт ждет модератора", async () => {
    const users = await Promise.all([registerUser(ctx.app), registerUser(ctx.app), registerUser(ctx.app)]);
    const ids: string[] = [];
    for (const [i, kcal] of [300, 400, 520].entries()) {
      const res = await request(ctx.app).post("/api/v1/products").set(auth(users[i]!.token)).send(product(kcal));
      ids.push(res.body.id);
    }
    expect(await db.product.count({ where: { barcode: BARCODE, status: "approved" } })).toBe(0);

    const submitted = await request(ctx.app).post(`/api/v1/products/${ids[1]}/submit`).set(auth(users[1]!.token));
    expect(submitted.body.status).toBe("pending");

    // тест-кейс «Права доступа»
    expect((await request(ctx.app).get("/api/v1/admin/products").set(auth(users[0]!.token))).status).toBe(403);

    const admin = await registerUser(ctx.app);
    await makeAdmin(admin.userId);
    const login = await request(ctx.app).post("/api/v1/auth/login").send({ email: admin.email, password: admin.password });
    const adminToken = login.body.accessToken;

    const queue = await request(ctx.app).get("/api/v1/admin/products?status=pending").set(auth(adminToken));
    expect(queue.body.items.map((p: { id: string }) => p.id)).toEqual([ids[1]]);

    const approved = await request(ctx.app).post(`/api/v1/admin/products/${ids[1]}/approve`).set(auth(adminToken));
    expect(approved.body.status).toBe("approved");

    const otherSees = await request(ctx.app).get(`/api/v1/products/barcode/${BARCODE}`).set(auth(users[2]!.token));
    expect(otherSees.body.product.id).toBe(ids[1]);
  });

  it("отклонение с причиной видно автору", async () => {
    const author = await registerUser(ctx.app);
    const created = await request(ctx.app).post("/api/v1/products").set(auth(author.token)).send(product(400));
    await request(ctx.app).post(`/api/v1/products/${created.body.id}/submit`).set(auth(author.token));

    const admin = await registerUser(ctx.app);
    await makeAdmin(admin.userId);
    const adminToken = (
      await request(ctx.app).post("/api/v1/auth/login").send({ email: admin.email, password: admin.password })
    ).body.accessToken;
    await request(ctx.app)
      .post(`/api/v1/admin/products/${created.body.id}/reject`)
      .set(auth(adminToken))
      .send({ reason: "Неверная калорийность" });

    const mine = await request(ctx.app).get(`/api/v1/products/${created.body.id}`).set(auth(author.token));
    expect(mine.body).toMatchObject({ status: "rejected", rejectReason: "Неверная калорийность" });
  });
});

describe("избранное", () => {
  it("добавление, список и удаление", async () => {
    const p = await createApprovedProduct({ name: "Яйцо куриное", kcal: 157, protein: 12.7, fat: 11.5, carbs: 0.7 });
    const user = await onboardedUser(ctx.app);
    expect((await request(ctx.app).post("/api/v1/favorites").set(auth(user.token)).send({ productId: p.id })).status).toBe(204);
    const list = await request(ctx.app).get("/api/v1/favorites").set(auth(user.token));
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([p.id]);
    await request(ctx.app).delete(`/api/v1/favorites/${p.id}`).set(auth(user.token));
    expect((await request(ctx.app).get("/api/v1/favorites").set(auth(user.token))).body.items).toHaveLength(0);
  });
});

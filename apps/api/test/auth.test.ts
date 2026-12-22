import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { auth, createTestApp, db, onboardedUser, PROFILE_30M, registerUser, resetDb, TODAY } from "./helpers.ts";

let ctx = createTestApp();
beforeEach(async () => {
  await resetDb();
  ctx = createTestApp();
});
afterAll(() => db.$disconnect());

describe("регистрация и вход", () => {
  it("регистрирует пользователя и не дает занять email повторно", async () => {
    const user = await registerUser(ctx.app, "Anna@Test.ru");
    expect(user.token).toBeTruthy();
    const dup = await request(ctx.app)
      .post("/api/v1/auth/register")
      .send({ email: "anna@test.ru", password: "password123", consent: true });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("email_taken");
  });

  it("требует согласие на обработку данных и пароль от 8 символов", async () => {
    const res = await request(ctx.app).post("/api/v1/auth/register").send({ email: "a@b.ru", password: "123" });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields).toHaveProperty("password");
    expect(res.body.error.details.fields).toHaveProperty("consent");
  });

  it("не создаёт аккаунт без явного согласия и фиксирует время согласия при регистрации", async () => {
    const form = { email: "consent@example.org", password: "example-pass" };
    for (const consent of [undefined, false, "true"]) {
      const res = await request(ctx.app).post("/api/v1/auth/register").send({ ...form, consent });
      expect(res.status).toBe(400);
      expect(res.body.error.details.fields).toHaveProperty("consent");
      expect(await db.user.count({ where: { email: form.email } })).toBe(0);
    }
    const accepted = await request(ctx.app).post("/api/v1/auth/register").send({ ...form, consent: true });
    expect(accepted.status).toBe(201);
    const user = await db.user.findUniqueOrThrow({ where: { email: form.email } });
    expect(user.consentAt).toEqual(ctx.clock.now);
  });

  it("без токена защищенные методы недоступны", async () => {
    expect((await request(ctx.app).get("/api/v1/profile")).status).toBe(401);
    expect((await request(ctx.app).get("/api/v1/profile").set(auth("garbage"))).status).toBe(401);
  });

  it("тест-кейс «Ограничение входа»: после 5 неудачных попыток блокировка на 15 минут", async () => {
    const { email, password } = await registerUser(ctx.app);
    for (let i = 0; i < 5; i++) {
      const res = await request(ctx.app).post("/api/v1/auth/login").send({ email, password: "wrong-password" });
      expect(res.status).toBe(401);
    }
    const locked = await request(ctx.app).post("/api/v1/auth/login").send({ email, password });
    expect(locked.status).toBe(429);

    ctx.clock.advanceMs(15 * 60 * 1000 + 1000);
    const ok = await request(ctx.app).post("/api/v1/auth/login").send({ email, password });
    expect(ok.status).toBe(200);
  });

  it("refresh-токен меняется при обновлении, повторное использование отзывает все сессии", async () => {
    const user = await registerUser(ctx.app);
    const first = await request(ctx.app).post("/api/v1/auth/refresh").send({ refreshToken: user.refreshToken });
    expect(first.status).toBe(200);
    expect(first.body.refreshToken).not.toBe(user.refreshToken);

    const reuse = await request(ctx.app).post("/api/v1/auth/refresh").send({ refreshToken: user.refreshToken });
    expect(reuse.status).toBe(401);
    const afterTheft = await request(ctx.app).post("/api/v1/auth/refresh").send({ refreshToken: first.body.refreshToken });
    expect(afterTheft.status).toBe(401);
  });
});

describe("профиль и нормы", () => {
  it("тест-кейс «Регистрация и расчет нормы»", async () => {
    const user = await onboardedUser(ctx.app);
    const res = await request(ctx.app).get("/api/v1/profile").set(auth(user.token));
    expect(res.status).toBe(200);
    expect(res.body.today).toBe(TODAY);
    const { norms, profile } = res.body;
    expect(norms.bmr).toBeCloseTo(1780, 6);
    expect(norms.tdee).toBeCloseTo(2759, 6);
    expect(norms.kcal).toBeCloseTo(2209, 6);
    expect(norms.protein).toBeCloseTo(160, 6);
    expect(norms.fat).toBeCloseTo(73.63, 2);
    expect(norms.carbs).toBeCloseTo(226.58, 2);
    expect(norms.waterMl).toBe(2400);
    expect(profile.weightKg).toBe(80);
    expect(profile.bmi).toBeCloseTo(24.69, 2);
    expect(profile.goalForecastDate).toBe("2027-01-01"); // 5 кг при 0,5 кг/нед = 70 дней
  });

  it("анкета: возраст младше 16 лет отклоняется с подсказкой", async () => {
    const user = await registerUser(ctx.app);
    const res = await request(ctx.app)
      .put("/api/v1/profile")
      .set(auth(user.token))
      .send({ ...PROFILE_30M, birthDate: "2015-01-01" });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Введите корректный возраст (от 16 лет)");
  });

  it("без анкеты итоги дня недоступны", async () => {
    const user = await registerUser(ctx.app);
    const res = await request(ctx.app).get(`/api/v1/diary/summary?date=${TODAY}`).set(auth(user.token));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("profile_required");
  });

  it("тест-кейс «Удаление аккаунта»", async () => {
    const user = await onboardedUser(ctx.app);
    expect((await request(ctx.app).delete("/api/v1/profile").set(auth(user.token))).status).toBe(204);
    const login = await request(ctx.app).post("/api/v1/auth/login").send({ email: user.email, password: user.password });
    expect(login.status).toBe(401);
    expect(await db.weightEntry.count({ where: { userId: user.userId } })).toBe(0);
    expect(await db.user.count({ where: { id: user.userId } })).toBe(0);
  });
});

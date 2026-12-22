import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../src/app.ts";
import { createDb, type Db } from "../src/db.ts";
import { createLoginLimiter } from "../src/services/login-limiter.ts";
import type { OffClient, OffLookup } from "../src/services/off.client.ts";
import { ACTIVITY_TYPES } from "../prisma/seed-data.ts";

export const TODAY = "2026-10-23";
/** 12:00 по Москве. */
const START = new Date("2026-10-23T09:00:00Z");

export const db: Db = createDb(process.env.TEST_DATABASE_URL!);

export interface TestContext {
  app: Express;
  clock: { now: Date; advanceMs(ms: number): void };
  off: OffClient & { responses: Map<string, OffLookup>; calls: string[] };
}

export function createTestApp(): TestContext {
  const clock = {
    now: new Date(START),
    advanceMs(ms: number) {
      clock.now = new Date(clock.now.getTime() + ms);
    },
  };
  const responses = new Map<string, OffLookup>();
  const calls: string[] = [];
  const off = {
    responses,
    calls,
    async fetchProduct(barcode: string): Promise<OffLookup> {
      calls.push(barcode);
      return responses.get(barcode) ?? { status: "not_found" };
    },
  };
  const now = () => clock.now;
  const app = createApp({
    db,
    config: { JWT_SECRET: "test-secret-test-secret-test-secret-123" },
    off,
    loginLimiter: createLoginLimiter(now),
    now,
  });
  return { app, clock, off };
}

const TABLES = [
  "favorites",
  "product_submissions",
  "diary_entries",
  "activities",
  "water_entries",
  "weight_entries",
  "user_achievements",
  "refresh_tokens",
  "profiles",
  "products",
  "activity_types",
  "users",
];

export async function resetDb() {
  await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`);
  await db.activityType.createMany({
    data: ACTIVITY_TYPES.map((t, i) => ({
      id: t.id,
      name: t.name,
      metLight: t.met[0],
      metModerate: t.met[1],
      metHigh: t.met[2],
      sortOrder: i,
    })),
  });
}

export const PROFILE_30M = {
  sex: "male",
  birthDate: "1996-01-15",
  heightCm: 180,
  weightKg: 80,
  targetWeightKg: 75,
  activityLevel: "moderate",
  goal: "lose",
  paceKgPerWeek: 0.5,
  timezone: "Europe/Moscow",
};

export async function registerUser(app: Express, email = `user-${randomUUID()}@test.ru`, password = "password123") {
  const res = await request(app).post("/api/v1/auth/register").send({ email, password, consent: true });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { email, password, userId: res.body.user.id as string, token: res.body.accessToken as string, refreshToken: res.body.refreshToken as string };
}

/** Пользователь с заполненной анкетой (мужчина 30 лет, 180 см, 80 кг, похудение 0,5 кг/нед). */
export async function onboardedUser(app: Express, profile: Record<string, unknown> = PROFILE_30M) {
  const user = await registerUser(app);
  const res = await request(app).put("/api/v1/profile").set(auth(user.token)).send(profile);
  if (res.status !== 200) throw new Error(`profile failed: ${res.status} ${JSON.stringify(res.body)}`);
  return user;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function makeAdmin(userId: string) {
  await db.user.update({ where: { id: userId }, data: { role: "admin" } });
}

export async function createApprovedProduct(data: {
  name: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  barcode?: string;
  pieceWeightG?: number;
}) {
  return db.product.create({ data: { ...data, source: "base", status: "approved" } });
}

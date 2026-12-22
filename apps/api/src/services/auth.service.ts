import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { isValidTimeZone, type LoginInput, type RegisterInput } from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import { conflict, HttpError, unauthorized } from "../lib/http.ts";

export const ACCESS_TOKEN_TTL = "15m";
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 10;
const DEFAULT_TIMEZONE = "Europe/Moscow";

export type Role = "user" | "admin";
export interface AuthUser {
  id: string;
  role: Role;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const secretKey = (secret: string) => new TextEncoder().encode(secret);

async function issueTokens(deps: Deps, user: AuthUser, device?: string) {
  const accessToken = await new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_TTL)
    .sign(secretKey(deps.config.JWT_SECRET));

  const refreshToken = randomBytes(48).toString("base64url");
  await deps.db.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      device: device ?? null,
      expiresAt: new Date(deps.now().getTime() + REFRESH_TOKEN_TTL_MS),
    },
  });
  return { accessToken, refreshToken };
}

function publicUser(u: { id: string; email: string; role: Role; timezone: string }) {
  return { id: u.id, email: u.email, role: u.role, timezone: u.timezone };
}

export async function register(deps: Deps, input: RegisterInput) {
  const existing = await deps.db.user.findUnique({ where: { email: input.email } });
  if (existing) throw conflict("Пользователь с таким email уже зарегистрирован", "email_taken");

  const user = await deps.db.user.create({
    data: {
      email: input.email,
      passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS),
      timezone: input.timezone && isValidTimeZone(input.timezone) ? input.timezone : DEFAULT_TIMEZONE,
      consentAt: deps.now(),
    },
  });
  return { user: publicUser(user), ...(await issueTokens(deps, user)) };
}

export async function login(deps: Deps, input: LoginInput) {
  const key = input.email;
  const lockedMs = deps.loginLimiter.lockedFor(key);
  if (lockedMs > 0) {
    const minutes = Math.ceil(lockedMs / 60000);
    throw new HttpError(429, "too_many_attempts", `Слишком много попыток входа. Попробуйте через ${minutes} мин.`, {
      retryAfterSec: Math.ceil(lockedMs / 1000),
    });
  }

  const user = await deps.db.user.findUnique({ where: { email: input.email } });
  const ok = user ? await bcrypt.compare(input.password, user.passwordHash) : false;
  if (!user || !ok) {
    deps.loginLimiter.fail(key);
    throw unauthorized("Неверный email или пароль");
  }
  deps.loginLimiter.succeed(key);
  return { user: publicUser(user), ...(await issueTokens(deps, user, input.device)) };
}

/** Обмен refresh-токена на новую пару (старый отзывается). */
export async function refresh(deps: Deps, refreshToken: string) {
  const stored = await deps.db.refreshToken.findUnique({
    where: { tokenHash: sha256(refreshToken) },
    include: { user: true },
  });
  if (!stored) throw unauthorized("Сессия недействительна");
  if (stored.revokedAt) {
    // Повторное использование отозванного токена — возможная кража: отзываем все сессии
    await deps.db.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: deps.now() },
    });
    throw unauthorized("Сессия недействительна");
  }
  if (stored.expiresAt <= deps.now()) throw unauthorized("Сессия истекла, войдите снова");

  await deps.db.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: deps.now() } });
  return { user: publicUser(stored.user), ...(await issueTokens(deps, stored.user, stored.device ?? undefined)) };
}

export async function logout(deps: Deps, refreshToken: string) {
  await deps.db.refreshToken.updateMany({
    where: { tokenHash: sha256(refreshToken), revokedAt: null },
    data: { revokedAt: deps.now() },
  });
}

export async function verifyAccessToken(deps: Deps, token: string): Promise<AuthUser> {
  try {
    const { payload } = await jwtVerify(token, secretKey(deps.config.JWT_SECRET), { algorithms: ["HS256"] });
    if (!payload.sub || (payload.role !== "user" && payload.role !== "admin")) throw new Error("bad payload");
    return { id: payload.sub, role: payload.role };
  } catch {
    throw unauthorized("Токен недействителен или истек");
  }
}

import type { RequestHandler } from "express";
import { loginSchema, profileSchema, refreshSchema, registerSchema } from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import { parse } from "../lib/http.ts";
import { currentUser } from "../middleware/auth.ts";
import * as auth from "../services/auth.service.ts";
import * as profile from "../services/profile.service.ts";

export function authController(deps: Deps) {
  return {
    register: (async (req, res) => {
      res.status(201).json(await auth.register(deps, parse(registerSchema, req.body)));
    }) satisfies RequestHandler,

    login: (async (req, res) => {
      res.json(await auth.login(deps, parse(loginSchema, req.body)));
    }) satisfies RequestHandler,

    refresh: (async (req, res) => {
      res.json(await auth.refresh(deps, parse(refreshSchema, req.body).refreshToken));
    }) satisfies RequestHandler,

    logout: (async (req, res) => {
      await auth.logout(deps, parse(refreshSchema, req.body).refreshToken);
      res.status(204).end();
    }) satisfies RequestHandler,
  };
}

export function profileController(deps: Deps) {
  return {
    get: (async (req, res) => {
      res.json(await profile.getProfile(deps, currentUser(req).id));
    }) satisfies RequestHandler,

    save: (async (req, res) => {
      res.json(await profile.saveProfile(deps, currentUser(req).id, parse(profileSchema, req.body)));
    }) satisfies RequestHandler,

    remove: (async (req, res) => {
      await profile.deleteAccount(deps, currentUser(req).id);
      res.status(204).end();
    }) satisfies RequestHandler,
  };
}

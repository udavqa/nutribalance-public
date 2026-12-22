import type { RequestHandler } from "express";
import { z } from "zod";
import {
  activityCreateSchema,
  dateQuerySchema,
  diaryCopySchema,
  diaryEntryCreateSchema,
  diaryEntryUpdateSchema,
  periodQuerySchema,
  waterCreateSchema,
  weightCreateSchema,
} from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import { parse } from "../lib/http.ts";
import { currentUser } from "../middleware/auth.ts";
import * as diary from "../services/diary.service.ts";
import * as stats from "../services/stats.service.ts";
import * as tracking from "../services/tracking.service.ts";

const idParam = z.object({ id: z.uuid("Некорректный идентификатор") });

export function diaryController(deps: Deps) {
  return {
    list: (async (req, res) => {
      const { date } = parse(dateQuerySchema, req.query);
      res.json({ date, entries: await diary.listEntries(deps, currentUser(req).id, date) });
    }) satisfies RequestHandler,

    summary: (async (req, res) => {
      const { date } = parse(dateQuerySchema, req.query);
      res.json(await diary.daySummary(deps, currentUser(req).id, date));
    }) satisfies RequestHandler,

    create: (async (req, res) => {
      const { entry, created } = await diary.createEntry(deps, currentUser(req).id, parse(diaryEntryCreateSchema, req.body));
      res.status(created ? 201 : 200).json(entry);
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await diary.updateEntry(deps, currentUser(req).id, id, parse(diaryEntryUpdateSchema, req.body)));
    }) satisfies RequestHandler,

    remove: (async (req, res) => {
      await diary.deleteEntry(deps, currentUser(req).id, parse(idParam, req.params).id);
      res.status(204).end();
    }) satisfies RequestHandler,

    copy: (async (req, res) => {
      res.status(201).json({ entries: await diary.copyMeal(deps, currentUser(req).id, parse(diaryCopySchema, req.body)) });
    }) satisfies RequestHandler,
  };
}

export function trackingController(deps: Deps) {
  return {
    water: (async (req, res) => {
      res.json(await tracking.listWater(deps, currentUser(req).id, parse(dateQuerySchema, req.query).date));
    }) satisfies RequestHandler,

    addWater: (async (req, res) => {
      const { entry, created } = await tracking.addWater(deps, currentUser(req).id, parse(waterCreateSchema, req.body));
      res.status(created ? 201 : 200).json(entry);
    }) satisfies RequestHandler,

    removeWater: (async (req, res) => {
      await tracking.deleteWater(deps, currentUser(req).id, parse(idParam, req.params).id);
      res.status(204).end();
    }) satisfies RequestHandler,

    activityTypes: (async (_req, res) => {
      res.json({ items: await tracking.listActivityTypes(deps) });
    }) satisfies RequestHandler,

    activities: (async (req, res) => {
      const { date } = parse(dateQuerySchema, req.query);
      res.json({ date, items: await tracking.listActivities(deps, currentUser(req).id, date) });
    }) satisfies RequestHandler,

    addActivity: (async (req, res) => {
      const { activity, created } = await tracking.addActivity(
        deps,
        currentUser(req).id,
        parse(activityCreateSchema, req.body),
      );
      res.status(created ? 201 : 200).json(activity);
    }) satisfies RequestHandler,

    removeActivity: (async (req, res) => {
      await tracking.deleteActivity(deps, currentUser(req).id, parse(idParam, req.params).id);
      res.status(204).end();
    }) satisfies RequestHandler,

    weight: (async (req, res) => {
      res.json(await tracking.listWeight(deps, currentUser(req).id, parse(periodQuerySchema, req.query).period));
    }) satisfies RequestHandler,

    addWeight: (async (req, res) => {
      const { entry, created } = await tracking.addWeight(deps, currentUser(req).id, parse(weightCreateSchema, req.body));
      res.status(created ? 201 : 200).json(entry);
    }) satisfies RequestHandler,

    removeWeight: (async (req, res) => {
      await tracking.deleteWeight(deps, currentUser(req).id, parse(idParam, req.params).id);
      res.status(204).end();
    }) satisfies RequestHandler,

    calories: (async (req, res) => {
      res.json(await stats.caloriesByDay(deps, currentUser(req).id, parse(periodQuerySchema, req.query).period));
    }) satisfies RequestHandler,

    statsSummary: (async (req, res) => {
      res.json(await stats.summary(deps, currentUser(req).id, parse(periodQuerySchema, req.query).period));
    }) satisfies RequestHandler,
  };
}

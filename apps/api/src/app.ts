import express, { type Express } from "express";
import type { Deps } from "./deps.ts";
import { cors } from "./lib/cors.ts";
import { errorHandler, notFoundHandler } from "./lib/http.ts";
import { apiRouter } from "./routes/index.ts";

export function createApp(deps: Deps, opts: { corsOrigins?: string[] } = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("query parser", "simple");
  if (opts.corsOrigins?.length) app.use(cors(opts.corsOrigins));
  app.use(express.json({ limit: "100kb" }));
  app.use("/api/v1", apiRouter(deps));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

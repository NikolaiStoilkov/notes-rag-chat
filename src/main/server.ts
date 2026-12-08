import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createApiRoutes } from "../adapters/inbound/http/app.js";
import { createContainer } from "./container.js";

const app = new Hono();
app.route("/api", createApiRoutes(createContainer()));
app.use("/*", serveStatic({ root: "./public" }));

const port = Number(process.env.PORT ?? 3002);
serve({ fetch: app.fetch, port }, () => console.log(`Notes RAG chat on http://localhost:${port}`));

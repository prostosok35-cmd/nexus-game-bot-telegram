import { resolve, sep } from "node:path";
import { AUTH_MODE, identify } from "./auth";
import { dayKey } from "./content";
import { ensurePlayer, getPlayer, wipePlayer, type Player } from "./db";
import * as G from "./game";

const PUBLIC_DIR = resolve(import.meta.dir, "..", "public");
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "127.0.0.1";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

function playerFrom(req: Request): Player {
  const user = identify(req);
  return ensurePlayer(user.id, { name: user.name, username: user.username, photo: user.photo });
}

async function serveStatic(pathname: string): Promise<Response> {
  const decoded = decodeURIComponent(pathname);
  const target = resolve(PUBLIC_DIR, "." + decoded);
  const inside = target === PUBLIC_DIR || target.startsWith(PUBLIC_DIR + sep);
  if (!inside) return new Response("Not found", { status: 404 });

  const file = Bun.file(target);
  if (await file.exists()) {
    const isAsset = /\.(jpg|jpeg|png|webp|svg|woff2?)$/i.test(target);
    return new Response(file, {
      headers: { "cache-control": isAsset ? "public, max-age=86400" : "no-cache" },
    });
  }

  const index = Bun.file(resolve(PUBLIC_DIR, "index.html"));
  if (await index.exists()) {
    return new Response(index, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
    });
  }
  return new Response("Not found", { status: 404 });
}

const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  development: process.env.NODE_ENV !== "production",
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method.toUpperCase();

    if (!path.startsWith("/api/")) {
      if (method !== "GET" && method !== "HEAD") return new Response("Method not allowed", { status: 405 });
      return serveStatic(path);
    }

    try {
      if (path === "/api/health") {
        return json({ ok: true, auth: AUTH_MODE, time: Date.now() });
      }

      if (path === "/api/meta" && method === "GET") {
        return json(G.metaView());
      }

      // Публичная ночь — по ссылке из пересылки, без входа.
      if (path.startsWith("/api/night/") && method === "GET") {
        const night = G.nightById(path.slice("/api/night/".length));
        if (!night) return json({ error: "Ночь не найдена" }, 404);
        return json(night);
      }

      const player = playerFrom(req);

      if (path === "/api/state" && method === "GET") return json(G.stateView(player));
      if (path === "/api/album" && method === "GET") return json(G.albumView(player.id));
      if (path === "/api/halls" && method === "GET") return json(G.hallsView(player.id, dayKey()));

      if (path === "/api/seal" && method === "POST") return json(G.dailySeal(player));

      if (path === "/api/chest/open" && method === "POST") {
        const body = await readJson<{ kind?: string }>(req);
        const kind = body.kind === "stars" ? "stars" : "spark";
        return json(G.openChest(player, kind));
      }

      if (path === "/api/chest/pick" && method === "POST") {
        const body = await readJson<{ offerId?: string; cardId?: string }>(req);
        if (!body.offerId || !body.cardId) return json({ error: "Нужны offerId и cardId" }, 400);
        return json(G.pickFromOffer(player, body.offerId, body.cardId));
      }

      if (path === "/api/manifest" && method === "POST") {
        const body = await readJson<{ instanceId?: string }>(req);
        if (!body.instanceId) return json({ error: "Нужен instanceId" }, 400);
        return json(G.manifestCard(player, body.instanceId));
      }

      if (path === "/api/night" && method === "POST") {
        const body = await readJson<{ instanceIds?: string[] }>(req);
        return json(G.publishNight(player, body.instanceIds ?? []));
      }

      if (path === "/api/hall/seal" && method === "POST") {
        const body = await readJson<{ hallId?: string }>(req);
        if (!body.hallId) return json({ error: "Нужен hallId" }, 400);
        return json(G.sealHall(player, body.hallId, dayKey()));
      }

      if (path === "/api/dismantle" && method === "POST") {
        const body = await readJson<{ instanceId?: string }>(req);
        if (!body.instanceId) return json({ error: "Нужен instanceId" }, 400);
        return json(G.dismantle(player, body.instanceId));
      }

      if (path === "/api/dev/reset" && method === "POST") {
        if (AUTH_MODE === "telegram") return json({ error: "Только в локальном режиме" }, 403);
        wipePlayer(player.id);
        return json({ ok: true });
      }

      return json({ error: "Не найдено" }, 404);
    } catch (err) {
      if (err instanceof Response) return err;
      if (err instanceof G.ApiError) return json({ error: err.message }, err.status);
      console.error("[api]", method, path, err);
      return json({ error: "Внутренняя ошибка" }, 500);
    }
  },
});

console.log(`NoYume → http://${server.hostname}:${server.port}  (auth: ${AUTH_MODE})`);

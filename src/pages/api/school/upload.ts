import type { APIRoute } from "astro";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { arrived, current, mayUpload, place, publish, receive, reuse } from "../../../school/publish";
import { demo, empty } from "../../../school/server";
export const prerender = false;

// scripts/school-publish.mjs calls it: GET says how much of a file is there, PUT adds a piece, POST puts the snapshot online.
const handle: APIRoute = async ({ request, url }) => {
  if (demo || !mayUpload(request.headers.get("authorization"), process.env.RESEND_API_KEY)) return empty(404);
  if (!process.env.SCHOOL_CONTENT || !existsSync(process.env.SCHOOL_CONTENT)) return empty(503);
  const root = resolve(process.env.SCHOOL_CONTENT);
  const version = url.searchParams.get("build") ?? "";
  if (request.method === "POST") {
    const files = (await request.json().catch(() => null)) as unknown;
    if (!Array.isArray(files) || !files.every((file) => typeof file === "string")) return empty(400);
    return empty(publish(root, version, files) ? 204 : 409);
  }
  const file = url.searchParams.get("file");
  if (!file) return Response.json({ current: current(root) });
  const path = place(root, version, file);
  if (!path) return empty(400);
  const sha256 = url.searchParams.get("sha256") ?? "";
  if (request.method === "GET") {
    await reuse(root, file, path, sha256);
    return Response.json(arrived(path));
  }
  const number = (name: string) => Number(url.searchParams.get(name) ?? NaN);
  const result = await receive(path, number("offset"), new Uint8Array(await request.arrayBuffer()), number("total"), sha256);
  const status = { done: 201, more: 202, gap: 409, damaged: 422, invalid: 400 }[result];
  return empty(status);
};
export const GET = handle;
export const PUT = handle;
export const POST = handle;

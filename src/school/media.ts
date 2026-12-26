import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import { extname } from "node:path";

export function range(header: string | null, size: number) {
  if (!header) return { start: 0, end: size - 1 };
  const match = header.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start >= size || end < start ? null : { start, end };
}

export function stream(request: Request, path: string, file: string, example: boolean) {
  const size = statSync(path).size;
  const partial = request.headers.get("range");
  const part = range(partial, size);
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  if (!part) {
    headers.set("Content-Range", "bytes */" + size);
    return new Response(null, { status: 416, headers });
  }
  const { start, end } = part;
  if (partial) headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
  headers.set("Content-Length", String(end - start + 1));
  const inline: Record<string, string> = {
    "video.mp4": "video/mp4",
    "poster.jpg": "image/jpeg",
    "it.vtt": "text/vtt; charset=utf-8",
  };
  if (example) {
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set(
      "Content-Security-Policy",
      "sandbox allow-scripts allow-forms; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'",
    );
  } else if (inline[file]) headers.set("Content-Type", inline[file]);
  else {
    headers.set("Content-Type", extname(file) === ".pdf" ? "application/pdf" : "application/octet-stream");
    headers.set("Content-Disposition", "attachment; filename*=UTF-8''" + encodeURIComponent(file));
  }
  const body = request.method === "HEAD" ? null : (Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream);
  return new Response(body, { status: partial ? 206 : 200, headers });
}

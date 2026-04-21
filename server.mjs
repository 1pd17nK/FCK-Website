import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { handleDownloadApiRequest } from "./lib/download-api.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, ".vitepress", "dist");
const port = Number(process.env.PORT || 4173);

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function resolveStaticCandidates(urlPathname) {
  const pathname = decodeURIComponent(urlPathname);
  const normalizedPath = path.posix.normalize(pathname);

  if (normalizedPath.includes("..")) {
    return [];
  }

  const relativePath = normalizedPath.replace(/^\/+/, "");
  const candidates = [];

  if (!relativePath) {
    candidates.push("index.html");
    return candidates;
  }

  candidates.push(relativePath);

  if (!path.posix.extname(relativePath)) {
    candidates.push(`${relativePath}.html`);
    candidates.push(path.posix.join(relativePath, "index.html"));
  }

  return candidates;
}

async function sendFile(response, filePath) {
  const extension = path.extname(filePath);
  response.statusCode = 200;
  response.setHeader(
    "Content-Type",
    contentTypes[extension] || "application/octet-stream",
  );
  createReadStream(filePath).pipe(response);
}

const server = http.createServer(async (request, response) => {
  if (await handleDownloadApiRequest(request, response)) {
    return;
  }

  const requestUrl = new URL(request.url, `http://${request.headers.host || "127.0.0.1"}`);
  const candidates = resolveStaticCandidates(requestUrl.pathname);

  for (const candidate of candidates) {
    const fullPath = path.join(distDir, candidate);
    if (await fileExists(fullPath)) {
      await sendFile(response, fullPath);
      return;
    }
  }

  const notFoundPage = path.join(distDir, "404.html");
  if (await fileExists(notFoundPage)) {
    response.statusCode = 404;
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    createReadStream(notFoundPage).pipe(response);
    return;
  }

  response.statusCode = 404;
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.end("Not Found");
});

server.listen(port, async () => {
  const distExists = await fileExists(distDir);
  if (!distExists) {
    console.warn("构建产物不存在，请先运行 npm run docs:build");
  }

  console.log(`Server running at http://127.0.0.1:${port}`);
});

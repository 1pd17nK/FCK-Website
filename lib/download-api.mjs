import { downloadConfig } from "../download.config.mjs";
import { resolveLanzouDirectUrl } from "./lanzou-resolver.mjs";

function writeJson(response, statusCode, payload) {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(payload));
}

function writeHtml(response, statusCode, html) {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(html);
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildErrorPage(message) {
  const safeMessage = escapeHtml(message);
  const safeShareUrl = escapeHtml(downloadConfig.lanzouShareUrl);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>下载失败</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #fff7f5;
      color: #1f2937;
      font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    }
    main {
      width: min(560px, calc(100vw - 32px));
      padding: 32px;
      border-radius: 20px;
      background: #ffffff;
      box-shadow: 0 18px 60px rgba(153, 27, 27, 0.12);
    }
    h1 {
      margin: 0 0 12px;
      font-size: 28px;
    }
    p {
      margin: 0 0 16px;
      line-height: 1.7;
    }
    a {
      color: #c62828;
    }
  </style>
</head>
<body>
  <main>
    <h1>安装包暂时不可用</h1>
    <p>${safeMessage}</p>
    <p>请刷新后重试，或者先打开蓝奏云分享页：</p>
    <p><a href="${safeShareUrl}">${safeShareUrl}</a></p>
  </main>
</body>
</html>`;
}

export async function handleDownloadApiRequest(request, response) {
  const requestUrl = new URL(request.url, "http://127.0.0.1");
  if (requestUrl.pathname !== "/api/download") {
    return false;
  }

  try {
    const result = await resolveLanzouDirectUrl(downloadConfig.lanzouShareUrl);
    if (requestUrl.searchParams.get("format") === "json") {
      writeJson(response, 200, {
        fileName: result.fileName,
        shareUrl: result.shareUrl,
        url: result.directUrl,
      });
      return true;
    }

    response.statusCode = 302;
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Location", result.directUrl);
    response.end();
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "未知错误";

    if (requestUrl.searchParams.get("format") === "json") {
      writeJson(response, 502, {
        error: message,
        shareUrl: downloadConfig.lanzouShareUrl,
      });
      return true;
    }

    writeHtml(response, 502, buildErrorPage(message));
    return true;
  }
}

export function createViteDownloadApiPlugin() {
  const middleware = async (request, response, next) => {
    const handled = await handleDownloadApiRequest(request, response);
    if (!handled) {
      next();
    }
  };

  return {
    name: "vitepress-lanzou-download-api",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

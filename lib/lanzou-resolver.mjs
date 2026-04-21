const DEFAULT_HEADERS = {
  "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
  "cache-control": "no-cache",
  pragma: "no-cache",
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
};

const CACHE_TTL_MS = 60_000;
const resolverCache = new Map();

function getCachedResult(shareUrl) {
  const cached = resolverCache.get(shareUrl);
  if (!cached) {
    return null;
  }

  if (cached.expiresAt <= Date.now()) {
    resolverCache.delete(shareUrl);
    return null;
  }

  return cached.value;
}

function setCachedResult(shareUrl, value) {
  resolverCache.set(shareUrl, {
    value,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

function addResponseCookies(cookieJar, response) {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  for (const cookie of setCookies) {
    const firstSegment = cookie.split(";", 1)[0];
    const separatorIndex = firstSegment.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }

    const name = firstSegment.slice(0, separatorIndex).trim();
    const value = firstSegment.slice(separatorIndex + 1).trim();
    if (!name) {
      continue;
    }

    cookieJar.set(name, value);
  }
}

function buildCookieHeader(cookieJar) {
  if (cookieJar.size === 0) {
    return "";
  }

  return Array.from(cookieJar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

async function fetchText(url, options, cookieJar) {
  const headers = {
    ...DEFAULT_HEADERS,
    ...options.headers,
  };

  const cookieHeader = buildCookieHeader(cookieJar);
  if (cookieHeader) {
    headers.cookie = cookieHeader;
  }

  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers,
    body: options.body,
    redirect: options.redirect ?? "follow",
  });

  addResponseCookies(cookieJar, response);

  return {
    response,
    text: await response.text(),
  };
}

function pick(html, pattern, description) {
  const match = html.match(pattern);
  if (!match?.[1]) {
    throw new Error(`未找到 ${description}`);
  }

  return match[1];
}

function pickLast(html, pattern, description) {
  const matches = Array.from(html.matchAll(pattern));
  const lastMatch = matches.at(-1);
  if (!lastMatch?.[1]) {
    throw new Error(`未找到 ${description}`);
  }

  return lastMatch[1];
}

function ensureShareUrl(shareUrl) {
  let parsedUrl;

  try {
    parsedUrl = new URL(shareUrl);
  } catch (error) {
    throw new Error("蓝奏云分享链接格式无效", { cause: error });
  }

  if (!parsedUrl.hostname.includes("lanzou")) {
    throw new Error("当前仅支持蓝奏云分享链接");
  }

  return parsedUrl.toString();
}

async function resolveDirectUrlOnce(shareUrl) {
  const normalizedShareUrl = ensureShareUrl(shareUrl);
  const cookieJar = new Map();

  const sharePage = await fetchText(normalizedShareUrl, {}, cookieJar);
  if (!sharePage.response.ok) {
    throw new Error(`分享页请求失败: ${sharePage.response.status}`);
  }

  if (/文件不存在|已被删除|取消分享|来晚啦/i.test(sharePage.text)) {
    throw new Error("蓝奏云文件不存在或已失效");
  }

  const fileNameMatch = sharePage.text.match(/<title>([^<]+?)\s*-\s*蓝奏云<\/title>/i);
  const fileName = fileNameMatch?.[1]?.trim() || "app-release.apk";
  const iframeSrc = pick(sharePage.text, /<iframe[^>]+src="([^"]+)"/i, "下载 iframe");
  const iframeUrl = new URL(iframeSrc, normalizedShareUrl).toString();

  const iframePage = await fetchText(
    iframeUrl,
    {
      headers: {
        referer: normalizedShareUrl,
      },
    },
    cookieJar,
  );

  if (!iframePage.response.ok) {
    throw new Error(`下载页请求失败: ${iframePage.response.status}`);
  }

  const fileId = pickLast(
    iframePage.text,
    /url\s*:\s*'\/ajaxm\.php\?file=(\d+)'/gi,
    "文件 ID",
  );
  const ajaxData = pick(iframePage.text, /ajaxdata\s*=\s*'([^']+)'/i, "ajaxdata");
  const wpSign = pick(iframePage.text, /wp_sign\s*=\s*'([^']+)'/i, "wp_sign");
  const kd = iframePage.text.match(/var\s+kdns\s*=\s*(\d+)/i)?.[1] ?? "1";
  const ves = iframePage.text.match(/ves['"]?\s*:\s*(\d+)/i)?.[1] ?? "1";

  const requestBody = new URLSearchParams({
    action: "downprocess",
    websignkey: ajaxData,
    signs: ajaxData,
    sign: wpSign,
    websign: "",
    kd,
    ves,
  });

  const ajaxUrl = new URL(`/ajaxm.php?file=${fileId}`, normalizedShareUrl).toString();
  const ajaxResponse = await fetchText(
    ajaxUrl,
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
        referer: iframeUrl,
        "x-requested-with": "XMLHttpRequest",
      },
      body: requestBody.toString(),
    },
    cookieJar,
  );

  if (!ajaxResponse.response.ok) {
    throw new Error(`下载接口请求失败: ${ajaxResponse.response.status}`);
  }

  let payload;
  try {
    payload = JSON.parse(ajaxResponse.text);
  } catch (error) {
    throw new Error("下载接口返回了非 JSON 内容", { cause: error });
  }

  if (payload.zt !== 1 || !payload.dom || !payload.url) {
    throw new Error(payload.inf || "蓝奏云解析失败");
  }

  return {
    directUrl: `${payload.dom}/file/${payload.url}`,
    fileName,
    shareUrl: normalizedShareUrl,
  };
}

export async function resolveLanzouDirectUrl(shareUrl) {
  const normalizedShareUrl = ensureShareUrl(shareUrl);
  const cached = getCachedResult(normalizedShareUrl);
  if (cached) {
    return cached;
  }

  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await resolveDirectUrlOnce(normalizedShareUrl);
      setCachedResult(normalizedShareUrl, result);
      return result;
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error("蓝奏云直链解析失败，请稍后重试", { cause: lastError });
}

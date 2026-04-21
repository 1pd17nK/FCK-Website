import { handleDownloadApiRequest } from "../lib/download-api.mjs";

export const config = {
  runtime: "nodejs",
};

export default async function handler(request, response) {
  const handled = await handleDownloadApiRequest(request, response);
  if (handled) {
    return;
  }

  response.statusCode = 404;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify({ error: "Not Found" }));
}

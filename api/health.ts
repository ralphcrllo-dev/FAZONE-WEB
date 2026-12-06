import { CATALOG_PROGRAMS } from "../shared/catalog.js";
import { sendJson, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import { isTurnstileRequired } from "./_lib/security.js";
import { getStorageMode } from "./_lib/store.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }
  return sendJson(res, 200, {
    ok: true,
    storageMode: getStorageMode(),
    turnstileEnabled: isTurnstileRequired(),
    catalogProgramsCount: CATALOG_PROGRAMS.length,
  });
}

import { runCleanup } from "../lib/cleanup.js";
import { timingSafeEqualStr } from "../lib/crypto.js";
import { sendJson } from "../lib/http.js";

const MIN_SECRET_LENGTH = 32;

// GET /api/cron/cleanup — Vercel Cron sends "Authorization: Bearer <CRON_SECRET>"
export async function handleCleanupCron(req, res) {
  const secret = process.env.CRON_SECRET || "";
  const header = String(req.headers?.authorization || "");
  // A missing or short secret disables the endpoint, even for a caller who knows it
  if (secret.length < MIN_SECRET_LENGTH || !timingSafeEqualStr(header, `Bearer ${secret}`)) {
    sendJson(res, 401, { ok: false, error: "Authentication required." });
    return;
  }

  const result = await runCleanup();
  // Counts and error codes only: no row contents
  console.log("[cleanup]", JSON.stringify(result));
  const ok = !result.failed?.length;
  sendJson(res, ok ? 200 : 500, { ok, result });
}

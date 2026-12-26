import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closePool, withTransaction } from "../lib/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, "..", "migrations");

async function runMigrations() {
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    await withTransaction(async (client) => {
      await client.query(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
           id TEXT PRIMARY KEY,
           applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
         )`
      );
      const exists = await client.query(
        `SELECT 1 FROM schema_migrations WHERE id = $1`,
        [file]
      );
      if (exists.rowCount > 0) {
        console.log(`[skip] ${file} already applied`);
        return;
      }
      await client.query(sql);
      await client.query(`INSERT INTO schema_migrations (id) VALUES ($1)`, [file]);
      console.log(`[ok] applied ${file}`);
    });
  }
}

try {
  await runMigrations();
} finally {
  await closePool();
}

import { createApp } from "./app.js";
import { getDb } from "@workspace/db";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import postgres from "postgres";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function runMigrations() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.warn("DATABASE_URL not set — skipping migrations");
    return;
  }
  const sql = postgres(url, { max: 1 });
  try {
    const migrationPath = join(__dirname, "../../../lib/db/migrations/0000_initial.sql");
    const migration = readFileSync(migrationPath, "utf-8");
    await sql.unsafe(migration);
    console.log("Migrations applied");
  } catch (err) {
    console.error("Migration error:", err);
  } finally {
    await sql.end();
  }
}

async function main() {
  await runMigrations();

  const app = createApp();
  const port = Number(process.env.PORT ?? 3001);
  app.listen(port, () => {
    console.log(`Intel-driven AI Threat Modelling API listening on :${port}`);
  });
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});

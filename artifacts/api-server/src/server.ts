import { createApp } from "./app.js";
import { getDb } from "@workspace/db";
import { readFileSync, readdirSync } from "fs";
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
    const migrationsDir = join(__dirname, "../../../lib/db/migrations");
    const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      await sql.unsafe(readFileSync(join(migrationsDir, file), "utf-8"));
    }
    console.log(`Migrations applied (${files.length})`);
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

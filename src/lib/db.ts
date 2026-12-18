import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import type {
  CrawlRecord,
  ExtractionPreset,
  PageBrief,
  QaMessage,
} from "./types.ts";

export type { CrawlRecord, ExtractionPreset, PageBrief, QaMessage };

const globalForDb = globalThis as unknown as {
  __crawliqSqlite?: DatabaseSync;
  __crawliqPg?: Pool;
  __crawliqPgReady?: Promise<void>;
};

function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function resolveSqlitePath(): string {
  if (process.env.DATABASE_PATH) {
    return process.env.DATABASE_PATH;
  }

  const localDir = path.join(process.cwd(), "data");
  try {
    fs.mkdirSync(localDir, { recursive: true });
    fs.accessSync(localDir, fs.constants.W_OK);
    return path.join(localDir, "crawliq.db");
  } catch {
    return path.join(os.tmpdir(), "crawliq.db");
  }
}

function getSqliteDb(): DatabaseSync {
  if (globalForDb.__crawliqSqlite) {
    return globalForDb.__crawliqSqlite;
  }

  const db = new DatabaseSync(resolveSqlitePath());
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS crawls (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      domain TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      markdown TEXT NOT NULL,
      word_count INTEGER NOT NULL DEFAULT 0,
      reading_time_minutes INTEGER NOT NULL DEFAULT 1,
      links_count INTEGER NOT NULL DEFAULT 0,
      preset TEXT NOT NULL DEFAULT 'startup-research',
      ai_summary TEXT,
      key_takeaways TEXT NOT NULL DEFAULT '[]',
      structured_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS qa_messages (
      id TEXT PRIMARY KEY,
      crawl_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (crawl_id) REFERENCES crawls(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_crawls_created_at ON crawls(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_qa_crawl_id ON qa_messages(crawl_id, created_at ASC);
  `);

  globalForDb.__crawliqSqlite = db;
  return db;
}

async function getPgPool(): Promise<Pool> {
  if (!globalForDb.__crawliqPg) {
    const connectionString = process.env.DATABASE_URL!.trim();
    const needsSsl =
      !connectionString.includes("localhost") &&
      !connectionString.includes("127.0.0.1");

    globalForDb.__crawliqPg = new Pool({
      connectionString,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 5,
      connectionTimeoutMillis: 4000,
    });
  }

  if (!globalForDb.__crawliqPgReady) {
    const pool = globalForDb.__crawliqPg;
    globalForDb.__crawliqPgReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS crawls (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          domain TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          markdown TEXT NOT NULL,
          word_count INTEGER NOT NULL DEFAULT 0,
          reading_time_minutes INTEGER NOT NULL DEFAULT 1,
          links_count INTEGER NOT NULL DEFAULT 0,
          preset TEXT NOT NULL DEFAULT 'startup-research',
          ai_summary TEXT,
          key_takeaways TEXT NOT NULL DEFAULT '[]',
          structured_json TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS qa_messages (
          id TEXT PRIMARY KEY,
          crawl_id TEXT NOT NULL REFERENCES crawls(id) ON DELETE CASCADE,
          role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
          content TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_crawls_created_at ON crawls(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_qa_crawl_id ON qa_messages(crawl_id, created_at ASC);
      `);
    })();
  }

  try {
    await globalForDb.__crawliqPgReady;
    return globalForDb.__crawliqPg;
  } catch (err) {
    globalForDb.__crawliqPgReady = undefined;
    throw err;
  }
}

interface CrawlRow {
  id: string;
  url: string;
  domain: string;
  title: string;
  description: string;
  markdown: string;
  word_count: number;
  reading_time_minutes: number;
  links_count: number;
  preset: string;
  ai_summary: string | null;
  key_takeaways: string;
  structured_json: string | null;
  created_at: string;
}

function mapCrawlRow(row: CrawlRow): CrawlRecord {
  let keyTakeaways: string[] = [];
  try {
    const parsed = JSON.parse(row.key_takeaways);
    if (Array.isArray(parsed)) {
      keyTakeaways = parsed.map((item) => String(item));
    }
  } catch {
    keyTakeaways = [];
  }

  let structuredJson: Record<string, unknown> | null = null;
  if (row.structured_json) {
    try {
      structuredJson = JSON.parse(row.structured_json) as Record<
        string,
        unknown
      >;
    } catch {
      structuredJson = null;
    }
  }

  return {
    id: row.id,
    url: row.url,
    domain: row.domain,
    title: row.title,
    description: row.description,
    markdown: row.markdown,
    wordCount: Number(row.word_count),
    readingTimeMinutes: Number(row.reading_time_minutes),
    linksCount: Number(row.links_count),
    preset: row.preset as ExtractionPreset,
    aiSummary: row.ai_summary,
    keyTakeaways,
    structuredJson,
    createdAt: row.created_at,
  };
}

export async function listCrawls(limit = 30): Promise<CrawlRecord[]> {
  if (isPostgresConfigured()) {
    try {
      const pool = await getPgPool();
      const { rows } = await pool.query<CrawlRow>(
        `SELECT * FROM crawls ORDER BY created_at DESC LIMIT $1`,
        [limit]
      );
      return rows.map(mapCrawlRow);
    } catch (err) {
      console.warn(
        "[CrawlIQ] PostgreSQL unreachable, falling back to local SQLite:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const db = getSqliteDb();
  const stmt = db.prepare(
    `SELECT * FROM crawls ORDER BY created_at DESC LIMIT ?`
  );
  const rows = stmt.all(limit) as unknown as CrawlRow[];
  return rows.map(mapCrawlRow);
}

export async function getCrawlById(id: string): Promise<CrawlRecord | null> {
  if (isPostgresConfigured()) {
    try {
      const pool = await getPgPool();
      const { rows } = await pool.query<CrawlRow>(
        `SELECT * FROM crawls WHERE id = $1`,
        [id]
      );
      return rows[0] ? mapCrawlRow(rows[0]) : null;
    } catch (err) {
      console.warn(
        "[CrawlIQ] PostgreSQL unreachable, falling back to local SQLite:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const db = getSqliteDb();
  const stmt = db.prepare(`SELECT * FROM crawls WHERE id = ?`);
  const row = stmt.get(id) as unknown as CrawlRow | undefined;
  return row ? mapCrawlRow(row) : null;
}

export async function createCrawl(input: {
  id: string;
  url: string;
  domain: string;
  title: string;
  description: string;
  markdown: string;
  wordCount: number;
  readingTimeMinutes: number;
  linksCount: number;
  preset: ExtractionPreset;
  aiSummary: string | null;
  keyTakeaways: string[];
  structuredJson: Record<string, unknown> | null;
}): Promise<CrawlRecord> {
  const createdAt = new Date().toISOString();
  const takeawaysStr = JSON.stringify(input.keyTakeaways);
  const structuredStr = input.structuredJson
    ? JSON.stringify(input.structuredJson)
    : null;

  if (isPostgresConfigured()) {
    try {
      const pool = await getPgPool();
      await pool.query(
        `INSERT INTO crawls (
          id, url, domain, title, description, markdown,
          word_count, reading_time_minutes, links_count, preset,
          ai_summary, key_takeaways, structured_json, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          input.id,
          input.url,
          input.domain,
          input.title,
          input.description,
          input.markdown,
          input.wordCount,
          input.readingTimeMinutes,
          input.linksCount,
          input.preset,
          input.aiSummary,
          takeawaysStr,
          structuredStr,
          createdAt,
        ]
      );
      return (await getCrawlById(input.id))!;
    } catch (err) {
      console.warn(
        "[CrawlIQ] PostgreSQL unreachable, falling back to local SQLite:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const db = getSqliteDb();
  const stmt = db.prepare(`
    INSERT INTO crawls (
      id, url, domain, title, description, markdown,
      word_count, reading_time_minutes, links_count, preset,
      ai_summary, key_takeaways, structured_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    input.id,
    input.url,
    input.domain,
    input.title,
    input.description,
    input.markdown,
    input.wordCount,
    input.readingTimeMinutes,
    input.linksCount,
    input.preset,
    input.aiSummary,
    takeawaysStr,
    structuredStr,
    createdAt
  );

  return (await getCrawlById(input.id))!;
}

export async function updateCrawlAi(
  id: string,
  input: {
    preset: ExtractionPreset;
    aiSummary: string;
    keyTakeaways: string[];
    structuredJson: Record<string, unknown>;
  }
): Promise<CrawlRecord | null> {
  const takeawaysStr = JSON.stringify(input.keyTakeaways);
  const structuredStr = JSON.stringify(input.structuredJson);

  if (isPostgresConfigured()) {
    try {
      const pool = await getPgPool();
      await pool.query(
        `UPDATE crawls
         SET preset = $1, ai_summary = $2, key_takeaways = $3, structured_json = $4
         WHERE id = $5`,
        [input.preset, input.aiSummary, takeawaysStr, structuredStr, id]
      );
      return getCrawlById(id);
    } catch (err) {
      console.warn(
        "[CrawlIQ] PostgreSQL unreachable, falling back to local SQLite:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const db = getSqliteDb();
  const stmt = db.prepare(`
    UPDATE crawls
    SET preset = ?, ai_summary = ?, key_takeaways = ?, structured_json = ?
    WHERE id = ?
  `);
  stmt.run(input.preset, input.aiSummary, takeawaysStr, structuredStr, id);
  return getCrawlById(id);
}

export async function deleteCrawl(id: string): Promise<boolean> {
  if (isPostgresConfigured()) {
    try {
      const pool = await getPgPool();
      const res = await pool.query(`DELETE FROM crawls WHERE id = $1`, [id]);
      return (res.rowCount ?? 0) > 0;
    } catch (err) {
      console.warn(
        "[CrawlIQ] PostgreSQL unreachable, falling back to local SQLite:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const db = getSqliteDb();
  const stmt = db.prepare(`DELETE FROM crawls WHERE id = ?`);
  const result = stmt.run(id);
  return Number(result.changes) > 0;
}

interface QaRow {
  id: string;
  crawl_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export async function listMessages(crawlId: string): Promise<QaMessage[]> {
  if (isPostgresConfigured()) {
    try {
      const pool = await getPgPool();
      const { rows } = await pool.query<QaRow>(
        `SELECT * FROM qa_messages WHERE crawl_id = $1 ORDER BY created_at ASC`,
        [crawlId]
      );
      return rows.map((row) => ({
        id: row.id,
        crawlId: row.crawl_id,
        role: row.role,
        content: row.content,
        createdAt: row.created_at,
      }));
    } catch (err) {
      console.warn(
        "[CrawlIQ] PostgreSQL unreachable, falling back to local SQLite:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const db = getSqliteDb();
  const stmt = db.prepare(
    `SELECT * FROM qa_messages WHERE crawl_id = ? ORDER BY created_at ASC`
  );
  const rows = stmt.all(crawlId) as unknown as QaRow[];
  return rows.map((row) => ({
    id: row.id,
    crawlId: row.crawl_id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
  }));
}

export async function addMessage(
  id: string,
  crawlId: string,
  role: "user" | "assistant",
  content: string
): Promise<QaMessage> {
  const createdAt = new Date().toISOString();

  if (isPostgresConfigured()) {
    try {
      const pool = await getPgPool();
      await pool.query(
        `INSERT INTO qa_messages (id, crawl_id, role, content, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, crawlId, role, content, createdAt]
      );
      return { id, crawlId, role, content, createdAt };
    } catch (err) {
      console.warn(
        "[CrawlIQ] PostgreSQL unreachable, falling back to local SQLite:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const db = getSqliteDb();
  const stmt = db.prepare(`
    INSERT INTO qa_messages (id, crawl_id, role, content, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  stmt.run(id, crawlId, role, content, createdAt);
  return { id, crawlId, role, content, createdAt };
}

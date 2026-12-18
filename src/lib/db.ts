import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  CrawlRecord,
  ExtractionPreset,
  PageBrief,
  QaMessage,
} from "./types.ts";

export type { CrawlRecord, ExtractionPreset, PageBrief, QaMessage };

const globalForDb = globalThis as unknown as {
  __crawliqDb?: DatabaseSync;
};

function resolveDbPath(): string {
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

export function getDb(): DatabaseSync {
  if (globalForDb.__crawliqDb) {
    return globalForDb.__crawliqDb;
  }

  const dbPath = resolveDbPath();
  const db = new DatabaseSync(dbPath);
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

  globalForDb.__crawliqDb = db;
  return db;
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
      structuredJson = JSON.parse(row.structured_json) as Record<string, unknown>;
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
    wordCount: row.word_count,
    readingTimeMinutes: row.reading_time_minutes,
    linksCount: row.links_count,
    preset: row.preset as ExtractionPreset,
    aiSummary: row.ai_summary,
    keyTakeaways,
    structuredJson,
    createdAt: row.created_at,
  };
}

export function listCrawls(limit = 30): CrawlRecord[] {
  const db = getDb();
  const stmt = db.prepare(
    `SELECT * FROM crawls ORDER BY created_at DESC LIMIT ?`
  );
  const rows = stmt.all(limit) as unknown as CrawlRow[];
  return rows.map(mapCrawlRow);
}

export function getCrawlById(id: string): CrawlRecord | null {
  const db = getDb();
  const stmt = db.prepare(`SELECT * FROM crawls WHERE id = ?`);
  const row = stmt.get(id) as unknown as CrawlRow | undefined;
  return row ? mapCrawlRow(row) : null;
}

export function createCrawl(input: {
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
}): CrawlRecord {
  const db = getDb();
  const createdAt = new Date().toISOString();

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
    JSON.stringify(input.keyTakeaways),
    input.structuredJson ? JSON.stringify(input.structuredJson) : null,
    createdAt
  );

  return getCrawlById(input.id)!;
}

export function updateCrawlAi(
  id: string,
  input: {
    preset: ExtractionPreset;
    aiSummary: string;
    keyTakeaways: string[];
    structuredJson: Record<string, unknown>;
  }
): CrawlRecord | null {
  const db = getDb();
  const stmt = db.prepare(`
    UPDATE crawls
    SET preset = ?, ai_summary = ?, key_takeaways = ?, structured_json = ?
    WHERE id = ?
  `);

  stmt.run(
    input.preset,
    input.aiSummary,
    JSON.stringify(input.keyTakeaways),
    JSON.stringify(input.structuredJson),
    id
  );

  return getCrawlById(id);
}

export function deleteCrawl(id: string): boolean {
  const db = getDb();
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

export function listMessages(crawlId: string): QaMessage[] {
  const db = getDb();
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

export function addMessage(
  id: string,
  crawlId: string,
  role: "user" | "assistant",
  content: string
): QaMessage {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO qa_messages (id, crawl_id, role, content, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  stmt.run(id, crawlId, role, content, createdAt);
  return { id, crawlId, role, content, createdAt };
}

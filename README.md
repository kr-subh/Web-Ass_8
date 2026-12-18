# CrawlIQ — AI Web-to-Knowledge Workspace

> **Assignment 8: AI-Powered Startup Replication Challenge**
> Turn any public webpage into clean, LLM-ready Markdown, structured JSON schemas, and grounded AI research insights.

---

## 1. Product Overview

**CrawlIQ** is a full-stack AI web research and structured data extraction workspace. Paste any public URL (a startup landing page, technical documentation, or article), and CrawlIQ:

1. **Extracts Clean Content:** Strips navigation bars, footers, scripts, and boilerplate HTML to produce clean Markdown with word count, reading time, and link metrics.
2. **Generates an AI Executive Brief:** Summarizes the page and extracts high-signal key takeaways.
3. **Extracts Structured JSON:** Converts unstructured webpage text into typed JSON using presets (`Startup Research`, `Product Specs`, `Article Notes`, or `Custom Schema`).
4. **Enables Grounded Page Q&A:** Lets users ask follow-up questions answered strictly from the crawled page content, persisted in SQLite.

---

## 2. Problem Statement

Modern researchers, founders, and developers spend hours manually reading messy web pages, copying notes, and reformatting information for analysis or LLM workflows. Raw HTML is bloated with scripts, ads, and layout markup, making it expensive and noisy to feed directly into language models.

**CrawlIQ** solves this by automating the pipeline from **raw URL → clean Markdown → structured JSON → grounded Q&A** in a single, persistent workspace.

---

## 3. Startup Inspiration & Funding Reference

- **Startup:** **Firecrawl** (`firecrawl.dev`)
- **Funding Reference:** Raised a **$75M Series B** in late 2026 (building on its earlier Nexus Venture Partners-led Series A) to scale web data infrastructure for AI agents and LLM pipelines.
- **Target Audience:** AI engineers, product researchers, analysts, and developers building RAG or agentic workflows.
- **Business Model:** Usage-based API credits and managed cloud crawling/extraction tiers alongside an open-source core.

---

## 4. Open-Source Repository Reference & License

- **Primary Inspiration:** [`firecrawl/firecrawl`](https://github.com/firecrawl/firecrawl) — Open-source web data API for AI (License: **AGPL-3.0**).
- **Core Open-Source Libraries Used in CrawlIQ:**
  - [`cheerio`](https://github.com/cheeriojs/cheerio) — Fast server-side HTML parsing and DOM cleanup (**MIT License**)
  - [`turndown`](https://github.com/mixmark-io/turndown) — HTML-to-Markdown conversion (**MIT License**)
  - [`lucide-react`](https://github.com/lucide-icons/lucide) — Icon library (**ISC License**)

---

## 5. Features

- **SSRF-Safe URL Crawler:** Validates public `http://` and `https://` URLs and blocks private/loopback/metadata IP ranges.
- **Clean Markdown Engine:** Prefers `<main>` / `<article>` containers, removes non-content tags, and exports `.md` files.
- **AI Brief & Structured JSON Extractor:** Supports **Google Gemini**, **OpenAI**, and **Groq** with 4 schema presets + custom comma-separated keys.
- **Grounded Page Q&A:** Multi-turn Q&A grounded strictly in the crawled page content.
- **Persistent Crawl History:** Stored in SQLite (`crawls` and `qa_messages` tables) with one-click reload, copy, download (`.json` / `.md`), and delete.

---

## 6. Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons |
| **Backend** | Next.js Route Handlers (`src/app/api/*`) |
| **Database** | SQLite via Node.js built-in `node:sqlite` (`crawls` & `qa_messages` tables) |
| **Crawler / Parser** | `fetch` + `cheerio` + `turndown` |
| **AI Integration** | Google Gemini (`gemini-2.5-flash`), OpenAI (`gpt-4o-mini`), or Groq (`llama-3.3-70b-versatile`) |
| **Testing** | Node.js built-in test runner (`node:test`) |

---

## 7. AI Implementation Details

The AI layer (`src/lib/ai.ts`) provides two core capabilities:

1. **`generateBriefAndExtract`:** Sends the cleaned Markdown (capped at 24,000 characters) along with strict JSON schema instructions for the chosen preset (`startup-research`, `product-specs`, `article-notes`, or `custom`) to generate `{ summary, keyTakeaways, structuredData }`.
2. **`answerPageQuestion`:** Supplies the crawled Markdown and recent conversation history to answer user questions strictly from the page context, preventing hallucinated claims.

If no API key is configured, the crawler and Markdown/SQLite features continue to work while the UI clearly prompts for an API key.

---

## 8. Installation & Local Setup

### Prerequisites
- **Node.js 22.5+** (tested on Node 26; required for built-in `node:sqlite`)
- An API key from **Google AI Studio** (`GEMINI_API_KEY`), **OpenAI** (`OPENAI_API_KEY`), or **Groq** (`GROQ_API_KEY`)

### Steps

```bash
# 1. Clone the repository
git clone <your-public-github-repo-url>
cd Ass-8

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env.local
# Edit .env.local and add GEMINI_API_KEY (or OPENAI_API_KEY / GROQ_API_KEY)

# 4. Run tests
npm test

# 5. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## 9. Live Deployment & Personal Domain

- **Live App URL:** `<Add your Vercel / Render deployment URL here>`
- **Personal Developer Domain:** `<Add your personal domain here, e.g. https://yourname.dev>`
- **YouTube Demo Video:** `<Add your 5-10 min YouTube link here>`

### Deploying to Vercel
1. Push this repository to a **public GitHub repository**.
2. Import the project in [Vercel](https://vercel.com).
3. Add `GEMINI_API_KEY` (or `OPENAI_API_KEY` / `GROQ_API_KEY`) in **Project Settings → Environment Variables**.
4. Deploy! *(Note: On Vercel serverless, SQLite falls back to `/tmp/crawliq.db` per instance; for persistent cloud storage across cold starts, deploy on Render with a persistent disk or connect a remote database.)*

---

## 10. Future Scope

- Multi-page site crawling (sitemap & depth-limited subpage discovery)
- Vector embeddings for semantic search across all crawled pages
- Scheduled re-crawling with diff alerts for competitor/pricing monitoring
- Headless browser rendering option for heavy client-side SPAs

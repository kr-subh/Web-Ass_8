"use client";

import { useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Braces,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Globe,
  Layers,
  Link2,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import InteractiveGlobe3D from "@/components/InteractiveGlobe3D";
import TiltCard from "@/components/TiltCard";
import type {
  AiProvider,
  CrawlRecord,
  ExtractionPreset,
  QaMessage,
} from "@/lib/types";

const emptySubscribe = () => () => {};

type ActiveTab = "brief" | "json" | "markdown" | "qa";

const PRESET_OPTIONS: Array<{
  value: ExtractionPreset;
  label: string;
  hint: string;
}> = [
  {
    value: "startup-research",
    label: "Startup Research",
    hint: "Problem, audience, business model, tech stack",
  },
  {
    value: "product-specs",
    label: "Product Specs",
    hint: "Capabilities, integrations, pricing, limits",
  },
  {
    value: "article-notes",
    label: "Article Notes",
    hint: "Thesis, key arguments, insights",
  },
  {
    value: "custom",
    label: "Custom Schema",
    hint: "Define your own comma-separated JSON keys",
  },
];

const SAMPLE_URLS = [
  { label: "Firecrawl", url: "https://www.firecrawl.dev" },
  { label: "Next.js Docs", url: "https://nextjs.org/docs" },
  { label: "Wikipedia: Web Scraping", url: "https://en.wikipedia.org/wiki/Web_scraping" },
];

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Clean Markdown",
    desc: "Strips nav, scripts & ads into crisp LLM-ready text.",
    icon: FileText,
  },
  {
    step: "02",
    title: "Typed JSON Schema",
    desc: "Extracts structured startup, product, or custom fields.",
    icon: Braces,
  },
  {
    step: "03",
    title: "Grounded Page Q&A",
    desc: "Answers follow-up questions strictly from page facts.",
    icon: MessageSquare,
  },
];

interface CrawlWorkspaceProps {
  initialCrawls: CrawlRecord[];
  initialProvider: AiProvider;
}

export default function CrawlWorkspace({
  initialCrawls,
  initialProvider,
}: CrawlWorkspaceProps) {
  const [crawls, setCrawls] = useState<CrawlRecord[]>(initialCrawls);
  const [selectedCrawl, setSelectedCrawl] = useState<CrawlRecord | null>(
    initialCrawls[0] ?? null
  );
  const [messages, setMessages] = useState<QaMessage[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("brief");

  const [urlInput, setUrlInput] = useState("");
  const [preset, setPreset] = useState<ExtractionPreset>("startup-research");
  const [customFields, setCustomFields] = useState(
    "productName, targetUsers, pricing, keyFeatures"
  );

  const [isCrawling, setIsCrawling] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [questionInput, setQuestionInput] = useState("");

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!isClient) {
    return <div suppressHydrationWarning className="min-h-screen bg-[#07080d]" />;
  }

  async function selectCrawl(crawl: CrawlRecord) {
    setSelectedCrawl(crawl);
    setErrorBanner(null);
    setAiNotice(null);
    try {
      const res = await fetch(`/api/crawls/${crawl.id}`);
      if (res.ok) {
        const data = (await res.json()) as {
          crawl: CrawlRecord;
          messages: QaMessage[];
        };
        setSelectedCrawl(data.crawl);
        setMessages(data.messages);
      }
    } catch {
      // Keep already-loaded crawl data if refresh fails
    }
  }

  async function handleCrawlSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim() || isCrawling) return;

    setIsCrawling(true);
    setErrorBanner(null);
    setAiNotice(null);

    const apiPresetMap: Record<ExtractionPreset, string> = {
      "startup-research": "startup",
      "article-notes": "article",
      "product-specs": "product",
      custom: "custom",
    };

    try {
      const res = await fetch("/api/crawls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: urlInput.trim(),
          schemaPreset: apiPresetMap[preset],
          customFields: preset === "custom" ? customFields : undefined,
        }),
      });

      const data = (await res.json()) as {
        crawl?: CrawlRecord;
        aiError?: string | null;
        error?: string;
      };

      if (!res.ok || !data.crawl) {
        setErrorBanner(data.error || "Failed to crawl URL.");
        return;
      }

      setCrawls((prev) => [data.crawl!, ...prev]);
      setSelectedCrawl(data.crawl);
      setMessages([]);
      setUrlInput("");
      setActiveTab(data.crawl.aiSummary ? "brief" : "markdown");

      if (data.aiError) {
        setAiNotice(data.aiError);
      }
    } catch {
      setErrorBanner("Network error while crawling the URL.");
    } finally {
      setIsCrawling(false);
    }
  }

  async function handleReanalyze() {
    if (!selectedCrawl || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorBanner(null);
    setAiNotice(null);

    const apiPresetMap: Record<ExtractionPreset, string> = {
      "startup-research": "startup",
      "article-notes": "article",
      "product-specs": "product",
      custom: "custom",
    };

    try {
      const res = await fetch(`/api/crawls/${selectedCrawl.id}/extract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset: apiPresetMap[preset],
          customFields:
            preset === "custom"
              ? customFields
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
              : undefined,
        }),
      });
      const data = (await res.json()) as {
        crawl?: CrawlRecord;
        error?: string;
      };

      if (!res.ok || !data.crawl) {
        setAiNotice(data.error || "AI analysis failed.");
        return;
      }

      setSelectedCrawl(data.crawl);
      setCrawls((prev) =>
        prev.map((c) => (c.id === data.crawl!.id ? data.crawl! : c))
      );
      setActiveTab("json");
    } catch {
      setAiNotice("Network error during AI analysis.");
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleDeleteCrawl(id: string) {
    try {
      const res = await fetch(`/api/crawls/${id}`, { method: "DELETE" });
      if (!res.ok) return;

      const next = crawls.filter((c) => c.id !== id);
      setCrawls(next);
      if (selectedCrawl?.id === id) {
        const fallback = next[0] ?? null;
        setSelectedCrawl(fallback);
        setMessages([]);
        if (fallback) {
          void selectCrawl(fallback);
        }
      }
    } catch {
      setErrorBanner("Failed to delete crawl record.");
    }
  }

  async function handleAskSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCrawl || !questionInput.trim() || isAsking) return;

    const q = questionInput.trim();
    setIsAsking(true);
    setAiNotice(null);

    try {
      const res = await fetch(`/api/crawls/${selectedCrawl.id}/qa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });

      const data = (await res.json()) as {
        messages?: QaMessage[];
        error?: string;
      };

      if (!res.ok || !data.messages) {
        setAiNotice(data.error || "Failed to get AI answer.");
        return;
      }

      setMessages(data.messages);
      setQuestionInput("");
    } catch {
      setAiNotice("Network error while sending question.");
    } finally {
      setIsAsking(false);
    }
  }

  function copyText(key: string, text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  function downloadFile(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(href);
  }

  const providerBadge =
    initialProvider === "none"
      ? {
          text: "Add API Key in .env.local",
          dot: "bg-amber-400",
          cls: "border-amber-500/30 bg-amber-500/10 text-amber-300",
        }
      : {
          text: `${initialProvider.toUpperCase()} Connected`,
          dot: "bg-emerald-400",
          cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
        };

  return (
    <div className="min-h-screen flex flex-col bg-[#07080d] text-zinc-100 relative overflow-x-hidden">
      {/* Ambient studio backdrop */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage: `
            radial-gradient(900px circle at 15% -10%, rgba(249, 115, 22, 0.12), transparent 55%),
            radial-gradient(700px circle at 90% 10%, rgba(56, 189, 248, 0.08), transparent 50%),
            linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)
          `,
          backgroundSize: "100% 100%, 100% 100%, 48px 48px, 48px 48px",
        }}
      />

      {/* Floating Glassmorphic Navbar */}
      <header className="sticky top-0 z-30 pt-3 px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="max-w-7xl mx-auto h-14 px-3.5 sm:px-5 rounded-2xl border border-white/10 bg-zinc-950/75 backdrop-blur-2xl shadow-2xl shadow-black/60 flex items-center justify-between gap-3 relative overflow-hidden"
        >
          {/* Subtle top highlight line */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-orange-400/50 to-transparent"
          />

          {/* Brand */}
          <button
            type="button"
            onClick={() => setSelectedCrawl(null)}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <motion.div
              whileHover={{ rotate: 12, scale: 1.08 }}
              transition={{ type: "spring", stiffness: 340, damping: 16 }}
              className="h-8 w-8 rounded-xl bg-gradient-to-br from-orange-500 via-amber-500 to-rose-500 flex items-center justify-center shadow-lg shadow-orange-500/25"
            >
              <Flame className="h-4 w-4 text-zinc-950" />
            </motion.div>
            <div className="flex items-center gap-2">
              <span className="font-semibold tracking-tight text-sm sm:text-base text-white group-hover:text-orange-300 transition-colors">
                CrawlIQ
              </span>
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-medium text-orange-300/90 bg-orange-500/10 border border-orange-500/25 rounded-full px-2 py-0.5">
                <Layers className="h-3 w-3" />
                Firecrawl-inspired
              </span>
            </div>
          </button>

          {/* Center Nav Pills */}
          <nav className="hidden sm:flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10">
            <button
              type="button"
              onClick={() => setSelectedCrawl(null)}
              className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                !selectedCrawl
                  ? "text-white"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {!selectedCrawl && (
                <motion.span
                  layoutId="navPill"
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-lg bg-white/10 border border-white/15"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-orange-400" />
                3D Overview
              </span>
            </button>

            {crawls.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!selectedCrawl && crawls[0]) {
                    void selectCrawl(crawls[0]);
                  }
                }}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  selectedCrawl
                    ? "text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {selectedCrawl && (
                  <motion.span
                    layoutId="navPill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-white/10 border border-white/15"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                  Workspace
                </span>
              </button>
            )}

            <a
              href="https://github.com/kr-subh/Web-Ass_8"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white transition inline-flex items-center gap-1"
            >
              GitHub
              <ArrowUpRight className="h-3 w-3" />
            </a>
          </nav>

          {/* Right Status + Action */}
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-2 text-[11px] sm:text-xs font-medium px-2.5 sm:px-3 py-1.5 rounded-full border backdrop-blur-md ${providerBadge.cls}`}
            >
              <span
                className={`h-2 w-2 rounded-full ${providerBadge.dot} animate-pulse`}
              />
              {providerBadge.text}
            </span>

            {selectedCrawl && (
              <motion.button
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => setSelectedCrawl(null)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-zinc-950 text-xs font-semibold shadow-md shadow-orange-500/20 cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5" />
                New Crawl
              </motion.button>
            )}
          </div>
        </motion.div>
      </header>

      {/* Main Content */}
      <div className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar: Crawl History */}
        <aside className="lg:col-span-3 flex flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400">
              Crawl History
            </h2>
            <span className="text-[11px] font-mono text-zinc-500 bg-white/5 px-2 py-0.5 rounded-md border border-white/10">
              {crawls.length}
            </span>
          </div>

          <div className="rounded-2xl border border-white/10 bg-zinc-900/45 backdrop-blur-xl divide-y divide-white/5 max-h-[560px] overflow-y-auto shadow-2xl shadow-black/40">
            {crawls.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <Globe className="h-5 w-5 text-zinc-600 mx-auto" />
                <p className="text-xs text-zinc-400">
                  No pages crawled yet.
                </p>
                <p className="text-[11px] text-zinc-500">
                  Paste any URL or pick a sample to launch your first crawl.
                </p>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {crawls.map((item) => {
                  const isActive = selectedCrawl?.id === item.id;
                  return (
                    <motion.div
                      key={item.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.2 }}
                      onClick={() => void selectCrawl(item)}
                      className={`group p-3.5 cursor-pointer transition-all flex items-start justify-between gap-2 ${
                        isActive
                          ? "bg-gradient-to-r from-orange-500/15 to-transparent border-l-2 border-l-orange-500"
                          : "hover:bg-white/[0.04]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-zinc-100 truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                          {item.domain}
                        </p>
                        <div className="flex items-center gap-2 mt-2 text-[11px] text-zinc-500">
                          <span className="font-mono">
                            {item.wordCount.toLocaleString()}w
                          </span>
                          <span>•</span>
                          <span className="truncate">{item.preset}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteCrawl(item.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-500/15 text-zinc-500 hover:text-red-400 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 flex flex-col gap-5">
          {/* Crawl Input Card */}
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="rounded-2xl border border-white/10 bg-zinc-900/50 backdrop-blur-xl p-4 sm:p-5 shadow-2xl shadow-black/40"
          >
            <form onSubmit={handleCrawlSubmit} className="flex flex-col gap-3.5">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1 group">
                  <Globe className="h-4 w-4 text-zinc-500 group-focus-within:text-orange-400 transition-colors absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://www.firecrawl.dev or any public URL..."
                    className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-black/50 border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/15 transition"
                  />
                </div>

                <select
                  value={preset}
                  onChange={(e) =>
                    setPreset(e.target.value as ExtractionPreset)
                  }
                  aria-label="Extraction Preset"
                  className="px-3.5 py-3 rounded-xl bg-black/50 border border-white/10 text-sm text-zinc-200 focus:outline-none focus:border-orange-500/70 transition cursor-pointer"
                >
                  {PRESET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={isCrawling || !urlInput.trim()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-zinc-950 font-semibold text-sm shadow-lg shadow-orange-500/25 transition cursor-pointer"
                >
                  {isCrawling ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Crawling...
                    </>
                  ) : (
                    <>
                      <Zap className="h-4 w-4" />
                      Crawl &amp; Analyze
                    </>
                  )}
                </motion.button>
              </div>

              <AnimatePresence>
                {preset === "custom" && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="flex flex-col sm:flex-row sm:items-center gap-2 overflow-hidden"
                  >
                    <label className="text-xs text-zinc-400 shrink-0">
                      Custom JSON keys:
                    </label>
                    <input
                      type="text"
                      value={customFields}
                      onChange={(e) => setCustomFields(e.target.value)}
                      placeholder="company, pricing, pros, cons"
                      className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-zinc-200 focus:outline-none focus:border-orange-500/70"
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Animated Crawl Progress Indicator */}
              <AnimatePresence>
                {isCrawling && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="rounded-xl border border-orange-500/25 bg-orange-500/10 px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 text-xs text-orange-200">
                      <span className="h-2 w-2 rounded-full bg-orange-400 animate-ping" />
                      <span>
                        Fetching HTML → Stripping boilerplate → Running AI
                        extraction...
                      </span>
                    </div>
                    <div className="w-28 h-1.5 rounded-full bg-black/40 overflow-hidden">
                      <motion.div
                        className="h-full bg-gradient-to-r from-orange-500 to-amber-400"
                        initial={{ x: "-100%" }}
                        animate={{ x: "100%" }}
                        transition={{
                          repeat: Infinity,
                          duration: 1.1,
                          ease: "easeInOut",
                        }}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                <span>
                  {PRESET_OPTIONS.find((p) => p.value === preset)?.hint}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-zinc-500">Quick try:</span>
                  {SAMPLE_URLS.map((sample) => (
                    <motion.button
                      key={sample.url}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => setUrlInput(sample.url)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 transition cursor-pointer"
                    >
                      {sample.label}
                      <ArrowUpRight className="h-3 w-3 text-orange-400" />
                    </motion.button>
                  ))}
                </div>
              </div>
            </form>
          </motion.section>

          {/* Error / AI Notice */}
          <AnimatePresence>
            {errorBanner && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 flex items-center gap-2.5"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorBanner}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {aiNotice && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>{aiNotice}</span>
                </div>
                {selectedCrawl && (
                  <button
                    type="button"
                    onClick={() => void handleReanalyze()}
                    disabled={isAnalyzing}
                    className="shrink-0 px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-medium cursor-pointer"
                  >
                    {isAnalyzing ? "Retrying..." : "Retry AI"}
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Interactive 3D Hero (Empty State) OR Active Crawl Workspace */}
          {!selectedCrawl ? (
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="rounded-2xl border border-white/10 bg-zinc-900/40 backdrop-blur-xl p-6 sm:p-8 shadow-2xl shadow-black/40"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-5 flex flex-col items-center justify-center">
                  <InteractiveGlobe3D active={isCrawling} />
                  <span className="text-[11px] font-mono text-zinc-500 mt-1">
                    Drag or hover the 3D knowledge orb
                  </span>
                </div>

                <div className="md:col-span-7 space-y-5">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-widest text-orange-400">
                      <Sparkles className="h-3.5 w-3.5" />
                      Interactive Web Intelligence
                    </span>
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1.5">
                      Turn any webpage into structured AI knowledge
                    </h1>
                    <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
                      Paste a startup landing page, technical doc, or article
                      above. CrawlIQ cleans the DOM, builds typed JSON, and lets
                      you interrogate the page with grounded Q&amp;A.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {PIPELINE_STEPS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <TiltCard
                          key={item.step}
                          className="rounded-xl border border-white/10 bg-black/40 p-3.5 h-full"
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] font-mono text-orange-400">
                              {item.step}
                            </span>
                            <Icon className="h-4 w-4 text-zinc-400" />
                          </div>
                          <h3 className="text-xs font-semibold text-zinc-100">
                            {item.title}
                          </h3>
                          <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                            {item.desc}
                          </p>
                        </TiltCard>
                      );
                    })}
                  </div>
                </div>
              </div>
            </motion.section>
          ) : (
            <motion.section
              key={selectedCrawl.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="rounded-2xl border border-white/10 bg-zinc-900/50 backdrop-blur-xl overflow-hidden flex flex-col shadow-2xl shadow-black/40"
            >
              {/* Page Header */}
              <div className="p-5 border-b border-white/10 flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h1 className="text-lg sm:text-xl font-semibold text-white break-words">
                      {selectedCrawl.title}
                    </h1>
                    <a
                      href={selectedCrawl.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-orange-400 hover:text-orange-300 mt-1 break-all"
                    >
                      {selectedCrawl.url}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => void handleReanalyze()}
                    disabled={isAnalyzing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 hover:border-orange-500/40 bg-white/5 text-xs font-medium text-zinc-100 transition cursor-pointer disabled:opacity-50"
                  >
                    {isAnalyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                    )}
                    Re-extract ({preset})
                  </motion.button>
                </div>

                {/* 3D Tilt Metrics Row */}
                <div className="grid grid-cols-3 gap-3">
                  <TiltCard
                    intensity={6}
                    className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                      <BookOpen className="h-3.5 w-3.5 text-orange-400" />
                      Words
                    </div>
                    <div className="text-base font-semibold font-mono text-white mt-0.5">
                      {selectedCrawl.wordCount.toLocaleString()}
                    </div>
                  </TiltCard>

                  <TiltCard
                    intensity={6}
                    className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                      <Clock className="h-3.5 w-3.5 text-sky-400" />
                      Read Time
                    </div>
                    <div className="text-base font-semibold font-mono text-white mt-0.5">
                      {selectedCrawl.readingTimeMinutes} min
                    </div>
                  </TiltCard>

                  <TiltCard
                    intensity={6}
                    className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                      <Link2 className="h-3.5 w-3.5 text-emerald-400" />
                      Links
                    </div>
                    <div className="text-base font-semibold font-mono text-white mt-0.5">
                      {selectedCrawl.linksCount}
                    </div>
                  </TiltCard>
                </div>
              </div>

              {/* Animated Pill Tabs */}
              <div className="flex border-b border-white/10 px-4 py-2 gap-1.5 bg-black/30 overflow-x-auto">
                {(
                  [
                    { id: "brief", label: "AI Brief", icon: Sparkles },
                    { id: "json", label: "Structured JSON", icon: Braces },
                    { id: "markdown", label: "Clean Markdown", icon: FileText },
                    {
                      id: "qa",
                      label: `Ask the Page (${messages.length})`,
                      icon: MessageSquare,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                        active
                          ? "text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="activeTabPill"
                          transition={{
                            type: "spring",
                            stiffness: 380,
                            damping: 30,
                          }}
                          className="absolute inset-0 rounded-lg bg-white/10 border border-white/15"
                        />
                      )}
                      <Icon className="h-3.5 w-3.5 relative z-10 text-orange-400" />
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab Content with Motion Transitions */}
              <div className="p-5">
                <AnimatePresence mode="wait">
                  {activeTab === "brief" && (
                    <motion.div
                      key="tab-brief"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-5"
                    >
                      {selectedCrawl.aiSummary ? (
                        <>
                          <div className="rounded-xl border border-white/10 bg-black/35 p-4">
                            <h3 className="text-[11px] font-semibold uppercase tracking-widest text-orange-400 mb-2">
                              Executive Summary
                            </h3>
                            <p className="text-sm text-zinc-200 leading-relaxed">
                              {selectedCrawl.aiSummary}
                            </p>
                          </div>

                          {selectedCrawl.keyTakeaways.length > 0 && (
                            <div>
                              <h3 className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 mb-3">
                                Key Takeaways
                              </h3>
                              <ul className="space-y-2.5">
                                {selectedCrawl.keyTakeaways.map((point, idx) => (
                                  <motion.li
                                    key={idx}
                                    initial={{ opacity: 0, x: -8 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: idx * 0.05 }}
                                    className="flex items-start gap-3 text-sm text-zinc-300 rounded-xl border border-white/5 bg-white/[0.02] p-3"
                                  >
                                    <span className="h-5 w-5 rounded-full bg-orange-500/20 text-orange-300 text-xs font-mono flex items-center justify-center shrink-0 mt-0.5">
                                      {idx + 1}
                                    </span>
                                    <span>{point}</span>
                                  </motion.li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-sm text-zinc-400 py-8 text-center">
                          <p>AI brief has not been generated for this page yet.</p>
                          <button
                            type="button"
                            onClick={() => void handleReanalyze()}
                            disabled={isAnalyzing}
                            className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-500 text-zinc-950 text-xs font-semibold cursor-pointer"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Generate AI Brief
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "json" && (
                    <motion.div
                      key="tab-json"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-zinc-400">
                          Schema preset:{" "}
                          <strong className="text-zinc-200">
                            {selectedCrawl.preset}
                          </strong>
                        </span>
                        {selectedCrawl.structuredJson && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                copyText(
                                  "json",
                                  JSON.stringify(
                                    selectedCrawl.structuredJson,
                                    null,
                                    2
                                  )
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 cursor-pointer"
                            >
                              {copiedKey === "json" ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              Copy JSON
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadFile(
                                  `${selectedCrawl.domain}.json`,
                                  JSON.stringify(
                                    selectedCrawl.structuredJson,
                                    null,
                                    2
                                  ),
                                  "application/json"
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" />
                              .json
                            </button>
                          </div>
                        )}
                      </div>

                      {selectedCrawl.structuredJson ? (
                        <pre className="p-4 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-emerald-300 overflow-x-auto max-h-[460px]">
                          {JSON.stringify(selectedCrawl.structuredJson, null, 2)}
                        </pre>
                      ) : (
                        <p className="text-sm text-zinc-400 py-8 text-center">
                          No structured JSON extracted yet. Click &ldquo;Re-extract&rdquo;
                          once your API key is configured.
                        </p>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "markdown" && (
                    <motion.div
                      key="tab-markdown"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => copyText("md", selectedCrawl.markdown)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 cursor-pointer"
                        >
                          {copiedKey === "md" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy Markdown
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadFile(
                              `${selectedCrawl.domain}.md`,
                              selectedCrawl.markdown,
                              "text/markdown"
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          .md
                        </button>
                      </div>

                      <pre className="p-4 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-300 whitespace-pre-wrap overflow-y-auto max-h-[460px] leading-relaxed">
                        {selectedCrawl.markdown}
                      </pre>
                    </motion.div>
                  )}

                  {activeTab === "qa" && (
                    <motion.div
                      key="tab-qa"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.2 }}
                      className="flex flex-col gap-4"
                    >
                      <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                        {messages.length === 0 ? (
                          <div className="text-center py-8 text-xs text-zinc-500">
                            Ask any question grounded in{" "}
                            <span className="text-zinc-300">
                              {selectedCrawl.domain}
                            </span>
                            &apos;s extracted content.
                          </div>
                        ) : (
                          messages.map((msg) => (
                            <motion.div
                              key={msg.id}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              className={`p-3.5 rounded-xl text-sm leading-relaxed ${
                                msg.role === "user"
                                  ? "bg-orange-500/15 border border-orange-500/25 text-zinc-100 ml-8"
                                  : "bg-black/50 border border-white/10 text-zinc-300 mr-8"
                              }`}
                            >
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                                {msg.role === "user" ? "You" : "CrawlIQ AI"}
                              </div>
                              <div className="whitespace-pre-wrap">
                                {msg.content}
                              </div>
                            </motion.div>
                          ))
                        )}
                      </div>

                      <form
                        onSubmit={handleAskSubmit}
                        className="flex gap-2 pt-2 border-t border-white/10"
                      >
                        <input
                          type="text"
                          value={questionInput}
                          onChange={(e) => setQuestionInput(e.target.value)}
                          placeholder="Ask about pricing, tech stack, target users, or claims on this page..."
                          className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70"
                        />
                        <motion.button
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          type="submit"
                          disabled={isAsking || !questionInput.trim()}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 disabled:opacity-50 text-zinc-950 text-sm font-semibold cursor-pointer"
                        >
                          {isAsking ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Send className="h-4 w-4" />
                          )}
                          Ask
                        </motion.button>
                      </form>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.section>
          )}
        </main>
      </div>
    </div>
  );
}

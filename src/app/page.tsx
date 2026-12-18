import { detectAiProvider } from "@/lib/ai";
import { listCrawls } from "@/lib/db";
import CrawlWorkspace from "@/components/CrawlWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialCrawls: Awaited<ReturnType<typeof listCrawls>> = [];
  try {
    initialCrawls = await listCrawls(30);
  } catch {
    initialCrawls = [];
  }
  const initialProvider = detectAiProvider();

  return (
    <CrawlWorkspace
      initialCrawls={initialCrawls}
      initialProvider={initialProvider}
    />
  );
}

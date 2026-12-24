import type { Metadata, Viewport } from "next";
import {
  PublicLombaBoard,
  type PublicCompetitionItem,
} from "@/components/lomba/PublicLombaBoard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import "./glacial-lomba.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Daftar Lomba & Hackathon",
  description:
    "Daftar publik kumpulan lomba dan hackathon pilihan beserta link pendaftaran dan sumber aslinya.",
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F2F7FC",
};

function asCleanString(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function fetchPublicLombaData(): Promise<{
  items: PublicCompetitionItem[];
  lastUpdatedLabel: string;
}> {
  let items: PublicCompetitionItem[] = [];

  try {
    const admin = createSupabaseAdminClient();
    if (admin) {
      const { data: lombaCat } = await admin
        .from("categories")
        .select("id, user_id")
        .eq("slug", "lomba")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (lombaCat?.id) {
        const { data: rows } = await admin
          .from("entries")
          .select("id, title, content_md, metadata, updated_at")
          .eq("category_id", lombaCat.id)
          .eq("user_id", lombaCat.user_id)
          .order("occurred_at", { ascending: false })
          .limit(250);

        items = (rows || []).map((row) => {
          const meta = (row.metadata || {}) as Record<string, unknown>;
          return {
            id: String(row.id),
            title: String(row.title || "Lomba Tanpa Judul"),
            organizer: asCleanString(meta.organizer),
            deadline: asCleanString(meta.deadline),
            event_date: asCleanString(meta.event_date),
            format: asCleanString(meta.format),
            prize: asCleanString(meta.prize),
            eligibility: asCleanString(meta.eligibility),
            url: asCleanString(meta.url),
            register_url: asCleanString(meta.register_url),
            competition_status:
              asCleanString(meta.competition_status) || "wishlist",
            content_md: String(row.content_md || ""),
            updated_at: String(row.updated_at || ""),
          };
        });
      }
    }
  } catch (err) {
    console.error("[Public /lomba SSR Error]", err);
  }

  const latestTs = items.reduce((latest, item) => {
    const t = Date.parse(item.updated_at);
    return Number.isFinite(t) && t > latest ? t : latest;
  }, 0);

  const lastUpdatedLabel = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(latestTs > 0 ? new Date(latestTs) : new Date());

  return { items, lastUpdatedLabel };
}

export default async function PublicLombaPage() {
  const { items, lastUpdatedLabel } = await fetchPublicLombaData();
  return (
    <PublicLombaBoard items={items} lastUpdatedLabel={lastUpdatedLabel} />
  );
}

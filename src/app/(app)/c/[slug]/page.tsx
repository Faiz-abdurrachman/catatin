"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { CustomTemplateView } from "@/components/categories/CustomTemplateView";
import { FinanceView } from "@/components/categories/FinanceView";
import { GymView } from "@/components/categories/GymView";
import { JournalView } from "@/components/categories/JournalView";
import { ScheduleView } from "@/components/categories/ScheduleView";
import { StudyView } from "@/components/categories/StudyView";
import { useCatatin } from "@/lib/store/CatatinContext";

export default function CategoryDynamicPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const { loading, categories, entries } = useCatatin();

  const category = useMemo(
    () => categories.find((c) => c.slug === slug),
    [categories, slug]
  );

  const catEntries = useMemo(() => {
    if (!category) return [];
    return entries.filter((e) => e.category_id === category.id);
  }, [category, entries]);

  if (loading) {
    return (
      <div className="py-16 text-center text-xs text-[var(--text-muted)]">
        Memuat kategori...
      </div>
    );
  }

  if (!category) {
    return (
      <div className="py-16 text-center space-y-3">
        <h1 className="text-lg font-semibold">Kategori tidak ditemukan</h1>
        <p className="text-xs text-[var(--text-muted)]">
          Kategori <code>{slug}</code> belum ada atau sudah dihapus.
        </p>
        <Link
          href="/"
          className="inline-block rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-[var(--accent-solid-fg)]"
        >
          Kembali ke Brain Dump
        </Link>
      </div>
    );
  }

  switch (category.template_type) {
    case "core_finance":
      return <FinanceView category={category} entries={catEntries} />;
    case "core_gym":
      return <GymView category={category} entries={catEntries} />;
    case "core_schedule":
      return <ScheduleView category={category} entries={catEntries} />;
    case "core_study":
      return <StudyView category={category} entries={catEntries} />;
    case "core_journal":
      return <JournalView category={category} entries={catEntries} />;
    default:
      return <CustomTemplateView category={category} entries={catEntries} />;
  }
}

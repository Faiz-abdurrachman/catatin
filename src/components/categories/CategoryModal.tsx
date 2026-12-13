"use client";

import { Loader2, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { AVAILABLE_ICONS, COLOR_STYLES, CUSTOM_TEMPLATES } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import type { CategoryColor, CustomTemplateType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../ui/CategoryIcon";

const COLORS: CategoryColor[] = [
  "teal",
  "sky",
  "emerald",
  "orange",
  "indigo",
  "violet",
  "amber",
  "rose",
  "slate",
];

export function CategoryModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (slug: string) => void;
}) {
  const { createCategory } = useCatatin();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("Sparkles");
  const [color, setColor] = useState<CategoryColor>("teal");
  const [template, setTemplate] = useState<CustomTemplateType>("notes");
  const [aiDesc, setAiDesc] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createCategory({
        name: name.trim(),
        icon,
        color,
        template_type: template,
        ai_description:
          aiDesc.trim() || `Semua catatan, log, dan info terkait ${name.trim()}.`,
      });
      setName("");
      setAiDesc("");
      onClose();
      onCreated?.(created.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat kategori.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-500" />
            <h2 className="text-sm font-semibold">Buat Kategori Custom</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Nama Kategori
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Skripsi, Servis Motor, Daftar Film, Belanja"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Pilih Template Tampilan
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CUSTOM_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTemplate(t.id)}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-all cursor-pointer",
                    template === t.id
                      ? "border-[var(--accent-solid)] bg-[var(--bg-subtle)]"
                      : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                  )}
                >
                  <div className="text-xs font-semibold">{t.label}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {t.description}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-1">
                    Misal: {t.example}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Deskripsi untuk AI (biar Brain Dump otomatis masuk sini)
            </label>
            <textarea
              rows={2}
              value={aiDesc}
              onChange={(e) => setAiDesc(e.target.value)}
              placeholder="Contoh: Catat semua servis motor, ganti oli, kilometer, dan pajak kendaraan."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs leading-relaxed focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Warna Aksen
              </label>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={cn(
                      "h-6 w-6 rounded-full cursor-pointer transition-transform",
                      COLOR_STYLES[c].dot,
                      color === c ? "scale-110 ring-2 ring-offset-2 ring-[var(--accent-solid)] dark:ring-offset-[var(--bg-surface)]" : "opacity-70 hover:opacity-100"
                    )}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Ikon
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {AVAILABLE_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    className={cn(
                      "rounded-lg border p-1.5 cursor-pointer",
                      icon === ic
                        ? "border-[var(--accent-solid)] bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    <CategoryIcon name={ic} className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] disabled:opacity-40 cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Buat Kategori
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

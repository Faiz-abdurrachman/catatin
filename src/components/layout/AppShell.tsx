"use client";

import {
  Home,
  Inbox,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MessageSquareText,
  Plus,
  Search,
  Settings,
  Utensils,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { COLOR_STYLES } from "@/lib/constants";
import { useCatatin } from "@/lib/store/CatatinContext";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "../ui/CategoryIcon";
import { ThemeToggle } from "./ThemeToggle";

const PreviewStagingModal = dynamic(
  () =>
    import("../capture/PreviewStagingModal").then(
      (m) => m.PreviewStagingModal
    ),
  { ssr: false }
);
const CategoryModal = dynamic(
  () => import("../categories/CategoryModal").then((m) => m.CategoryModal),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import("./CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    mode,
    user,
    categories,
    pendingBatches,
    commandOpen,
    setCommandOpen,
    activePreviewBatch,
    signOut,
  } = useCatatin();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const coreCats = categories.filter((c) => c.is_system);
  const customCats = categories.filter((c) => !c.is_system);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const navItemClass = (active: boolean) =>
    cn(
      "flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors",
      active
        ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)]"
    );

  const SidebarContent = ({ onNavClick }: { onNavClick?: () => void }) => (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 py-4">
        <Link
          href="/"
          onClick={onNavClick}
          className="flex items-center gap-2.5"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/chibi-badge.webp"
            alt="Catatin"
            width={34}
            height={34}
            decoding="async"
            className="h-8.5 w-8.5 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
          />
          <div>
            <div className="text-sm font-semibold tracking-tight leading-none">
              Catatin
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Second Brain
            </div>
          </div>
        </Link>
        <ThemeToggle compact />
      </div>

      {/* Quick Search Button */}
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onNavClick?.();
            setCommandOpen(true);
          }}
          className="w-full flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="h-3.5 w-3.5" />
            <span>Cari cepat...</span>
          </span>
          <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] font-mono">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 space-y-5 pb-4">
        {/* Main Hub */}
        <div className="space-y-0.5">
          <Link
            href="/"
            onClick={onNavClick}
            className={navItemClass(pathname === "/")}
          >
            <span className="inline-flex items-center gap-2.5">
              <Home className="h-4 w-4" strokeWidth={1.75} />
              <span>Brain Dump</span>
            </span>
          </Link>

          <Link
            href="/inbox"
            onClick={onNavClick}
            className={navItemClass(pathname === "/inbox")}
          >
            <span className="inline-flex items-center gap-2.5">
              <Inbox className="h-4 w-4" strokeWidth={1.75} />
              <span>Inbox Preview</span>
            </span>
            {pendingBatches.length > 0 && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold font-mono text-emerald-700 dark:text-emerald-300">
                {pendingBatches.length}
              </span>
            )}
          </Link>

          <Link
            href="/ask"
            onClick={onNavClick}
            className={navItemClass(pathname === "/ask")}
          >
            <span className="inline-flex items-center gap-2.5">
              <MessageSquareText className="h-4 w-4" strokeWidth={1.75} />
              <span>Tanya Catatin</span>
            </span>
          </Link>
        </div>

        {/* Core Smart Modules */}
        <div>
          <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Kategori Utama
          </div>
          <div className="space-y-0.5">
            {coreCats.map((cat) => {
              const style = COLOR_STYLES[cat.color] || COLOR_STYLES.slate;
              const href = `/c/${cat.slug}`;
              return (
                <Link
                  key={cat.id}
                  href={href}
                  onClick={onNavClick}
                  className={navItemClass(pathname === href)}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <CategoryIcon
                      name={cat.icon}
                      className={cn("h-4 w-4 shrink-0", style.iconText)}
                    />
                    <span className="truncate">{cat.name}</span>
                  </span>
                </Link>
              );
            })}
            <Link
              href="/meal-prep"
              onClick={onNavClick}
              className={navItemClass(pathname === "/meal-prep")}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Utensils
                  className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  strokeWidth={1.75}
                />
                <span className="truncate">Meal Prep</span>
              </span>
              <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                Cece
              </span>
            </Link>
          </div>
        </div>

        {/* Unlimited Custom Categories */}
        <div>
          <div className="flex items-center justify-between px-3 pb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Kategori Custom
            </span>
            <button
              type="button"
              onClick={() => {
                onNavClick?.();
                setCatModalOpen(true);
              }}
              title="Buat kategori baru"
              className="rounded-md p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {customCats.map((cat) => {
              const style = COLOR_STYLES[cat.color] || COLOR_STYLES.teal;
              const href = `/c/${cat.slug}`;
              return (
                <Link
                  key={cat.id}
                  href={href}
                  onClick={onNavClick}
                  className={navItemClass(pathname === href)}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <CategoryIcon
                      name={cat.icon}
                      className={cn("h-4 w-4 shrink-0", style.iconText)}
                    />
                    <span className="truncate">{cat.name}</span>
                  </span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onNavClick?.();
                setCatModalOpen(true);
              }}
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-1.5 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Kategori</span>
            </button>
          </div>
        </div>

        {/* Isolated Vault + Settings */}
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-0.5">
          <Link
            href="/vault"
            onClick={onNavClick}
            className={navItemClass(pathname === "/vault")}
          >
            <span className="inline-flex items-center gap-2.5">
              <Lock className="h-4 w-4 text-amber-500" strokeWidth={1.75} />
              <span>Brankas Password</span>
            </span>
            <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-mono font-semibold text-amber-600 dark:text-amber-400">
              E2E
            </span>
          </Link>

          <Link
            href="/settings"
            onClick={onNavClick}
            className={navItemClass(pathname === "/settings")}
          >
            <span className="inline-flex items-center gap-2.5">
              <Settings className="h-4 w-4" strokeWidth={1.75} />
              <span>Pengaturan</span>
            </span>
          </Link>
        </div>
      </nav>

      {/* Owner Footer */}
      <div className="border-t border-[var(--border-subtle)] px-3.5 py-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
            {user?.name || "Faiz"}
          </div>
          <div className="truncate text-[10px] text-[var(--text-muted)]">
            {mode === "local-preview" ? "Mode Pratinjau Lokal" : user?.email}
          </div>
        </div>
        {mode === "supabase" && (
          <button
            type="button"
            onClick={signOut}
            title="Keluar"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-[252px] md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <SidebarContent />
      </aside>

      {/* Mobile Slide-over Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/50"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="h-full w-[280px] bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] shadow-xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className="absolute right-3 top-3.5 z-10 rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent onNavClick={() => setMobileDrawerOpen(false)} />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Local Preview Notice (automatically hidden once Supabase env vars are active) */}
        {mode === "local-preview" && (
          <div className="border-b border-amber-500/20 bg-amber-500/8 px-4 py-1.5 text-center text-[11px] text-amber-800 dark:text-amber-200">
            Mode Pratinjau Lokal (data tersimpan di browser ini).{" "}
            <Link href="/settings" className="font-semibold underline">
              Hubungkan Supabase, Gemini AI & Telegram →
            </Link>
          </div>
        )}

        {/* Mobile Top Bar (Crisp solid surface, 0 GPU blur overhead) */}
        <header className="sticky top-0 z-30 flex md:hidden items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Buka menu kategori"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icons/chibi-badge.webp"
                alt="Catatin"
                width={26}
                height={26}
                decoding="async"
                className="h-6.5 w-6.5 rounded-md object-cover border border-[var(--border-subtle)]"
              />
              <span>
                Catatin<span className="text-emerald-500">.</span>
              </span>
            </Link>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Cari catatan"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-[var(--text-secondary)]"
            >
              <Search className="h-4 w-4" />
            </button>
            <ThemeToggle compact />
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 md:pb-10">
          {children}
        </main>

        {/* Mobile Thumb-Friendly Bottom Nav (Crisp solid surface, 0 GPU blur overhead) */}
        <nav className="fixed bottom-0 inset-x-0 z-30 md:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] safe-pb">
          <div className="grid grid-cols-5 px-2 pt-1.5 pb-1">
            <Link
              href="/"
              className={cn(
                "flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium",
                pathname === "/"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-muted)]"
              )}
            >
              <Home className="h-5 w-5" strokeWidth={pathname === "/" ? 2.2 : 1.75} />
              <span>Catat</span>
            </Link>

            <Link
              href="/inbox"
              className={cn(
                "relative flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium",
                pathname === "/inbox"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-muted)]"
              )}
            >
              <Inbox
                className="h-5 w-5"
                strokeWidth={pathname === "/inbox" ? 2.2 : 1.75}
              />
              {pendingBatches.length > 0 && (
                <span className="absolute top-0.5 right-4 h-2 w-2 rounded-full bg-emerald-500" />
              )}
              <span>Inbox</span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className={cn(
                "flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium cursor-pointer",
                pathname.startsWith("/c/") || pathname === "/meal-prep"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-muted)]"
              )}
            >
              <LayoutGrid
                className="h-5 w-5"
                strokeWidth={
                  pathname.startsWith("/c/") || pathname === "/meal-prep" ? 2.2 : 1.75
                }
              />
              <span>Kategori</span>
            </button>

            <Link
              href="/ask"
              className={cn(
                "flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium",
                pathname === "/ask"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-muted)]"
              )}
            >
              <MessageSquareText
                className="h-5 w-5"
                strokeWidth={pathname === "/ask" ? 2.2 : 1.75}
              />
              <span>Tanya</span>
            </Link>

            <Link
              href="/vault"
              className={cn(
                "flex flex-col items-center gap-0.5 py-1 text-[10px] font-medium",
                pathname === "/vault"
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-[var(--text-muted)]"
              )}
            >
              <Lock
                className="h-5 w-5"
                strokeWidth={pathname === "/vault" ? 2.2 : 1.75}
              />
              <span>Brankas</span>
            </Link>
          </div>
        </nav>
      </div>

      {/* Global Overlays — Lazy-loaded & mounted strictly on demand */}
      {commandOpen && <CommandPalette />}
      {activePreviewBatch && <PreviewStagingModal onCommitted={showToast} />}
      {catModalOpen && (
        <CategoryModal
          open={catModalOpen}
          onClose={() => setCatModalOpen(false)}
          onCreated={(slug) => {
            showToast("Kategori custom baru berhasil dibuat & siap dikenali AI!");
            router.push(`/c/${slug}`);
          }}
        />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm rounded-xl border border-emerald-500/30 bg-[var(--bg-surface)] px-4 py-3 text-xs font-medium text-[var(--text-primary)] shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

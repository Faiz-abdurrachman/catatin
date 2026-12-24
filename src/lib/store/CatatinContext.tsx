"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import type {
  CaptureBatch,
  CatatinEntry,
  Category,
  CategoryColor,
  CustomTemplateType,
  RawMediaInput,
  TriagePreviewItem,
  VaultConfigRecord,
  VaultItemEncrypted,
  Wallet,
} from "@/lib/types";
import { slugify } from "@/lib/utils";

// Non-vault SWR cache for <50ms instant PWA startup on Android (STRICTLY NEVER caches vault data!)
const SWR_CACHE_KEY = "catatin_ws_cache_v1";

interface CatatinUser {
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
}

interface WorkspaceSnapshot {
  user: CatatinUser | null;
  categories: Category[];
  wallets: Wallet[];
  entries: CatatinEntry[];
  pendingBatches: CaptureBatch[];
}

interface CatatinContextValue {
  mode: "supabase" | "local-preview";
  loading: boolean;
  user: CatatinUser | null;
  categories: Category[];
  wallets: Wallet[];
  entries: CatatinEntry[];
  pendingBatches: CaptureBatch[];
  // Command Palette & Modals
  commandOpen: boolean;
  setCommandOpen: (v: boolean) => void;
  activePreviewBatch: CaptureBatch | null;
  setActivePreviewBatch: (b: CaptureBatch | null) => void;
  // Actions
  refreshWorkspace: () => Promise<void>;
  submitBrainDump: (params: {
    rawText: string;
    rawMedia: RawMediaInput[];
    source?: "web" | "share_sheet";
    shareBatchId?: string;
  }) => Promise<{ batch: CaptureBatch; warning?: string; engine: string }>;
  commitBatch: (
    batch: CaptureBatch,
    editedItems: TriagePreviewItem[]
  ) => Promise<{ committedCount: number; newPrNames: string[] }>;
  discardBatch: (batchId: string) => Promise<void>;
  createQuickEntry: (
    item: TriagePreviewItem,
    media?: RawMediaInput[]
  ) => Promise<void>;
  updateEntry: (
    entryId: string,
    patch: Partial<
      Pick<
        CatatinEntry,
        | "title"
        | "content_md"
        | "metadata"
        | "tags"
        | "occurred_at"
        | "schedule"
        | "finance"
      >
    >
  ) => Promise<void>;
  deleteEntry: (entryId: string) => Promise<void>;
  createCategory: (input: {
    name: string;
    icon: string;
    color: CategoryColor;
    template_type: CustomTemplateType;
    ai_description: string;
  }) => Promise<Category>;
  deleteCategory: (categoryId: string) => Promise<void>;
  addWallet: (name: string, wallet_type: Wallet["wallet_type"]) => Promise<void>;
  deleteWallet: (walletId: string) => Promise<void>;
  signOut: () => Promise<void>;
  // Zero-knowledge Vault encrypted persistence helpers (NEVER sends plaintext, NEVER cached in SWR)
  loadVaultEncrypted: () => Promise<{
    config: VaultConfigRecord | null;
    items: VaultItemEncrypted[];
  }>;
  saveVaultConfig: (config: VaultConfigRecord) => Promise<void>;
  saveVaultItemEncrypted: (item: {
    id?: string;
    iv: string;
    ciphertext: string;
  }) => Promise<VaultItemEncrypted>;
  deleteVaultItemEncrypted: (id: string) => Promise<void>;
}

const CatatinContext = createContext<CatatinContextValue | null>(null);

function saveSwrCache(snap: WorkspaceSnapshot) {
  if (typeof window === "undefined") return;
  try {
    // Strip transient signed media URLs before caching so cache stays tiny (~30-60KB)
    const compactEntries = snap.entries.slice(0, 60).map((e) => ({
      ...e,
      media: e.media.map((m) => ({ ...m, url: undefined })),
    }));
    localStorage.setItem(
      SWR_CACHE_KEY,
      JSON.stringify({
        user: snap.user,
        categories: snap.categories,
        wallets: snap.wallets,
        entries: compactEntries,
        pendingBatches: snap.pendingBatches,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function CatatinProvider({ children }: { children: React.ReactNode }) {
  const mode: "supabase" | "local-preview" = isSupabaseConfigured()
    ? "supabase"
    : "local-preview";

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<CatatinUser | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [entries, setEntries] = useState<CatatinEntry[]>([]);
  const [pendingBatches, setPendingBatches] = useState<CaptureBatch[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [activePreviewBatch, setActivePreviewBatch] =
    useState<CaptureBatch | null>(null);

  // Instant <50ms SWR hydration from localStorage before network finishes
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SWR_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
        if (cached.user) setUser(cached.user);
        if (cached.categories) setCategories(cached.categories);
        if (cached.wallets) setWallets(cached.wallets);
        if (cached.entries) setEntries(cached.entries);
        if (cached.pendingBatches) setPendingBatches(cached.pendingBatches);
        setLoading(false);
      }
    } catch {
      // Ignore corrupt cache
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      // Single round-trip: /api/workspace returns authenticated user + categories + wallets + latest entries
      const res = await fetch("/api/workspace", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const nextUser: CatatinUser | null = data.user || null;
        const nextCats: Category[] = data.categories || [];
        const nextWallets: Wallet[] = data.wallets || [];
        const nextEntries: CatatinEntry[] = data.entries || [];
        const nextBatches: CaptureBatch[] = data.pendingBatches || [];

        if (nextUser) setUser(nextUser);
        setCategories(nextCats);
        setWallets(nextWallets);
        setEntries(nextEntries);
        setPendingBatches(nextBatches);

        saveSwrCache({
          user: nextUser,
          categories: nextCats,
          wallets: nextWallets,
          entries: nextEntries,
          pendingBatches: nextBatches,
        });
      }
    } catch (err) {
      console.error("[Catatin refreshWorkspace]", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshWorkspace();
  }, [refreshWorkspace]);

  // Register Ctrl+K / Cmd+K shortcut for Global Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Register lightweight PWA Service Worker
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const submitBrainDump = useCallback(
    async (params: {
      rawText: string;
      rawMedia: RawMediaInput[];
      source?: "web" | "share_sheet";
      shareBatchId?: string;
    }) => {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: params.rawText,
          rawMedia: params.rawMedia,
          source: params.source || "web",
          shareBatchId: params.shareBatchId,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal memproses input.");
      }

      const data = await res.json();
      const batch: CaptureBatch = data.batch;

      setPendingBatches((prev) => [batch, ...prev.filter((b) => b.id !== batch.id)]);
      setActivePreviewBatch(batch);

      return {
        batch,
        warning: data.warning as string | undefined,
        engine: (data.engine as string) || "gemini",
      };
    },
    []
  );

  const commitBatch = useCallback(
    async (batch: CaptureBatch, editedItems: TriagePreviewItem[]) => {
      const res = await fetch("/api/batches/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: batch.id,
          items: editedItems,
          rawMedia: batch.raw_media,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal menyimpan catatan.");
      }
      const result = await res.json();
      setActivePreviewBatch(null);
      await refreshWorkspace();
      return {
        committedCount: result.committedCount || editedItems.length,
        newPrNames: result.newPrNames || [],
      };
    },
    [refreshWorkspace]
  );

  const discardBatch = useCallback(
    async (batchId: string) => {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        await supabase
          .from("capture_batches")
          .update({ status: "discarded" })
          .eq("id", batchId);
      }
      setPendingBatches((prev) => prev.filter((b) => b.id !== batchId));
      if (activePreviewBatch?.id === batchId) setActivePreviewBatch(null);
    },
    [activePreviewBatch]
  );

  const createQuickEntry = useCallback(
    async (item: TriagePreviewItem, media: RawMediaInput[] = []) => {
      const res = await fetch("/api/batches/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: null,
          items: [item],
          rawMedia: media,
        }),
      });
      if (!res.ok) throw new Error("Gagal menambah catatan.");
      await refreshWorkspace();
    },
    [refreshWorkspace]
  );

  const updateEntry = useCallback(
    async (
      entryId: string,
      patch: Partial<
        Pick<
          CatatinEntry,
          | "title"
          | "content_md"
          | "metadata"
          | "tags"
          | "occurred_at"
          | "schedule"
          | "finance"
        >
      >
    ) => {
      const nowIso = new Date().toISOString();
      // Optimistic local state update
      setEntries((prev) =>
        prev.map((e) => (e.id === entryId ? { ...e, ...patch, updated_at: nowIso } : e))
      );

      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        const basePatch: Record<string, unknown> = { updated_at: nowIso };
        if (patch.title !== undefined) basePatch.title = patch.title;
        if (patch.content_md !== undefined) basePatch.content_md = patch.content_md;
        if (patch.metadata !== undefined) basePatch.metadata = patch.metadata;
        if (patch.tags !== undefined) basePatch.tags = patch.tags;
        if (patch.occurred_at !== undefined) basePatch.occurred_at = patch.occurred_at;
        await supabase.from("entries").update(basePatch).eq("id", entryId);

        if (patch.schedule) {
          await supabase
            .from("schedule_items")
            .update({
              is_completed: patch.schedule.is_completed,
              location: patch.schedule.location || "",
              start_time: patch.schedule.start_time,
              end_time: patch.schedule.end_time,
            })
            .eq("entry_id", entryId);
        }
        if (patch.finance) {
          await supabase
            .from("finance_entries")
            .update({
              tx_type: patch.finance.tx_type,
              amount_idr: patch.finance.amount_idr,
              wallet_name: patch.finance.wallet_name,
              sub_category: patch.finance.sub_category,
              merchant: patch.finance.merchant,
            })
            .eq("entry_id", entryId);
        }
      }
    },
    []
  );

  const deleteEntry = useCallback(async (entryId: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== entryId));
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.from("entries").delete().eq("id", entryId);
    }
  }, []);

  const createCategory = useCallback(
    async (input: {
      name: string;
      icon: string;
      color: CategoryColor;
      template_type: CustomTemplateType;
      ai_description: string;
    }): Promise<Category> => {
      const slug = slugify(input.name) || `custom-${Date.now()}`;
      if (categories.some((c) => c.slug === slug)) {
        throw new Error(`Kategori dengan nama "${input.name}" sudah ada.`);
      }

      const supabase = createSupabaseBrowserClient();
      if (!supabase || !user) throw new Error("Sesi tidak aktif.");
      const { data, error } = await supabase
        .from("categories")
        .insert({
          user_id: user.id,
          slug,
          name: input.name.trim(),
          icon: input.icon,
          color: input.color,
          template_type: input.template_type,
          ai_description: input.ai_description.trim(),
          is_system: false,
          sort_order: categories.length + 10,
        })
        .select("*")
        .single();
      if (error || !data) throw new Error(error?.message || "Gagal membuat kategori.");
      const created = data as Category;
      setCategories((prev) => [...prev, created]);
      return created;
    },
    [categories, user]
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      const target = categories.find((c) => c.id === categoryId);
      if (!target || target.is_system) return;

      setCategories((prev) => prev.filter((c) => c.id !== categoryId));
      setEntries((prev) => prev.filter((e) => e.category_id !== categoryId));
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        await supabase.from("categories").delete().eq("id", categoryId);
      }
    },
    [categories]
  );

  const addWallet = useCallback(
    async (name: string, wallet_type: Wallet["wallet_type"]) => {
      const clean = name.trim();
      if (!clean || !user) return;
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;
      const { data } = await supabase
        .from("wallets")
        .insert({
          user_id: user.id,
          name: clean,
          wallet_type,
          is_default: false,
        })
        .select("*")
        .single();
      if (data) setWallets((prev) => [...prev, data as Wallet]);
    },
    [user]
  );

  const deleteWallet = useCallback(async (walletId: string) => {
    setWallets((prev) => prev.filter((w) => w.id !== walletId));
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.from("wallets").delete().eq("id", walletId);
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      localStorage.removeItem(SWR_CACHE_KEY);
    } catch {
      // ignore
    }
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
      window.location.href = "/login";
    }
  }, []);

  // Zero-knowledge encrypted Vault persistence (ciphertext ONLY, never cached)
  const loadVaultEncrypted = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase || !user) return { config: null, items: [] };
    const [cfgRes, itemsRes] = await Promise.all([
      supabase
        .from("vault_config")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("vault_items")
        .select("*")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false }),
    ]);
    return {
      config: (cfgRes.data as VaultConfigRecord | null) || null,
      items: (itemsRes.data as VaultItemEncrypted[]) || [],
    };
  }, [user]);

  const saveVaultConfig = useCallback(
    async (config: VaultConfigRecord) => {
      const supabase = createSupabaseBrowserClient();
      if (!supabase || !user) throw new Error("Sesi tidak aktif.");
      const { error } = await supabase.from("vault_config").upsert({
        ...config,
        user_id: user.id,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    [user]
  );

  const saveVaultItemEncrypted = useCallback(
    async (item: { id?: string; iv: string; ciphertext: string }) => {
      const nowIso = new Date().toISOString();
      const supabase = createSupabaseBrowserClient();
      if (!supabase || !user) throw new Error("Sesi tidak aktif.");
      if (item.id) {
        const { data, error } = await supabase
          .from("vault_items")
          .update({ iv: item.iv, ciphertext: item.ciphertext, updated_at: nowIso })
          .eq("id", item.id)
          .select("*")
          .single();
        if (error || !data) throw new Error(error?.message || "Gagal update brankas.");
        return data as VaultItemEncrypted;
      }
      const { data, error } = await supabase
        .from("vault_items")
        .insert({
          user_id: user.id,
          iv: item.iv,
          ciphertext: item.ciphertext,
        })
        .select("*")
        .single();
      if (error || !data) throw new Error(error?.message || "Gagal simpan brankas.");
      return data as VaultItemEncrypted;
    },
    [user]
  );

  const deleteVaultItemEncrypted = useCallback(async (id: string) => {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.from("vault_items").delete().eq("id", id);
    }
  }, []);

  const value = useMemo<CatatinContextValue>(
    () => ({
      mode,
      loading,
      user,
      categories,
      wallets,
      entries,
      pendingBatches,
      commandOpen,
      setCommandOpen,
      activePreviewBatch,
      setActivePreviewBatch,
      refreshWorkspace,
      submitBrainDump,
      commitBatch,
      discardBatch,
      createQuickEntry,
      updateEntry,
      deleteEntry,
      createCategory,
      deleteCategory,
      addWallet,
      deleteWallet,
      signOut,
      loadVaultEncrypted,
      saveVaultConfig,
      saveVaultItemEncrypted,
      deleteVaultItemEncrypted,
    }),
    [
      mode,
      loading,
      user,
      categories,
      wallets,
      entries,
      pendingBatches,
      commandOpen,
      activePreviewBatch,
      refreshWorkspace,
      submitBrainDump,
      commitBatch,
      discardBatch,
      createQuickEntry,
      updateEntry,
      deleteEntry,
      createCategory,
      deleteCategory,
      addWallet,
      deleteWallet,
      signOut,
      loadVaultEncrypted,
      saveVaultConfig,
      saveVaultItemEncrypted,
      deleteVaultItemEncrypted,
    ]
  );

  return (
    <CatatinContext.Provider value={value}>{children}</CatatinContext.Provider>
  );
}

export function useCatatin() {
  const ctx = useContext(CatatinContext);
  if (!ctx) throw new Error("useCatatin must be used within CatatinProvider");
  return ctx;
}

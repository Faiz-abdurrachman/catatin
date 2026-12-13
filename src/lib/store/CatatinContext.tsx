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
import {
  calculateEstimated1RM,
  normalizeExerciseName,
  slugify,
} from "@/lib/utils";
import { buildLocalPreviewSeed } from "./seed";

const LOCAL_STORAGE_KEY = "catatin_local_preview_v1";
const LOCAL_VAULT_CFG_KEY = "catatin_local_vault_cfg_v1";
const LOCAL_VAULT_ITEMS_KEY = "catatin_local_vault_items_v1";

interface CatatinUser {
  id: string;
  email: string;
  name: string;
  avatar_url?: string;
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
  }) => Promise<{ batch: CaptureBatch; warning?: string; engine: string }>;
  commitBatch: (
    batch: CaptureBatch,
    editedItems: TriagePreviewItem[]
  ) => Promise<{ committedCount: number; newPrNames: string[] }>;
  discardBatch: (batchId: string) => Promise<void>;
  createQuickEntry: (item: TriagePreviewItem, media?: RawMediaInput[]) => Promise<void>;
  updateEntry: (
    entryId: string,
    patch: Partial<Pick<CatatinEntry, "title" | "content_md" | "metadata" | "tags" | "occurred_at" | "schedule" | "finance">>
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
  // Zero-knowledge Vault encrypted persistence helpers (NEVER sends plaintext)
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

export function CatatinProvider({ children }: { children: React.ReactNode }) {
  const isSupa = isSupabaseConfigured();
  const [mode] = useState<"supabase" | "local-preview">(
    isSupa ? "supabase" : "local-preview"
  );
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<CatatinUser | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [entries, setEntries] = useState<CatatinEntry[]>([]);
  const [pendingBatches, setPendingBatches] = useState<CaptureBatch[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [activePreviewBatch, setActivePreviewBatch] =
    useState<CaptureBatch | null>(null);

  const persistLocalState = useCallback(
    (next: {
      categories: Category[];
      wallets: Wallet[];
      entries: CatatinEntry[];
      pendingBatches: CaptureBatch[];
    }) => {
      if (mode !== "local-preview" || typeof window === "undefined") return;
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota exceeded for large preview media
      }
    },
    [mode]
  );

  const refreshWorkspace = useCallback(async () => {
    if (mode === "local-preview") {
      setUser({
        id: "local-owner",
        email: "faiz@catatin.local",
        name: "Faiz (Preview Lokal)",
      });
      try {
        const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          setCategories(parsed.categories || []);
          setWallets(parsed.wallets || []);
          setEntries(parsed.entries || []);
          setPendingBatches(parsed.pendingBatches || []);
          setLoading(false);
          return;
        }
      } catch {
        // fallback to seed
      }
      const seed = buildLocalPreviewSeed();
      setCategories(seed.categories);
      setWallets(seed.wallets);
      setEntries(seed.entries);
      setPendingBatches(seed.pendingBatches);
      persistLocalState(seed);
      setLoading(false);
      return;
    }

    // Real Supabase Mode
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;
      const {
        data: { user: authUser },
      } = await supabase.auth.getUser();

      if (authUser) {
        setUser({
          id: authUser.id,
          email: authUser.email || "",
          name:
            authUser.user_metadata?.full_name ||
            authUser.email?.split("@")[0] ||
            "Faiz",
          avatar_url: authUser.user_metadata?.avatar_url,
        });
      }

      const res = await fetch("/api/workspace", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories || []);
        setWallets(data.wallets || []);
        setEntries(data.entries || []);
        setPendingBatches(data.pendingBatches || []);
      }
    } catch (err) {
      console.error("[Catatin refreshWorkspace]", err);
    } finally {
      setLoading(false);
    }
  }, [mode, persistLocalState]);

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
    }) => {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: params.rawText,
          rawMedia: params.rawMedia,
          source: params.source || "web",
          // Pass active categories & wallets for preview mode fallback
          categories: mode === "local-preview" ? categories : undefined,
          wallets: mode === "local-preview" ? wallets : undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal memproses input.");
      }

      const data = await res.json();
      const batch: CaptureBatch = data.batch;

      setPendingBatches((prev) => {
        const next = [batch, ...prev.filter((b) => b.id !== batch.id)];
        persistLocalState({ categories, wallets, entries, pendingBatches: next });
        return next;
      });
      setActivePreviewBatch(batch);

      return {
        batch,
        warning: data.warning as string | undefined,
        engine: (data.engine as string) || "gemini",
      };
    },
    [categories, entries, mode, persistLocalState, wallets]
  );

  const commitBatch = useCallback(
    async (batch: CaptureBatch, editedItems: TriagePreviewItem[]) => {
      if (mode === "supabase") {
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
      }

      // Local preview mode atomic commit with PR detection & new category creation
      const nextCategories = [...categories];
      const nextEntries = [...entries];
      const newPrNames: string[] = [];

      // Historical gym PR lookup
      const maxWeightMap = new Map<string, number>();
      const max1RmMap = new Map<string, number>();
      for (const e of entries) {
        for (const ex of e.gym?.exercises || []) {
          const k = ex.normalized_name || normalizeExerciseName(ex.exercise_name);
          maxWeightMap.set(k, Math.max(maxWeightMap.get(k) || 0, ex.weight_kg));
          max1RmMap.set(k, Math.max(max1RmMap.get(k) || 0, ex.estimated_1rm));
        }
      }

      for (const item of editedItems) {
        let cat = nextCategories.find((c) => c.slug === item.category_slug);

        if (item.suggested_category && item.approve_new_category !== false) {
          const sugSlug = slugify(
            item.suggested_category.slug || item.suggested_category.name
          );
          const existing = nextCategories.find((c) => c.slug === sugSlug);
          if (existing) {
            cat = existing;
          } else {
            const created: Category = {
              id: `cat-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              slug: sugSlug,
              name: item.suggested_category.name,
              icon: item.suggested_category.icon || "Sparkles",
              color: item.suggested_category.color || "teal",
              template_type: item.suggested_category.template_type || "notes",
              ai_description: item.suggested_category.ai_description || "",
              is_system: false,
              sort_order: nextCategories.length + 1,
            };
            nextCategories.push(created);
            cat = created;
          }
        }

        if (!cat) cat = nextCategories[0];

        let gym = item.gym || null;
        if (gym && gym.exercises.length > 0) {
          const exercises = gym.exercises.map((ex, i) => {
            const norm = normalizeExerciseName(ex.exercise_name);
            const est1rm = calculateEstimated1RM(ex.weight_kg, ex.reps);
            const prevW = maxWeightMap.get(norm) || 0;
            const prev1rm = max1RmMap.get(norm) || 0;
            const isPr =
              ex.weight_kg > 0 &&
              (prevW > 0 ? ex.weight_kg > prevW || est1rm > prev1rm + 0.5 : true);
            if (isPr) {
              maxWeightMap.set(norm, Math.max(prevW, ex.weight_kg));
              max1RmMap.set(norm, Math.max(prev1rm, est1rm));
              newPrNames.push(`${ex.exercise_name} (${ex.weight_kg}kg)`);
            }
            return {
              ...ex,
              id: `ex-${Date.now()}-${i}`,
              normalized_name: norm,
              estimated_1rm: est1rm,
              is_pr: isPr,
            };
          });
          gym = {
            ...gym,
            total_volume: Math.round(
              exercises.reduce((s, x) => s + x.sets * x.reps * x.weight_kg, 0)
            ),
            exercises,
          };
        }

        const attachedMedia = (item.attach_media_indices || [])
          .map((idx, mI) => {
            const m = batch.raw_media[idx];
            if (!m) return null;
            return {
              id: `media-${Date.now()}-${mI}`,
              storage_path: m.storage_path,
              url: m.url,
              media_type: m.media_type,
              mime_type: m.mime_type,
              file_name: m.file_name,
              extracted_text: item.extracted_text || null,
            };
          })
          .filter(Boolean) as CatatinEntry["media"];

        const newEntry: CatatinEntry = {
          id: `ent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          category_id: cat.id,
          batch_id: batch.id,
          title: item.title,
          content_md: item.content_md,
          ai_summary: item.ai_summary || null,
          metadata: item.metadata || {},
          tags: item.tags || [],
          occurred_at: item.occurred_at || new Date().toISOString(),
          created_at: new Date().toISOString(),
          media: attachedMedia,
          finance: item.finance || null,
          gym,
          schedule: item.schedule || null,
        };
        nextEntries.unshift(newEntry);
      }

      const nextPending = pendingBatches.filter((b) => b.id !== batch.id);
      setCategories(nextCategories);
      setEntries(nextEntries);
      setPendingBatches(nextPending);
      setActivePreviewBatch(null);
      persistLocalState({
        categories: nextCategories,
        wallets,
        entries: nextEntries,
        pendingBatches: nextPending,
      });

      return { committedCount: editedItems.length, newPrNames };
    },
    [categories, entries, mode, pendingBatches, persistLocalState, refreshWorkspace, wallets]
  );

  const discardBatch = useCallback(
    async (batchId: string) => {
      if (mode === "supabase") {
        const supabase = createSupabaseBrowserClient();
        if (supabase) {
          await supabase
            .from("capture_batches")
            .update({ status: "discarded" })
            .eq("id", batchId);
        }
      }
      const nextPending = pendingBatches.filter((b) => b.id !== batchId);
      setPendingBatches(nextPending);
      if (activePreviewBatch?.id === batchId) setActivePreviewBatch(null);
      persistLocalState({ categories, wallets, entries, pendingBatches: nextPending });
    },
    [activePreviewBatch, categories, entries, mode, pendingBatches, persistLocalState, wallets]
  );

  const createQuickEntry = useCallback(
    async (item: TriagePreviewItem, media: RawMediaInput[] = []) => {
      const dummyBatch: CaptureBatch = {
        id: `manual-${Date.now()}`,
        source: "web",
        raw_text: item.title,
        raw_media: media,
        ai_preview_json: [item],
        status: "pending",
        created_at: new Date().toISOString(),
      };
      if (mode === "supabase") {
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
        return;
      }
      await commitBatch(dummyBatch, [item]);
    },
    [commitBatch, mode, refreshWorkspace]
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
      if (mode === "supabase") {
        const supabase = createSupabaseBrowserClient();
        if (supabase) {
          const basePatch: Record<string, unknown> = {
            updated_at: new Date().toISOString(),
          };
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
      }

      setEntries((prev) => {
        const next = prev.map((e) =>
          e.id === entryId ? { ...e, ...patch, updated_at: new Date().toISOString() } : e
        );
        persistLocalState({ categories, wallets, entries: next, pendingBatches });
        return next;
      });
    },
    [categories, mode, pendingBatches, persistLocalState, wallets]
  );

  const deleteEntry = useCallback(
    async (entryId: string) => {
      if (mode === "supabase") {
        const supabase = createSupabaseBrowserClient();
        if (supabase) {
          await supabase.from("entries").delete().eq("id", entryId);
        }
      }
      setEntries((prev) => {
        const next = prev.filter((e) => e.id !== entryId);
        persistLocalState({ categories, wallets, entries: next, pendingBatches });
        return next;
      });
    },
    [categories, mode, pendingBatches, persistLocalState, wallets]
  );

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

      if (mode === "supabase") {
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
      }

      const created: Category = {
        id: `cat-custom-${Date.now()}`,
        slug,
        name: input.name.trim(),
        icon: input.icon,
        color: input.color,
        template_type: input.template_type,
        ai_description: input.ai_description.trim(),
        is_system: false,
        sort_order: categories.length + 1,
      };
      const nextCats = [...categories, created];
      setCategories(nextCats);
      persistLocalState({ categories: nextCats, wallets, entries, pendingBatches });
      return created;
    },
    [categories, entries, mode, pendingBatches, persistLocalState, user, wallets]
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      const target = categories.find((c) => c.id === categoryId);
      if (!target || target.is_system) return;

      if (mode === "supabase") {
        const supabase = createSupabaseBrowserClient();
        if (supabase) {
          await supabase.from("categories").delete().eq("id", categoryId);
        }
      }
      const nextCats = categories.filter((c) => c.id !== categoryId);
      const nextEntries = entries.filter((e) => e.category_id !== categoryId);
      setCategories(nextCats);
      setEntries(nextEntries);
      persistLocalState({
        categories: nextCats,
        wallets,
        entries: nextEntries,
        pendingBatches,
      });
    },
    [categories, entries, mode, pendingBatches, persistLocalState, wallets]
  );

  const addWallet = useCallback(
    async (name: string, wallet_type: Wallet["wallet_type"]) => {
      const clean = name.trim();
      if (!clean) return;
      if (mode === "supabase") {
        const supabase = createSupabaseBrowserClient();
        if (supabase && user) {
          const { data } = await supabase
            .from("wallets")
            .insert({ user_id: user.id, name: clean, wallet_type, is_default: false })
            .select("*")
            .single();
          if (data) setWallets((prev) => [...prev, data as Wallet]);
        }
        return;
      }
      const nextWallets: Wallet[] = [
        ...wallets,
        { id: `wallet-${Date.now()}`, name: clean, wallet_type, is_default: false },
      ];
      setWallets(nextWallets);
      persistLocalState({ categories, wallets: nextWallets, entries, pendingBatches });
    },
    [categories, entries, mode, pendingBatches, persistLocalState, user, wallets]
  );

  const deleteWallet = useCallback(
    async (walletId: string) => {
      if (mode === "supabase") {
        const supabase = createSupabaseBrowserClient();
        if (supabase) {
          await supabase.from("wallets").delete().eq("id", walletId);
        }
      }
      const nextWallets = wallets.filter((w) => w.id !== walletId);
      setWallets(nextWallets);
      persistLocalState({ categories, wallets: nextWallets, entries, pendingBatches });
    },
    [categories, entries, mode, pendingBatches, persistLocalState, wallets]
  );

  const signOut = useCallback(async () => {
    if (mode === "supabase") {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        await supabase.auth.signOut();
        window.location.href = "/login";
      }
    }
  }, [mode]);

  // Zero-knowledge encrypted Vault persistence (ciphertext ONLY!)
  const loadVaultEncrypted = useCallback(async () => {
    if (mode === "supabase") {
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
    }

    const cfgRaw = localStorage.getItem(LOCAL_VAULT_CFG_KEY);
    const itemsRaw = localStorage.getItem(LOCAL_VAULT_ITEMS_KEY);
    return {
      config: cfgRaw ? (JSON.parse(cfgRaw) as VaultConfigRecord) : null,
      items: itemsRaw ? (JSON.parse(itemsRaw) as VaultItemEncrypted[]) : [],
    };
  }, [mode, user]);

  const saveVaultConfig = useCallback(
    async (config: VaultConfigRecord) => {
      if (mode === "supabase") {
        const supabase = createSupabaseBrowserClient();
        if (!supabase || !user) throw new Error("Sesi tidak aktif.");
        const { error } = await supabase.from("vault_config").upsert({
          ...config,
          user_id: user.id,
          updated_at: new Date().toISOString(),
        });
        if (error) throw new Error(error.message);
        return;
      }
      localStorage.setItem(LOCAL_VAULT_CFG_KEY, JSON.stringify(config));
    },
    [mode, user]
  );

  const saveVaultItemEncrypted = useCallback(
    async (item: { id?: string; iv: string; ciphertext: string }) => {
      const nowIso = new Date().toISOString();
      if (mode === "supabase") {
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
      }

      const raw = localStorage.getItem(LOCAL_VAULT_ITEMS_KEY);
      const list: VaultItemEncrypted[] = raw ? JSON.parse(raw) : [];
      if (item.id) {
        const updated: VaultItemEncrypted = {
          id: item.id,
          iv: item.iv,
          ciphertext: item.ciphertext,
          created_at: list.find((x) => x.id === item.id)?.created_at || nowIso,
          updated_at: nowIso,
        };
        const next = list.map((x) => (x.id === item.id ? updated : x));
        localStorage.setItem(LOCAL_VAULT_ITEMS_KEY, JSON.stringify(next));
        return updated;
      }
      const created: VaultItemEncrypted = {
        id: `vault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        iv: item.iv,
        ciphertext: item.ciphertext,
        created_at: nowIso,
        updated_at: nowIso,
      };
      localStorage.setItem(LOCAL_VAULT_ITEMS_KEY, JSON.stringify([created, ...list]));
      return created;
    },
    [mode, user]
  );

  const deleteVaultItemEncrypted = useCallback(
    async (id: string) => {
      if (mode === "supabase") {
        const supabase = createSupabaseBrowserClient();
        if (supabase) {
          await supabase.from("vault_items").delete().eq("id", id);
        }
        return;
      }
      const raw = localStorage.getItem(LOCAL_VAULT_ITEMS_KEY);
      const list: VaultItemEncrypted[] = raw ? JSON.parse(raw) : [];
      localStorage.setItem(
        LOCAL_VAULT_ITEMS_KEY,
        JSON.stringify(list.filter((x) => x.id !== id))
      );
    },
    [mode]
  );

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

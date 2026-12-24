"use client";

import {
  CalendarOff,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Link2,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  User,
  Utensils,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createVoiceRecorder, normalizeRecordedMime } from "@/lib/media/audio";
import { blobToDataUrl, extractBase64FromDataUrl } from "@/lib/media/base64";
import {
  composeMenuName,
  hasMealComponents,
  parseMealComponents,
} from "@/lib/meal-prep/components";
import type {
  MealPrepAiOperation,
  MealPrepBatch,
  MealPrepHoliday,
  MealPrepSettings,
  MealPrepSlot,
  MealPrepVoiceDraftHoliday,
  MealPrepVoiceDraftSlot,
  MealStatus,
  MealTime,
} from "@/lib/meal-prep/types";
import { cn, getWIBParts } from "@/lib/utils";
import { ThemeToggle } from "../layout/ThemeToggle";

const MEAL_TIMES: MealTime[] = ["Pagi", "Siang", "Malam", "Snack"];
const MEAL_STATUSES: MealStatus[] = ["Belum", "Dimasak", "Terkirim"];

const NEXT_STATUS: Record<MealStatus, MealStatus> = {
  Belum: "Dimasak",
  Dimasak: "Terkirim",
  Terkirim: "Belum",
};

const STATUS_STYLE: Record<MealStatus, string> = {
  Belum:
    "border-zinc-300 dark:border-zinc-700 bg-zinc-500/8 text-zinc-600 dark:text-zinc-300",
  Dimasak:
    "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  Terkirim:
    "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
};

const DATE_LONG_FMT = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  weekday: "long",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const DATE_SHORT_FMT = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  weekday: "short",
  day: "2-digit",
  month: "short",
});

const LOG_TIME_FMT = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  weekday: "long",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatIndoDateWithDay(dateStr: string | null): string {
  if (!dateStr) return "Tanggal belum diisi";
  const d = new Date(`${dateStr}T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return DATE_LONG_FMT.format(d);
}

function formatIndoDateShort(dateStr: string | null): string {
  if (!dateStr) return "Tanpa tgl";
  const d = new Date(`${dateStr}T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return DATE_SHORT_FMT.format(d);
}

function formatAuditLogTime(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${LOG_TIME_FMT.format(d)} WIB`;
}

function isMeaningfullyUpdated(createdAt?: string, updatedAt?: string): boolean {
  if (!createdAt || !updatedAt) return false;
  const c = new Date(createdAt).getTime();
  const u = new Date(updatedAt).getTime();
  if (Number.isNaN(c) || Number.isNaN(u)) return false;
  return Math.abs(u - c) > 5000;
}

export function MealPrepWorkspace({
  mode,
  portalToken,
}: {
  mode: "owner" | "portal";
  portalToken?: string;
}) {
  const apiUrl =
    mode === "portal" && portalToken
      ? `/api/meal-prep/portal/${encodeURIComponent(portalToken)}`
      : "/api/meal-prep";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [catererName, setCatererName] = useState("Cece Marlika");
  const [settings, setSettings] = useState<MealPrepSettings | null>(null);
  const [batches, setBatches] = useState<MealPrepBatch[]>([]);
  const [slots, setSlots] = useState<MealPrepSlot[]>([]);
  const [holidays, setHolidays] = useState<MealPrepHoliday[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>("");
  const [detailSlotId, setDetailSlotId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Voice & Quick AI Input states
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [parsingVoice, setParsingVoice] = useState(false);
  const [voiceQuickText, setVoiceQuickText] = useState("");
  const [showVoiceTextBox, setShowVoiceTextBox] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [draftOps, setDraftOps] = useState<MealPrepAiOperation[]>([]);
  const [draftSlots, setDraftSlots] = useState<MealPrepVoiceDraftSlot[]>([]);
  const [draftHolidays, setDraftHolidays] = useState<MealPrepVoiceDraftHoliday[]>([]);
  const [savingDrafts, setSavingDrafts] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Manual Add / Edit Slot Modal
  const todayKey = getWIBParts(new Date()).dateKey;
  const [manualOpen, setManualOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(todayKey);
  const [formTime, setFormTime] = useState<MealTime>("Siang");
  const [formMenu, setFormMenu] = useState("");
  const [formProtein, setFormProtein] = useState("");
  const [formCarbs, setFormCarbs] = useState("");
  const [formFiber, setFormFiber] = useState("");
  const [formStatus, setFormStatus] = useState<MealStatus>("Belum");
  const [formNotes, setFormNotes] = useState("");
  const [submittingManual, setSubmittingManual] = useState(false);

  // Holiday Modal
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holDate, setHolDate] = useState(todayKey);
  const [holReason, setHolReason] = useState("");

  // New Batch Modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [newBatchName, setNewBatchName] = useState("");
  const [newBatchPeriod, setNewBatchPeriod] = useState("");
  const [newBatchQuota, setNewBatchQuota] = useState(14);

  // Share panel toggle (owner only)
  const [shareOpen, setShareOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const applyServerPayload = useCallback(
    (
      data: {
        settings?: MealPrepSettings;
        caterer_name?: string;
        batches?: MealPrepBatch[];
        slots?: MealPrepSlot[];
        holidays?: MealPrepHoliday[];
      },
      options?: { forceSelectActive?: boolean }
    ) => {
      if (data.settings) {
        setSettings(data.settings);
        setCatererName(data.settings.caterer_name);
      } else if (data.caterer_name) {
        setCatererName(data.caterer_name);
      }
      const nextBatches = data.batches || [];
      setBatches(nextBatches);
      setSlots(data.slots || []);
      setHolidays(data.holidays || []);

      setSelectedBatchId((prev) => {
        const active = nextBatches.find((b) => b.is_active) || nextBatches[0];
        if (options?.forceSelectActive) return active?.id || "";
        if (prev && nextBatches.some((b) => b.id === prev)) return prev;
        return active?.id || "";
      });
    },
    []
  );

  const fetchData = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(apiUrl, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memuat data Meal Prep.");
      }
      if (data.mode === "local-preview") {
        // Minimal local preview fallback if Supabase isn't configured
        const previewBatch: MealPrepBatch = {
          id: "mp-batch-1",
          name: "Batch 1",
          period_label: "Mulai 08 Des 2026",
          total_quota: 14,
          is_active: true,
          sort_order: 1,
        };
        applyServerPayload({
          settings: {
            caterer_name: "Cece Marlika",
            share_token: "preview-local-token",
            share_enabled: true,
          },
          batches: [previewBatch],
          slots: [
            {
              id: "mp-s-1",
              batch_id: "mp-batch-1",
              slot_number: 1,
              meal_date: "2026-12-01",
              meal_time: "Siang",
              menu: "Tempe bakar sambal, talas rebus, lalapan",
              status: "Terkirim",
              is_done: true,
              notes: "",
              created_by: "caterer",
            },
            {
              id: "mp-s-2",
              batch_id: "mp-batch-1",
              slot_number: 2,
              meal_date: "2026-12-01",
              meal_time: "Siang",
              menu: "Tumis selada air, dada ayam panggang",
              status: "Terkirim",
              is_done: true,
              notes: "",
              created_by: "caterer",
            },
          ],
          holidays: [
            {
              id: "mp-h-1",
              batch_id: "mp-batch-1",
              holiday_date: "2026-12-09",
              reason: "Libur masak — ada acara kampus/luar",
              created_by: "owner",
            },
          ],
        });
      } else {
        applyServerPayload(data);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Gagal memuat Meal Prep.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, applyServerPayload]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const runAction = useCallback(
    async (payload: Record<string, unknown>, successMsg?: string) => {
      const res = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan perubahan.");
      }
      if (data.mode !== "local-preview") {
        const shouldSwitchToActive =
          payload.action === "create_batch" ||
          payload.action === "set_active_batch";
        applyServerPayload(data, { forceSelectActive: shouldSwitchToActive });
      }
      if (successMsg) showToast(successMsg);
    },
    [apiUrl, applyServerPayload, showToast]
  );

  const activeBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId) || batches[0] || null,
    [batches, selectedBatchId]
  );

  const batchSlots = useMemo(
    () =>
      slots
        .filter((s) => s.batch_id === activeBatch?.id)
        .sort((a, b) => a.slot_number - b.slot_number),
    [slots, activeBatch?.id]
  );

  const batchHolidays = useMemo(
    () =>
      holidays
        .filter((h) => h.batch_id === activeBatch?.id)
        .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)),
    [holidays, activeBatch?.id]
  );

  const totalQuota = activeBatch?.total_quota || 14;
  const usedCount = batchSlots.length;
  const remainingCount = Math.max(0, totalQuota - usedCount);
  const progressPct = Math.min(100, Math.round((usedCount / totalQuota) * 100));

  // === VOICE RECORDING & AI BATCH PARSING ===
  const parseInputWithAI = async (params: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) => {
    setParsingVoice(true);
    try {
      const res = await fetch("/api/meal-prep/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...params,
          portalToken: mode === "portal" ? portalToken : undefined,
          batchId: activeBatch?.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memproses AI.");

      setVoiceTranscript(data.transcript || "");
      setAiSummary(data.summary || null);
      setDraftOps(data.operations || []);
      setDraftSlots(data.slots || []);
      setDraftHolidays(data.holidays || []);
      const total =
        (data.operations?.length || 0) +
        (data.slots?.length || 0) +
        (data.holidays?.length || 0);
      if (total === 0) {
        showToast("Belum ada aksi atau menu terdeteksi. Coba perjelas.");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memproses AI.");
    } finally {
      setParsingVoice(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast("Browser tidak mendukung mikrofon. Pastikan pakai HTTPS.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { recorder, preferredMime } = createVoiceRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        setRecording(false);
        setRecordSec(0);

        const actualMime = normalizeRecordedMime(recorder.mimeType, preferredMime);
        const blob = new Blob(audioChunksRef.current, { type: actualMime });
        if (blob.size < 200) {
          showToast("Suara terlalu singkat — coba tahan lebih lama.");
          return;
        }
        const dataUrl = await blobToDataUrl(blob);
        const base64 = extractBase64FromDataUrl(dataUrl);
        await parseInputWithAI({ audioBase64: base64, audioMimeType: actualMime });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordSec(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      showToast("Izin mikrofon ditolak. Izinkan mikrofon di browser HP kamu.");
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleSaveVoiceDrafts = async () => {
    if (!activeBatch) return;
    const total = draftOps.length + draftSlots.length + draftHolidays.length;
    if (total === 0) return;

    setSavingDrafts(true);
    try {
      await runAction({
        action: "apply_ai_plan",
        batch_id: activeBatch.id,
        operations: draftOps,
        slots: draftSlots,
        holidays: draftHolidays,
      });
      setDraftOps([]);
      setDraftSlots([]);
      setDraftHolidays([]);
      setVoiceTranscript(null);
      setAiSummary(null);
      setVoiceQuickText("");
      setShowVoiceTextBox(false);
      showToast(`Selesai! ${total} perubahan diterapkan ke ${activeBatch.name}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menerapkan.");
    } finally {
      setSavingDrafts(false);
    }
  };

  const handleMergeDraftsIntoOne = () => {
    if (draftSlots.length < 2) return;
    const first = draftSlots[0];
    const joinUnique = (vals: Array<string | undefined>) =>
      Array.from(
        new Set(
          vals
            .map((v) => (v || "").trim())
            .filter(Boolean)
        )
      ).join(", ");
    setDraftSlots([
      {
        ...first,
        menu: joinUnique(draftSlots.map((d) => d.menu)),
        protein: joinUnique(draftSlots.map((d) => d.protein)),
        carbs: joinUnique(draftSlots.map((d) => d.carbs)),
        fiber: joinUnique(draftSlots.map((d) => d.fiber)),
        notes: joinUnique(draftSlots.map((d) => d.notes)),
      },
    ]);
    showToast("Digabung menjadi 1 menu utuh.");
  };

  // === MANUAL SLOT ACTIONS ===
  const openManualAdd = () => {
    setEditingSlotId(null);
    setFormDate(todayKey);
    setFormTime("Siang");
    setFormMenu("");
    setFormProtein("");
    setFormCarbs("");
    setFormFiber("");
    setFormStatus("Belum");
    setFormNotes("");
    setManualOpen(true);
  };

  const openEditSlot = (slot: MealPrepSlot) => {
    const parsed = parseMealComponents(slot.notes);
    setEditingSlotId(slot.id);
    setFormDate(slot.meal_date || todayKey);
    setFormTime(slot.meal_time);
    setFormMenu(slot.menu);
    setFormProtein(parsed.protein);
    setFormCarbs(parsed.carbs);
    setFormFiber(parsed.fiber);
    setFormStatus(slot.status);
    setFormNotes(parsed.plainNotes);
    setManualOpen(true);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalMenu = composeMenuName(formMenu, {
      protein: formProtein,
      carbs: formCarbs,
      fiber: formFiber,
    });
    if (!activeBatch || !finalMenu) {
      showToast("Isi minimal Nama Menu atau salah satu dari Protein / Karbo / Serat.");
      return;
    }
    setSubmittingManual(true);
    try {
      if (editingSlotId) {
        await runAction(
          {
            action: "update_slot",
            slot_id: editingSlotId,
            meal_date: formDate,
            meal_time: formTime,
            menu: finalMenu,
            protein: formProtein.trim(),
            carbs: formCarbs.trim(),
            fiber: formFiber.trim(),
            status: formStatus,
            is_done: formStatus === "Terkirim",
            notes: formNotes.trim(),
          },
          "Menu berhasil diperbarui."
        );
      } else {
        await runAction(
          {
            action: "add_slots",
            batch_id: activeBatch.id,
            slots: [
              {
                meal_date: formDate,
                meal_time: formTime,
                menu: finalMenu,
                protein: formProtein.trim(),
                carbs: formCarbs.trim(),
                fiber: formFiber.trim(),
                status: formStatus,
                is_done: formStatus === "Terkirim",
                notes: formNotes.trim(),
              },
            ],
          },
          "Menu berhasil ditambahkan!"
        );
      }
      setManualOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan menu.");
    } finally {
      setSubmittingManual(false);
    }
  };

  const shortCatererName = catererName.trim().split(/\s+/)[0] || "Cece";
  const actorFull = (by: "owner" | "caterer") =>
    by === "caterer" ? catererName : "Faiz";
  const actorShort = (by: "owner" | "caterer") =>
    by === "caterer" ? shortCatererName : "Faiz";
  const detailSlot = detailSlotId
    ? slots.find((s) => s.id === detailSlotId) || null
    : null;

  const handleSetStatus = async (slot: MealPrepSlot, next: MealStatus) => {
    const nextDone = next === "Terkirim";
    const nowIso = new Date().toISOString();
    setSlots((prev) =>
      prev.map((s) =>
        s.id === slot.id
          ? { ...s, status: next, is_done: nextDone, updated_at: nowIso }
          : s
      )
    );
    try {
      await runAction({
        action: "update_slot",
        slot_id: slot.id,
        status: next,
        is_done: nextDone,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal ubah status.");
      fetchData();
    }
  };

  const handleDeleteSlot = async (slot: MealPrepSlot) => {
    if (!confirm(`Hapus menu #${slot.slot_number} "${slot.menu}"?`)) return;
    setDetailSlotId(null);
    try {
      await runAction(
        { action: "delete_slot", slot_id: slot.id },
        "Menu dihapus."
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus.");
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch || !holDate) return;
    try {
      await runAction(
        {
          action: "add_holidays",
          batch_id: activeBatch.id,
          holidays: [
            {
              holiday_date: holDate,
              reason: holReason.trim() || "Libur masak",
            },
          ],
        },
        "Hari libur masak dicatat (Kuota Aman)."
      );
      setHolReason("");
      setHolidayOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menambah libur.");
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBatchName.trim()) return;
    try {
      await runAction(
        {
          action: "create_batch",
          name: newBatchName.trim(),
          period_label: newBatchPeriod.trim(),
          total_quota: newBatchQuota,
        },
        `${newBatchName.trim()} dibuat & diaktifkan!`
      );
      setNewBatchName("");
      setNewBatchPeriod("");
      setNewBatchQuota(14);
      setBatchModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal buat batch.");
    }
  };

  const handleExportCsv = () => {
    if (!activeBatch) return;
    const header = ["No", "Hari & Tanggal", "Waktu Makan", "Menu Makanan", "Status", "Selesai"];
    const rows = batchSlots.map((s) => [
      s.slot_number,
      `"${formatIndoDateWithDay(s.meal_date)}"`,
      s.meal_time,
      `"${s.menu.replace(/"/g, '""')}"`,
      s.status,
      s.is_done ? "Ya" : "Belum",
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `meal-prep-${activeBatch.name.toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareUrl =
    typeof window !== "undefined" && settings?.share_token
      ? `${window.location.origin}/m/${settings.share_token}`
      : "";

  const formatTimer = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-[var(--text-muted)]">
        Memuat Meal Prep...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <div className="rounded-2xl border border-rose-500/30 bg-[var(--bg-surface)] p-6 space-y-3 text-center">
          <Utensils className="h-8 w-8 mx-auto text-rose-500" />
          <h2 className="text-base font-semibold">Meal Prep Belum Siap</h2>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {loadError}
          </p>
          {mode === "owner" && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Pastikan SQL <code>supabase/migrations/002_meal_prep.sql</code>{" "}
              sudah dijalankan di Supabase SQL Editor.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "space-y-5",
        mode === "portal" && "max-w-xl mx-auto px-4 py-5 pb-20"
      )}
    >
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 shrink-0">
            <Utensils className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight leading-tight">
              Meal Prep Paiz
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Catering {catererName} · Input Suara & Manual
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode === "portal" ? (
            <ThemeToggle compact />
          ) : (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                title="Export CSV"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setShareOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>Link {catererName}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* OWNER SHARE LINK PANEL (Only visible to Faiz inside Catatin) */}
      {mode === "owner" && shareOpen && settings && (
        <div className="rounded-2xl border border-emerald-500/30 bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              Portal Khusus {catererName} (Terisolasi dari catatan pribadi lain)
            </div>
            <button
              type="button"
              onClick={() => setShareOpen(false)}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Kirim link rahasia ini ke WhatsApp {catererName}. Tanpa perlu login,
            halaman super minimalis, hanya bisa akses Meal Prep (tidak bisa
            lihat Keuangan, Gym, Jurnal, atau Brankas kamu).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-[200px] truncate rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono">
              {shareUrl}
            </code>
            <button
              type="button"
              onClick={async () => {
                if (!shareUrl) return;
                await navigator.clipboard.writeText(shareUrl);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy Link
                </>
              )}
            </button>
            <a
              href={shareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Buka
            </a>
            <button
              type="button"
              onClick={async () => {
                if (
                  !confirm(
                    "Reset link rahasia? Link lama otomatis tidak bisa dipakai lagi."
                  )
                )
                  return;
                await runAction(
                  { action: "rotate_token" },
                  "Link rahasia baru berhasil dibuat!"
                );
              }}
              title="Buat link baru (hanguskan link lama)"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-2.5 py-2 text-xs text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>
      )}

      {/* BATCH SELECTOR + QUOTA PROGRESS CARD */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={activeBatch?.id || ""}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm font-semibold cursor-pointer focus:outline-none"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} {b.is_active ? "(Aktif)" : "(Selesai)"}
                </option>
              ))}
            </select>
            {activeBatch && !activeBatch.is_active && (
              <button
                type="button"
                onClick={() =>
                  runAction(
                    { action: "set_active_batch", batch_id: activeBatch.id },
                    `${activeBatch.name} diaktifkan jadi default portal ${catererName}!`
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
              >
                <Check className="h-3 w-3" />
                <span>Aktifkan untuk {shortCatererName}</span>
              </button>
            )}
            {activeBatch?.period_label && (
              <span className="text-xs text-[var(--text-muted)]">
                {activeBatch.period_label}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setNewBatchName(`Batch ${batches.length + 1}`);
              setNewBatchPeriod(`Mulai ${formatIndoDateWithDay(todayKey)}`);
              setNewBatchQuota(14);
              setBatchModalOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Batch Baru</span>
          </button>
        </div>

        {/* 4 Excel-Style Quota Numbers */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]/70 p-3 text-center">
            <div className="text-[11px] text-[var(--text-muted)]">Total Kuota</div>
            <div className="mt-0.5 text-xl font-bold font-mono tabular-nums">
              {totalQuota}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]/70 p-3 text-center">
            <div className="text-[11px] text-[var(--text-muted)]">Terpakai</div>
            <div className="mt-0.5 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {usedCount}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3 text-center">
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
              Sisa Kuota
            </div>
            <div className="mt-0.5 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
              {remainingCount}
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Progres Kuota</span>
            <span className="font-mono font-semibold tabular-nums">
              {usedCount}/{totalQuota} ({progressPct}%)
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* BIG THUMB-FRIENDLY INPUT CONTROLS (VOICE FIRST + MANUAL + LIBUR) */}
      <div className="space-y-2.5">
        {recording ? (
          <div className="rounded-2xl border-2 border-rose-500/60 bg-rose-500/8 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="h-3 w-3 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <div>
                <div className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                  Sedang merekam suara...{" "}
                  <span className="font-mono tabular-nums">
                    {formatTimer(recordSec)}
                  </span>
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Sebutkan hari/tanggal, siang/malam, dan nama menunya
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={stopVoiceRecording}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-3 text-xs font-semibold text-white hover:bg-rose-700 shrink-0 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Selesai</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={parsingVoice}
              onClick={startVoiceRecording}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent-solid)] px-4 py-3.5 text-sm font-semibold text-[var(--accent-solid-fg)] shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {parsingVoice ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4 text-rose-400" />
                  <span>Input Suara</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={openManualAdd}
              className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Input Manual</span>
            </button>
          </div>
        )}

        {/* Secondary minimalist row: AI Batch Tidy or Log Holiday */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
          <button
            type="button"
            onClick={() => setShowVoiceTextBox((v) => !v)}
            className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
            <span>
              {showVoiceTextBox
                ? "Tutup Asisten AI"
                : "Rapikan / Hapus Banyak pakai AI"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHolDate(todayKey);
              setHolReason("");
              setHolidayOpen(true);
            }}
            className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <CalendarOff className="h-3.5 w-3.5 text-amber-500" />
            <span>+ Catat Libur Masak</span>
          </button>
        </div>

        {/* AI Batch Tidy / Quick Command Box */}
        {showVoiceTextBox && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                "Hapus menu hari ini dulu",
                "Gabung menu tanggal sama hari ini",
                "Tandai semua hari ini Terkirim",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={parsingVoice}
                  onClick={() => {
                    setVoiceQuickText(preset);
                    parseInputWithAI({ text: preset });
                  }}
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] cursor-pointer disabled:opacity-50"
                >
                  {preset}
                </button>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!voiceQuickText.trim() || parsingVoice) return;
                await parseInputWithAI({ text: voiceQuickText.trim() });
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={voiceQuickText}
                onChange={(e) => setVoiceQuickText(e.target.value)}
                placeholder="Contoh: hapus #9 sama #10, atau gabung #9 dan #10 jadi 1 menu"
                className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs focus:outline-none"
              />
              <button
                type="submit"
                disabled={parsingVoice || !voiceQuickText.trim()}
                className="rounded-xl bg-[var(--accent-solid)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-solid-fg)] disabled:opacity-40 cursor-pointer"
              >
                Proses AI
              </button>
            </form>
          </div>
        )}
      </div>

      {/* AI VOICE / BATCH OPERATION PREVIEW STAGING CARD */}
      {(draftOps.length > 0 || draftSlots.length > 0 || draftHolidays.length > 0) && (
        <div className="rounded-2xl border-2 border-emerald-500/40 bg-[var(--bg-surface)] p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Sparkles className="h-4 w-4" />
              <span>
                Cek Rencana AI ({draftOps.length + draftSlots.length + draftHolidays.length} perubahan)
              </span>
            </div>
            <div className="flex items-center gap-2">
              {draftSlots.length >= 2 && (
                <button
                  type="button"
                  onClick={handleMergeDraftsIntoOne}
                  className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                >
                  Gabung jadi 1 menu
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDraftOps([]);
                  setDraftSlots([]);
                  setDraftHolidays([]);
                  setVoiceTranscript(null);
                  setAiSummary(null);
                }}
                className="text-xs text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>

          {aiSummary && (
            <p className="text-xs font-medium text-[var(--text-primary)]">
              {aiSummary}
            </p>
          )}

          {voiceTranscript && (
            <div className="rounded-xl bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)] italic">
              &ldquo;{voiceTranscript}&rdquo;
            </div>
          )}

          {/* Planned Batch Operations */}
          {draftOps.length > 0 && (
            <div className="space-y-2">
              {draftOps.map((op) => {
                const isDelete =
                  op.op === "delete_slot" || op.op === "delete_holiday";
                const isMerge = op.op === "merge_slots";
                const badgeText =
                  op.op === "delete_slot"
                    ? "Hapus"
                    : op.op === "delete_holiday"
                      ? "Hapus Libur"
                      : isMerge
                        ? "Gabung"
                        : "Ubah";
                const boxClass = isDelete
                  ? "border-rose-500/30 bg-rose-500/8 text-rose-700 dark:text-rose-300"
                  : isMerge
                    ? "border-indigo-500/30 bg-indigo-500/8 text-indigo-700 dark:text-indigo-300"
                    : "border-amber-500/30 bg-amber-500/8 text-amber-700 dark:text-amber-300";
                return (
                  <div
                    key={op.temp_id}
                    className={cn(
                      "rounded-xl border px-3 py-2 flex items-start justify-between gap-2 text-xs",
                      boxClass
                    )}
                  >
                    <div className="min-w-0">
                      <span className="font-bold uppercase text-[10px] mr-1.5">
                        [{badgeText}]
                      </span>
                      <span className="font-medium">{op.label}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftOps((prev) =>
                          prev.filter((x) => x.temp_id !== op.temp_id)
                        )
                      }
                      className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Draft Meal Slots */}
          <div className="space-y-2.5">
            {draftSlots.map((d, idx) => (
              <div
                key={d.temp_id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="date"
                      value={d.meal_date}
                      onChange={(e) =>
                        setDraftSlots((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, meal_date: e.target.value } : x
                          )
                        )
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-mono"
                    />
                    <select
                      value={d.meal_time}
                      onChange={(e) =>
                        setDraftSlots((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, meal_time: e.target.value as MealTime }
                              : x
                          )
                        )
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                    >
                      {MEAL_TIMES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <select
                      value={d.status}
                      onChange={(e) =>
                        setDraftSlots((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, status: e.target.value as MealStatus }
                              : x
                          )
                        )
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                    >
                      {MEAL_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftSlots((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  value={d.menu}
                  placeholder="Nama menu lengkap"
                  onChange={(e) =>
                    setDraftSlots((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, menu: e.target.value } : x
                      )
                    )
                  }
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    value={d.protein || ""}
                    placeholder="Protein"
                    onChange={(e) =>
                      setDraftSlots((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, protein: e.target.value } : x
                        )
                      )
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]"
                  />
                  <input
                    type="text"
                    value={d.carbs || ""}
                    placeholder="Karbo"
                    onChange={(e) =>
                      setDraftSlots((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, carbs: e.target.value } : x
                        )
                      )
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]"
                  />
                  <input
                    type="text"
                    value={d.fiber || ""}
                    placeholder="Serat/Sayur"
                    onChange={(e) =>
                      setDraftSlots((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, fiber: e.target.value } : x
                        )
                      )
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]"
                  />
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {formatIndoDateWithDay(d.meal_date)}
                </div>
              </div>
            ))}

            {/* Draft Holidays */}
            {draftHolidays.map((h, idx) => (
              <div
                key={h.temp_id}
                className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                    🏖️ Hari Libur Masak (Kuota Aman)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftHolidays((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="date"
                    value={h.holiday_date}
                    onChange={(e) =>
                      setDraftHolidays((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, holiday_date: e.target.value } : x
                        )
                      )
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={h.reason}
                    onChange={(e) =>
                      setDraftHolidays((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, reason: e.target.value } : x
                        )
                      )
                    }
                    className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs"
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={savingDrafts}
            onClick={handleSaveVoiceDrafts}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            {savingDrafts ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            <span>
              {draftOps.length > 0
                ? `Jalankan ${draftOps.length + draftSlots.length + draftHolidays.length} Perubahan`
                : "Simpan ke Daftar"}
            </span>
          </button>
        </div>
      )}

      {/* SINGLE COMPACT MENU TABLE (Tap any row for Detail + Audit Log) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Daftar Menu ({usedCount}/{totalQuota})
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">
            Tap baris untuk detail &amp; log
          </span>
        </div>

        {batchSlots.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
            Belum ada menu di {activeBatch?.name}. Tap <strong>Input Suara</strong>{" "}
            atau <strong>Input Manual</strong> di atas!
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3.5 sm:px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[11px] font-semibold text-[var(--text-muted)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 text-center shrink-0">#</span>
                <span>Menu &amp; Jadwal</span>
              </div>
              <span className="pr-4 shrink-0">Status</span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {batchSlots.map((slot) => (
                <div
                  key={slot.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setDetailSlotId(slot.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setDetailSlotId(slot.id);
                    }
                  }}
                  className="px-3.5 sm:px-4 py-3 flex items-center gap-2.5 cursor-pointer hover:bg-[var(--bg-subtle)]/40 transition-colors"
                >
                  <span className="w-6 text-center text-[11px] font-mono font-semibold text-[var(--text-muted)] shrink-0">
                    {slot.slot_number}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium leading-snug truncate">
                      {slot.menu}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)] truncate">
                      {formatIndoDateShort(slot.meal_date)} · {slot.meal_time} ·{" "}
                      <span className="text-[var(--text-secondary)]">
                        {actorShort(slot.created_by)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSetStatus(slot, NEXT_STATUS[slot.status]);
                      }}
                      title="Tap untuk ganti status"
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap",
                        STATUS_STYLE[slot.status]
                      )}
                    >
                      {slot.status === "Terkirim" && (
                        <Check className="h-3 w-3 stroke-[2.5]" />
                      )}
                      <span>{slot.status}</span>
                    </button>
                    <ChevronRight className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {remainingCount > 0 && (
          <div className="text-center text-xs text-[var(--text-muted)] py-1">
            Tersisa <strong className="text-[var(--text-primary)]">{remainingCount} slot makan</strong>{" "}
            lagi di {activeBatch?.name} (slot #{usedCount + 1} s/d #{totalQuota}).
          </div>
        )}
      </section>

      {/* CATATAN HARI LIBUR MASAK (KUOTA AMAN) */}
      <section className="space-y-2.5 pt-2">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Catatan Hari Libur Masak ({batchHolidays.length})
          </h2>
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
            Kuota Aman
          </span>
        </div>

        {batchHolidays.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] py-6 text-center text-xs text-[var(--text-muted)]">
            Belum ada hari libur masak di {activeBatch?.name}.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            {batchHolidays.map((h) => (
              <div
                key={h.id}
                className="flex items-start justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-semibold">
                    {formatIndoDateWithDay(h.holiday_date)}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {h.reason}
                  </div>
                  <div className="pt-0.5 text-[10.5px] text-[var(--text-muted)]">
                    Dicatat {actorFull(h.created_by)} · {formatAuditLogTime(h.created_at)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Kuota Aman
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm("Hapus catatan libur masak ini?")) return;
                      await runAction(
                        { action: "delete_holiday", holiday_id: h.id },
                        "Catatan libur dihapus."
                      );
                    }}
                    className="rounded-lg p-1 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* DETAIL MODAL (Full Menu Info + Komponen Gizi + Audit Log) */}
      {detailSlot && (() => {
        const comps = parseMealComponents(detailSlot.notes);
        const showComps = hasMealComponents(comps);
        return (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setDetailSlotId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-mono font-semibold">
                  #{detailSlot.slot_number}
                </span>
                <span className="text-xs text-[var(--text-muted)] truncate">
                  {activeBatch?.name || "Batch 1"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDetailSlotId(null)}
                aria-label="Tutup detail"
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-semibold leading-snug">
                {detailSlot.menu}
              </h3>
              {comps.plainNotes && (
                <p className="text-xs text-[var(--text-secondary)]">
                  Catatan: {comps.plainNotes}
                </p>
              )}
            </div>

            {showComps && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 space-y-1.5 text-xs">
                <div className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                  Komponen Menu
                </div>
                <div className="space-y-1">
                  {comps.protein && (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[var(--text-muted)] shrink-0">Protein</span>
                      <span className="font-semibold text-right">{comps.protein}</span>
                    </div>
                  )}
                  {comps.carbs && (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[var(--text-muted)] shrink-0">Karbohidrat</span>
                      <span className="font-semibold text-right">{comps.carbs}</span>
                    </div>
                  )}
                  {comps.fiber && (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[var(--text-muted)] shrink-0">Serat / Sayur</span>
                      <span className="font-semibold text-right">{comps.fiber}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                <div className="text-[10px] text-[var(--text-muted)]">
                  Hari &amp; Tanggal
                </div>
                <div className="mt-0.5 text-xs font-semibold">
                  {formatIndoDateWithDay(detailSlot.meal_date)}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                <div className="text-[10px] text-[var(--text-muted)]">
                  Waktu Makan
                </div>
                <div className="mt-0.5 text-xs font-semibold">
                  {detailSlot.meal_time}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                Status Pesanan
              </div>
              <div className="grid grid-cols-3 gap-2">
                {MEAL_STATUSES.map((st) => {
                  const active = detailSlot.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleSetStatus(detailSlot, st)}
                      className={cn(
                        "rounded-xl border py-2 text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1",
                        active
                          ? "border-transparent bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                      )}
                    >
                      {active && st === "Terkirim" && (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>{st}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Audit Log Box */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 space-y-1.5 text-xs">
              <div className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                <span>Log Catatan</span>
              </div>
              <div className="flex items-start gap-2">
                <User className="h-3.5 w-3.5 text-[var(--text-muted)] mt-0.5 shrink-0" />
                <div className="min-w-0 leading-relaxed">
                  Ditambahkan oleh{" "}
                  <strong>{actorFull(detailSlot.created_by)}</strong>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {formatAuditLogTime(detailSlot.created_at)}
                  </div>
                </div>
              </div>
              {isMeaningfullyUpdated(
                detailSlot.created_at,
                detailSlot.updated_at
              ) && (
                <div className="pt-1 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  Terakhir diubah: {formatAuditLogTime(detailSlot.updated_at)}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setDetailSlotId(null);
                  openEditSlot(detailSlot);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2.5 text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Menu
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSlot(detailSlot)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/8 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* MANUAL ADD / EDIT MODAL */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setManualOpen(false)}
        >
          <form
            onSubmit={handleManualSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {editingSlotId ? "Edit Menu Makanan" : "Tambah Menu Makanan"}
              </h3>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Tanggal ({formatIndoDateWithDay(formDate)})
              </label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Waktu Makan
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {MEAL_TIMES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFormTime(t)}
                    className={cn(
                      "rounded-xl border py-2 text-xs font-semibold cursor-pointer",
                      formTime === t
                        ? "border-[var(--accent-solid)] bg-[var(--accent-solid)] text-[var(--accent-solid-fg)]"
                        : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Nama Menu <span className="font-normal text-[var(--text-muted)]">(boleh kosong jika isi rincian)</span>
              </label>
              <input
                type="text"
                value={formMenu}
                onChange={(e) => setFormMenu(e.target.value)}
                placeholder="Contoh: Bihun rawon, singkong ayam"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
              />
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
              <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Rincian Menu <span className="font-normal text-[var(--text-muted)]">(opsional, tidak wajib isi semua)</span>
              </div>
              <div className="space-y-2">
                <div>
                  <label className="block text-[10.5px] text-[var(--text-muted)] mb-0.5">
                    Protein
                  </label>
                  <input
                    type="text"
                    value={formProtein}
                    onChange={(e) => setFormProtein(e.target.value)}
                    placeholder="Misal: Dada ayam, rawon, tempe, telur"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-[var(--text-muted)] mb-0.5">
                    Karbohidrat
                  </label>
                  <input
                    type="text"
                    value={formCarbs}
                    onChange={(e) => setFormCarbs(e.target.value)}
                    placeholder="Misal: Nasi merah, bihun, singkong, talas"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-[var(--text-muted)] mb-0.5">
                    Serat / Sayur
                  </label>
                  <input
                    type="text"
                    value={formFiber}
                    onChange={(e) => setFormFiber(e.target.value)}
                    placeholder="Misal: Brokoli kukus, selada air, lalapan"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Status
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {MEAL_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFormStatus(st)}
                    className={cn(
                      "rounded-xl border py-2 text-xs font-semibold cursor-pointer",
                      formStatus === st
                        ? STATUS_STYLE[st]
                        : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                    )}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Catatan tambahan (opsional)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
            />

            <button
              type="submit"
              disabled={submittingManual}
              className="w-full rounded-xl bg-[var(--accent-solid)] py-3 text-sm font-semibold text-[var(--accent-solid-fg)] disabled:opacity-50 cursor-pointer"
            >
              {submittingManual ? "Menyimpan..." : "Simpan Menu"}
            </button>
          </form>
        </div>
      )}

      {/* ADD HOLIDAY MODAL */}
      {holidayOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setHolidayOpen(false)}
        >
          <form
            onSubmit={handleAddHoliday}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                Catat Hari Libur Masak (Kuota Aman)
              </h3>
              <button
                type="button"
                onClick={() => setHolidayOpen(false)}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="date"
              required
              value={holDate}
              onChange={(e) => setHolDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-mono"
            />
            <input
              type="text"
              required
              value={holReason}
              onChange={(e) => setHolReason(e.target.value)}
              placeholder="Alasan (misal: Ada acara kampus / keluar kota)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              Simpan Hari Libur
            </button>
          </form>
        </div>
      )}

      {/* NEW BATCH MODAL */}
      {batchModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setBatchModalOpen(false)}
        >
          <form
            onSubmit={handleCreateBatch}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Buat Batch Meal Prep Baru</h3>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newBatchName}
              onChange={(e) => setNewBatchName(e.target.value)}
              placeholder="Nama Batch (contoh: Batch 2)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              value={newBatchPeriod}
              onChange={(e) => setNewBatchPeriod(e.target.value)}
              placeholder="Keterangan Periode (contoh: Mulai 20 Des 2026)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
            />
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Total Kuota Makan
              </label>
              <input
                type="number"
                min={1}
                max={200}
                required
                value={newBatchQuota}
                onChange={(e) => setNewBatchQuota(Number(e.target.value || 14))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--accent-solid)] py-2.5 text-xs font-semibold text-[var(--accent-solid-fg)] cursor-pointer"
            >
              Buat & Aktifkan Batch
            </button>
          </form>
        </div>
      )}

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm rounded-xl border border-emerald-500/35 bg-[var(--bg-surface)] px-4 py-3 text-xs font-medium text-[var(--text-primary)] shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

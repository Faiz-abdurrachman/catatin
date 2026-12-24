"use client";

import {
  CalendarOff,
  Check,
  ChevronRight,
  Clock,
  Edit3,
  Loader2,
  Mic,
  Plus,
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
  MealPrepSlot,
  MealPrepVoiceDraftHoliday,
  MealPrepVoiceDraftSlot,
  MealStatus,
  MealTime,
} from "@/lib/meal-prep/types";
import { cn, getWIBParts } from "@/lib/utils";

const MEAL_TIMES: MealTime[] = ["Pagi", "Siang", "Malam", "Snack"];
const MEAL_STATUSES: MealStatus[] = ["Belum", "Dimasak", "Terkirim"];

const NEXT_STATUS: Record<MealStatus, MealStatus> = {
  Belum: "Dimasak",
  Dimasak: "Terkirim",
  Terkirim: "Belum",
};

const STATUS_BADGE_CLASS: Record<MealStatus, string> = {
  Belum: "pink-badge-belum",
  Dimasak: "pink-badge-dimasak",
  Terkirim: "pink-badge-terkirim",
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

function formatIndoDateLong(dateStr: string | null): string {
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

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export interface PortalPayload {
  caterer_name: string;
  batches: MealPrepBatch[];
  slots: MealPrepSlot[];
  holidays: MealPrepHoliday[];
}

export function PinkMealPrepPortal({
  portalToken,
  initialData,
  initialError,
}: {
  portalToken: string;
  initialData: PortalPayload | null;
  initialError: string | null;
}) {
  const apiUrl = `/api/meal-prep/portal/${encodeURIComponent(portalToken)}`;
  const todayKey = useMemo(() => getWIBParts(new Date()).dateKey, []);

  const initialActiveBatchId = useMemo(() => {
    const list = initialData?.batches || [];
    const active = list.find((b) => b.is_active) || list[0];
    return active?.id || "";
  }, [initialData]);

  const [loadError, setLoadError] = useState<string | null>(initialError);
  const [catererName, setCatererName] = useState(
    initialData?.caterer_name || "Cece Marlika"
  );
  const [batches, setBatches] = useState<MealPrepBatch[]>(
    initialData?.batches || []
  );
  const [slots, setSlots] = useState<MealPrepSlot[]>(initialData?.slots || []);
  const [holidays, setHolidays] = useState<MealPrepHoliday[]>(
    initialData?.holidays || []
  );
  const [selectedBatchId, setSelectedBatchId] = useState(initialActiveBatchId);
  const [activeTab, setActiveTab] = useState<"menu" | "libur">("menu");
  const [toast, setToast] = useState<string | null>(null);

  // Detail Sheet (tap any row in the single overview table to inspect full info & audit log)
  const [detailSlotId, setDetailSlotId] = useState<string | null>(null);

  // Voice & AI Quick Input
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [parsingVoice, setParsingVoice] = useState(false);
  const [showVoiceText, setShowVoiceText] = useState(false);
  const [voiceQuickText, setVoiceQuickText] = useState("");
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [draftOps, setDraftOps] = useState<MealPrepAiOperation[]>([]);
  const [draftSlots, setDraftSlots] = useState<MealPrepVoiceDraftSlot[]>([]);
  const [draftHolidays, setDraftHolidays] = useState<
    MealPrepVoiceDraftHoliday[]
  >([]);
  const [savingDrafts, setSavingDrafts] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modals (Manual Add/Edit, Holiday) — conditionally mounted only when open
  const [manualOpen, setManualOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(todayKey);
  const [formTime, setFormTime] = useState<MealTime>("Siang");
  const [formMenu, setFormMenu] = useState("");
  const [formStatus, setFormStatus] = useState<MealStatus>("Belum");
  const [formProtein, setFormProtein] = useState("");
  const [formCarbs, setFormCarbs] = useState("");
  const [formFiber, setFormFiber] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [submittingManual, setSubmittingManual] = useState(false);

  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holDate, setHolDate] = useState(todayKey);
  const [holReason, setHolReason] = useState("");

  const shortCatererName = useMemo(
    () => catererName.trim().split(/\s+/)[0] || "Cece",
    [catererName]
  );

  const actorFull = useCallback(
    (createdBy: "owner" | "caterer") =>
      createdBy === "caterer" ? catererName : "Faiz",
    [catererName]
  );

  const actorShort = useCallback(
    (createdBy: "owner" | "caterer") =>
      createdBy === "caterer" ? shortCatererName : "Faiz",
    [shortCatererName]
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const serverActiveBatchIdRef = useRef<string>(initialActiveBatchId);

  const applyPayload = useCallback((data: Partial<PortalPayload>) => {
    if (data.caterer_name) setCatererName(data.caterer_name);
    const nextBatches = data.batches || [];
    const nextActive = nextBatches.find((b) => b.is_active) || nextBatches[0];
    const nextActiveId = nextActive?.id || "";
    const activeBatchChanged =
      Boolean(nextActiveId) && nextActiveId !== serverActiveBatchIdRef.current;
    if (nextActiveId) {
      serverActiveBatchIdRef.current = nextActiveId;
    }

    setBatches(nextBatches);
    setSlots(data.slots || []);
    setHolidays(data.holidays || []);
    setSelectedBatchId((prev) => {
      if (activeBatchChanged) return nextActiveId;
      if (prev && nextBatches.some((b) => b.id === prev)) return prev;
      return nextActiveId;
    });
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(apiUrl, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Link Meal Prep tidak ditemukan.");
      }
      setLoadError(null);
      applyPayload(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Gagal memuat portal Meal Prep."
      );
    }
  }, [apiUrl, applyPayload]);

  // Auto-sync when Cece returns to a previously open mobile browser tab (jumps to new active batch automatically)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchData();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, [fetchData]);

  const runAction = useCallback(
    async (payload: Record<string, unknown>, successMsg?: string) => {
      const res = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan.");
      applyPayload(data);
      if (successMsg) showToast(successMsg);
    },
    [apiUrl, applyPayload, showToast]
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

  const detailSlot = useMemo(
    () => (detailSlotId ? slots.find((s) => s.id === detailSlotId) || null : null),
    [detailSlotId, slots]
  );

  const totalQuota = activeBatch?.total_quota || 14;
  const usedCount = batchSlots.length;
  const remainingCount = Math.max(0, totalQuota - usedCount);
  const progressPct = Math.min(100, Math.round((usedCount / totalQuota) * 100));

  // === VOICE INPUT & AI BATCH ASSISTANT (24kbps Opus Android-First) ===
  const parseWithAI = async (params: {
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
          portalToken,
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
      const totalDetected =
        (data.operations?.length || 0) +
        (data.slots?.length || 0) +
        (data.holidays?.length || 0);
      if (totalDetected === 0) {
        showToast("Belum ada aksi atau menu terdeteksi — coba perjelas ya.");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memproses AI.");
    } finally {
      setParsingVoice(false);
    }
  };

  const startVoiceRecording = async () => {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      showToast("Browser tidak mendukung rekam suara.");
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

        const actualMime = normalizeRecordedMime(
          recorder.mimeType,
          preferredMime
        );
        const blob = new Blob(audioChunksRef.current, { type: actualMime });
        if (blob.size < 200) {
          showToast("Suara terlalu singkat — tahan sedikit lebih lama ya.");
          return;
        }
        const dataUrl = await blobToDataUrl(blob);
        const base64 = extractBase64FromDataUrl(dataUrl);
        await parseWithAI({ audioBase64: base64, audioMimeType: actualMime });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordSec(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      showToast("Izin mikrofon ditolak — izinkan mikrofon di browser HP ya.");
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleSaveDrafts = async () => {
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
      setShowVoiceText(false);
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

  // === SLOT ACTIONS (Optimistic UI) ===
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
    setDetailSlotId(null);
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
          "Menu berhasil diubah."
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
      showToast(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSubmittingManual(false);
    }
  };

  const handleSetStatus = async (slot: MealPrepSlot, next: MealStatus) => {
    const nextDone = next === "Terkirim";
    const snapshot = slots;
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
      setSlots(snapshot);
      showToast(err instanceof Error ? err.message : "Gagal ubah status.");
      fetchData();
    }
  };

  const handleDeleteSlot = async (slot: MealPrepSlot) => {
    if (!confirm(`Hapus menu "${slot.menu}"?`)) return;
    const snapshot = slots;
    setDetailSlotId(null);
    setSlots((prev) => prev.filter((s) => s.id !== slot.id));
    try {
      await runAction(
        { action: "delete_slot", slot_id: slot.id },
        "Menu dihapus."
      );
    } catch (err) {
      setSlots(snapshot);
      showToast(err instanceof Error ? err.message : "Gagal hapus menu.");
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
              reason: holReason.trim() || "Libur masak — kuota aman",
            },
          ],
        },
        "Hari libur masak tercatat (kuota aman)."
      );
      setHolidayOpen(false);
      setHolReason("");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal simpan libur.");
    }
  };

  const handleDeleteHoliday = async (holidayId: string) => {
    if (!confirm("Hapus catatan libur masak ini?")) return;
    const snapshot = holidays;
    setHolidays((prev) => prev.filter((h) => h.id !== holidayId));
    try {
      await runAction(
        { action: "delete_holiday", holiday_id: holidayId },
        "Catatan libur dihapus."
      );
    } catch (err) {
      setHolidays(snapshot);
      showToast(err instanceof Error ? err.message : "Gagal hapus libur.");
    }
  };

  // === ERROR STATE ===
  if (loadError) {
    return (
      <div className="pink-liquid-portal min-h-screen flex items-center justify-center p-5">
        <div className="pink-liquid-glass max-w-sm w-full p-7 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl pink-jelly-btn-primary flex items-center justify-center">
            <Utensils className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-semibold text-[#2b1120]">
            Link Tidak Aktif
          </h1>
          <p className="text-sm text-[#6e425a] leading-relaxed">{loadError}</p>
        </div>
      </div>
    );
  }

  const totalPlannedChanges =
    draftOps.length + draftSlots.length + draftHolidays.length;
  const hasDrafts = totalPlannedChanges > 0;

  return (
    <div className="pink-liquid-portal min-h-screen">
      {/* CLEAN STICKY HEADER */}
      <header className="pink-liquid-nav sticky top-0 z-30">
        <div className="max-w-xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-2xl pink-jelly-btn-primary flex items-center justify-center shrink-0">
              <Utensils className="h-4 w-4" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold tracking-tight text-[#2b1120] leading-tight truncate">
                Meal Prep Paiz
              </div>
              <div className="text-[11px] font-medium text-[#9d174d] truncate">
                {catererName}
              </div>
            </div>
          </div>

          {batches.length > 0 && (
            <select
              value={activeBatch?.id || ""}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              aria-label="Pilih Batch"
              className="pink-jelly-btn-glass rounded-full px-3 py-1.5 text-xs font-semibold text-[#2b1120] whitespace-nowrap shrink-0 cursor-pointer focus:outline-none max-w-[148px] sm:max-w-none"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.is_active ? " · Aktif" : " · Selesai"}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      {/* MAIN BREATHING CANVAS */}
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-20 space-y-4">
        {/* 1. HERO CARD (Quota + 2 Big Buttons) */}
        <section className="pink-liquid-glass p-4 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-[21px] sm:text-[25px] font-semibold tracking-[-0.02em] leading-tight text-[#2b1120]">
                {activeBatch?.name || "Batch 1"}
              </h1>
              {activeBatch?.period_label && (
                <p className="mt-0.5 text-xs text-[#6e425a] truncate">
                  {activeBatch.period_label}
                </p>
              )}
            </div>
            <span className="pink-badge-soft rounded-full px-3 py-1 text-xs font-semibold pink-mono-num whitespace-nowrap shrink-0">
              {usedCount}/{totalQuota} · {progressPct}%
            </span>
          </div>

          {/* 3 Clean Stat Cushions */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="pink-liquid-subcard px-2.5 py-2.5 text-center flex flex-col justify-between">
              <div className="text-[11px] font-medium text-[#6e425a] whitespace-nowrap">
                Kuota
              </div>
              <div className="mt-0.5 text-xl sm:text-2xl font-bold pink-mono-num text-[#2b1120]">
                {totalQuota}
              </div>
            </div>

            <div className="pink-liquid-subcard px-2.5 py-2.5 text-center flex flex-col justify-between">
              <div className="text-[11px] font-medium text-[#6e425a] whitespace-nowrap">
                Dimasak
              </div>
              <div className="mt-0.5 text-xl sm:text-2xl font-bold pink-mono-num text-[#be185d]">
                {usedCount}
              </div>
            </div>

            <div
              className="pink-liquid-subcard px-2.5 py-2.5 text-center flex flex-col justify-between"
              style={{
                background:
                  "linear-gradient(155deg, rgba(255,255,255,0.96) 0%, rgba(252,216,235,0.85) 100%)",
              }}
            >
              <div className="text-[11px] font-semibold text-[#9d174d] whitespace-nowrap">
                Sisa
              </div>
              <div className="mt-0.5 text-xl sm:text-2xl font-bold pink-mono-num text-[#db2777]">
                {remainingCount}
              </div>
            </div>
          </div>

          {/* Pink Progress Bar */}
          <div className="pink-liquid-well h-2.5 w-full rounded-full p-0.5 overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-300 ease-out"
              style={{
                width: `${progressPct}%`,
                background:
                  "linear-gradient(90deg, #f986c0 0%, #ec4899 55%, #db2777 100%)",
              }}
            />
          </div>

          {/* Primary Action Bar (2 Big Effortless Buttons) */}
          <div className="space-y-2 pt-0.5">
            {recording ? (
              <div className="pink-liquid-subcard p-3 flex items-center justify-between gap-3 border-rose-300">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#e11d48] animate-pulse shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#9f1239]">
                      Merekam{" "}
                      <span className="pink-mono-num">
                        {formatTimer(recordSec)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6e425a] truncate">
                      Sebut tanggal, siang/malam, &amp; menu
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={stopVoiceRecording}
                  className="pink-jelly-btn-recording pink-jelly-tap inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Selesai
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={parsingVoice}
                  onClick={startVoiceRecording}
                  className="pink-jelly-btn-primary pink-jelly-tap inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-full px-3 sm:px-4 py-3.5 text-[13px] sm:text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {parsingVoice ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : (
                    <Mic className="h-4 w-4 shrink-0" />
                  )}
                  <span>{parsingVoice ? "Merapikan..." : "Input Suara"}</span>
                </button>

                <button
                  type="button"
                  onClick={openManualAdd}
                  className="pink-jelly-btn-glass pink-jelly-tap inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-full px-3 sm:px-4 py-3.5 text-[13px] sm:text-sm font-semibold text-[#2b1120] whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-4 w-4 text-[#db2777] shrink-0" />
                  <span>Input Manual</span>
                </button>
              </div>
            )}

            {/* Crisp AI Batch Tidy Button (Delete / Merge / Multi-Edit / Quick Text) */}
            <button
              type="button"
              onClick={() => setShowVoiceText((v) => !v)}
              className="pink-badge-soft pink-jelly-tap w-full inline-flex items-center justify-center gap-1.5 rounded-full py-2 px-3 text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#ec4899] shrink-0" />
              <span>
                {showVoiceText
                  ? "Tutup Asisten AI"
                  : "Rapikan / Hapus Banyak pakai AI"}
              </span>
            </button>

            {showVoiceText && (
              <div className="pink-liquid-subcard p-3 space-y-2.5 pink-sheet-in">
                <div className="text-[11px] text-[#6e425a] leading-relaxed">
                  Bisa ketik atau tekan{" "}
                  <strong className="text-[#9d174d]">Input Suara</strong> di atas
                  buat hapus beberapa menu, gabung slot, atau ubah status sekaligus.
                </div>

                {/* 1-tap Android Quick Command Chips */}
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
                        parseWithAI({ text: preset });
                      }}
                      className="rounded-full bg-white/90 border border-pink-200/80 px-2.5 py-1 text-[10.5px] font-medium text-[#831843] active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={2}
                  value={voiceQuickText}
                  onChange={(e) => setVoiceQuickText(e.target.value)}
                  placeholder="Contoh: hapus nomor 9 sama 10 dulu, atau gabung #9 dan #10 jadi 1 menu"
                  className="pink-glass-input w-full px-3.5 py-2 text-xs sm:text-sm placeholder:text-[#9e6f88] resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={parsingVoice || recording}
                    onClick={startVoiceRecording}
                    className="pink-jelly-btn-glass pink-jelly-tap inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-[#9d174d] cursor-pointer disabled:opacity-50"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    Ucapkan
                  </button>
                  <button
                    type="button"
                    disabled={parsingVoice || !voiceQuickText.trim()}
                    onClick={() =>
                      parseWithAI({ text: voiceQuickText.trim() })
                    }
                    className="pink-jelly-btn-primary pink-jelly-tap inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {parsingVoice ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Proses AI
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* UNIFIED AI PREVIEW CONFIRMATION CARD (Safe preview before delete / merge / update / add!) */}
          {hasDrafts && (
            <div className="pink-liquid-subcard p-4 space-y-3 border-[#ec4899]/40 pink-sheet-in">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#9d174d] flex items-center gap-1.5 min-w-0">
                  <Sparkles className="h-3.5 w-3.5 text-[#ec4899] shrink-0" />
                  <span className="truncate">
                    Cek {totalPlannedChanges} rencana perubahan
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {draftSlots.length >= 2 && (
                    <button
                      type="button"
                      onClick={handleMergeDraftsIntoOne}
                      className="pink-badge-soft rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer"
                    >
                      Gabung jadi 1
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
                    className="text-[11px] font-medium text-[#6e425a] hover:text-[#2b1120] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </div>

              {aiSummary && (
                <p className="text-xs font-medium text-[#2b1120]">
                  {aiSummary}
                </p>
              )}

              {voiceTranscript && (
                <p className="rounded-xl bg-white/80 px-3 py-2 text-xs text-[#6e425a] italic">
                  &ldquo;{voiceTranscript}&rdquo;
                </p>
              )}

              <div className="space-y-2">
                {/* Planned Batch Operations (Delete / Merge / Update / Delete Holiday) */}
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
                  const cardClass = isDelete
                    ? "bg-rose-50/90 border-rose-200/80 text-rose-950"
                    : isMerge
                      ? "bg-fuchsia-50/90 border-fuchsia-200/80 text-[#2b1120]"
                      : "bg-amber-50/90 border-amber-200/80 text-amber-950";
                  const badgeClass = isDelete
                    ? "bg-rose-600 text-white"
                    : isMerge
                      ? "bg-[#db2777] text-white"
                      : "bg-amber-600 text-white";

                  return (
                    <div
                      key={op.temp_id}
                      className={cn(
                        "rounded-2xl border px-3 py-2.5 flex items-start justify-between gap-2 text-xs",
                        cardClass
                      )}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                              badgeClass
                            )}
                          >
                            {badgeText}
                          </span>
                          <span className="font-semibold leading-snug">
                            {op.label}
                          </span>
                        </div>
                        {op.op === "merge_slots" &&
                          (op.protein || op.carbs || op.fiber) && (
                            <div className="text-[11px] text-[#6e425a]">
                              {[
                                op.protein && `Protein: ${op.protein}`,
                                op.carbs && `Karbo: ${op.carbs}`,
                                op.fiber && `Serat: ${op.fiber}`,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          )}
                      </div>
                      <button
                        type="button"
                        aria-label="Batalkan aksi ini"
                        onClick={() =>
                          setDraftOps((prev) =>
                            prev.filter((x) => x.temp_id !== op.temp_id)
                          )
                        }
                        className="rounded-full p-1 text-current/60 hover:text-current shrink-0 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}

                {/* Planned New Meal Slots */}
                {draftSlots.map((d, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl bg-white/90 border border-pink-100 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="pink-badge-soft rounded-full px-2 py-0.5 text-[10px] font-bold uppercase">
                        Tambah Menu
                      </span>
                      <button
                        type="button"
                        aria-label="Hapus draft"
                        onClick={() =>
                          setDraftSlots((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="rounded-full p-1 text-[#9e6f88] hover:text-[#be123c] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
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
                        className="pink-glass-input px-2.5 py-1.5 text-xs"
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
                        className="pink-glass-input px-2.5 py-1.5 text-xs"
                      >
                        {MEAL_TIMES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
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
                      className="pink-glass-input w-full px-3 py-2 text-sm font-medium"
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
                        className="pink-glass-input px-2.5 py-1.5 text-[11px] placeholder:text-[#9e6f88]"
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
                        className="pink-glass-input px-2.5 py-1.5 text-[11px] placeholder:text-[#9e6f88]"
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
                        className="pink-glass-input px-2.5 py-1.5 text-[11px] placeholder:text-[#9e6f88]"
                      />
                    </div>
                  </div>
                ))}

                {/* Planned New Holidays */}
                {draftHolidays.map((h, idx) => (
                  <div
                    key={`h-${idx}`}
                    className="rounded-2xl bg-emerald-50/85 border border-emerald-200/70 p-3 flex items-center justify-between gap-2 text-xs text-emerald-900"
                  >
                    <span>
                      Libur: <strong>{formatIndoDateLong(h.holiday_date)}</strong>{" "}
                      — {h.reason}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftHolidays((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="rounded-full p-1 hover:bg-white/60 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                disabled={savingDrafts}
                onClick={handleSaveDrafts}
                className="pink-jelly-btn-primary pink-jelly-tap w-full inline-flex items-center justify-center gap-1.5 rounded-full py-3 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingDrafts ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {draftOps.length > 0
                  ? `Jalankan ${totalPlannedChanges} Perubahan`
                  : `Simpan ke ${activeBatch?.name}`}
              </button>
            </div>
          )}
        </section>

        {/* 2. SEGMENTED TAB PILL */}
        <div className="flex justify-center">
          <div className="pink-liquid-well inline-grid grid-cols-2 rounded-full p-1 w-full sm:w-auto">
            {(
              [
                {
                  id: "menu",
                  label: `Menu (${usedCount}/${totalQuota})`,
                },
                {
                  id: "libur",
                  label: `Libur (${batchHolidays.length})`,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "pink-jelly-tap px-5 py-2 rounded-full text-[13px] font-semibold cursor-pointer whitespace-nowrap text-center transition-colors",
                    active
                      ? "pink-liquid-tab-active text-[#2b1120]"
                      : "text-[#6e425a]"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. SINGLE COMPACT OVERVIEW TABLE (Mobile-safe, tap any row for full Detail + Audit Log) */}
        {activeTab === "menu" ? (
          <section className="space-y-2.5">
            {batchSlots.length === 0 ? (
              <div className="pink-liquid-glass p-9 text-center text-sm text-[#6e425a] leading-relaxed">
                Belum ada menu di {activeBatch?.name}.
                <br />
                Tap <strong className="text-[#2b1120]">Input Suara</strong> atau{" "}
                <strong className="text-[#2b1120]">Input Manual</strong> di atas
                ya!
              </div>
            ) : (
              <div className="pink-liquid-glass overflow-hidden">
                {/* Compact Table Header */}
                <div className="flex items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 border-b border-pink-200/50 bg-white/45 text-[11px] font-semibold text-[#9d174d]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 text-center shrink-0">#</span>
                    <span>Menu &amp; Jadwal</span>
                  </div>
                  <span className="pr-4 shrink-0">Status</span>
                </div>

                {/* Single-Table Compact Rows */}
                <div className="divide-y divide-pink-200/45">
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
                      className="flex items-center gap-2.5 px-3.5 sm:px-4 py-3 cursor-pointer active:bg-pink-100/55 hover:bg-white/50 transition-colors"
                    >
                      {/* Slot Number */}
                      <span className="w-6 text-center text-[11px] font-bold pink-mono-num text-[#9d174d] shrink-0">
                        {slot.slot_number}
                      </span>

                      {/* Menu + Date + Who added */}
                      <div className="flex-1 min-w-0">
                        <div className="text-[13.5px] sm:text-sm font-semibold text-[#2b1120] leading-snug truncate">
                          {slot.menu}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6e425a] truncate">
                          {formatIndoDateShort(slot.meal_date)} · {slot.meal_time} ·{" "}
                          <span className="text-[#9d174d]/90">
                            {actorShort(slot.created_by)}
                          </span>
                        </div>
                      </div>

                      {/* Quick Status Pill + Detail Chevron */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSetStatus(slot, NEXT_STATUS[slot.status]);
                          }}
                          title="Tap untuk ganti status"
                          className={cn(
                            "pink-jelly-tap inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap",
                            STATUS_BADGE_CLASS[slot.status]
                          )}
                        >
                          {slot.status === "Terkirim" && (
                            <Check className="h-3 w-3 stroke-[2.6]" />
                          )}
                          <span>{slot.status}</span>
                        </button>
                        <ChevronRight className="h-4 w-4 text-[#b886a0] shrink-0" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="text-center text-[11px] text-[#6e425a] pt-0.5">
              Tap baris menu untuk lihat detail &amp; log input
              {remainingCount > 0 && (
                <>
                  {" · "}Sisa{" "}
                  <strong className="text-[#9d174d] pink-mono-num">
                    {remainingCount} makan
                  </strong>
                </>
              )}
            </p>
          </section>
        ) : (
          <section className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setHolDate(todayKey);
                setHolReason("");
                setHolidayOpen(true);
              }}
              className="pink-jelly-btn-primary pink-jelly-tap w-full inline-flex items-center justify-center gap-1.5 rounded-full py-3 text-xs font-semibold cursor-pointer"
            >
              <CalendarOff className="h-4 w-4" />
              Catat Hari Libur Masak (Kuota Aman)
            </button>

            {batchHolidays.length === 0 ? (
              <div className="pink-liquid-glass p-9 text-center text-sm text-[#6e425a]">
                Belum ada catatan libur masak di {activeBatch?.name}.
              </div>
            ) : (
              <div className="pink-liquid-glass overflow-hidden divide-y divide-pink-200/45">
                {batchHolidays.map((h) => (
                  <div
                    key={h.id}
                    className="px-4 py-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[13.5px] font-semibold text-[#2b1120]">
                        {formatIndoDateLong(h.holiday_date)}
                      </div>
                      <div className="text-xs text-[#6e425a] leading-relaxed">
                        {h.reason}
                      </div>
                      <div className="pt-1 text-[10.5px] text-[#9e6f88]">
                        Dicatat {actorFull(h.created_by)} ·{" "}
                        {formatAuditLogTime(h.created_at)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="pink-badge-safe rounded-full px-2.5 py-1 text-[10.5px] font-semibold whitespace-nowrap">
                        Aman
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteHoliday(h.id)}
                        aria-label="Hapus hari libur"
                        className="pink-jelly-btn-glass pink-jelly-tap rounded-full p-1.5 text-[#9e6f88] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* DETAIL BOTTOM SHEET — Full Menu Info + Komponen Gizi + Audit Log */}
      {detailSlot && (() => {
        const comps = parseMealComponents(detailSlot.notes);
        const showComps = hasMealComponents(comps);
        return (
        <div
          className="fixed inset-0 z-50 bg-[#2b1120]/35 flex items-end sm:items-center justify-center p-3 sm:p-4"
          onClick={() => setDetailSlotId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="pink-liquid-sheet pink-sheet-in w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            {/* Sheet Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="pink-badge-soft rounded-full px-2.5 py-0.5 text-xs font-bold pink-mono-num">
                  #{detailSlot.slot_number}
                </span>
                <span className="text-xs font-medium text-[#6e425a] truncate">
                  {activeBatch?.name || "Batch 1"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDetailSlotId(null)}
                aria-label="Tutup detail"
                className="pink-jelly-btn-glass pink-jelly-tap rounded-full p-2 text-[#6e425a] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Full Menu Name & Plain Notes */}
            <div className="space-y-1">
              <h3 className="text-lg font-semibold leading-snug text-[#2b1120]">
                {detailSlot.menu}
              </h3>
              {comps.plainNotes && (
                <p className="text-xs text-[#6e425a] leading-relaxed">
                  Catatan: {comps.plainNotes}
                </p>
              )}
            </div>

            {/* Optional Nutrition Components (Protein / Karbohidrat / Serat) */}
            {showComps && (
              <div className="pink-liquid-subcard px-3.5 py-2.5 space-y-1.5 text-xs">
                <div className="text-[10.5px] font-semibold text-[#9d174d]">
                  Komponen Menu
                </div>
                <div className="space-y-1">
                  {comps.protein && (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[#6e425a] shrink-0">Protein</span>
                      <span className="font-semibold text-[#2b1120] text-right">
                        {comps.protein}
                      </span>
                    </div>
                  )}
                  {comps.carbs && (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[#6e425a] shrink-0">Karbohidrat</span>
                      <span className="font-semibold text-[#2b1120] text-right">
                        {comps.carbs}
                      </span>
                    </div>
                  )}
                  {comps.fiber && (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[#6e425a] shrink-0">Serat / Sayur</span>
                      <span className="font-semibold text-[#2b1120] text-right">
                        {comps.fiber}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Schedule Grid */}
            <div className="grid grid-cols-2 gap-2">
              <div className="pink-liquid-subcard px-3 py-2.5">
                <div className="text-[10.5px] font-medium text-[#9e6f88]">
                  Hari &amp; Tanggal
                </div>
                <div className="mt-0.5 text-xs font-semibold text-[#2b1120]">
                  {formatIndoDateLong(detailSlot.meal_date)}
                </div>
              </div>
              <div className="pink-liquid-subcard px-3 py-2.5">
                <div className="text-[10.5px] font-medium text-[#9e6f88]">
                  Waktu Makan
                </div>
                <div className="mt-0.5 text-xs font-semibold text-[#9d174d]">
                  {detailSlot.meal_time}
                </div>
              </div>
            </div>

            {/* Direct Status Picker */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#6e425a]">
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
                        "pink-jelly-tap rounded-full py-2 text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1",
                        active
                          ? "pink-jelly-btn-primary"
                          : "pink-jelly-btn-glass text-[#6e425a]"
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

            {/* Audit Log Box (Siapa & Hari/Jam Ditambahkan) */}
            <div className="pink-liquid-subcard px-3.5 py-3 space-y-1.5 text-xs">
              <div className="text-[11px] font-semibold text-[#9d174d] flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                <span>Log Catatan</span>
              </div>
              <div className="flex items-start gap-2 text-[#2b1120]">
                <User className="h-3.5 w-3.5 text-[#9e6f88] mt-0.5 shrink-0" />
                <div className="min-w-0 leading-relaxed">
                  Ditambahkan oleh{" "}
                  <strong>{actorFull(detailSlot.created_by)}</strong>
                  <div className="text-[11px] text-[#6e425a]">
                    {formatAuditLogTime(detailSlot.created_at)}
                  </div>
                </div>
              </div>
              {isMeaningfullyUpdated(
                detailSlot.created_at,
                detailSlot.updated_at
              ) && (
                <div className="pt-1 border-t border-pink-200/50 text-[11px] text-[#6e425a]">
                  Terakhir diubah: {formatAuditLogTime(detailSlot.updated_at)}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => openEditSlot(detailSlot)}
                className="pink-jelly-btn-glass pink-jelly-tap inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-semibold text-[#2b1120] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5 text-[#db2777]" />
                Edit Menu
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSlot(detailSlot)}
                className="pink-jelly-btn-glass pink-jelly-tap inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-semibold text-[#be123c] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* MODAL: MANUAL ADD / EDIT MENU (Only mounted when open) */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#2b1120]/35 flex items-end sm:items-center justify-center p-3 sm:p-4"
          onClick={() => setManualOpen(false)}
        >
          <form
            onSubmit={handleManualSubmit}
            onClick={(e) => e.stopPropagation()}
            className="pink-liquid-sheet pink-sheet-in w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#2b1120]">
                {editingSlotId ? "Edit Menu" : "Tambah Menu"}
              </h3>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                aria-label="Tutup"
                className="pink-jelly-btn-glass pink-jelly-tap rounded-full p-2 text-[#6e425a] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-[#6e425a]">
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="pink-glass-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#6e425a]">
                  Waktu Makan
                </label>
                <select
                  value={formTime}
                  onChange={(e) => setFormTime(e.target.value as MealTime)}
                  className="pink-glass-input mt-1 w-full px-3 py-2 text-sm"
                >
                  {MEAL_TIMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#6e425a]">
                Nama Menu <span className="font-normal text-[#9e6f88]">(boleh kosong kalau isi rincian di bawah)</span>
              </label>
              <input
                type="text"
                autoFocus
                value={formMenu}
                onChange={(e) => setFormMenu(e.target.value)}
                placeholder="Contoh: Bihun rawon, singkong ayam"
                className="pink-glass-input mt-1 w-full px-3.5 py-2 text-sm"
              />
            </div>

            {/* Optional Nutrition Components — none required! */}
            <div className="pink-liquid-subcard p-3 space-y-2">
              <div className="text-[11px] font-semibold text-[#9d174d]">
                Rincian Menu <span className="font-normal text-[#9e6f88]">(opsional, tidak wajib isi semua)</span>
              </div>
              <div className="space-y-2">
                <div>
                  <label className="text-[10.5px] font-medium text-[#6e425a]">
                    Protein
                  </label>
                  <input
                    type="text"
                    value={formProtein}
                    onChange={(e) => setFormProtein(e.target.value)}
                    placeholder="Misal: Dada ayam, rawon, tempe, telur"
                    className="pink-glass-input mt-0.5 w-full px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-[#6e425a]">
                    Karbohidrat
                  </label>
                  <input
                    type="text"
                    value={formCarbs}
                    onChange={(e) => setFormCarbs(e.target.value)}
                    placeholder="Misal: Nasi merah, bihun, singkong, talas"
                    className="pink-glass-input mt-0.5 w-full px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-medium text-[#6e425a]">
                    Serat / Sayur
                  </label>
                  <input
                    type="text"
                    value={formFiber}
                    onChange={(e) => setFormFiber(e.target.value)}
                    placeholder="Misal: Brokoli kukus, selada air, lalapan"
                    className="pink-glass-input mt-0.5 w-full px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#6e425a]">
                Status
              </label>
              <div className="mt-1 grid grid-cols-3 gap-2">
                {MEAL_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFormStatus(st)}
                    className={cn(
                      "pink-jelly-tap rounded-full py-2 text-xs font-semibold cursor-pointer",
                      formStatus === st
                        ? "pink-jelly-btn-primary"
                        : "pink-jelly-btn-glass text-[#6e425a]"
                    )}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#6e425a]">
                Catatan (opsional)
              </label>
              <input
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Misal: tanpa pedas / ekstra sayur"
                className="pink-glass-input mt-1 w-full px-3.5 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submittingManual}
              className="pink-jelly-btn-primary pink-jelly-tap w-full inline-flex items-center justify-center gap-1.5 rounded-full py-3 text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {submittingManual && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingSlotId ? "Simpan Perubahan" : "Simpan Menu"}
            </button>
          </form>
        </div>
      )}

      {/* MODAL: ADD HOLIDAY (Only mounted when open) */}
      {holidayOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#2b1120]/35 flex items-end sm:items-center justify-center p-3 sm:p-4"
          onClick={() => setHolidayOpen(false)}
        >
          <form
            onSubmit={handleAddHoliday}
            onClick={(e) => e.stopPropagation()}
            className="pink-liquid-sheet pink-sheet-in w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#2b1120]">
                Catat Hari Libur Masak
              </h3>
              <button
                type="button"
                onClick={() => setHolidayOpen(false)}
                aria-label="Tutup"
                className="pink-jelly-btn-glass pink-jelly-tap rounded-full p-2 text-[#6e425a] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#6e425a]">
                Tanggal Libur
              </label>
              <input
                type="date"
                required
                value={holDate}
                onChange={(e) => setHolDate(e.target.value)}
                className="pink-glass-input mt-1 w-full px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#6e425a]">
                Keterangan
              </label>
              <input
                type="text"
                value={holReason}
                onChange={(e) => setHolReason(e.target.value)}
                placeholder="Contoh: Libur masak (kuota tidak berkurang)"
                className="pink-glass-input mt-1 w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              className="pink-jelly-btn-primary pink-jelly-tap w-full rounded-full py-3 text-sm font-semibold cursor-pointer"
            >
              Simpan Hari Libur
            </button>
          </form>
        </div>
      )}

      {/* TOAST */}
      {toast && (
        <div className="pink-jelly-btn-primary pink-sheet-in fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full px-5 py-2.5 text-xs font-semibold whitespace-nowrap max-w-[92vw] truncate">
          {toast}
        </div>
      )}
    </div>
  );
}

"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarOff,
  Check,
  CheckCircle2,
  Circle,
  Edit3,
  Heart,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  JELLY_GENTLE,
  JELLY_POP,
  JELLY_SPRING,
  JELLY_TAB_SLIDE,
  jellyButtonProps,
  jellyCardHoverProps,
  jellyPillProps,
  jellyTileProps,
  staggerJellyTransition,
} from "@/lib/jelly";
import { blobToDataUrl, extractBase64FromDataUrl } from "@/lib/media/compress";
import type {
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

function formatIndoDateWithDay(dateStr: string | null): string {
  if (!dateStr) return "Tanggal belum diisi";
  const d = new Date(`${dateStr}T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

/** Layer 1: Ambient Sunlit Full-Pink Pastel Refraction Orbs */
function PinkLiquidBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none"
    >
      <div
        className="pink-orb-float-a absolute -top-28 -left-24 w-[480px] h-[480px] rounded-full blur-[95px]"
        style={{
          background:
            "radial-gradient(circle, var(--pink-orb-1), transparent 70%)",
        }}
      />
      <div
        className="pink-orb-float-b absolute top-14 -right-24 w-[460px] h-[460px] rounded-full blur-[95px]"
        style={{
          background:
            "radial-gradient(circle, var(--pink-orb-2), transparent 70%)",
        }}
      />
      <div
        className="pink-orb-float-c absolute bottom-10 left-1/3 w-[520px] h-[420px] rounded-full blur-[105px]"
        style={{
          background:
            "radial-gradient(circle, var(--pink-orb-3), var(--pink-orb-3-sec) 55%, transparent 75%)",
        }}
      />
    </div>
  );
}

export function PinkMealPrepPortal({ portalToken }: { portalToken: string }) {
  const apiUrl = `/api/meal-prep/portal/${encodeURIComponent(portalToken)}`;
  const todayKey = getWIBParts(new Date()).dateKey;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [catererName, setCatererName] = useState("Cece Marlika");
  const [batches, setBatches] = useState<MealPrepBatch[]>([]);
  const [slots, setSlots] = useState<MealPrepSlot[]>([]);
  const [holidays, setHolidays] = useState<MealPrepHoliday[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [activeTab, setActiveTab] = useState<"menu" | "libur">("menu");
  const [toast, setToast] = useState<string | null>(null);

  // Voice & AI Quick Input
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [parsingVoice, setParsingVoice] = useState(false);
  const [showVoiceText, setShowVoiceText] = useState(false);
  const [voiceQuickText, setVoiceQuickText] = useState("");
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [draftSlots, setDraftSlots] = useState<MealPrepVoiceDraftSlot[]>([]);
  const [draftHolidays, setDraftHolidays] = useState<
    MealPrepVoiceDraftHoliday[]
  >([]);
  const [savingDrafts, setSavingDrafts] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Modals (Manual Add/Edit, Holiday, New Batch)
  const [manualOpen, setManualOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(todayKey);
  const [formTime, setFormTime] = useState<MealTime>("Siang");
  const [formMenu, setFormMenu] = useState("");
  const [formStatus, setFormStatus] = useState<MealStatus>("Belum");
  const [formNotes, setFormNotes] = useState("");
  const [submittingManual, setSubmittingManual] = useState(false);

  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holDate, setHolDate] = useState(todayKey);
  const [holReason, setHolReason] = useState("");

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [newBatchName, setNewBatchName] = useState("");
  const [newBatchPeriod, setNewBatchPeriod] = useState("");
  const [newBatchQuota, setNewBatchQuota] = useState(14);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3400);
  }, []);

  const applyPayload = useCallback(
    (data: {
      caterer_name?: string;
      batches?: MealPrepBatch[];
      slots?: MealPrepSlot[];
      holidays?: MealPrepHoliday[];
    }) => {
      if (data.caterer_name) setCatererName(data.caterer_name);
      const nextBatches = data.batches || [];
      setBatches(nextBatches);
      setSlots(data.slots || []);
      setHolidays(data.holidays || []);
      setSelectedBatchId((prev) => {
        if (prev && nextBatches.some((b) => b.id === prev)) return prev;
        const act = nextBatches.find((b) => b.is_active) || nextBatches[0];
        return act?.id || "";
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
        throw new Error(data.error || "Link Meal Prep tidak ditemukan.");
      }
      applyPayload(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Gagal memuat portal Meal Prep."
      );
    } finally {
      setLoading(false);
    }
  }, [apiUrl, applyPayload]);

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

  const totalQuota = activeBatch?.total_quota || 14;
  const usedCount = batchSlots.length;
  const remainingCount = Math.max(0, totalQuota - usedCount);
  const progressPct = Math.min(100, Math.round((usedCount / totalQuota) * 100));

  // === VOICE INPUT & GEMINI PARSER ===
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
        body: JSON.stringify({ ...params, portalToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memproses suara.");
      setVoiceTranscript(data.transcript || "");
      setDraftSlots(data.slots || []);
      setDraftHolidays(data.holidays || []);
      if (
        (!data.slots || data.slots.length === 0) &&
        (!data.holidays || data.holidays.length === 0)
      ) {
        showToast("Belum ada menu terdeteksi — coba ucapkan sedikit lebih jelas.");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memproses suara.");
    } finally {
      setParsingVoice(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast("Browser tidak mendukung rekam suara. Pastikan pakai Safari/Chrome terbaru.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime =
        typeof MediaRecorder.isTypeSupported === "function"
          ? MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
              ? "audio/webm;codecs=opus"
              : MediaRecorder.isTypeSupported("audio/webm")
                ? "audio/webm"
                : ""
          : "";

      let recorder: MediaRecorder;
      try {
        recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        setRecording(false);
        setRecordSec(0);
        const actualMime = (
          recorder.mimeType ||
          preferredMime ||
          "audio/mp4"
        )
          .split(";")[0]
          .trim();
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
      recorder.start(250); // Timeslice ensures reliable chunk flushing on iOS Safari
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
    setSavingDrafts(true);
    try {
      if (draftSlots.length > 0) {
        await runAction({
          action: "add_slots",
          batch_id: activeBatch.id,
          slots: draftSlots,
        });
      }
      if (draftHolidays.length > 0) {
        await runAction({
          action: "add_holidays",
          batch_id: activeBatch.id,
          holidays: draftHolidays,
        });
      }
      const total = draftSlots.length + draftHolidays.length;
      setDraftSlots([]);
      setDraftHolidays([]);
      setVoiceTranscript(null);
      setVoiceQuickText("");
      setShowVoiceText(false);
      showToast(`Tersimpan ${total} catatan ke ${activeBatch.name}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSavingDrafts(false);
    }
  };

  // === SLOT ACTIONS ===
  const openManualAdd = () => {
    setEditingSlotId(null);
    setFormDate(todayKey);
    setFormTime("Siang");
    setFormMenu("");
    setFormStatus("Belum");
    setFormNotes("");
    setManualOpen(true);
  };

  const openEditSlot = (slot: MealPrepSlot) => {
    setEditingSlotId(slot.id);
    setFormDate(slot.meal_date || todayKey);
    setFormTime(slot.meal_time);
    setFormMenu(slot.menu);
    setFormStatus(slot.status);
    setFormNotes(slot.notes || "");
    setManualOpen(true);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch || !formMenu.trim()) return;
    setSubmittingManual(true);
    try {
      if (editingSlotId) {
        await runAction(
          {
            action: "update_slot",
            slot_id: editingSlotId,
            meal_date: formDate,
            meal_time: formTime,
            menu: formMenu.trim(),
            status: formStatus,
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
                menu: formMenu.trim(),
                status: formStatus,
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

  const handleCycleStatus = async (slot: MealPrepSlot) => {
    const next = NEXT_STATUS[slot.status];
    setSlots((prev) =>
      prev.map((s) => (s.id === slot.id ? { ...s, status: next } : s))
    );
    try {
      await runAction({ action: "update_slot", slot_id: slot.id, status: next });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal ubah status.");
      fetchData();
    }
  };

  const handleToggleDone = async (slot: MealPrepSlot) => {
    const nextDone = !slot.is_done;
    setSlots((prev) =>
      prev.map((s) => (s.id === slot.id ? { ...s, is_done: nextDone } : s))
    );
    try {
      await runAction({
        action: "update_slot",
        slot_id: slot.id,
        is_done: nextDone,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal update.");
      fetchData();
    }
  };

  const handleDeleteSlot = async (slot: MealPrepSlot) => {
    if (!confirm(`Hapus menu #${slot.slot_number} "${slot.menu}"?`)) return;
    await runAction(
      { action: "delete_slot", slot_id: slot.id },
      "Menu dihapus."
    );
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch || !holDate) return;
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
      "Libur masak dicatat — Kuota Aman!"
    );
    setHolReason("");
    setHolidayOpen(false);
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBatchName.trim()) return;
    await runAction(
      {
        action: "create_batch",
        name: newBatchName.trim(),
        period_label: newBatchPeriod.trim(),
        total_quota: newBatchQuota,
      },
      `${newBatchName.trim()} berhasil dibuat!`
    );
    setBatchModalOpen(false);
  };

  const formatTimer = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  if (loading) {
    return (
      <div className="pink-liquid-portal flex items-center justify-center px-5">
        <PinkLiquidBackdrop />
        <div className="pink-liquid-glass px-7 py-5 text-sm font-medium text-[#6e425a]">
          <span className="relative z-10 inline-flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#ec4899]" />
            Menyiapkan Meal Prep Paiz...
          </span>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="pink-liquid-portal flex items-center justify-center px-5">
        <PinkLiquidBackdrop />
        <div className="pink-liquid-glass max-w-sm w-full p-7 text-center">
          <div className="relative z-10 space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full pink-badge-soft">
              <Utensils className="h-5 w-5" />
            </div>
            <h1 className="text-lg font-semibold text-[#2b1120]">
              Link Tidak Aktif
            </h1>
            <p className="text-sm text-[#6e425a] leading-relaxed">{loadError}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pink-liquid-portal">
      <PinkLiquidBackdrop />

      {/* STICKY FROSTED PINK LIQUID NAVBAR (Single-Line Mobile Safe) */}
      <header className="pink-liquid-nav sticky top-0 z-30 h-16">
        <div className="max-w-xl mx-auto h-full px-3.5 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <motion.div
              {...jellyPillProps}
              className="pink-jelly-btn-primary h-9 w-9 rounded-full flex items-center justify-center shrink-0"
            >
              <Utensils className="relative z-10 h-4 w-4 text-white" />
            </motion.div>
            <div className="min-w-0">
              <div className="truncate text-[14px] sm:text-[15px] font-semibold tracking-tight text-[#2b1120] leading-tight">
                Meal Prep Paiz
              </div>
              <div className="truncate text-[11px] text-[#6e425a] inline-flex items-center gap-1 max-w-full">
                <Heart className="h-2.5 w-2.5 fill-[#ec4899] text-[#ec4899] shrink-0" />
                <span className="truncate">{catererName}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={activeBatch?.id || ""}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              aria-label="Pilih Batch"
              className="pink-jelly-btn-glass rounded-full px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#2b1120] whitespace-nowrap shrink-0 cursor-pointer focus:outline-none max-w-[104px] sm:max-w-none"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <motion.button
              type="button"
              {...jellyButtonProps}
              aria-label="Buat Batch Baru"
              title="Buat Batch Baru"
              onClick={() => {
                setNewBatchName(`Batch ${batches.length + 1}`);
                setNewBatchPeriod(`Mulai ${formatIndoDateWithDay(todayKey)}`);
                setNewBatchQuota(14);
                setBatchModalOpen(true);
              }}
              className="pink-jelly-btn-glass inline-flex items-center justify-center gap-1 rounded-full h-8 w-8 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#db2777]" />
              <span className="hidden sm:inline">Batch Baru</span>
            </motion.button>
          </div>
        </div>
      </header>

      {/* MAIN BREATHING CANVAS */}
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-20 space-y-5">
        {/* 1. CALM HERO LIQUID GLASS CARD (Quota + Voice & Manual) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={JELLY_GENTLE}
          whileHover={jellyCardHoverProps.whileHover}
          className="pink-liquid-glass p-5 sm:p-6"
        >
          <div className="relative z-10 space-y-4">
            {/* Hero Title Row */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] leading-tight text-[#2b1120]">
                  {activeBatch?.name || "Batch 1"}
                </h1>
                {activeBatch?.period_label && (
                  <p className="mt-0.5 text-xs sm:text-[13px] text-[#6e425a] truncate">
                    {activeBatch.period_label}
                  </p>
                )}
              </div>
              <span className="pink-badge-soft rounded-full px-3 py-1 text-xs font-semibold pink-mono-num whitespace-nowrap shrink-0">
                {usedCount}/{totalQuota} · {progressPct}%
              </span>
            </div>

            {/* 3 Pillowy Liquid Subcard Stat Cushions (Perfectly aligned on 360px+) */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={staggerJellyTransition(0)}
                whileHover={jellyTileProps.whileHover}
                whileTap={jellyTileProps.whileTap}
                className="pink-liquid-subcard px-2.5 py-3 sm:p-3.5 text-center flex flex-col justify-between"
              >
                <div className="text-[11px] font-medium text-[#6e425a] whitespace-nowrap">
                  Kuota
                </div>
                <div className="mt-1 text-xl sm:text-2xl font-bold pink-mono-num text-[#2b1120]">
                  {totalQuota}
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={staggerJellyTransition(1)}
                whileHover={jellyTileProps.whileHover}
                whileTap={jellyTileProps.whileTap}
                className="pink-liquid-subcard px-2.5 py-3 sm:p-3.5 text-center flex flex-col justify-between"
              >
                <div className="text-[11px] font-medium text-[#6e425a] whitespace-nowrap">
                  Dimasak
                </div>
                <div className="mt-1 text-xl sm:text-2xl font-bold pink-mono-num text-[#be185d]">
                  {usedCount}
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={staggerJellyTransition(2)}
                whileHover={jellyTileProps.whileHover}
                whileTap={jellyTileProps.whileTap}
                className="pink-liquid-subcard px-2.5 py-3 sm:p-3.5 text-center flex flex-col justify-between"
                style={{
                  background:
                    "linear-gradient(155deg, rgba(255,255,255,0.88) 0%, rgba(252,216,235,0.74) 100%)",
                }}
              >
                <div className="text-[11px] font-semibold text-[#9d174d] whitespace-nowrap">
                  Sisa
                </div>
                <div className="mt-1 text-xl sm:text-2xl font-bold pink-mono-num text-[#db2777]">
                  {remainingCount}
                </div>
              </motion.div>
            </div>

            {/* Glossy Pink Liquid Progress Bar */}
            <div className="pink-liquid-well h-2.5 w-full rounded-full p-0.5 overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${progressPct}%` }}
                transition={JELLY_GENTLE}
                className="h-full rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, #f986c0 0%, #ec4899 55%, #db2777 100%)",
                  boxShadow: "0 2px 10px rgba(236, 72, 153, 0.45)",
                }}
              />
            </div>

            {/* Primary Interactive Bar (Only 2 big, effortless buttons!) */}
            <div className="space-y-2.5 pt-0.5">
              {recording ? (
                <div className="pink-liquid-subcard p-3.5 flex items-center justify-between gap-3 border-rose-300">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-3 w-3 rounded-full bg-[#e11d48] animate-pulse shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#9f1239]">
                        Merekam{" "}
                        <span className="pink-mono-num">
                          {formatTimer(recordSec)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6e425a] truncate">
                        Sebut tanggal, siang/malam, & menu
                      </div>
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    {...jellyButtonProps}
                    onClick={stopVoiceRecording}
                    className="pink-jelly-btn-recording inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <Square className="h-3.5 w-3.5 fill-current" />
                      Selesai
                    </span>
                  </motion.button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <motion.button
                    type="button"
                    disabled={parsingVoice}
                    {...jellyButtonProps}
                    onClick={startVoiceRecording}
                    className="pink-jelly-btn-primary inline-flex items-center justify-center gap-2 rounded-full px-3 py-3.5 text-[13.5px] sm:text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60 min-h-[48px]"
                  >
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {parsingVoice ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Proses...
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4" />
                          Input Suara
                        </>
                      )}
                    </span>
                  </motion.button>

                  <motion.button
                    type="button"
                    {...jellyButtonProps}
                    onClick={openManualAdd}
                    className="pink-jelly-btn-glass inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-3.5 text-[13.5px] sm:text-sm font-semibold whitespace-nowrap cursor-pointer min-h-[48px]"
                  >
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <Plus className="h-4 w-4 text-[#db2777]" />
                      Input Manual
                    </span>
                  </motion.button>
                </div>
              )}

              {/* Subtle 1-line helper for typing free-form AI */}
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowVoiceText((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#831843]/85 hover:text-[#db2777] py-1 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#ec4899]" />
                  <span>
                    {showVoiceText ? "Tutup ketik cepat" : "Atau ketik bebas di sini"}
                  </span>
                </button>
              </div>

              <AnimatePresence>
                {showVoiceText && (
                  <motion.form
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={JELLY_GENTLE}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!voiceQuickText.trim() || parsingVoice) return;
                      await parseWithAI({ text: voiceQuickText.trim() });
                    }}
                    className="overflow-hidden"
                  >
                    <div className="pink-liquid-well flex items-center gap-2 rounded-full p-1.5 pl-4">
                      <input
                        type="text"
                        value={voiceQuickText}
                        onChange={(e) => setVoiceQuickText(e.target.value)}
                        placeholder="Besok siang ayam panggang, malam sup..."
                        className="flex-1 bg-transparent text-xs text-[#2b1120] placeholder:text-[#9e6f88] focus:outline-none min-w-0"
                      />
                      <motion.button
                        type="submit"
                        disabled={parsingVoice || !voiceQuickText.trim()}
                        {...jellyPillProps}
                        className="pink-jelly-btn-primary rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                      >
                        <span className="relative z-10">Rapikan</span>
                      </motion.button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.section>

        {/* AI VOICE / TEXT PREVIEW STAGING CARD */}
        <AnimatePresence>
          {(draftSlots.length > 0 || draftHolidays.length > 0) && (
            <motion.section
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -8 }}
              transition={JELLY_POP}
              className="pink-liquid-glass p-5"
            >
              <div className="relative z-10 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#9d174d]">
                    <Sparkles className="h-4 w-4 text-[#ec4899]" />
                    <span>
                      Cek Hasil ({draftSlots.length + draftHolidays.length} item)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSlots([]);
                      setDraftHolidays([]);
                      setVoiceTranscript(null);
                    }}
                    className="text-xs font-medium text-[#6e425a] hover:text-[#be123c] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>

                {voiceTranscript && (
                  <div className="pink-liquid-subcard px-3.5 py-2.5 text-xs italic text-[#6e425a]">
                    &ldquo;{voiceTranscript}&rdquo;
                  </div>
                )}

                <div className="space-y-2.5">
                  {draftSlots.map((d, idx) => (
                    <div
                      key={d.temp_id}
                      className="pink-liquid-subcard p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#6e425a]">
                          {formatIndoDateWithDay(d.meal_date)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftSlots((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="p-1 text-[#9e6f88] hover:text-[#be123c] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={d.menu}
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
                          type="date"
                          value={d.meal_date}
                          onChange={(e) =>
                            setDraftSlots((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? { ...x, meal_date: e.target.value }
                                  : x
                              )
                            )
                          }
                          className="pink-glass-input px-2 py-1.5 text-[11px] pink-mono-num"
                        />
                        <select
                          value={d.meal_time}
                          onChange={(e) =>
                            setDraftSlots((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      meal_time: e.target.value as MealTime,
                                    }
                                  : x
                              )
                            )
                          }
                          className="pink-glass-input px-2 py-1.5 text-xs font-medium"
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
                                  ? {
                                      ...x,
                                      status: e.target.value as MealStatus,
                                    }
                                  : x
                              )
                            )
                          }
                          className="pink-glass-input px-2 py-1.5 text-xs font-medium"
                        >
                          {MEAL_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}

                  {draftHolidays.map((h, idx) => (
                    <div
                      key={h.temp_id}
                      className="pink-liquid-subcard p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="pink-badge-safe rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                          Libur Masak · Kuota Aman
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftHolidays((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="p-1 text-[#9e6f88] hover:text-[#be123c] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="date"
                          value={h.holiday_date}
                          onChange={(e) =>
                            setDraftHolidays((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? { ...x, holiday_date: e.target.value }
                                  : x
                              )
                            )
                          }
                          className="pink-glass-input px-2.5 py-1.5 text-xs pink-mono-num"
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
                          className="pink-glass-input flex-1 px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <motion.button
                  type="button"
                  disabled={savingDrafts}
                  {...jellyButtonProps}
                  onClick={handleSaveDrafts}
                  className="pink-jelly-btn-primary w-full inline-flex items-center justify-center gap-2 rounded-full py-3.5 text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {savingDrafts ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    Simpan ke Daftar
                  </span>
                </motion.button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* 2. CALM SLIDING LIQUID TAB BAR (Full-width centered on mobile) */}
        <div className="flex justify-center sm:justify-start">
          <div className="pink-liquid-well grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-full w-full sm:w-auto">
            {(
              [
                {
                  id: "menu",
                  shortLabel: `Menu (${usedCount}/${totalQuota})`,
                  fullLabel: `Daftar Menu (${usedCount}/${totalQuota})`,
                },
                {
                  id: "libur",
                  shortLabel: `Libur (${batchHolidays.length})`,
                  fullLabel: `Libur Masak (${batchHolidays.length})`,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <motion.button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  whileTap={{ scaleX: 1.05, scaleY: 0.92 }}
                  transition={JELLY_SPRING}
                  className={cn(
                    "relative px-4 py-2.5 rounded-full text-[13px] font-semibold cursor-pointer transition-colors whitespace-nowrap text-center",
                    active ? "text-[#2b1120]" : "text-[#6e425a] hover:text-[#2b1120]"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="cece-pink-tab-bubble"
                      transition={JELLY_TAB_SLIDE}
                      className="pink-liquid-tab-bubble absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10 sm:hidden">{tab.shortLabel}</span>
                  <span className="relative z-10 hidden sm:inline">
                    {tab.fullLabel}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* 3. TAB CONTENT */}
        <AnimatePresence mode="wait">
          {activeTab === "menu" ? (
            <motion.section
              key="tab-menu"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={JELLY_GENTLE}
              className="space-y-3"
            >
              {batchSlots.length === 0 ? (
                <div className="pink-liquid-glass p-10 text-center">
                  <div className="relative z-10 text-sm text-[#6e425a] leading-relaxed">
                    Belum ada menu di {activeBatch?.name}.<br />
                    Tap <strong className="text-[#2b1120]">Input Suara</strong>{" "}
                    atau <strong className="text-[#2b1120]">Input Manual</strong>{" "}
                    di atas ya!
                  </div>
                </div>
              ) : (
                batchSlots.map((slot, idx) => (
                  <motion.div
                    key={slot.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={staggerJellyTransition(Math.min(idx, 8), 0.03)}
                    whileHover={jellyCardHoverProps.whileHover}
                    className="pink-liquid-glass p-4 sm:p-4.5"
                  >
                    <div className="relative z-10 space-y-2.5">
                      {/* Clean Top Meta Line */}
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <motion.button
                            type="button"
                            {...jellyPillProps}
                            onClick={() => handleToggleDone(slot)}
                            aria-label="Tandai selesai"
                            className="shrink-0 cursor-pointer"
                          >
                            {slot.is_done ? (
                              <CheckCircle2 className="h-5 w-5 text-[#ec4899] fill-[#fce7f3]" />
                            ) : (
                              <Circle className="h-5 w-5 text-[#c084a4]" />
                            )}
                          </motion.button>
                          <span className="truncate font-medium text-[#6e425a]">
                            {formatIndoDateWithDay(slot.meal_date)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="rounded-full bg-white/80 border border-white px-2.5 py-0.5 text-[11px] font-semibold text-[#9d174d]">
                            {slot.meal_time}
                          </span>
                          <span className="pink-badge-soft rounded-full px-2 py-0.5 text-[11px] font-bold pink-mono-num">
                            #{slot.slot_number}
                          </span>
                        </div>
                      </div>

                      {/* Generous, Uncluttered Menu Title */}
                      <div className="pl-7 text-[15px] sm:text-[15.5px] font-semibold leading-snug text-[#2b1120]">
                        {slot.menu}
                      </div>

                      {slot.notes && (
                        <p className="pl-7 text-xs text-[#6e425a]">
                          {slot.notes}
                        </p>
                      )}

                      {/* Clean Bottom Action Row */}
                      <div className="pl-7 pt-1 flex items-center justify-between gap-2">
                        <motion.button
                          type="button"
                          {...jellyPillProps}
                          onClick={() => handleCycleStatus(slot)}
                          title="Tap untuk ganti status"
                          className={cn(
                            "rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap",
                            STATUS_BADGE_CLASS[slot.status]
                          )}
                        >
                          {slot.status}
                        </motion.button>

                        <div className="flex items-center gap-1.5">
                          <motion.button
                            type="button"
                            {...jellyPillProps}
                            onClick={() => openEditSlot(slot)}
                            aria-label="Edit menu"
                            className="pink-jelly-btn-glass rounded-full p-2 text-[#6e425a] hover:text-[#2b1120] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </motion.button>
                          <motion.button
                            type="button"
                            {...jellyPillProps}
                            onClick={() => handleDeleteSlot(slot)}
                            aria-label="Hapus menu"
                            className="pink-jelly-btn-glass rounded-full p-2 text-[#9e6f88] hover:text-[#be123c] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </motion.button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))
              )}

              {remainingCount > 0 && (
                <p className="text-center text-xs text-[#6e425a] pt-2">
                  Sisa{" "}
                  <strong className="text-[#9d174d] pink-mono-num">
                    {remainingCount} makan
                  </strong>{" "}
                  lagi di {activeBatch?.name}.
                </p>
              )}
            </motion.section>
          ) : (
            <motion.section
              key="tab-libur"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={JELLY_GENTLE}
              className="space-y-3"
            >
              <motion.button
                type="button"
                {...jellyButtonProps}
                onClick={() => {
                  setHolDate(todayKey);
                  setHolReason("");
                  setHolidayOpen(true);
                }}
                className="pink-jelly-btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-full py-3 text-xs font-semibold cursor-pointer"
              >
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <CalendarOff className="h-4 w-4" />
                  Catat Hari Libur Masak (Kuota Aman)
                </span>
              </motion.button>

              {batchHolidays.length === 0 ? (
                <div className="pink-liquid-glass p-10 text-center">
                  <div className="relative z-10 text-sm text-[#6e425a]">
                    Belum ada catatan libur masak di {activeBatch?.name}.
                  </div>
                </div>
              ) : (
                batchHolidays.map((h) => (
                  <div key={h.id} className="pink-liquid-glass p-4">
                    <div className="relative z-10 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#2b1120]">
                          {formatIndoDateWithDay(h.holiday_date)}
                        </div>
                        <div className="text-xs text-[#6e425a] mt-0.5 leading-relaxed">
                          {h.reason}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="pink-badge-safe rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap">
                          Kuota Aman
                        </span>
                        <motion.button
                          type="button"
                          {...jellyPillProps}
                          onClick={async () => {
                            if (!confirm("Hapus catatan libur masak ini?"))
                              return;
                            await runAction(
                              { action: "delete_holiday", holiday_id: h.id },
                              "Catatan libur dihapus."
                            );
                          }}
                          className="pink-jelly-btn-glass rounded-full p-2 text-[#9e6f88] hover:text-[#be123c] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </motion.button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      {/* BOUNCY LIQUID MODAL — MANUAL ADD / EDIT MENU */}
      <AnimatePresence>
        {manualOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setManualOpen(false)}
            className="fixed inset-0 z-50 bg-[#2b1120]/25 backdrop-blur-[10px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.88, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 12 }}
              transition={JELLY_POP}
              onSubmit={handleManualSubmit}
              onClick={(e) => e.stopPropagation()}
              className="pink-liquid-glass w-full max-w-md p-6"
              style={{
                background:
                  "linear-gradient(155deg, rgba(255,255,255,0.92) 0%, rgba(255,237,246,0.86) 60%, rgba(253,222,238,0.90) 100%)",
              }}
            >
              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#2b1120]">
                    {editingSlotId ? "Edit Menu Makanan" : "Tambah Menu Makanan"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setManualOpen(false)}
                    className="pink-jelly-btn-glass rounded-full p-1.5 text-[#6e425a] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6e425a] mb-1.5">
                    Tanggal ({formatIndoDateWithDay(formDate)})
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="pink-glass-input w-full px-3.5 py-2.5 text-sm pink-mono-num"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6e425a] mb-1.5">
                    Waktu Makan
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {MEAL_TIMES.map((t) => (
                      <motion.button
                        key={t}
                        type="button"
                        {...jellyPillProps}
                        onClick={() => setFormTime(t)}
                        className={cn(
                          "rounded-full py-2 text-xs font-semibold cursor-pointer",
                          formTime === t
                            ? "pink-jelly-btn-primary"
                            : "pink-jelly-btn-glass"
                        )}
                      >
                        <span className="relative z-10">{t}</span>
                      </motion.button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6e425a] mb-1.5">
                    Menu Makanan
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={formMenu}
                    onChange={(e) => setFormMenu(e.target.value)}
                    placeholder="Contoh: Dada ayam panggang, tumis buncis, nasi merah"
                    className="pink-glass-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6e425a] mb-1.5">
                    Status
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {MEAL_STATUSES.map((st) => (
                      <motion.button
                        key={st}
                        type="button"
                        {...jellyPillProps}
                        onClick={() => setFormStatus(st)}
                        className={cn(
                          "rounded-full py-2 text-xs font-semibold cursor-pointer",
                          formStatus === st
                            ? "pink-jelly-btn-primary"
                            : "pink-jelly-btn-glass"
                        )}
                      >
                        <span className="relative z-10">{st}</span>
                      </motion.button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Catatan tambahan (opsional)"
                  className="pink-glass-input w-full px-3.5 py-2 text-xs"
                />

                <motion.button
                  type="submit"
                  disabled={submittingManual}
                  {...jellyButtonProps}
                  className="pink-jelly-btn-primary w-full rounded-full py-3.5 text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  <span className="relative z-10">
                    {submittingManual ? "Menyimpan..." : "Simpan Menu"}
                  </span>
                </motion.button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* BOUNCY LIQUID MODAL — ADD HOLIDAY */}
      <AnimatePresence>
        {holidayOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setHolidayOpen(false)}
            className="fixed inset-0 z-50 bg-[#2b1120]/25 backdrop-blur-[10px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.88, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 12 }}
              transition={JELLY_POP}
              onSubmit={handleAddHoliday}
              onClick={(e) => e.stopPropagation()}
              className="pink-liquid-glass w-full max-w-md p-6"
              style={{
                background:
                  "linear-gradient(155deg, rgba(255,255,255,0.92) 0%, rgba(255,237,246,0.86) 60%, rgba(253,222,238,0.90) 100%)",
              }}
            >
              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#2b1120]">
                    Catat Libur Masak (Kuota Aman)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setHolidayOpen(false)}
                    className="pink-jelly-btn-glass rounded-full p-1.5 text-[#6e425a] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  type="date"
                  required
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                  className="pink-glass-input w-full px-3.5 py-2.5 text-sm pink-mono-num"
                />
                <input
                  type="text"
                  required
                  value={holReason}
                  onChange={(e) => setHolReason(e.target.value)}
                  placeholder="Alasan (contoh: Libur masak — acara keluarga / kampus)"
                  className="pink-glass-input w-full px-3.5 py-2.5 text-sm"
                />
                <motion.button
                  type="submit"
                  {...jellyButtonProps}
                  className="pink-jelly-btn-primary w-full rounded-full py-3 text-sm font-semibold cursor-pointer"
                >
                  <span className="relative z-10">Simpan Hari Libur</span>
                </motion.button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* BOUNCY LIQUID MODAL — NEW BATCH */}
      <AnimatePresence>
        {batchModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setBatchModalOpen(false)}
            className="fixed inset-0 z-50 bg-[#2b1120]/25 backdrop-blur-[10px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.88, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 12 }}
              transition={JELLY_POP}
              onSubmit={handleCreateBatch}
              onClick={(e) => e.stopPropagation()}
              className="pink-liquid-glass w-full max-w-md p-6"
              style={{
                background:
                  "linear-gradient(155deg, rgba(255,255,255,0.92) 0%, rgba(255,237,246,0.86) 60%, rgba(253,222,238,0.90) 100%)",
              }}
            >
              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#2b1120]">
                    Buat Batch Baru
                  </h2>
                  <button
                    type="button"
                    onClick={() => setBatchModalOpen(false)}
                    className="pink-jelly-btn-glass rounded-full p-1.5 text-[#6e425a] cursor-pointer"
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
                  className="pink-glass-input w-full px-3.5 py-2.5 text-sm"
                />
                <input
                  type="text"
                  value={newBatchPeriod}
                  onChange={(e) => setNewBatchPeriod(e.target.value)}
                  placeholder="Periode (contoh: Mulai 20 Des 2026)"
                  className="pink-glass-input w-full px-3.5 py-2.5 text-xs"
                />
                <div>
                  <label className="block text-xs font-medium text-[#6e425a] mb-1">
                    Total Kuota Makan
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    required
                    value={newBatchQuota}
                    onChange={(e) =>
                      setNewBatchQuota(Number(e.target.value || 14))
                    }
                    className="pink-glass-input w-full px-3.5 py-2.5 text-sm pink-mono-num"
                  />
                </div>
                <motion.button
                  type="submit"
                  {...jellyButtonProps}
                  className="pink-jelly-btn-primary w-full rounded-full py-3 text-sm font-semibold cursor-pointer"
                >
                  <span className="relative z-10">Buat & Aktifkan Batch</span>
                </motion.button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FLOATING LIQUID TOAST */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            transition={JELLY_POP}
            className="pink-liquid-glass fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-5 py-3 text-xs font-semibold text-[#9d174d] whitespace-nowrap"
          >
            <span className="relative z-10">{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

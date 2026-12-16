import type { Metadata, Viewport } from "next";
import { PinkMealPrepPortal } from "@/components/meal-prep/PinkMealPrepPortal";
import {
  fetchMealPrepWorkspace,
  resolveMealPrepPortalToken,
} from "@/lib/meal-prep/server";
import type {
  MealPrepBatch,
  MealPrepHoliday,
  MealPrepSlot,
} from "@/lib/meal-prep/types";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import "../pink-liquid.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Meal Prep Paiz — Cece Marlika",
  description:
    "Portal Meal Prep super ringan dengan input suara & manual khusus Cece Marlika.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Meal Prep Paiz",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#fde8f2",
};

interface InitialPortalPayload {
  caterer_name: string;
  batches: MealPrepBatch[];
  slots: MealPrepSlot[];
  holidays: MealPrepHoliday[];
}

export default async function CatererMealPrepPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  let initialData: InitialPortalPayload | null = null;
  let initialError: string | null = null;

  try {
    const admin = createSupabaseAdminClient();
    if (!admin) {
      initialError = "Database belum dikonfigurasi.";
    } else {
      const resolved = await resolveMealPrepPortalToken(admin, token);
      if (!resolved) {
        initialError = "Link Meal Prep tidak valid atau sedang dinonaktifkan.";
      } else {
        const ws = await fetchMealPrepWorkspace(admin, resolved.userId);
        initialData = {
          caterer_name: ws.settings.caterer_name,
          batches: ws.batches,
          slots: ws.slots,
          holidays: ws.holidays,
        };
      }
    }
  } catch (err) {
    initialError =
      err instanceof Error ? err.message : "Gagal memuat portal Meal Prep.";
  }

  return (
    <PinkMealPrepPortal
      portalToken={token}
      initialData={initialData}
      initialError={initialError}
    />
  );
}

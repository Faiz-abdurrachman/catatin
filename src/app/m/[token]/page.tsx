import type { Metadata } from "next";
import { MealPrepWorkspace } from "@/components/meal-prep/MealPrepWorkspace";

export const metadata: Metadata = {
  title: "Meal Prep Paiz — Cece Marlika",
  description:
    "Portal minimalis catat menu Meal Prep harian dengan input suara & manual.",
};

export default async function CatererMealPrepPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <MealPrepWorkspace mode="portal" portalToken={token} />
    </main>
  );
}

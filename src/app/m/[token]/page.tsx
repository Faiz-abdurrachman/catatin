import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { PinkMealPrepPortal } from "@/components/meal-prep/PinkMealPrepPortal";
import "../pink-liquid.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "Meal Prep Paiz — Cece Marlika",
  description:
    "Portal Meal Prep minimalis dengan input suara & manual khusus Cece Marlika.",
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

export default async function CatererMealPrepPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <div
      className={`${plusJakarta.variable} ${jetBrainsMono.variable} min-h-screen`}
    >
      <PinkMealPrepPortal portalToken={token} />
    </div>
  );
}

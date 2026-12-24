"use client";

import {
  Activity,
  BookOpen,
  Bookmark,
  CalendarDays,
  Car,
  CheckSquare,
  Code2,
  Dumbbell,
  FileText,
  Film,
  Folder,
  GraduationCap,
  Heart,
  Lightbulb,
  ShoppingBag,
  Sparkles,
  Sun,
  Trophy,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  Sun,
  Wallet,
  Dumbbell,
  CalendarDays,
  BookOpen,
  Trophy,
  Sparkles,
  CheckSquare,
  Activity,
  Bookmark,
  Lightbulb,
  Code2,
  Car,
  Film,
  ShoppingBag,
  Utensils,
  Heart,
  GraduationCap,
  Folder,
  FileText,
};

export function CategoryIcon({
  name,
  className = "w-4 h-4",
}: {
  name: string;
  className?: string;
}) {
  const IconComponent = ICON_MAP[name] || FileText;
  return <IconComponent className={className} strokeWidth={1.75} />;
}

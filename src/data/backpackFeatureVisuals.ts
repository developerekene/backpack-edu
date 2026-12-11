import React from "react";
import {
  BookOpen,
  CreditCard,
  Video,
  Radio,
  ClipboardCheck,
  UserCheck,
  Banknote,
  MessageSquare,
  Award,
  Newspaper,
  Accessibility,
  Building2,
  Bell,
  Gamepad2,
} from "lucide-react";
import { FeatureAccent, FeatureIconKey } from "./backpackFeaturesGuide";

export const FEATURE_ICON_MAP: Record<FeatureIconKey, React.ElementType> = {
  "book-open": BookOpen,
  "credit-card": CreditCard,
  video: Video,
  radio: Radio,
  "clipboard-check": ClipboardCheck,
  "user-check": UserCheck,
  banknote: Banknote,
  "message-square": MessageSquare,
  award: Award,
  newspaper: Newspaper,
  accessibility: Accessibility,
  building: Building2,
  bell: Bell,
  gamepad: Gamepad2,
};

export const FEATURE_ACCENT_STYLES: Record<
  FeatureAccent,
  {
    topBar: string;
    iconBox: string;
    stepCircle: string;
    accentText: string;
    hoverBorder: string;
    checkColor: string;
  }
> = {
  blue: {
    topBar: "from-[#0078d4] to-cyan-500",
    iconBox:
      "bg-[#d6e9f8]/70 dark:bg-[#0f2231] border-[#0078d4]/20 text-[#0078d4] dark:text-[#04a4ec]",
    stepCircle: "bg-[#0078d4]",
    accentText: "text-[#0078d4] dark:text-[#04a4ec]",
    hoverBorder: "hover:border-[#0078d4] dark:hover:border-[#04a4ec]",
    checkColor: "text-[#0078d4] dark:text-[#04a4ec]",
  },
  emerald: {
    topBar: "from-emerald-500 to-teal-400",
    iconBox:
      "bg-emerald-50 dark:bg-[#0d2618] border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400",
    stepCircle: "bg-emerald-600",
    accentText: "text-emerald-600 dark:text-emerald-400",
    hoverBorder: "hover:border-emerald-500 dark:hover:border-emerald-400",
    checkColor: "text-emerald-600 dark:text-emerald-400",
  },
  amber: {
    topBar: "from-amber-500 to-orange-400",
    iconBox:
      "bg-amber-50 dark:bg-[#261e0e] border-amber-200 dark:border-amber-800/60 text-amber-600 dark:text-amber-400",
    stepCircle: "bg-amber-600",
    accentText: "text-amber-600 dark:text-amber-400",
    hoverBorder: "hover:border-amber-500 dark:hover:border-amber-400",
    checkColor: "text-amber-600 dark:text-amber-400",
  },
  cyan: {
    topBar: "from-cyan-500 to-[#0078d4]",
    iconBox:
      "bg-cyan-50 dark:bg-cyan-950/50 border-cyan-200 dark:border-cyan-800/60 text-cyan-600 dark:text-cyan-400",
    stepCircle: "bg-cyan-600",
    accentText: "text-cyan-600 dark:text-cyan-400",
    hoverBorder: "hover:border-cyan-500 dark:hover:border-cyan-400",
    checkColor: "text-cyan-600 dark:text-cyan-400",
  },
  indigo: {
    topBar: "from-indigo-500 to-[#0078d4]",
    iconBox:
      "bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800/60 text-indigo-600 dark:text-indigo-400",
    stepCircle: "bg-indigo-600",
    accentText: "text-indigo-600 dark:text-indigo-400",
    hoverBorder: "hover:border-indigo-500 dark:hover:border-indigo-400",
    checkColor: "text-indigo-600 dark:text-indigo-400",
  },
};

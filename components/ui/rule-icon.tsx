import {
  Armchair,
  BedDouble,
  CalendarOff,
  Feather,
  Heart,
  History,
  type LucideProps,
  PartyPopper,
  Pin,
  Repeat2,
  Scale,
  Split,
  Users,
} from "lucide-react";
import type { RuleIconName } from "@/lib/rules/registry";

const ICONS: Record<RuleIconName, React.ComponentType<LucideProps>> = {
  Users,
  Scale,
  Armchair,
  PartyPopper,
  Repeat2,
  BedDouble,
  CalendarOff,
  Pin,
  Split,
  Heart,
  Feather,
  History,
};

/** Renders a rule template's icon (lib/rules/registry.ts `icon`) without importing all of lucide. */
export function RuleIcon({ name, ...props }: { name: RuleIconName } & LucideProps) {
  const Icon = ICONS[name];
  return <Icon aria-hidden {...props} />;
}

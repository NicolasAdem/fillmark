import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/**
 * Placeholder until the exports agent ships `components/export/export-menu.tsx`
 * (`ExportMenu`). Swap this for `<ExportMenu />` in `app/t/[teamId]/schedule/page.tsx`.
 */
export function ExportSlot() {
  const t = useTranslations("schedule.banner");
  return (
    <Button variant="outline" size="sm" disabled title={t("exportSoon")} data-testid="export-slot">
      <Download aria-hidden /> {t("export")}
    </Button>
  );
}

import { UnlessMaintenance } from "@/components/team/maintenance";
import { AppMessages } from "@/components/ui/app-messages";
import { AppProviders } from "@/components/ui/app-providers";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <UnlessMaintenance>
      <AppMessages>
        <AppProviders>{children}</AppProviders>
      </AppMessages>
    </UnlessMaintenance>
  );
}

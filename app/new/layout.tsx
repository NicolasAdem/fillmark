import { AppMessages } from "@/components/ui/app-messages";
import { AppProviders } from "@/components/ui/app-providers";

export default function NewTeamLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppMessages>
      <AppProviders>{children}</AppProviders>
    </AppMessages>
  );
}

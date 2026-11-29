import { UnlessMaintenance } from "@/components/team/maintenance";
import { AppMessages } from "@/components/ui/app-messages";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <UnlessMaintenance>
      <AppMessages>{children}</AppMessages>
    </UnlessMaintenance>
  );
}

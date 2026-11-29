import { AppProviders } from "@/components/ui/app-providers";

export default function NewTeamLayout({ children }: { children: React.ReactNode }) {
  return <AppProviders>{children}</AppProviders>;
}

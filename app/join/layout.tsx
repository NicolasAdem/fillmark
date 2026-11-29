import { AppMessages } from "@/components/ui/app-messages";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AppMessages>{children}</AppMessages>;
}

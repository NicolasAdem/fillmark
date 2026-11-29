"use client";

import { ThemeProvider } from "next-themes";
import * as React from "react";

/**
 * Root providers: the theme only. Motion and toasts live in `AppProviders`
 * (components/ui/app-providers.tsx), mounted by the team and create-team layouts.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}

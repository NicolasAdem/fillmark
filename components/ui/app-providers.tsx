"use client";

import { MotionConfig } from "motion/react";
import * as React from "react";
import { Toaster } from "./toast";

/**
 * Motion defaults and the main toaster, for the app's interactive areas (team pages, the
 * create-team wizard). Kept out of the root layout so the landing page ships neither
 * motion nor sonner.
 */
export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    // Framer Motion honours prefers-reduced-motion everywhere.
    <MotionConfig reducedMotion="user" transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
      {children}
      <Toaster />
    </MotionConfig>
  );
}

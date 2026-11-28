import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/** Next 16 proxy (formerly middleware). Runs on the Node runtime. */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip static files, images, the calendar feed (polled by calendar apps, no cookies)
    // and the solver (it reads the session itself).
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|brand/|api/feed|api/solve|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};

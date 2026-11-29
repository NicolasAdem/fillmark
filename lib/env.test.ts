import { afterEach, describe, expect, it, vi } from "vitest";
import {
  backendMode,
  devToolsAllowed,
  isProductionDeployment,
  isSecretSupabaseKey,
  publicSupabaseEnv,
  signupsPaused,
} from "./env";

const supabase = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_abc123");
};

describe("env (fail closed in production)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("a production build is a real deployment unless APP_URL is localhost", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "");
    expect(isProductionDeployment()).toBe(true);
    vi.stubEnv("APP_URL", "https://fillmark.ai");
    expect(isProductionDeployment()).toBe(true);
    vi.stubEnv("APP_URL", "http://localhost:3100");
    expect(isProductionDeployment()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_URL", "https://fillmark.ai");
    expect(isProductionDeployment()).toBe(false);
  });

  it("production without a full Supabase config is maintenance, never memory", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "https://fillmark.ai");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(backendMode()).toBe("maintenance");
    supabase();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(backendMode()).toBe("maintenance");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_xyz");
    expect(backendMode()).toBe("supabase");
    expect(devToolsAllowed()).toBe(false);
  });

  it("dev and e2e run in memory without Supabase", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "http://localhost:3100");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(backendMode()).toBe("local");
    expect(devToolsAllowed()).toBe(true);
  });

  it("never uses a secret key as the public one", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_secret_oops");
    expect(publicSupabaseEnv()).toBeNull();
    const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
    expect(isSecretSupabaseKey(`eyJhbGciOiJIUzI1NiJ9.${payload}.sig`)).toBe(true);
    expect(isSecretSupabaseKey("sb_publishable_ok")).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_ok");
    expect(publicSupabaseEnv()).toEqual({
      url: "https://abc.supabase.co",
      anonKey: "sb_publishable_ok",
    });
  });

  it("SIGNUPS_PAUSED", () => {
    vi.stubEnv("SIGNUPS_PAUSED", "true");
    expect(signupsPaused()).toBe(true);
    vi.stubEnv("SIGNUPS_PAUSED", "");
    expect(signupsPaused()).toBe(false);
  });
});

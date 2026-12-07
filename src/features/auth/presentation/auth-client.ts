"use client";
import { createAuthClient } from "better-auth/client";

/**
 * Browser client for Better Auth endpoints on this origin. Holds no tokens: cookies are HttpOnly.
 * It is about 11 KB gzip, so callers load it with `await import("./auth-client.ts")` at the moment
 * of use; a static import would put it in the first-load JS of every panel route
 * (tests/unit/auth-client-lazy.test.ts fails on one).
 */
export const authClient = createAuthClient({ basePath: "/api/auth" });

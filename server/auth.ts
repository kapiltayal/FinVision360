import { createClient } from "@supabase/supabase-js";
import { type Express, type Request, type Response, type NextFunction } from "express";
import { pool } from "./db";
import { storage } from "./storage";
import { deleteUserAccount } from "./account-deletion";
import { getPlaidClient } from "./plaid";
import { COUNTRY_OPTIONS, US_STATE_OPTIONS } from "@shared/profile-options";
import { SIGNUP_DISCOVERY_SOURCES } from "@shared/signup-discovery";
import { formatSafeApiError } from "./api-logging";
import { sendNewUserSignupNotification } from "./feedback-email";

function getSignupDiscoverySource(userMetadata: unknown): string | undefined {
  if (!userMetadata || typeof userMetadata !== "object") return undefined;
  const source = (userMetadata as Record<string, unknown>).discovery_source;
  return typeof source === "string"
    && (SIGNUP_DISCOVERY_SOURCES as readonly string[]).includes(source)
    ? source
    : undefined;
}

async function sendNewUserSignupNotificationSafely(user: {
  id: string;
  email: string | null;
  fullName: string | null;
  createdAt: Date;
}): Promise<void> {
  try {
    await sendNewUserSignupNotification(user);
  } catch (error) {
    // Email delivery must not prevent a newly created account from signing in.
    console.error(formatSafeApiError("Signup email notification", error));
  }
}

// Node.js < 22 has no native WebSocket — polyfill for @supabase/realtime-js
import ws from "ws";
if (typeof (globalThis as any).WebSocket === "undefined") {
  (globalThis as any).WebSocket = ws;
}

const supabaseUrl = process.env.NODE_ENV === "production"
  ? "https://xctcvwqcqntwmupijckb.supabase.co"
  : "https://xejzamzpvrcdmakfkulp.supabase.co";

const supabaseServiceKey = process.env.NODE_ENV === "production"
  ? process.env.SUPABASE_SERVICE_ROLE_KEY_PROD!
  : process.env.SUPABASE_SERVICE_ROLE_KEY_DEV!;

export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export function setupAuth(app: Express) {
  app.get("/api/config", (_req, res) => {
    const url = process.env.NODE_ENV === "production"
      ? "https://xctcvwqcqntwmupijckb.supabase.co"
      : "https://xejzamzpvrcdmakfkulp.supabase.co";
    const anonKey = process.env.NODE_ENV === "production"
      ? "sb_publishable_55-QGIk1VcZuuueqN6TR-w_CuU1EKxv"
      : "sb_publishable_UAUWx1cp75DIwFx7zPz2UQ_UE-cHKGa";
    res.json({ supabaseUrl: url, supabaseAnonKey: anonKey });
  });

  // Called right after Supabase signUp — verifies the new user's ID via the
  // admin API (no JWT available yet for email-confirm flows) and creates the
  // local users row so it exists before the first login.
  app.post("/api/auth/provision", async (req: any, res) => {
    const { supabaseId } = req.body as { supabaseId?: string };
    if (!supabaseId) return res.status(400).json({ message: "supabaseId required" });
    try {
      // Verify this ID actually exists in Supabase (prevents fake provisions)
      const { data, error } = await supabaseAdmin.auth.admin.getUserById(supabaseId);
      if (error || !data.user) return res.status(404).json({ message: "Supabase user not found" });
      const supabaseUser = data.user;
      let localUser = await storage.getUserBySupabaseId(supabaseUser.id);
      if (!localUser) {
        const email = supabaseUser.email || "";
        const fullName = supabaseUser.user_metadata?.full_name as string | undefined;
        const discoverySource = getSignupDiscoverySource(supabaseUser.user_metadata);
        if (!discoverySource) {
          return res.status(400).json({ message: "A valid signup source is required." });
        }
        localUser = await storage.createUserFromSupabase(supabaseUser.id, email, fullName, discoverySource);
        await sendNewUserSignupNotificationSafely(localUser);
        await storage.upsertRecommendationSettings({
          userId: localUser.id,
          interestEarningThreshold: "200",
          debtInterestPaymentReductionThreshold: "200",
          insurancePremiumSavingsThreshold: "100",
          aiAdvisorName: "Whizzy",
        });
        await storage.upsertRetirementPlannerSettings({
          userId: localUser.id,
          retirementAge: 65,
          lifeExpectancy: 85,
        });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error(formatSafeApiError("User provisioning", err));
      res.status(500).json({ message: "Failed to provision user" });
    }
  });

  app.patch("/api/auth/user", requireAuth, async (req: any, res) => {
    const userId = req.user.id;
    const { fullName, email, dateOfBirth, streetAddress, city, state, postalCode, country } = req.body;
    const normalizedCountry = typeof country === "string" && country.trim() ? country.trim() : "USA";
    const normalizedState = typeof state === "string" ? state.trim() : "";
    const normalizedPostalCode = typeof postalCode === "string" ? postalCode.trim() : "";

    if (!COUNTRY_OPTIONS.some((option) => option.value === normalizedCountry)) {
      return res.status(400).json({ message: "Please select a valid country." });
    }
    if (normalizedCountry === "USA" && normalizedState && !US_STATE_OPTIONS.some((option) => option.value === normalizedState)) {
      return res.status(400).json({ message: "Please select a valid U.S. state." });
    }
    if (normalizedCountry === "USA" && normalizedPostalCode && !/^\d{5}(?:-\d{4})?$/.test(normalizedPostalCode)) {
      return res.status(400).json({ message: "U.S. ZIP codes must use 5 digits or ZIP+4 format (#####-####)." });
    }

    const updated = await storage.updateUser(userId, {
      fullName,
      email,
      dateOfBirth,
      streetAddress,
      city,
      state: normalizedCountry === "USA" ? normalizedState : "",
      postalCode: normalizedPostalCode,
      country: normalizedCountry,
    });
    if (!updated) return res.status(404).json({ message: "User not found" });
    res.json(updated);
  });

  app.get("/api/auth/user", requireAuth, (req: any, res) => {
    res.json(req.user);
  });

  app.delete("/api/auth/user", requireAuth, async (req: any, res) => {
    const confirmation = typeof req.body?.confirmation === "string" ? req.body.confirmation.trim() : "";
    if (confirmation !== "DELETE") {
      return res.status(400).json({ message: 'Please type "DELETE" to confirm account deletion.' });
    }

    const userId = req.user.id as string;
    try {
      const result = await deleteUserAccount({
        pool,
        userId,
        deleteSupabaseUser: async (supabaseId: string) => {
          const { error } = await supabaseAdmin.auth.admin.deleteUser(supabaseId);
          if (error) {
            const status = (error as { status?: number }).status;
            const message = error.message?.toLowerCase() ?? "";
            if (status === 404 || message.includes("user not found")) {
              return;
            }
            throw error;
          }
        },
        revokePlaidToken: async (accessToken: string) => {
          const plaid = getPlaidClient();
          await plaid.itemRemove({ access_token: accessToken });
        },
      });

      if (!result.deleted) {
        return res.status(404).json({ message: "User not found" });
      }

      res.json({ ok: true });
    } catch (err) {
      console.error(formatSafeApiError("Account deletion", err));
      res.status(500).json({ message: "Failed to delete account. Please try again." });
    }
  });
}

export async function authenticateSupabase(req: any, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Not authenticated" });
  }
  const token = authHeader.slice(7);
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) {
      return res.status(401).json({ message: "Invalid or expired token" });
    }
    const supabaseUser = data.user;
    let localUser = await storage.getUserBySupabaseId(supabaseUser.id);
    if (!localUser) {
      const email = supabaseUser.email || "";
      const fullName = supabaseUser.user_metadata?.full_name as string | undefined;
      const discoverySource = getSignupDiscoverySource(supabaseUser.user_metadata);
      localUser = await storage.createUserFromSupabase(supabaseUser.id, email, fullName, discoverySource);
      await sendNewUserSignupNotificationSafely(localUser);
      await storage.upsertRecommendationSettings({
        userId: localUser.id,
        interestEarningThreshold: "200",
        debtInterestPaymentReductionThreshold: "200",
        insurancePremiumSavingsThreshold: "100",
        aiAdvisorName: "Whizzy",
      });
      await storage.upsertRetirementPlannerSettings({
        userId: localUser.id,
        retirementAge: 65,
        lifeExpectancy: 85,
      });
    }
    req.user = localUser;
    next();
  } catch (err) {
    console.error(formatSafeApiError("Supabase authentication", err));
    return res.status(500).json({ message: "Authentication error" });
  }
}

export function requireAuth(req: any, res: Response, next: NextFunction) {
  if (req.user) return next();
  return authenticateSupabase(req, res, next);
}

export function requireAdmin(req: any, res: Response, next: NextFunction) {
  authenticateSupabase(req, res, () => {
    if (!req.user?.isAdmin) {
      return res.status(403).json({ message: "Forbidden: admin access required" });
    }
    next();
  });
}

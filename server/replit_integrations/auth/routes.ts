import type { Express, Request } from "express";
import { z } from "zod";
import { authStorage } from "./storage";
import { isBlockedTestAccount, isReplitAuthConfigured } from "../../env";
import { rateLimit } from "../../rateLimit";
import { verifyFirebaseToken, upsertFirebaseUser, isFirebaseReady } from "./firebaseAuth";

// Extend express-session types to include userId for password-based auth
declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
});

/** Signs the user in under a new session ID, which prevents session fixation. */
export async function startSession(req: Request, userId: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
  req.session.userId = userId;
  await new Promise<void>((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

// Register auth-specific routes
export function registerAuthRoutes(app: Express): void {
  const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
  const registerLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 20 });

  // Which optional sign-in methods the client can offer
  app.get("/api/auth/providers", (_req, res) => {
    res.json({ replit: isReplitAuthConfigured });
  });

  // Get current authenticated user (supports session-based, Replit Auth, and Firebase Auth)
  app.get("/api/auth/user", async (req: any, res) => {
    try {
      // Check session-based auth first (email/password login or Firebase session)
      if (req.session?.userId) {
        const user = await authStorage.getUser(req.session.userId);
        if (user) {
          const { password, ...safeUser } = user;
          return res.json(safeUser);
        }
      }
      
      // Fall back to Replit Auth
      if (req.user?.claims?.sub) {
        const userId = req.user.claims.sub;
        const user = await authStorage.getUser(userId);
        if (user) {
          const { password, ...safeUser } = user;
          return res.json(safeUser);
        }
      }
      
      // Fall back to Firebase Bearer token (stateless auth)
      if (isFirebaseReady()) {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith("Bearer ")) {
          const idToken = authHeader.substring(7);
          const decodedToken = await verifyFirebaseToken(idToken);
          if (decodedToken) {
            // Ensure user exists in database
            const user = await upsertFirebaseUser(decodedToken);
            const { password, ...safeUser } = user;
            return res.json(safeUser);
          }
        }
      }
      
      return res.status(401).json({ message: "Not authenticated" });
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Email/password registration
  app.post("/api/auth/register", registerLimit, async (req, res) => {
    try {
      const parseResult = registerSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ message: parseResult.error.issues[0].message });
      }
      const { email, password, firstName, lastName } = parseResult.data;

      const existingUser = await authStorage.getUserByEmail(email);
      if (existingUser) {
        return res.status(400).json({ message: "Email already registered" });
      }

      const user = await authStorage.createUserWithPassword({
        email,
        password,
        firstName,
        lastName,
      });
      if (!user) {
        return res.status(400).json({ message: "Email already registered" });
      }

      // Set session
      await startSession(req, user.id);

      const { password: _, ...safeUser } = user;
      res.status(201).json(safeUser);
    } catch (error) {
      console.error("Error registering user:", error);
      res.status(500).json({ message: "Registration failed" });
    }
  });

  // Email/password login
  app.post("/api/auth/login", loginLimit, async (req, res) => {
    try {
      const parseResult = loginSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ message: "Email and password are required" });
      }
      const { email, password } = parseResult.data;

      const user = isBlockedTestAccount(email) ? null : await authStorage.verifyPassword(email, password);
      if (!user) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      // Set session
      await startSession(req, user.id);

      const { password: _, ...safeUser } = user;
      res.json(safeUser);
    } catch (error) {
      console.error("Error logging in:", error);
      res.status(500).json({ message: "Login failed" });
    }
  });

  // Logout (clears session)
  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        console.error("Error destroying session:", err);
        return res.status(500).json({ message: "Logout failed" });
      }
      res.clearCookie("connect.sid");
      res.json({ message: "Logged out" });
    });
  });
}

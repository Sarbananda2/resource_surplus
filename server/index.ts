import "./env";
import { runMigrations } from "stripe-replit-sync";
import { createApp, log } from "./app";
import { serveStatic } from "./static";
import { getStripeSync, isUsingCustomStripe } from "./stripeClient";
import { runStartupMigrations } from "./migrations";

async function initStripe() {
  if (isUsingCustomStripe()) {
    console.log("Using custom Stripe keys - skipping Replit Stripe sync initialization");
    console.log("Make sure to configure your webhook in Stripe Dashboard pointing to /api/stripe/webhook");
    return;
  }

  if (!process.env.REPLIT_CONNECTORS_HOSTNAME) {
    console.log("Stripe is not configured, monetary donations are disabled");
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.log("DATABASE_URL not found, skipping Stripe initialization");
    return;
  }

  try {
    console.log("Initializing Stripe schema...");
    await runMigrations({ databaseUrl });
    console.log("Stripe schema ready");

    const stripeSync = await getStripeSync();

    console.log("Setting up managed webhook...");
    const webhookBaseUrl = `https://${process.env.REPLIT_DOMAINS?.split(",")[0]}`;
    try {
      const webhook = await stripeSync.findOrCreateManagedWebhook(
        `${webhookBaseUrl}/api/stripe/webhook`,
      );
      console.log(`Webhook configured: ${webhook.url}`);
    } catch (webhookError) {
      console.log("Webhook setup failed, continuing without webhook:", webhookError);
    }

    console.log("Syncing Stripe data...");
    stripeSync
      .syncBackfill()
      .then(() => console.log("Stripe data synced"))
      .catch((err: any) => console.error("Error syncing Stripe data:", err));
  } catch (error) {
    console.error("Failed to initialize Stripe:", error);
  }
}

async function main() {
  await runStartupMigrations();
  void initStripe();

  const { app, httpServer } = await createApp();

  // Vite's catch-all must come after every other route
  // (written out so that the production build can leave Vite out)
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      // Only supported on Linux; Windows and macOS refuse to start with it
      reusePort: process.platform === "linux",
    },
    () => {
      log(`serving on port ${port}`);
    },
  );
}

main().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});

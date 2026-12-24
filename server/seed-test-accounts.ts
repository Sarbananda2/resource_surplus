import { pathToFileURL } from "url";
import { isProduction } from "./env";
import { db } from "./db";
import { eq } from "drizzle-orm";
import { users } from "@shared/models/auth";
import { userProfiles, ngoProfiles, deliveryAgentProfiles } from "@shared/schema";
import { scrypt, randomBytes } from "crypto";
import { promisify } from "util";

const scryptAsync = promisify(scrypt);

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function seedTestAccounts() {
  // These accounts have a publicly known password
  if (isProduction) {
    throw new Error("Refusing to create test accounts in production");
  }

  console.log("Creating test accounts...");

  const password = await hashPassword("password123");

  // Create donor user
  const [donorUser] = await db
    .insert(users)
    .values({
      email: "donor@test.com",
      password,
      firstName: "Test",
      lastName: "Donor",
    })
    .onConflictDoNothing()
    .returning();

  if (donorUser) {
    await db.insert(userProfiles).values({
      userId: donorUser.id,
      role: "donor",
      displayName: "Test Donor",
      phone: "+1234567890",
      area: "Downtown",
      isOnboarded: true,
    });
    console.log("Created donor: donor@test.com / password123");
  } else {
    console.log("Donor already exists");
  }

  // Create NGO user
  const [ngoUser] = await db
    .insert(users)
    .values({
      email: "ngo@test.com",
      password,
      firstName: "Test",
      lastName: "NGO",
    })
    .onConflictDoNothing()
    .returning();

  if (ngoUser) {
    const [ngoProfile] = await db
      .insert(userProfiles)
      .values({
        userId: ngoUser.id,
        role: "ngo",
        displayName: "Community Care Foundation",
        phone: "+1234567891",
        area: "Midtown",
        isOnboarded: true,
      })
      .returning();

    await db.insert(ngoProfiles).values({
      userProfileId: ngoProfile.id,
      organizationName: "Community Care Foundation",
      description: "A nonprofit dedicated to helping those in need through surplus redistribution.",
      warehouseArea: "Midtown Warehouse District",
      categories: ["clothing", "food", "essentials"],
    });
    console.log("Created NGO: ngo@test.com / password123");
  } else {
    console.log("NGO already exists");
  }

  // Create delivery agent user
  const [agentUser] = await db
    .insert(users)
    .values({
      email: "agent@test.com",
      password,
      firstName: "Test",
      lastName: "Agent",
    })
    .onConflictDoNothing()
    .returning();

  const [testNgo] = await db
    .select({ id: ngoProfiles.id })
    .from(ngoProfiles)
    .innerJoin(userProfiles, eq(ngoProfiles.userProfileId, userProfiles.id))
    .innerJoin(users, eq(userProfiles.userId, users.id))
    .where(eq(users.email, "ngo@test.com"));

  if (agentUser) {
    const [agentProfile] = await db
      .insert(userProfiles)
      .values({
        userId: agentUser.id,
        role: "delivery_agent",
        displayName: "Test Agent",
        phone: "+1234567892",
        area: "Citywide",
        isOnboarded: true,
      })
      .returning();

    await db.insert(deliveryAgentProfiles).values({
      userProfileId: agentProfile.id,
      transportType: "bicycle",
      loadCapacity: "medium",
      operatingArea: "Downtown, Midtown, Uptown",
      availabilityStart: "09:00",
      availabilityEnd: "18:00",
      isAvailable: true,
      // Join the test NGO so the whole donation flow can be tried right away
      affiliatedNgoId: testNgo?.id,
      approvalStatus: testNgo ? "approved" : "pending",
    });
    console.log("Created delivery agent: agent@test.com / password123");
  } else {
    console.log("Delivery agent already exists");
  }

  console.log("\nTest accounts ready!");
  console.log("-------------------");
  console.log("Donor:    donor@test.com / password123");
  console.log("NGO:      ngo@test.com / password123");
  console.log("Agent:    agent@test.com / password123");
}

export { seedTestAccounts };

// CLI execution guard - only runs when executed directly (ESM compatible)
const isMainModule = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  seedTestAccounts()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Error seeding test accounts:", err);
      process.exit(1);
    });
}

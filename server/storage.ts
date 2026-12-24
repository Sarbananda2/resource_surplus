import { 
  users, 
  userProfiles, 
  ngoProfiles, 
  deliveryAgentProfiles,
  donations,
  deliveryTasks,
  distributionEvents,
  areas,
  ngoConsentRequests,
  ngoInviteLinks,
  monetaryDonations,
  type User, 
  type UpsertUser,
  type UserProfile,
  type InsertUserProfile,
  type NgoProfile,
  type InsertNgoProfile,
  type DeliveryAgentProfile,
  type InsertDeliveryAgentProfile,
  type Donation,
  type InsertDonation,
  type DeliveryTask,
  type InsertDeliveryTask,
  type DistributionEvent,
  type InsertDistributionEvent,
  type Area,
  type InsertArea,
  type NgoConsentRequest,
  type InsertNgoConsentRequest,
  type ConsentRequestStatus,
  type NgoInviteLink,
  type InsertNgoInviteLink,
  type MonetaryDonation,
  type InsertMonetaryDonation,
  type AssignmentType,
  type Priority,
  type WarehouseReceiptStatus
} from "@shared/schema";
import { db } from "./db";

/** The record was changed by somebody else first; everything was rolled back. */
export class ConflictError extends Error {}
import { eq, ne, and, or, isNull, gt, lt, notInArray, desc, inArray, ilike, sql } from "drizzle-orm";

export type EventCompletion = Pick<DistributionEvent, "photoUrls"> &
  Partial<Pick<DistributionEvent, "beneficiaryCount" | "impactDescription">>;

export interface IStorage {
  // Users
  getUser(id: string): Promise<User | undefined>;
  upsertUser(user: UpsertUser): Promise<User>;
  
  // User Profiles
  getUserProfile(userId: string): Promise<UserProfile | undefined>;
  getUserProfileById(id: string): Promise<UserProfile | undefined>;
  createUserProfile(profile: InsertUserProfile): Promise<UserProfile>;
  updateUserProfile(id: string, updates: Partial<UserProfile>): Promise<UserProfile | undefined>;
  
  // NGO Profiles
  getNgoProfile(userProfileId: string): Promise<NgoProfile | undefined>;
  createNgoProfile(profile: InsertNgoProfile): Promise<NgoProfile>;
  updateNgoProfile(id: string, updates: Partial<NgoProfile>): Promise<NgoProfile | undefined>;
  getAllNgoProfiles(): Promise<NgoProfile[]>;
  
  // Delivery Agent Profiles
  getDeliveryAgentProfile(userProfileId: string): Promise<DeliveryAgentProfile | undefined>;
  getDeliveryAgentProfileById(id: string): Promise<DeliveryAgentProfile | undefined>;
  createDeliveryAgentProfile(profile: InsertDeliveryAgentProfile): Promise<DeliveryAgentProfile>;
  
  // Donations
  getDonation(id: string): Promise<Donation | undefined>;
  getDonationsByDonor(donorProfileId: string): Promise<Donation[]>;
  getAvailableDonations(): Promise<Donation[]>;
  getDonationsByNgo(ngoProfileId: string, statuses?: string[]): Promise<Donation[]>;
  getWarehouseDonations(ngoProfileId: string): Promise<Donation[]>;
  getDistributedDonations(ngoProfileId: string): Promise<Donation[]>;
  createDonation(donation: InsertDonation): Promise<Donation>;
  updateDonation(id: string, updates: Partial<Donation>): Promise<Donation | undefined>;
  expireStaleDonations(): Promise<void>;
  acceptDonation(id: string, updates: { ngoProfileId: string; priority: Priority }, task: InsertDeliveryTask): Promise<Donation | undefined>;
  confirmDonationReceipt(id: string, ngoProfileId: string, receiptStatus: WarehouseReceiptStatus): Promise<Donation | undefined>;
  
  // Delivery Tasks
  getDeliveryTask(id: string): Promise<DeliveryTask | undefined>;
  getDeliveryTaskByDonationId(donationId: string): Promise<DeliveryTask | undefined>;
  getAvailableTasks(): Promise<DeliveryTask[]>;
  getTasksByAgent(agentProfileId: string, statuses?: string[]): Promise<DeliveryTask[]>;
  getCompletedTasksByAgent(agentProfileId: string): Promise<DeliveryTask[]>;
  createDeliveryTask(task: InsertDeliveryTask): Promise<DeliveryTask>;
  updateDeliveryTask(id: string, updates: Partial<DeliveryTask>): Promise<DeliveryTask | undefined>;
  submitDeliveryProof(taskId: string, agentProfileId: string, proofType: "pickup" | "delivery", proofUrl: string): Promise<DeliveryTask | undefined>;
  
  // Distribution Events
  getDistributionEventsByNgo(ngoProfileId: string): Promise<DistributionEvent[]>;
  createDistributionEvent(event: InsertDistributionEvent): Promise<DistributionEvent>;
  updateDistributionEvent(id: string, updates: Partial<DistributionEvent>): Promise<DistributionEvent | undefined>;
  completeDistributionEvent(id: string, ngoProfileId: string, donationIds: string[], details: EventCompletion): Promise<DistributionEvent>;
  
  // Areas
  searchAreas(query: string): Promise<Area[]>;
  getAreaByName(name: string): Promise<Area | undefined>;
  upsertArea(area: InsertArea): Promise<Area>;
  
  // NGO Consent Requests
  getConsentRequest(id: string): Promise<NgoConsentRequest | undefined>;
  getConsentRequestByDonation(donationId: string, donorProfileId: string): Promise<NgoConsentRequest | undefined>;
  getConsentRequestsByNgo(ngoProfileId: string, status?: ConsentRequestStatus): Promise<NgoConsentRequest[]>;
  getConsentRequestsByDonor(donorProfileId: string): Promise<NgoConsentRequest[]>;
  createConsentRequest(request: InsertNgoConsentRequest): Promise<NgoConsentRequest>;
  answerConsentRequest(id: string, decision: "approved" | "denied", ngoNote: string | null): Promise<NgoConsentRequest | undefined>;
  
  // Extended queries for detailed views
  getNgoProfileById(id: string): Promise<NgoProfile | undefined>;
  getDistributionEvent(id: string): Promise<DistributionEvent | undefined>;
  
  // NGO Invite Links
  getInviteLink(id: string): Promise<NgoInviteLink | undefined>;
  getInviteLinkByCode(code: string): Promise<NgoInviteLink | undefined>;
  getInviteLinksByNgo(ngoProfileId: string): Promise<NgoInviteLink[]>;
  createInviteLink(link: InsertNgoInviteLink): Promise<NgoInviteLink>;
  updateInviteLink(id: string, updates: Partial<NgoInviteLink>): Promise<NgoInviteLink | undefined>;
  redeemInviteLink(id: string): Promise<boolean>;
  
  // Volunteer management
  getVolunteersByNgo(ngoProfileId: string): Promise<DeliveryAgentProfile[]>;
  getAvailableVolunteersForNgo(ngoProfileId: string): Promise<DeliveryAgentProfile[]>;
  getAvailableTasksForAgent(agentProfile: DeliveryAgentProfile): Promise<DeliveryTask[]>;
  updateDeliveryAgentProfile(id: string, updates: Partial<DeliveryAgentProfile>): Promise<DeliveryAgentProfile | undefined>;
  assignAgentToTask(taskId: string, agentProfileId: string, assignmentType: AssignmentType): Promise<DeliveryTask | undefined>;
  getTasksByNgo(ngoProfileId: string): Promise<DeliveryTask[]>;
  approveAgent(agentProfileId: string, ngoProfileId: string): Promise<DeliveryAgentProfile | undefined>;
  releaseAgent(agentProfileId: string, ngoProfileId: string, updates: Partial<DeliveryAgentProfile>): Promise<{ profile: DeliveryAgentProfile; unassignedCount: number } | undefined>;
}

export class DatabaseStorage implements IStorage {
  // Users
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          ...userData,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  // User Profiles
  async getUserProfile(userId: string): Promise<UserProfile | undefined> {
    const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId));
    return profile;
  }

  async getUserProfileById(id: string): Promise<UserProfile | undefined> {
    const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.id, id));
    return profile;
  }

  /** Throws ConflictError if the user already has a profile. */
  async createUserProfile(profile: InsertUserProfile): Promise<UserProfile> {
    return db.transaction(async (tx) => {
      // Two requests at once wait for each other here
      await tx.select({ id: users.id }).from(users).where(eq(users.id, profile.userId)).for("update");
      const [existing] = await tx.select({ id: userProfiles.id }).from(userProfiles).where(eq(userProfiles.userId, profile.userId));
      if (existing) {
        throw new ConflictError("Profile already exists");
      }
      const [created] = await tx.insert(userProfiles).values(profile).returning();
      return created;
    });
  }

  async updateUserProfile(id: string, updates: Partial<UserProfile>): Promise<UserProfile | undefined> {
    const [updated] = await db
      .update(userProfiles)
      .set(updates)
      .where(eq(userProfiles.id, id))
      .returning();
    return updated;
  }

  // NGO Profiles
  async getNgoProfile(userProfileId: string): Promise<NgoProfile | undefined> {
    const [profile] = await db.select().from(ngoProfiles).where(eq(ngoProfiles.userProfileId, userProfileId));
    return profile;
  }

  /** Updates the profile instead if there already is one. */
  async createNgoProfile(profile: InsertNgoProfile): Promise<NgoProfile> {
    const { userProfileId, ...data } = profile;
    return db.transaction(async (tx) => {
      // Two requests at once wait for each other here
      await tx.select({ id: userProfiles.id }).from(userProfiles).where(eq(userProfiles.id, userProfileId)).for("update");
      const [updated] = await tx.update(ngoProfiles).set(data).where(eq(ngoProfiles.userProfileId, userProfileId)).returning();
      if (updated) return updated;
      const [created] = await tx.insert(ngoProfiles).values(profile).returning();
      return created;
    });
  }

  async updateNgoProfile(id: string, updates: Partial<NgoProfile>): Promise<NgoProfile | undefined> {
    const [updated] = await db
      .update(ngoProfiles)
      .set(updates)
      .where(eq(ngoProfiles.id, id))
      .returning();
    return updated;
  }

  async getAllNgoProfiles(): Promise<NgoProfile[]> {
    return db.select().from(ngoProfiles);
  }

  // Delivery Agent Profiles
  async getDeliveryAgentProfile(userProfileId: string): Promise<DeliveryAgentProfile | undefined> {
    const [profile] = await db.select().from(deliveryAgentProfiles).where(eq(deliveryAgentProfiles.userProfileId, userProfileId));
    return profile;
  }

  async getDeliveryAgentProfileById(id: string): Promise<DeliveryAgentProfile | undefined> {
    const [profile] = await db.select().from(deliveryAgentProfiles).where(eq(deliveryAgentProfiles.id, id));
    return profile;
  }

  /** Updates the profile instead if there already is one. */
  async createDeliveryAgentProfile(profile: InsertDeliveryAgentProfile): Promise<DeliveryAgentProfile> {
    const { userProfileId, ...data } = profile;
    return db.transaction(async (tx) => {
      // Two requests at once wait for each other here
      await tx.select({ id: userProfiles.id }).from(userProfiles).where(eq(userProfiles.id, userProfileId)).for("update");
      const [updated] = await tx.update(deliveryAgentProfiles).set(data).where(eq(deliveryAgentProfiles.userProfileId, userProfileId)).returning();
      if (updated) return updated;
      const [created] = await tx.insert(deliveryAgentProfiles).values(profile).returning();
      return created;
    });
  }

  // Donations
  async getDonation(id: string): Promise<Donation | undefined> {
    const [donation] = await db.select().from(donations).where(eq(donations.id, id));
    return donation;
  }

  async getDonationsByDonor(donorProfileId: string): Promise<Donation[]> {
    return db
      .select()
      .from(donations)
      .where(eq(donations.donorProfileId, donorProfileId))
      .orderBy(desc(donations.createdAt));
  }

  async getAvailableDonations(): Promise<Donation[]> {
    return db
      .select()
      .from(donations)
      .where(eq(donations.status, "listed"))
      .orderBy(desc(donations.createdAt));
  }

  async getDonationsByNgo(ngoProfileId: string, statuses?: string[]): Promise<Donation[]> {
    if (statuses && statuses.length > 0) {
      return db
        .select()
        .from(donations)
        .where(and(
          eq(donations.ngoProfileId, ngoProfileId),
          inArray(donations.status, statuses as any)
        ))
        .orderBy(desc(donations.createdAt));
    }
    return db
      .select()
      .from(donations)
      .where(eq(donations.ngoProfileId, ngoProfileId))
      .orderBy(desc(donations.createdAt));
  }

  async getWarehouseDonations(ngoProfileId: string): Promise<Donation[]> {
    return db
      .select()
      .from(donations)
      .where(and(
        eq(donations.ngoProfileId, ngoProfileId),
        eq(donations.status, "in_warehouse")
      ))
      .orderBy(desc(donations.createdAt));
  }

  async getDistributedDonations(ngoProfileId: string): Promise<Donation[]> {
    return db
      .select()
      .from(donations)
      .where(and(
        eq(donations.ngoProfileId, ngoProfileId),
        eq(donations.status, "distributed")
      ))
      .orderBy(desc(donations.distributedAt));
  }

  async createDonation(donation: InsertDonation): Promise<Donation> {
    const [created] = await db.insert(donations).values(donation).returning();
    return created;
  }

  async updateDonation(id: string, updates: Partial<Donation>): Promise<Donation | undefined> {
    const [updated] = await db
      .update(donations)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(donations.id, id))
      .returning();
    return updated;
  }

  /** Listings nobody accepted before their availability window closed. */
  async expireStaleDonations(): Promise<void> {
    await db
      .update(donations)
      .set({ status: "expired", updatedAt: new Date() })
      .where(and(eq(donations.status, "listed"), lt(donations.availabilityEnd, new Date())));
  }

  /** Returns undefined when the donation is no longer available. */
  async acceptDonation(
    id: string,
    updates: { ngoProfileId: string; priority: Priority },
    task: InsertDeliveryTask,
  ): Promise<Donation | undefined> {
    return db.transaction(async (tx) => {
      const now = new Date();
      const [accepted] = await tx
        .update(donations)
        .set({ ...updates, status: "assigned", acceptedAt: now, updatedAt: now })
        .where(and(
          eq(donations.id, id),
          eq(donations.status, "listed"),
          gt(donations.availabilityEnd, now)
        ))
        .returning();
      if (accepted) {
        await tx.insert(deliveryTasks).values(task);
      }
      return accepted;
    });
  }

  /** Returns undefined unless the donation was delivered to this NGO. */
  async confirmDonationReceipt(
    id: string,
    ngoProfileId: string,
    receiptStatus: WarehouseReceiptStatus,
  ): Promise<Donation | undefined> {
    const now = new Date();
    const [updated] = await db
      .update(donations)
      .set({
        status: "in_warehouse",
        warehouseReceiptStatus: receiptStatus,
        warehouseReceivedAt: now,
        updatedAt: now,
      })
      .where(and(
        eq(donations.id, id),
        eq(donations.ngoProfileId, ngoProfileId),
        eq(donations.status, "delivered")
      ))
      .returning();
    return updated;
  }

  // Delivery Tasks
  async getDeliveryTask(id: string): Promise<DeliveryTask | undefined> {
    const [task] = await db.select().from(deliveryTasks).where(eq(deliveryTasks.id, id));
    return task;
  }

  async getDeliveryTaskByDonationId(donationId: string): Promise<DeliveryTask | undefined> {
    const [task] = await db
      .select()
      .from(deliveryTasks)
      .where(eq(deliveryTasks.donationId, donationId))
      .orderBy(desc(deliveryTasks.createdAt))
      .limit(1);
    return task;
  }

  async getAvailableTasks(): Promise<DeliveryTask[]> {
    return db
      .select()
      .from(deliveryTasks)
      .where(eq(deliveryTasks.status, "pending"))
      .orderBy(desc(deliveryTasks.createdAt));
  }

  async getTasksByAgent(agentProfileId: string, statuses?: string[]): Promise<DeliveryTask[]> {
    if (statuses && statuses.length > 0) {
      return db
        .select()
        .from(deliveryTasks)
        .where(and(
          eq(deliveryTasks.deliveryAgentProfileId, agentProfileId),
          inArray(deliveryTasks.status, statuses as any)
        ))
        .orderBy(desc(deliveryTasks.createdAt));
    }
    return db
      .select()
      .from(deliveryTasks)
      .where(eq(deliveryTasks.deliveryAgentProfileId, agentProfileId))
      .orderBy(desc(deliveryTasks.createdAt));
  }

  async getCompletedTasksByAgent(agentProfileId: string): Promise<DeliveryTask[]> {
    return db
      .select()
      .from(deliveryTasks)
      .where(and(
        eq(deliveryTasks.deliveryAgentProfileId, agentProfileId),
        eq(deliveryTasks.status, "completed")
      ))
      .orderBy(desc(deliveryTasks.createdAt));
  }

  async createDeliveryTask(task: InsertDeliveryTask): Promise<DeliveryTask> {
    const [created] = await db.insert(deliveryTasks).values(task).returning();
    return created;
  }

  async updateDeliveryTask(id: string, updates: Partial<DeliveryTask>): Promise<DeliveryTask | undefined> {
    const [updated] = await db
      .update(deliveryTasks)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(deliveryTasks.id, id))
      .returning();
    return updated;
  }

  /**
   * Moves a task and its donation one step forward. Returns undefined when the
   * task is not this agent's or is not at the step the proof belongs to.
   */
  async submitDeliveryProof(
    taskId: string,
    agentProfileId: string,
    proofType: "pickup" | "delivery",
    proofUrl: string,
  ): Promise<DeliveryTask | undefined> {
    const now = new Date();
    const isPickup = proofType === "pickup";

    return db.transaction(async (tx) => {
      const [task] = await tx
        .update(deliveryTasks)
        .set(isPickup
          ? { status: "in_progress", pickupProofUrl: proofUrl, pickupTimestamp: now, updatedAt: now }
          : { status: "completed", deliveryProofUrl: proofUrl, deliveryTimestamp: now, updatedAt: now })
        .where(and(
          eq(deliveryTasks.id, taskId),
          eq(deliveryTasks.deliveryAgentProfileId, agentProfileId),
          eq(deliveryTasks.status, isPickup ? "accepted" : "in_progress")
        ))
        .returning();
      if (task) {
        await tx
          .update(donations)
          .set(isPickup
            ? { status: "collected", pickupProofUrl: proofUrl, updatedAt: now }
            : { status: "delivered", deliveryProofUrl: proofUrl, updatedAt: now })
          .where(eq(donations.id, task.donationId));
      }
      return task;
    });
  }

  // Distribution Events
  async getDistributionEventsByNgo(ngoProfileId: string): Promise<DistributionEvent[]> {
    return db
      .select()
      .from(distributionEvents)
      .where(eq(distributionEvents.ngoProfileId, ngoProfileId))
      .orderBy(desc(distributionEvents.createdAt));
  }

  async createDistributionEvent(event: InsertDistributionEvent): Promise<DistributionEvent> {
    const [created] = await db.insert(distributionEvents).values(event).returning();
    return created;
  }

  async updateDistributionEvent(id: string, updates: Partial<DistributionEvent>): Promise<DistributionEvent | undefined> {
    const [updated] = await db
      .update(distributionEvents)
      .set(updates)
      .where(eq(distributionEvents.id, id))
      .returning();
    return updated;
  }

  /** Throws ConflictError if the event is already completed or an item is unusable or not in the warehouse. */
  async completeDistributionEvent(
    id: string,
    ngoProfileId: string,
    donationIds: string[],
    details: EventCompletion,
  ): Promise<DistributionEvent> {
    const now = new Date();
    return db.transaction(async (tx) => {
      const [event] = await tx
        .update(distributionEvents)
        .set({
          ...details,
          status: "completed",
          itemCount: donationIds.length,
          isPublished: true,
          completedAt: now,
        })
        .where(and(
          eq(distributionEvents.id, id),
          eq(distributionEvents.ngoProfileId, ngoProfileId),
          eq(distributionEvents.status, "scheduled")
        ))
        .returning();
      if (!event) {
        throw new ConflictError("Event is already completed");
      }

      if (donationIds.length > 0) {
        const distributed = await tx
          .update(donations)
          .set({ status: "distributed", distributionEventId: id, distributedAt: now, updatedAt: now })
          .where(and(
            inArray(donations.id, donationIds),
            eq(donations.ngoProfileId, ngoProfileId),
            eq(donations.status, "in_warehouse"),
            or(isNull(donations.warehouseReceiptStatus), ne(donations.warehouseReceiptStatus, "unusable"))
          ))
          .returning({ id: donations.id });
        if (distributed.length !== donationIds.length) {
          throw new ConflictError("Some of the selected items are unusable or not in your warehouse");
        }
      }
      return event;
    });
  }

  // Areas
  async searchAreas(query: string): Promise<Area[]> {
    if (!query || query.length < 2) return [];
    const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
    return db
      .select()
      .from(areas)
      .where(ilike(areas.displayName, pattern))
      .orderBy(desc(areas.usageCount))
      .limit(10);
  }

  async getAreaByName(name: string): Promise<Area | undefined> {
    const normalized = name.toLowerCase().trim();
    const [area] = await db
      .select()
      .from(areas)
      .where(sql`lower(${areas.name}) = ${normalized}`)
      .limit(1);
    return area;
  }

  async upsertArea(areaData: InsertArea): Promise<Area> {
    const normalized = areaData.name.toLowerCase().trim();
    const existing = await this.getAreaByName(normalized);
    
    if (existing) {
      const [updated] = await db
        .update(areas)
        .set({ usageCount: sql`${areas.usageCount} + 1` })
        .where(eq(areas.id, existing.id))
        .returning();
      return updated;
    }
    
    const [created] = await db
      .insert(areas)
      .values({ ...areaData, name: normalized })
      .returning();
    return created;
  }

  // NGO Consent Requests
  async getConsentRequest(id: string): Promise<NgoConsentRequest | undefined> {
    const [request] = await db.select().from(ngoConsentRequests).where(eq(ngoConsentRequests.id, id));
    return request;
  }

  async getConsentRequestByDonation(donationId: string, donorProfileId: string): Promise<NgoConsentRequest | undefined> {
    const [request] = await db
      .select()
      .from(ngoConsentRequests)
      .where(and(
        eq(ngoConsentRequests.donationId, donationId),
        eq(ngoConsentRequests.donorProfileId, donorProfileId)
      ))
      .orderBy(desc(ngoConsentRequests.requestedAt))
      .limit(1);
    return request;
  }

  async getConsentRequestsByNgo(ngoProfileId: string, status?: ConsentRequestStatus): Promise<NgoConsentRequest[]> {
    if (status) {
      return db
        .select()
        .from(ngoConsentRequests)
        .where(and(
          eq(ngoConsentRequests.ngoProfileId, ngoProfileId),
          eq(ngoConsentRequests.status, status),
          status === "pending"
            ? or(isNull(ngoConsentRequests.expiresAt), gt(ngoConsentRequests.expiresAt, new Date()))
            : undefined
        ))
        .orderBy(desc(ngoConsentRequests.requestedAt));
    }
    return db
      .select()
      .from(ngoConsentRequests)
      .where(eq(ngoConsentRequests.ngoProfileId, ngoProfileId))
      .orderBy(desc(ngoConsentRequests.requestedAt));
  }

  async getConsentRequestsByDonor(donorProfileId: string): Promise<NgoConsentRequest[]> {
    return db
      .select()
      .from(ngoConsentRequests)
      .where(eq(ngoConsentRequests.donorProfileId, donorProfileId))
      .orderBy(desc(ngoConsentRequests.requestedAt));
  }

  /** Throws ConflictError if there already is an open or approved request. */
  async createConsentRequest(request: InsertNgoConsentRequest): Promise<NgoConsentRequest> {
    return db.transaction(async (tx) => {
      // Two requests at once wait for each other here
      await tx.select({ id: donations.id }).from(donations).where(eq(donations.id, request.donationId)).for("update");
      const sameRequest = and(
        eq(ngoConsentRequests.donationId, request.donationId),
        eq(ngoConsentRequests.donorProfileId, request.donorProfileId)
      );
      await tx
        .update(ngoConsentRequests)
        .set({ status: "expired" })
        .where(and(sameRequest, eq(ngoConsentRequests.status, "pending"), lt(ngoConsentRequests.expiresAt, new Date())));
      const [open] = await tx
        .select({ status: ngoConsentRequests.status })
        .from(ngoConsentRequests)
        .where(and(sameRequest, inArray(ngoConsentRequests.status, ["pending", "approved"])))
        .limit(1);
      if (open) {
        throw new ConflictError(`Request already ${open.status}`);
      }
      const [created] = await tx.insert(ngoConsentRequests).values(request).returning();
      return created;
    });
  }

  /** Returns undefined if the request was already answered or has expired. */
  async answerConsentRequest(id: string, decision: "approved" | "denied", ngoNote: string | null): Promise<NgoConsentRequest | undefined> {
    const [updated] = await db
      .update(ngoConsentRequests)
      .set({ status: decision, ngoNote, respondedAt: new Date() })
      .where(and(
        eq(ngoConsentRequests.id, id),
        eq(ngoConsentRequests.status, "pending"),
        or(isNull(ngoConsentRequests.expiresAt), gt(ngoConsentRequests.expiresAt, new Date()))
      ))
      .returning();
    return updated;
  }

  // Extended queries
  async getNgoProfileById(id: string): Promise<NgoProfile | undefined> {
    const [profile] = await db.select().from(ngoProfiles).where(eq(ngoProfiles.id, id));
    return profile;
  }

  async getDistributionEvent(id: string): Promise<DistributionEvent | undefined> {
    const [event] = await db.select().from(distributionEvents).where(eq(distributionEvents.id, id));
    return event;
  }

  // NGO Invite Links
  async getInviteLink(id: string): Promise<NgoInviteLink | undefined> {
    const [link] = await db.select().from(ngoInviteLinks).where(eq(ngoInviteLinks.id, id));
    return link;
  }

  async getInviteLinkByCode(code: string): Promise<NgoInviteLink | undefined> {
    const [link] = await db.select().from(ngoInviteLinks).where(eq(ngoInviteLinks.code, code));
    return link;
  }

  async getInviteLinksByNgo(ngoProfileId: string): Promise<NgoInviteLink[]> {
    return db
      .select()
      .from(ngoInviteLinks)
      .where(eq(ngoInviteLinks.ngoProfileId, ngoProfileId))
      .orderBy(desc(ngoInviteLinks.createdAt));
  }

  async createInviteLink(link: InsertNgoInviteLink): Promise<NgoInviteLink> {
    const [created] = await db.insert(ngoInviteLinks).values(link).returning();
    return created;
  }

  async updateInviteLink(id: string, updates: Partial<NgoInviteLink>): Promise<NgoInviteLink | undefined> {
    const [updated] = await db
      .update(ngoInviteLinks)
      .set(updates)
      .where(eq(ngoInviteLinks.id, id))
      .returning();
    return updated;
  }

  /** Uses up one signup. Returns false when the link can no longer be used. */
  async redeemInviteLink(id: string): Promise<boolean> {
    const redeemed = await db
      .update(ngoInviteLinks)
      .set({ usedCount: sql`coalesce(${ngoInviteLinks.usedCount}, 0) + 1` })
      .where(and(
        eq(ngoInviteLinks.id, id),
        eq(ngoInviteLinks.isActive, true),
        or(isNull(ngoInviteLinks.expiresAt), gt(ngoInviteLinks.expiresAt, new Date())),
        or(
          isNull(ngoInviteLinks.maxUses),
          sql`coalesce(${ngoInviteLinks.usedCount}, 0) < ${ngoInviteLinks.maxUses}`
        )
      ))
      .returning({ id: ngoInviteLinks.id });
    return redeemed.length > 0;
  }

  // Volunteer management
  async getVolunteersByNgo(ngoProfileId: string): Promise<DeliveryAgentProfile[]> {
    return db
      .select()
      .from(deliveryAgentProfiles)
      .where(eq(deliveryAgentProfiles.affiliatedNgoId, ngoProfileId))
      .orderBy(desc(deliveryAgentProfiles.createdAt));
  }

  async getAvailableTasksForAgent(agentProfile: DeliveryAgentProfile): Promise<DeliveryTask[]> {
    // Agents must be approved and affiliated with an NGO to see any tasks
    if (agentProfile.approvalStatus !== "approved" || !agentProfile.affiliatedNgoId) {
      return [];
    }
    
    // Show only tasks from their affiliated NGO that are either:
    // - Unassigned tasks from their NGO
    // - Tasks specifically assigned to this agent
    return db
      .select()
      .from(deliveryTasks)
      .where(and(
        eq(deliveryTasks.status, "pending"),
        eq(deliveryTasks.ngoProfileId, agentProfile.affiliatedNgoId),
        or(
          // Unassigned tasks from their NGO
          and(
            isNull(deliveryTasks.deliveryAgentProfileId),
            eq(deliveryTasks.assignmentType, "unassigned")
          ),
          // Tasks specifically assigned to this agent
          eq(deliveryTasks.deliveryAgentProfileId, agentProfile.id)
        )
      ))
      .orderBy(desc(deliveryTasks.createdAt));
  }

  async updateDeliveryAgentProfile(id: string, updates: Partial<DeliveryAgentProfile>): Promise<DeliveryAgentProfile | undefined> {
    const [updated] = await db
      .update(deliveryAgentProfiles)
      .set(updates)
      .where(eq(deliveryAgentProfiles.id, id))
      .returning();
    return updated;
  }

  async getAvailableVolunteersForNgo(ngoProfileId: string): Promise<DeliveryAgentProfile[]> {
    return db
      .select()
      .from(deliveryAgentProfiles)
      .where(and(
        eq(deliveryAgentProfiles.affiliatedNgoId, ngoProfileId),
        eq(deliveryAgentProfiles.approvalStatus, "approved"),
        eq(deliveryAgentProfiles.isAvailable, true)
      ))
      .orderBy(desc(deliveryAgentProfiles.createdAt));
  }

  /**
   * Gives a task to an agent, also when somebody else had it. An item that was
   * already collected is handed over and stays in progress.
   */
  async assignAgentToTask(taskId: string, agentProfileId: string, assignmentType: AssignmentType): Promise<DeliveryTask | undefined> {
    const [updated] = await db
      .update(deliveryTasks)
      .set({
        deliveryAgentProfileId: agentProfileId,
        assignmentType,
        status: sql`case when ${deliveryTasks.status} = 'pending' then 'accepted'::task_status else ${deliveryTasks.status} end`,
        updatedAt: new Date(),
      })
      .where(and(
        eq(deliveryTasks.id, taskId),
        inArray(deliveryTasks.status, ["pending", "accepted", "in_progress"])
      ))
      .returning();
    return updated;
  }

  async getTasksByNgo(ngoProfileId: string): Promise<DeliveryTask[]> {
    return db
      .select()
      .from(deliveryTasks)
      .where(eq(deliveryTasks.ngoProfileId, ngoProfileId))
      .orderBy(desc(deliveryTasks.createdAt));
  }

  /** Returns undefined if the agent does not belong to this NGO (any more). */
  async approveAgent(agentProfileId: string, ngoProfileId: string): Promise<DeliveryAgentProfile | undefined> {
    const [approved] = await db
      .update(deliveryAgentProfiles)
      .set({ approvalStatus: "approved" })
      .where(and(
        eq(deliveryAgentProfiles.id, agentProfileId),
        eq(deliveryAgentProfiles.affiliatedNgoId, ngoProfileId)
      ))
      .returning();
    return approved;
  }

  /**
   * Applies `updates` that take an agent off an NGO's team, and frees the tasks
   * they have not started. Throws ConflictError while they carry an item of
   * this NGO, because nobody could deliver it any more. Returns undefined if
   * the agent does not belong to the NGO.
   */
  async releaseAgent(
    agentProfileId: string,
    ngoProfileId: string,
    updates: Partial<DeliveryAgentProfile>,
  ): Promise<{ profile: DeliveryAgentProfile; unassignedCount: number } | undefined> {
    return db.transaction(async (tx) => {
      const [profile] = await tx
        .update(deliveryAgentProfiles)
        .set(updates)
        .where(and(
          eq(deliveryAgentProfiles.id, agentProfileId),
          eq(deliveryAgentProfiles.affiliatedNgoId, ngoProfileId)
        ))
        .returning();
      if (!profile) return undefined;

      // Before the check below: this waits for a pickup that is being saved
      const unassigned = await tx
        .update(deliveryTasks)
        .set({
          deliveryAgentProfileId: null,
          assignmentType: "unassigned",
          status: "pending",
          updatedAt: new Date(),
        })
        .where(and(
          eq(deliveryTasks.deliveryAgentProfileId, agentProfileId),
          inArray(deliveryTasks.status, ["pending", "accepted"])
        ))
        .returning({ id: deliveryTasks.id });

      const [carried] = await tx
        .select({ id: deliveryTasks.id })
        .from(deliveryTasks)
        .where(and(
          eq(deliveryTasks.deliveryAgentProfileId, agentProfileId),
          eq(deliveryTasks.ngoProfileId, ngoProfileId),
          eq(deliveryTasks.status, "in_progress")
        ))
        .limit(1);
      if (carried) {
        throw new ConflictError("The agent is carrying an item");
      }

      return { profile, unassignedCount: unassigned.length };
    });
  }

  // Monetary donations
  async createMonetaryDonation(donation: InsertMonetaryDonation): Promise<MonetaryDonation> {
    const [created] = await db.insert(monetaryDonations).values(donation).returning();
    return created;
  }

  async getMonetaryDonation(id: string): Promise<MonetaryDonation | undefined> {
    const [donation] = await db.select().from(monetaryDonations).where(eq(monetaryDonations.id, id));
    return donation;
  }

  async getMonetaryDonationByCheckoutSession(sessionId: string): Promise<MonetaryDonation | undefined> {
    const [donation] = await db.select().from(monetaryDonations)
      .where(eq(monetaryDonations.stripeCheckoutSessionId, sessionId));
    return donation;
  }

  async updateMonetaryDonation(id: string, updates: Partial<MonetaryDonation>): Promise<MonetaryDonation | undefined> {
    const [updated] = await db.update(monetaryDonations).set(updates).where(eq(monetaryDonations.id, id)).returning();
    return updated;
  }

  /** A confirmed payment always wins, whatever state the donation was left in. */
  async completeMonetaryDonation(id: string, paymentIntentId?: string): Promise<MonetaryDonation | undefined> {
    const [updated] = await db
      .update(monetaryDonations)
      .set({ status: "completed", completedAt: new Date(), stripePaymentIntentId: paymentIntentId })
      .where(and(
        eq(monetaryDonations.id, id),
        notInArray(monetaryDonations.status, ["completed", "refunded"])
      ))
      .returning();
    return updated;
  }

  /** Never touches a donation that has been paid in the meantime. */
  async closePendingMonetaryDonation(id: string, status: "failed" | "expired"): Promise<void> {
    await db
      .update(monetaryDonations)
      .set({ status })
      .where(and(eq(monetaryDonations.id, id), eq(monetaryDonations.status, "pending")));
  }

  async getMonetaryDonationsByDonor(donorProfileId: string): Promise<MonetaryDonation[]> {
    return db.select().from(monetaryDonations)
      .where(eq(monetaryDonations.donorProfileId, donorProfileId))
      .orderBy(desc(monetaryDonations.createdAt));
  }

  async getMonetaryDonationsByNgo(ngoProfileId: string): Promise<MonetaryDonation[]> {
    return db.select().from(monetaryDonations)
      .where(eq(monetaryDonations.ngoProfileId, ngoProfileId))
      .orderBy(desc(monetaryDonations.createdAt));
  }

  async getTotalMonetaryDonationsByNgo(ngoProfileId: string): Promise<number> {
    const result = await db.select({ total: sql<number>`COALESCE(SUM(amount), 0)`.mapWith(Number) })
      .from(monetaryDonations)
      .where(and(
        eq(monetaryDonations.ngoProfileId, ngoProfileId),
        eq(monetaryDonations.status, "completed")
      ));
    return result[0]?.total || 0;
  }

  async deleteMonetaryDonation(id: string): Promise<void> {
    await db.delete(monetaryDonations).where(eq(monetaryDonations.id, id));
  }
}

export const storage = new DatabaseStorage();

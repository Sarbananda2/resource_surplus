/**
 * API tests against a real PostgreSQL database.
 *
 * They need TEST_DATABASE_URL, a throwaway database with the schema applied
 * (see "Tests" in the README), and are skipped without it.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import Stripe from "stripe";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const webhookSecret = "whsec_test";

// Set explicitly, also when empty, so that a local .env file cannot point the
// tests at another database or at real accounts.
Object.assign(process.env, {
  NODE_ENV: "test",
  DATABASE_URL: testDatabaseUrl ?? "",
  CLOUD_SQL_DATABASE_URL_DEV: testDatabaseUrl ?? "",
  SESSION_SECRET: "test-secret",
  REPL_ID: "",
  APP_URL: "",
  REPLIT_DOMAINS: "",
  FIREBASE_SERVICE_ACCOUNT_KEY_DEV: "",
  STRIPE_SECRET_KEY: "sk_test_not_a_real_key",
  STRIPE_PUBLISHABLE_KEY: "pk_test_not_a_real_key",
  STRIPE_WEBHOOK_SECRET: webhookSecret,
  GOOGLE_MAPS_API_KEY: "",
});

let baseUrl = "";

interface Result {
  status: number;
  body: any;
}

/** One signed-in browser. */
class Client {
  private cookie = "";

  async request(method: string, path: string, body?: unknown): Promise<Result> {
    const res = await fetch(baseUrl + path, {
      method,
      redirect: "manual",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) this.cookie = setCookie.split(";")[0];
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Not JSON
    }
    return { status: res.status, body: parsed };
  }

  get = (path: string) => this.request("GET", path);
  post = (path: string, body: unknown = {}) => this.request("POST", path, body);
  patch = (path: string, body: unknown) => this.request("PATCH", path, body);

  /** Like post(), but fails the test unless the call succeeds. */
  async ok(path: string, body: unknown = {}): Promise<any> {
    const result = await this.post(path, body);
    assert.ok(result.status < 300, `POST ${path}: ${result.status} ${JSON.stringify(result.body)}`);
    return result.body;
  }
}

const HOUR = 60 * 60 * 1000;
const photo = () => `/objects/uploads/${randomUUID()}`;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

function newDonation(overrides: Record<string, unknown> = {}) {
  return {
    category: "food",
    quantity: 5,
    condition: "usable",
    area: "Downtown",
    availabilityStart: inHours(-1),
    availabilityEnd: inHours(24),
    ...overrides,
  };
}

async function signUp(role: string, name: string): Promise<Client> {
  const client = new Client();
  await client.ok("/api/auth/register", {
    email: `${name}-${randomUUID()}@example.com`,
    password: "correct horse",
    firstName: name,
    lastName: "Tester",
  });
  await client.ok("/api/profile", { role });
  return client;
}

async function signUpNgo(name: string): Promise<Client> {
  const client = await signUp("ngo", name);
  await client.ok("/api/ngo/onboard", {
    organizationName: `${name} Relief`,
    warehouseArea: "Midtown",
    categories: ["food"],
  });
  return client;
}

describe("API", { skip: testDatabaseUrl ? false : "TEST_DATABASE_URL is not set" }, () => {
  let server: Server;
  let modules: { pool: typeof import("../server/db").pool; storage: typeof import("../server/storage").storage };
  let donor: Client, otherDonor: Client, ngo: Client, otherNgo: Client, agent: Client, otherAgent: Client;
  let agentProfileId: string;
  let ngoProfileId: string;

  async function hire(client: Client, organization: Client): Promise<string> {
    const link = await organization.ok("/api/ngo/invite-links", { label: "Tests" });
    const joined = await client.ok("/api/delivery-agent/register-with-invite", {
      inviteCode: link.code,
      operatingArea: "Downtown",
      transportType: "car",
      loadCapacity: "large",
    });
    await organization.ok(`/api/ngo/volunteers/${joined.profile.id}/approve`);
    return joined.profile.id;
  }

  async function profileId(client: Client, kind: "userProfile" | "ngoProfile"): Promise<string> {
    return (await client.get("/api/profile")).body[kind].id;
  }

  /** A donation accepted by `ngo` and assigned to `agent`. */
  async function acceptedDonation() {
    const donation = await donor.ok("/api/donations", newDonation());
    await ngo.ok(`/api/ngo/donations/${donation.id}/accept`, { assignedAgentProfileId: agentProfileId });
    const tasks = (await agent.get("/api/delivery/tasks/mine")).body;
    return { donation, task: tasks.find((t: any) => t.donationId === donation.id) };
  }

  async function warehouseDonation(status = "received"): Promise<string> {
    const { donation, task } = await acceptedDonation();
    await agent.ok(`/api/delivery/tasks/${task.id}/proof`, { proofType: "pickup", proofUrl: photo() });
    await agent.ok(`/api/delivery/tasks/${task.id}/proof`, { proofType: "delivery", proofUrl: photo() });
    await ngo.ok(`/api/ngo/donations/${donation.id}/confirm-receipt`, { status });
    return donation.id;
  }

  before(async () => {
    const { createApp } = await import("../server/app");
    const { pool } = await import("../server/db");
    const { storage } = await import("../server/storage");
    modules = { pool, storage };

    const { httpServer } = await createApp();
    server = httpServer;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    [donor, otherDonor, ngo, otherNgo, agent, otherAgent] = await Promise.all([
      signUp("donor", "Donor"),
      signUp("donor", "Other"),
      signUpNgo("Harbor"),
      signUpNgo("Valley"),
      signUp("delivery_agent", "Agent"),
      signUp("delivery_agent", "Rider"),
    ]);
    agentProfileId = await hire(agent, ngo);
    await hire(otherAgent, otherNgo);
    ngoProfileId = await profileId(ngo, "ngoProfile");
  });

  after(async () => {
    server?.closeAllConnections();
    server?.close();
    await modules?.pool.end();
  });

  describe("accounts", () => {
    test("password is never returned and email is case-insensitive", async () => {
      const email = `Mixed-${randomUUID()}@Example.com`;
      const client = new Client();
      const user = await client.ok("/api/auth/register", { email, password: "long enough", firstName: "A", lastName: "B" });
      assert.equal(user.password, undefined);

      const again = await new Client().post("/api/auth/register", {
        email: email.toLowerCase(), password: "long enough", firstName: "A", lastName: "B",
      });
      assert.equal(again.status, 400);

      const other = new Client();
      assert.equal((await other.post("/api/auth/login", { email: email.toUpperCase(), password: "long enough" })).status, 200);
      assert.equal((await other.get("/api/auth/user")).body.id, user.id);
      assert.equal((await other.post("/api/auth/login", { email, password: "wrong password" })).status, 401);
    });

    test("signing up and choosing a role twice at once keeps one account", async () => {
      const body = { email: `twice-${randomUUID()}@example.com`, password: "a-long-password", firstName: "Twice", lastName: "Tester" };
      const clients = [new Client(), new Client()];
      const signUps = await Promise.all(clients.map((c) => c.post("/api/auth/register", body)));
      assert.deepEqual(signUps.map((r) => r.status).sort(), [201, 400]);

      const client = clients[signUps.findIndex((r) => r.status === 201)];
      const roles = await Promise.all(["ngo", "ngo", "ngo"].map((role) => client.post("/api/profile", { role })));
      assert.deepEqual(roles.map((r) => r.status).sort(), [200, 400, 400]);

      const onboard = () => client.ok("/api/ngo/onboard", {
        organizationName: "Twice Relief", warehouseArea: "Docks", categories: ["food"],
      });
      const [first, second] = await Promise.all([onboard(), onboard()]);
      assert.equal(first.ngoProfile.id, second.ngoProfile.id);
    });

    test("short passwords are refused", async () => {
      const result = await new Client().post("/api/auth/register", {
        email: `${randomUUID()}@example.com`, password: "short", firstName: "A", lastName: "B",
      });
      assert.equal(result.status, 400);
    });

    test("signing out ends the session", async () => {
      const client = await signUp("donor", "Leaver");
      await client.ok("/api/auth/logout");
      assert.equal((await client.get("/api/auth/user")).status, 401);
      assert.equal((await client.get("/api/profile")).status, 401);
    });

    test("onboarding twice keeps one organization", async () => {
      const client = await signUpNgo("Twice");
      const first = await profileId(client, "ngoProfile");
      await client.ok("/api/ngo/onboard", { organizationName: "Renamed", warehouseArea: "Uptown", categories: ["food"] });
      const profile = (await client.get("/api/profile")).body.ngoProfile;
      assert.equal(profile.id, first);
      assert.equal(profile.organizationName, "Renamed");
    });
  });

  describe("access", () => {
    test("visitors who are not signed in are refused", async () => {
      const visitor = new Client();
      for (const path of ["/api/profile", "/api/donations", "/api/ngo/available-donations", "/api/ngo/tasks"]) {
        assert.equal((await visitor.get(path)).status, 401, path);
      }
      const upload = { name: "a.jpg", size: 10, contentType: "image/jpeg" };
      assert.equal((await visitor.post("/api/uploads/request-url", upload)).status, 401);
      assert.equal((await visitor.post("/api/location/reverse-geocode", { latitude: 0, longitude: 0 })).status, 401);
    });

    test("roles cannot use each other's endpoints", async () => {
      assert.equal((await donor.get("/api/ngo/available-donations")).status, 403);
      assert.equal((await ngo.post("/api/donations", newDonation())).status, 403);
      assert.equal((await ngo.post("/api/monetary-donations/checkout", { ngoProfileId, amount: 500 })).status, 403);
    });

    test("uploads are limited to images", async () => {
      const result = await donor.post("/api/uploads/request-url", { name: "a.html", size: 10, contentType: "text/html" });
      assert.equal(result.status, 400);
    });

    test("unknown API paths answer with JSON", async () => {
      const result = await donor.get("/api/does-not-exist");
      assert.equal(result.status, 404);
      assert.deepEqual(result.body, { error: "Not found" });
    });
  });

  describe("donations", () => {
    test("invalid donations are refused", async () => {
      const invalid = [
        { quantity: 0 },
        { quantity: 1.5 },
        { category: "weapons" },
        { area: " " },
        { availabilityEnd: inHours(-2) },
        { availabilityStart: inHours(-5), availabilityEnd: inHours(-2) },
      ];
      for (const overrides of invalid) {
        const result = await donor.post("/api/donations", newDonation(overrides));
        assert.equal(result.status, 400, JSON.stringify(overrides));
      }
    });

    test("go from listing to distribution", async () => {
      const { donation, task } = await acceptedDonation();
      assert.equal(task.status, "accepted");

      // Delivery cannot be confirmed before pickup
      const proof = `/api/delivery/tasks/${task.id}/proof`;
      assert.equal((await agent.post(proof, { proofType: "delivery", proofUrl: photo() })).status, 409);
      assert.equal((await agent.post(proof, { proofType: "pickup", proofUrl: "https://evil.example/x.jpg" })).status, 400);
      assert.equal((await otherAgent.post(proof, { proofType: "pickup", proofUrl: photo() })).status, 404);

      await agent.ok(proof, { proofType: "pickup", proofUrl: photo() });
      assert.equal((await agent.post(proof, { proofType: "pickup", proofUrl: photo() })).status, 409);
      await agent.ok(proof, { proofType: "delivery", proofUrl: photo() });

      const receipt = `/api/ngo/donations/${donation.id}/confirm-receipt`;
      assert.equal((await ngo.post(receipt, { status: "lost" })).status, 400);
      assert.equal((await otherNgo.post(receipt, { status: "received" })).status, 400);
      await ngo.ok(receipt, { status: "received" });

      const event = await ngo.ok("/api/ngo/distribution-events", {
        eventDate: inHours(1), distributionType: "Food drive", area: "Uptown", estimatedBeneficiaryCount: 20,
      });
      const done = await ngo.ok(`/api/ngo/distribution-events/${event.id}/complete`, {
        photoUrls: [photo()], beneficiaryCount: 25, impactDescription: "Dinner for 25", donationIds: [donation.id],
      });
      assert.equal(done.status, "completed");
      assert.equal(done.itemCount, 1);

      const details = (await donor.get(`/api/donor/donations/${donation.id}/details`)).body;
      assert.equal(details.donation.status, "distributed");
      assert.equal(details.distributionEvent.impactDescription, "Dinner for 25");
    });

    test("only one of two NGOs accepting at once wins", async () => {
      const otherAgentId = (await otherAgent.get("/api/profile")).body.deliveryAgentProfile.id;
      const donation = await donor.ok("/api/donations", newDonation());
      const results = await Promise.all([
        ngo.post(`/api/ngo/donations/${donation.id}/accept`, { assignedAgentProfileId: agentProfileId }),
        otherNgo.post(`/api/ngo/donations/${donation.id}/accept`, { assignedAgentProfileId: otherAgentId }),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    });

    test("completing an event only distributes the chosen items, once", async () => {
      const [chosen, kept] = [await warehouseDonation(), await warehouseDonation()];
      const createEvent = () => ngo.ok("/api/ngo/distribution-events", {
        eventDate: inHours(1), distributionType: "Clothes", area: "Uptown",
      });
      const [first, second, third] = [await createEvent(), await createEvent(), await createEvent()];
      const complete = (id: string, donationIds: string[]) =>
        ngo.post(`/api/ngo/distribution-events/${id}/complete`, { photoUrls: [photo()], donationIds });

      assert.equal((await complete(first.id, [chosen])).status, 200);
      assert.equal((await complete(second.id, [chosen])).status, 409);
      assert.equal((await complete(third.id, [])).status, 200);

      const warehouse = (await ngo.get("/api/ngo/donations/warehouse")).body.map((d: any) => d.id);
      assert.ok(warehouse.includes(kept));
      assert.ok(!warehouse.includes(chosen));
    });

    test("unusable items cannot be distributed", async () => {
      const [usable, unusable] = [await warehouseDonation("partially_usable"), await warehouseDonation("unusable")];
      const event = await ngo.ok("/api/ngo/distribution-events", {
        eventDate: inHours(1), distributionType: "Clothes", area: "Uptown",
      });
      const complete = (donationIds: string[]) =>
        ngo.post(`/api/ngo/distribution-events/${event.id}/complete`, { photoUrls: [photo()], donationIds });
      assert.equal((await complete([usable, unusable])).status, 409);
      assert.equal((await complete([usable])).status, 200);
    });

    test("times filled in by the database are correct in any time zone", async () => {
      const { createdAt } = await donor.ok("/api/donations", newDonation());
      assert.ok(Math.abs(Date.now() - Date.parse(createdAt)) < 60_000, createdAt);
    });

    test("expired listings are no longer offered", async () => {
      const donation = await donor.ok("/api/donations", newDonation());
      await modules.storage.updateDonation(donation.id, { availabilityEnd: new Date(Date.now() - 1000) });
      const available = (await ngo.get("/api/ngo/available-donations")).body;
      assert.ok(!available.some((d: any) => d.id === donation.id));
      const mine = (await donor.get("/api/donations")).body;
      assert.equal(mine.find((d: any) => d.id === donation.id).status, "expired");
    });
  });

  describe("privacy", () => {
    test("NGOs do not learn who donated and donors need consent to see the NGO", async () => {
      const { donation } = await acceptedDonation();
      const accepted = (await ngo.get("/api/ngo/donations/accepted")).body;
      assert.ok(accepted.length > 0);
      assert.ok(accepted.every((d: any) => !("donorProfileId" in d)));
      assert.ok(!JSON.stringify((await ngo.get(`/api/ngo/donations/${donation.id}/details`)).body).includes("donorProfileId"));

      const path = `/api/donor/donations/${donation.id}`;
      const before = (await donor.get(`${path}/details`)).body;
      assert.equal(before.ngoSummary, null);
      assert.ok(!JSON.stringify(before).includes(ngoProfileId));

      const request = await donor.ok(`${path}/ngo-request`);
      assert.equal((await donor.post(`${path}/ngo-request`)).status, 400);
      const decision = `/api/ngo/consent-requests/${request.id}/decision`;
      assert.equal((await otherNgo.post(decision, { decision: "approved" })).status, 403);
      await ngo.ok(decision, { decision: "approved" });
      assert.equal((await ngo.post(decision, { decision: "denied" })).status, 409);

      const afterwards = (await donor.get(`${path}/details`)).body;
      assert.equal(afterwards.ngoSummary.organizationName, "Harbor Relief");
    });

    test("requests and answers sent at the same time count once", async () => {
      const { donation } = await acceptedDonation();
      const ask = () => donor.post(`/api/donor/donations/${donation.id}/ngo-request`);
      const asked = await Promise.all([ask(), ask(), ask()]);
      assert.deepEqual(asked.map((r) => r.status).sort(), [200, 400, 400]);

      const { id } = asked.find((r) => r.status === 200)!.body;
      const answer = (decision: string) => ngo.post(`/api/ngo/consent-requests/${id}/decision`, { decision });
      const answered = await Promise.all([answer("approved"), answer("denied")]);
      assert.deepEqual(answered.map((r) => r.status).sort(), [200, 409]);
    });

    test("an expired request can be sent again but not answered", async () => {
      const { donation } = await acceptedDonation();
      const ask = () => donor.ok(`/api/donor/donations/${donation.id}/ngo-request`);
      const old = await ask();
      await modules.pool.query("UPDATE ngo_consent_requests SET expires_at = now() - interval '1 day' WHERE id = $1", [old.id]);
      assert.equal((await ngo.post(`/api/ngo/consent-requests/${old.id}/decision`, { decision: "approved" })).status, 409);
      assert.notEqual((await ask()).id, old.id);
    });

    test("other people's donations and tasks stay hidden", async () => {
      const { donation, task } = await acceptedDonation();
      assert.ok((await otherDonor.get(`/api/donor/donations/${donation.id}/details`)).status >= 403);
      assert.ok((await otherNgo.get(`/api/ngo/donations/${donation.id}/details`)).status >= 403);
      assert.ok((await otherAgent.get(`/api/delivery/tasks/${task.id}/details`)).status >= 403);
    });
  });

  describe("invites", () => {
    test("a single-use link admits one volunteer, also when used at once", async () => {
      const link = await ngo.ok("/api/ngo/invite-links", { maxUses: 1 });
      const people = await Promise.all([signUp("delivery_agent", "One"), signUp("delivery_agent", "Two")]);
      const results = await Promise.all(people.map((person) =>
        person.post("/api/delivery-agent/register-with-invite", { inviteCode: link.code.toLowerCase() })));
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
    });

    test("unapproved volunteers cannot be given a donation", async () => {
      const link = await ngo.ok("/api/ngo/invite-links");
      const person = await signUp("delivery_agent", "Waiting");
      const joined = await person.ok("/api/delivery-agent/register-with-invite", { inviteCode: link.code });
      const donation = await donor.ok("/api/donations", newDonation());
      const result = await ngo.post(`/api/ngo/donations/${donation.id}/accept`, {
        assignedAgentProfileId: joined.profile.id,
      });
      assert.equal(result.status, 400);
    });

    test("donors cannot use a volunteer invite", async () => {
      const link = await ngo.ok("/api/ngo/invite-links", { maxUses: 1 });
      assert.equal((await donor.post("/api/delivery-agent/register-with-invite", { inviteCode: link.code })).status, 400);
      assert.equal((await new Client().get(`/api/invite/${link.code}`)).status, 200);
    });

    test("deactivated links stop working", async () => {
      const link = await ngo.ok("/api/ngo/invite-links");
      assert.equal((await ngo.patch(`/api/ngo/invite-links/${link.id}`, { isActive: false })).status, 200);
      assert.equal((await new Client().get(`/api/invite/${link.code}`)).status, 400);
    });
  });

  describe("leaving a team", () => {
    const pickUp = (client: Client, taskId: string) =>
      client.post(`/api/delivery/tasks/${taskId}/proof`, { proofType: "pickup", proofUrl: photo() });
    const deliver = (client: Client, taskId: string) =>
      client.post(`/api/delivery/tasks/${taskId}/proof`, { proofType: "delivery", proofUrl: photo() });

    // Reused, because registrations are limited per hour
    let leaver: { client: Client; id: string } | undefined;

    /** A volunteer of `ngo`, hired again if needed, with one new task. */
    async function volunteerWithTask() {
      const client = leaver?.client ?? await signUp("delivery_agent", "Volunteer");
      const profile = (await client.get("/api/profile")).body.deliveryAgentProfile;
      const onTeam = profile?.affiliatedNgoId === ngoProfileId && profile.approvalStatus === "approved";
      leaver = { client, id: onTeam ? profile.id : await hire(client, ngo) };

      const donation = await donor.ok("/api/donations", newDonation());
      await ngo.ok(`/api/ngo/donations/${donation.id}/accept`, { assignedAgentProfileId: leaver.id });
      const tasks = (await client.get("/api/delivery/tasks/mine")).body;
      return { ...leaver, taskId: tasks.find((t: any) => t.donationId === donation.id).id as string };
    }

    const taskOf = async (taskId: string) =>
      (await ngo.get("/api/ngo/tasks")).body.find((t: any) => t.id === taskId);

    const exits: Record<string, (v: { client: Client; id: string }) => Promise<Result>> = {
      leave: ({ client }) => client.post("/api/delivery-agent/leave-ngo"),
      remove: ({ id }) => ngo.request("DELETE", `/api/ngo/volunteers/${id}`),
      reject: ({ id }) => ngo.post(`/api/ngo/volunteers/${id}/reject`),
    };

    for (const [name, exit] of Object.entries(exits)) {
      test(`${name}: frees a task that was not started`, async () => {
        const volunteer = await volunteerWithTask();
        assert.equal((await exit(volunteer)).status, 200);
        const task = await taskOf(volunteer.taskId);
        assert.equal(task.status, "pending");
        assert.equal(task.deliveryAgentProfileId, null);
      });

      test(`${name}: refused while carrying an item, and changes nothing`, async () => {
        const volunteer = await volunteerWithTask();
        const second = await donor.ok("/api/donations", newDonation());
        await ngo.ok(`/api/ngo/donations/${second.id}/accept`, { assignedAgentProfileId: volunteer.id });
        assert.equal((await pickUp(volunteer.client, volunteer.taskId)).status, 200);

        assert.equal((await exit(volunteer)).status, 409);
        const profile = (await volunteer.client.get("/api/profile")).body.deliveryAgentProfile;
        assert.equal(profile.affiliatedNgoId, ngoProfileId);
        assert.equal(profile.approvalStatus, "approved");
        assert.equal((await volunteer.client.get("/api/delivery/tasks/mine")).body.length, 2);

        assert.equal((await deliver(volunteer.client, volunteer.taskId)).status, 200);
        assert.equal((await exit(volunteer)).status, 200);
      });
    }

    test("a collected item can be handed to another volunteer", async () => {
      const volunteer = await volunteerWithTask();
      await pickUp(volunteer.client, volunteer.taskId);
      const path = `/api/ngo/tasks/${volunteer.taskId}/assign`;
      assert.equal((await otherNgo.post(path, { agentProfileId })).status, 404);
      assert.equal((await ngo.post(path, { agentProfileId: volunteer.id })).status, 400);

      const task = await ngo.ok(path, { agentProfileId });
      assert.equal(task.status, "in_progress");
      assert.ok(task.pickupProofUrl);

      assert.equal((await deliver(volunteer.client, volunteer.taskId)).status, 404);
      assert.equal((await exits.remove(volunteer)).status, 200);
      assert.equal((await deliver(agent, volunteer.taskId)).status, 200);
      assert.equal((await ngo.post(path, { agentProfileId })).status, 400);
    });

    test("leaving during a pickup never strands the item", async () => {
      for (let i = 0; i < 5; i++) {
        const volunteer = await volunteerWithTask();
        const [left, picked] = await Promise.all([exits.leave(volunteer), pickUp(volunteer.client, volunteer.taskId)]);
        const task = await taskOf(volunteer.taskId);
        if (left.status === 200) {
          assert.notEqual(picked.status, 200);
          assert.equal(task.status, "pending");
        } else {
          assert.equal(left.status, 409);
          assert.equal(task.status, "in_progress");
          assert.equal((await deliver(volunteer.client, volunteer.taskId)).status, 200);
        }
      }
    });
  });

  describe("payments", () => {
    async function pendingPayment(isAnonymous = false) {
      const sessionId = `cs_test_${randomUUID()}`;
      const donation = await modules.storage.createMonetaryDonation({
        donorProfileId: await profileId(donor, "userProfile"),
        ngoProfileId,
        amount: 50000,
        currency: "inr",
        status: "pending",
        stripeCheckoutSessionId: sessionId,
        isAnonymous,
      });
      return { id: donation.id, sessionId };
    }

    async function sendWebhook(type: string, sessionId: string, secret = webhookSecret): Promise<number> {
      const payload = JSON.stringify({
        id: `evt_${randomUUID()}`, object: "event", type,
        data: { object: { id: sessionId, object: "checkout.session", payment_status: "paid", payment_intent: "pi_test" } },
      });
      const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
      const res = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": signature },
        body: payload,
      });
      return res.status;
    }

    const statusOf = async (id: string) => (await modules.storage.getMonetaryDonation(id))?.status;

    test("only a correctly signed webhook completes a donation", async () => {
      const { id, sessionId } = await pendingPayment();
      assert.equal(await sendWebhook("checkout.session.completed", sessionId, "whsec_wrong"), 400);
      assert.equal((await new Client().post("/api/stripe/checkout-completed", { sessionId })).status, 404);
      assert.equal(await statusOf(id), "pending");

      assert.equal(await sendWebhook("checkout.session.completed", sessionId), 200);
      assert.equal(await statusOf(id), "completed");

      // Stripe does not guarantee the order of events
      assert.equal(await sendWebhook("checkout.session.expired", sessionId), 200);
      assert.equal(await statusOf(id), "completed");
    });

    test("anonymous donations do not reveal the donor", async () => {
      const { id } = await pendingPayment(true);
      const { donations } = (await ngo.get("/api/ngo/monetary-donations")).body;
      const donation = donations.find((d: any) => d.id === id);
      assert.equal(donation.donorName, "Anonymous Donor");
      assert.equal(donation.donorProfileId, undefined);
      assert.equal(donation.stripeCheckoutSessionId, undefined);
    });

    test("invalid amounts are refused before reaching Stripe", async () => {
      for (const amount of [0, 99, 100.5, -500, "500", 100_000_000]) {
        const result = await donor.post("/api/monetary-donations/checkout", { ngoProfileId, amount });
        assert.equal(result.status, 400, String(amount));
      }
    });
  });
});

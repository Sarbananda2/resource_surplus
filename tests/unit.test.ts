import { findReusableDonation } from "../server/checkout";
import type { MonetaryDonation } from "@shared/schema";
import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";
import { getBaseUrl, isBlockedTestAccount } from "../server/env";
import { rateLimit } from "../server/rateLimit";
import {
  formatTime, getLoadCapacityLabel, getTransportTypeLabel,
} from "../shared/constants";

describe("getBaseUrl", () => {
  const request = { protocol: "http", get: () => "localhost:5000" };
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  test("prefers APP_URL and drops the trailing slash", () => {
    process.env.APP_URL = "https://surplus.example/";
    process.env.REPLIT_DOMAINS = "app.replit.example";
    assert.equal(getBaseUrl(request), "https://surplus.example");
  });

  test("uses the first Replit domain next", () => {
    delete process.env.APP_URL;
    process.env.REPLIT_DOMAINS = "one.example,two.example";
    assert.equal(getBaseUrl(request), "https://one.example");
  });

  test("uses the request during development", () => {
    delete process.env.APP_URL;
    delete process.env.REPLIT_DOMAINS;
    assert.equal(getBaseUrl(request), "http://localhost:5000");
  });
});

test("test accounts only work in production on a demo site", () => {
  const original = { ...process.env };
  try {
    process.env.NODE_ENV = "development";
    delete process.env.VITE_SHOW_DEMO_ACCOUNTS;
    assert.equal(isBlockedTestAccount("donor@test.com"), false);
    process.env.NODE_ENV = "production";
    assert.equal(isBlockedTestAccount(" Donor@Test.com "), true);
    assert.equal(isBlockedTestAccount("someone@example.com"), false);
    process.env.VITE_SHOW_DEMO_ACCOUNTS = "true";
    assert.equal(isBlockedTestAccount("donor@test.com"), false);
  } finally {
    process.env = original;
  }
});

test("rateLimit answers 429 with Retry-After once the limit is passed", async () => {
  const app = express();
  app.get("/", rateLimit({ windowMs: 60_000, max: 2 }), (_req, res) => {
    res.json({ ok: true });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await fetch(url)).status, 200);
    const blocked = await fetch(url);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("labels cover known, unknown and missing values", () => {
  assert.equal(getTransportTypeLabel("bicycle"), "Bicycle");
  assert.equal(getTransportTypeLabel("cargo_bike"), "Cargo bike");
  assert.equal(getLoadCapacityLabel(null), "Not specified");
  assert.equal(formatTime("00:05"), "12:05 AM");
  assert.equal(formatTime("13:30"), "1:30 PM");
});

test("a checkout page is only reused for exactly the same donation", () => {
  const now = Date.now();
  const donation = {
    id: "d1", donorProfileId: "p1", ngoProfileId: "n1", amount: 5000, currency: "inr", status: "pending",
    message: null, isAnonymous: false, stripeCheckoutSessionId: "cs_1", createdAt: new Date(now),
  } as MonetaryDonation;
  const request = { ngoProfileId: "n1", amount: 5000, isAnonymous: false };
  const find = (changes: object, since = now - 1000) =>
    findReusableDonation([donation], { ...request, ...changes }, new Date(since))?.id;

  assert.equal(find({}), "d1");
  assert.equal(find({ message: "" }), "d1");
  assert.equal(find({ isAnonymous: true }), undefined);
  assert.equal(find({ message: "Good luck" }), undefined);
  assert.equal(find({ amount: 6000 }), undefined);
  assert.equal(find({ ngoProfileId: "n2" }), undefined);
  assert.equal(find({}, now + 1000), undefined);
});

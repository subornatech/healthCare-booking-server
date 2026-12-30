/**
 * Live dashboard + public catalogue verification over real HTTP.
 *
 *   npm run verify:dashboard        (npx tsx scripts/verify-dashboard.ts)
 *
 * Registers real Better Auth users, drives the mounted Express app with
 * session cookies, and removes every fixture it creates. SSLCommerz is
 * stubbed in-process — the gateway `fetch` calls are intercepted, so no
 * external request is ever made.
 *
 * Sections: catalogue (Challenge 4) · slots · booking concurrency
 * (Challenge 2) · records · admin console (Challenge 3) · payments ·
 * analytics (Challenge 1, Paid-only revenue).
 */
process.env.NODE_ENV ||= "test";
// Gateway stubs must exist before src/config/env.js validates the environment.
process.env.SSLCOMMERZ_STORE_ID ||= "sandbox-store-id";
process.env.SSLCOMMERZ_STORE_PASSWORD ||= "sandbox-store-password";
process.env.SSLCOMMERZ_BASE_URL ||= "https://sandbox.sslcommerz.com";

import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

/* eslint-disable @typescript-eslint/no-explicit-any -- HTTP fixtures assert loosely-typed JSON bodies. */
const results: string[] = [];
async function check(label: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    results.push(`  ✓ ${label}`);
    console.log(`  ✓ ${label}`);
  } catch (error) {
    results.push(`  ✗ ${label}: ${error instanceof Error ? error.message : String(error)}`);
    console.error(`  ✗ ${label}:`, error);
    process.exitCode = 1;
  }
}

const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const userIds: string[] = [];

type Resp = { status: number; json: Record<string, any> | null; text: string };

async function main() {
  const mongoose = (await import("mongoose")).default;
  const { default: connectDB } = await import("../src/config/db.js");
  const { default: app } = await import("../src/app.js");
  const { closeAuthDatabase } = await import("../src/config/auth.js");
  const { User } = await import("../src/modules/user/user.model.js");
  const { Operator } = await import("../src/modules/operator/operator.model.js");
  const { OperatorService } = await import("../src/modules/operator/operator.service.js");
  const { Department } = await import("../src/modules/department/department.model.js");
  const { DepartmentService } = await import("../src/modules/department/department.service.js");
  const { Slot } = await import("../src/modules/slot/slot.model.js");
  const { Appointment } = await import("../src/modules/appointment/appointment.model.js");
  const { Prescription } = await import("../src/modules/prescription/prescription.model.js");
  const { ConsultationNote } = await import("../src/modules/consultation-note/consultation-note.model.js");
  const { Payment } = await import("../src/modules/payment/payment.model.js");
  const { Notification } = await import("../src/modules/notification/notification.model.js");
  const { VerificationRequest } = await import("../src/modules/verification/verification.model.js");
  const { AuditLog } = await import("../src/modules/admin/admin.model.js");

  await connectDB();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function call(
    path: string,
    options: { method?: string; body?: object; cookie?: string } = {},
  ): Promise<Resp> {
    const headers: Record<string, string> = { origin: "http://localhost:3000" };
    if (options.body) headers["content-type"] = "application/json";
    if (options.cookie) headers.cookie = options.cookie;
    const response = await fetch(`${base}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: "manual",
    });
    const text = await response.text();
    let json: Record<string, any> | null = null;
    try {
      json = JSON.parse(text) as Record<string, any>;
    } catch {
      // HTML/error body kept as `text` for diagnostics.
    }
    return { status: response.status, json, text };
  }

  // Raw request variant that keeps Set-Cookie headers (sign-up / sign-in).
  async function raw(
    path: string,
    options: { method?: string; body?: object; cookie?: string } = {},
  ) {
    const headers: Record<string, string> = { origin: "http://localhost:3000" };
    if (options.body) headers["content-type"] = "application/json";
    if (options.cookie) headers.cookie = options.cookie;
    const response = await fetch(`${base}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: "manual",
    });
    const text = await response.text();
    let json: Record<string, any> | null = null;
    try {
      json = JSON.parse(text) as Record<string, any>;
    } catch {
      // Non-JSON body.
    }
    const cookie = (response.headers.getSetCookie?.() ?? [])
      .map((value) => value.split(";")[0])
      .join("; ");
    return { status: response.status, json, text, cookie };
  }

  async function account(name: string, email: string, password: string, role: string) {
    // Public sign-up always creates a patient (`role` is not client input);
    // fixture roles are assigned directly in the database.
    const registered = await raw("/api/auth/sign-up/email", {
      method: "POST",
      body: { name, email, password },
    });
    const session = await raw("/api/auth/get-session", { cookie: registered.cookie });
    const tokenRes = await raw("/api/auth/token", { cookie: registered.cookie });
    const user = session.json?.user ?? {};
    if (user.id) userIds.push(String(user.id));
    if (user.id && role && role !== "USER") {
      await User.updateOne({ _id: user.id }, { $set: { role } });
    }
    return {
      cookie: registered.cookie,
      token: tokenRes.json?.token ?? "",
      id: String(user.id ?? ""),
      email,
      role,
    };
  }

  async function signIn(email: string, password: string) {
    const login = await raw("/api/auth/sign-in/email", {
      method: "POST",
      body: { email, password },
    });
    return login.cookie;
  }

  // ── SSLCommerz stub ─────────────────────────────────────────────────
  type FetchArgs = Parameters<typeof fetch>;
  const realFetch = globalThis.fetch;
  let stubTranId = "";
  let stubAmount = "";
  globalThis.fetch = (async (...args: FetchArgs) => {
    const [input, init] = args;
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : (input as { url: string }).url;
    if (!url.includes("sslcommerz")) return realFetch(input as never, init as never);

    if (url.includes("/gwprocess/v4/api.php")) {
      const form = new URLSearchParams(String(init?.body ?? ""));
      stubTranId = form.get("tran_id") ?? "";
      stubAmount = form.get("total_amount") ?? "";
      return new Response(
        JSON.stringify({
          status: "SUCCESS",
          GatewayPageURL: "https://sandbox.sslcommerz.com/gwprocess/pay?stub=1",
          sessionkey: "stub-session-key",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("/validator/api/validationserverAPI.php")) {
      return new Response(
        JSON.stringify({
          status: "VALID",
          tran_id: stubTranId,
          amount: stubAmount,
          currency: "BDT",
          bank_tran_id: "BANK-STUB-001",
          card_type: "VISA",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ status: "FAILED" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  let department!: { _id: unknown; name: string };
  let op1!: { _id: unknown };
  let op2!: { _id: unknown };
  const createdOperatorIds: unknown[] = [];

  try {
    // ── Actors ────────────────────────────────────────────────────────
    const patientA = await account(
      "Dash Patient A",
      `dash-a-${suffix}@example.test`,
      "PatientA1",
      "USER",
    );
    const patientB = await account(
      "Dash Patient B",
      `dash-b-${suffix}@example.test`,
      "PatientB1",
      "USER",
    );
    const operator1 = await account(
      "Dash Doctor One",
      `dash-op1-${suffix}@example.test`,
      "Operator1",
      "OPERATOR",
    );
    const operator2 = await account(
      "Dash Doctor Two",
      `dash-op2-${suffix}@example.test`,
      "Operator2",
      "OPERATOR",
    );
    const adminAccount = await account(
      "Dash Admin",
      `dash-admin-${suffix}@example.test`,
      "AdminUser1",
      "USER",
    );
    await User.updateOne({ email: adminAccount.email }, { $set: { role: "ADMIN" } });
    const adminCookie = await signIn(adminAccount.email, "AdminUser1");
    const admin = { ...adminAccount, cookie: adminCookie, role: "ADMIN" };

    department = (await DepartmentService.create({
      name: `Dash Cardiology ${suffix}`,
      slug: `dash-cardiology-${suffix}`,
      description: "Live dashboard verification fixture",
      icon: "heart-pulse",
    } as never)) as { _id: unknown; name: string };

    op1 = (await OperatorService.createOperator(operator1.id as never, {
      operatorType: "Doctor",
      name: `Dr. Dash Cardiologist ${suffix}`,
      email: `dash-op1-profile-${suffix}@example.test`,
      phone: `+8801${suffix.slice(-9)}`,
      city: "Dhaka",
      country: "Bangladesh",
      department: String(department._id),
      specialization: "Cardiology",
      qualification: "MBBS, MD (Cardiology)",
      experience: 12,
      consultationFee: 800,
    } as never)) as { _id: unknown };
    await Operator.updateOne({ _id: op1._id }, { $set: { isVerified: true } });

    op2 = (await OperatorService.createOperator(operator2.id as never, {
      operatorType: "Doctor",
      name: `Dr. Dash Unverified ${suffix}`,
      email: `dash-op2-profile-${suffix}@example.test`,
      phone: `+8802${suffix.slice(-9)}`,
      city: "Chattogram",
      country: "Bangladesh",
      specialization: "Dermatology",
      experience: 5,
      consultationFee: 500,
    } as never)) as { _id: unknown };

    // ── Public catalogue — Challenge 4 ────────────────────────────────
    console.log("\n[catalogue] GET /doctors + GET /departments (public)");

    await check("GET /doctors is public and returns the standard envelope + meta", async () => {
      const res = await call("/api/v1/doctors?limit=5");
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json?.success, true);
      assert.ok(Array.isArray(res.json?.data));
      const meta = res.json?.meta;
      assert.ok(meta, "missing pagination meta");
      for (const key of ["page", "limit", "total", "totalPages", "hasMore"]) {
        assert.ok(key in meta, `meta.${key} missing`);
      }
      assert.equal(meta.limit, 5);
    });

    await check("Text search matches the doctor's name and returns that doctor", async () => {
      const res = await call(`/api/v1/doctors?search=${encodeURIComponent("Cardiologist")}`);
      assert.equal(res.status, 200, res.text);
      const ids = (res.json?.data ?? []).map((doc: { _id: string }) => doc._id);
      assert.ok(ids.includes(String(op1._id)), "seeded doctor not returned by search");
    });

    await check("Compound filters + sort + page/limit are accepted and paginated", async () => {
      const res = await call(
        `/api/v1/doctors?department=${department._id}&minFee=100&maxFee=1000` +
          `&sortBy=consultationFee&sortOrder=asc&page=1&limit=1`,
      );
      assert.equal(res.status, 200, res.text);
      assert.ok((res.json?.data ?? []).length <= 1, "limit=1 not honoured");
      assert.equal(res.json?.meta.limit, 1);
      assert.equal(res.json?.meta.page, 1);
      assert.ok(res.json?.meta.total >= 1);
    });

    await check("minFee > maxFee is rejected with 400; limit > 50 is rejected", async () => {
      const badRange = await call("/api/v1/doctors?minFee=900&maxFee=100");
      assert.equal(badRange.status, 400, badRange.text);
      assert.equal(badRange.json?.success, false);
      const badLimit = await call("/api/v1/doctors?limit=500");
      assert.equal(badLimit.status, 400, badLimit.text);
    });

    await check("Unverified doctors never appear in the public catalogue", async () => {
      const res = await call(`/api/v1/doctors?search=${encodeURIComponent("Dash Unverified")}`);
      assert.equal(res.status, 200, res.text);
      const ids = (res.json?.data ?? []).map((doc: { _id: string }) => doc._id);
      assert.ok(!ids.includes(String(op2._id)), "unverified doctor leaked into search");
      assert.equal(res.json?.meta.total, 0);
    });

    await check("GET /departments lists departments with a verified doctor count", async () => {
      const res = await call("/api/v1/departments");
      assert.equal(res.status, 200, res.text);
      const mine = (res.json?.data ?? []).find(
        (dept: { _id: string }) => dept._id === String(department._id),
      );
      assert.ok(mine, "seeded department missing");
      assert.equal(typeof mine.doctorCount, "number");
      assert.ok(mine.doctorCount >= 1, `expected ≥1 verified doctor, got ${mine.doctorCount}`);
    });

    await check("GET /doctors/:id returns a populated department; bad ids are 404", async () => {
      const found = await call(`/api/v1/doctors/${op1._id}`);
      assert.equal(found.status, 200, found.text);
      assert.equal(found.json?.data?.name, `Dr. Dash Cardiologist ${suffix}`);
      assert.equal(found.json?.data?.department?.name, department.name);

      const malformed = await call("/api/v1/doctors/not-an-object-id");
      assert.equal(malformed.status, 404, malformed.text);
      const missing = await call("/api/v1/doctors/64b000000000000000000000");
      assert.equal(missing.status, 404, missing.text);
    });

    // ── Slots ─────────────────────────────────────────────────────────
    console.log("\n[slots] create / overlap / ownership");

    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000);

    const slot1 = await call("/api/v1/slots", {
      method: "POST",
      cookie: operator1.cookie,
      body: {
        date: day(3).toISOString(),
        startTime: "09:00",
        endTime: "10:00",
        consultationFee: 800,
        mode: "In-Person",
      },
    });
    const slot1Id = slot1.json?.data?._id;

    await check("Operator creates a slot (201) bound to their own profile", async () => {
      assert.equal(slot1.status, 201, slot1.text);
      assert.equal(slot1.json?.data?.status, "Available");
      assert.equal(String(slot1.json?.data?.operator), String(op1._id));
    });

    await check("Overlapping and duplicate slots are rejected with 409 SLOT_CONFLICT", async () => {
      const overlap = await call("/api/v1/slots", {
        method: "POST",
        cookie: operator1.cookie,
        body: {
          date: day(3).toISOString(),
          startTime: "09:30",
          endTime: "10:30",
          consultationFee: 800,
          mode: "Online",
        },
      });
      assert.equal(overlap.status, 409, overlap.text);
      assert.equal(overlap.json?.error?.code, "SLOT_CONFLICT");

      const duplicate = await call("/api/v1/slots", {
        method: "POST",
        cookie: operator1.cookie,
        body: {
          date: day(3).toISOString(),
          startTime: "09:00",
          endTime: "10:00",
          consultationFee: 800,
          mode: "Online",
        },
      });
      assert.equal(duplicate.status, 409, duplicate.text);
      assert.equal(duplicate.json?.error?.code, "SLOT_CONFLICT");
    });

    await check("Slot lists: /slots/mine (operator) and public /slots?operator=", async () => {
      const mine = await call("/api/v1/slots/mine", { cookie: operator1.cookie });
      assert.equal(mine.status, 200, mine.text);
      assert.ok(
        (mine.json?.data ?? []).some((slot: { _id: string }) => slot._id === slot1Id),
        "created slot missing from /slots/mine",
      );

      const pub = await call(`/api/v1/slots?operator=${op1._id}&limit=50`);
      assert.equal(pub.status, 200, pub.text);
      assert.ok(
        (pub.json?.data ?? []).some((slot: { _id: string }) => slot._id === slot1Id),
        "created slot missing from the public list",
      );
    });

    await check("A different operator cannot edit or delete someone else's slot (403)", async () => {
      const patch = await call(`/api/v1/slots/${slot1Id}`, {
        method: "PATCH",
        cookie: operator2.cookie,
        body: { consultationFee: 900 },
      });
      assert.equal(patch.status, 403, patch.text);
      const remove = await call(`/api/v1/slots/${slot1Id}`, {
        method: "DELETE",
        cookie: operator2.cookie,
      });
      assert.equal(remove.status, 403, remove.text);
    });

    await check("The owner can update their slot (200)", async () => {
      const patch = await call(`/api/v1/slots/${slot1Id}`, {
        method: "PATCH",
        cookie: operator1.cookie,
        body: { consultationFee: 850 },
      });
      assert.equal(patch.status, 200, patch.text);
      assert.equal(patch.json?.data?.consultationFee, 850);
    });

    // ── Booking concurrency — Challenge 2 ─────────────────────────────
    console.log("\n[booking] atomic slot claim, queue, attendance, status");

    const slot2 = await call("/api/v1/slots", {
      method: "POST",
      cookie: operator1.cookie,
      body: {
        date: day(4).toISOString(),
        startTime: "11:00",
        endTime: "12:00",
        consultationFee: 800,
        mode: "Online",
      },
    });
    const slot2Id = slot2.json?.data?._id;

    const [raceA, raceB] = await Promise.all([
      call("/api/v1/appointments", {
        method: "POST",
        cookie: patientA.cookie,
        body: { slotId: slot2Id, symptoms: "Chest tightness on exertion" },
      }),
      call("/api/v1/appointments", {
        method: "POST",
        cookie: patientB.cookie,
        body: { slotId: slot2Id, symptoms: "Second opinion request" },
      }),
    ]);

    const winner = raceA.status === 201 ? raceA : raceB;
    const loser = raceA.status === 201 ? raceB : raceA;
    const winnerCookie = raceA.status === 201 ? patientA.cookie : patientB.cookie;
    const loserCookie = raceA.status === 201 ? patientB.cookie : patientA.cookie;
    const appointmentId = winner.json?.data?._id;

    await check("Two simultaneous bookings: exactly one 201, one 409 (atomic claim)", async () => {
      const statuses = [raceA.status, raceB.status].sort();
      assert.deepEqual(statuses, [201, 409], `got ${raceA.status}/${raceB.status}: ${loser.text}`);
      assert.equal(loser.json?.error?.code, "SLOT_CONFLICT");
      assert.ok(appointmentId, "winning appointment id missing");
    });

    await check("Appointment privacy: owner 200, other patient 403, anonymous 401", async () => {
      const owner = await call(`/api/v1/appointments/${appointmentId}`, {
        cookie: winnerCookie,
      });
      assert.equal(owner.status, 200, owner.text);
      const other = await call(`/api/v1/appointments/${appointmentId}`, {
        cookie: loserCookie,
      });
      assert.equal(other.status, 403, other.text);
      const anonymous = await call(`/api/v1/appointments/${appointmentId}`);
      assert.equal(anonymous.status, 401, anonymous.text);
    });

    await check("A booked slot cannot be rescheduled or deleted (409 SLOT_BOOKED)", async () => {
      const patch = await call(`/api/v1/slots/${slot2Id}`, {
        method: "PATCH",
        cookie: operator1.cookie,
        body: { date: day(6).toISOString() },
      });
      assert.equal(patch.status, 409, patch.text);
      assert.equal(patch.json?.error?.code, "SLOT_BOOKED");
      const remove = await call(`/api/v1/slots/${slot2Id}`, {
        method: "DELETE",
        cookie: operator1.cookie,
      });
      assert.equal(remove.status, 409, remove.text);
      assert.equal(remove.json?.error?.code, "SLOT_BOOKED");
    });

    await check("Operator queue lists the booking (GET /appointments/operator/queue)", async () => {
      const res = await call(
        `/api/v1/appointments/operator/queue?date=${day(4).toISOString()}`,
        { cookie: operator1.cookie },
      );
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json?.success, true);
      assert.ok(res.json?.data !== undefined);
    });

    await check("Attendance then status flow: InProgress → Completed (409 on repeat)", async () => {
      const attendance = await call(`/api/v1/appointments/${appointmentId}/attendance`, {
        method: "PATCH",
        cookie: operator1.cookie,
        body: { attended: true },
      });
      assert.equal(attendance.status, 200, attendance.text);
      assert.equal(attendance.json?.data?.attended, true);

      const inProgress = await call(`/api/v1/appointments/${appointmentId}/status`, {
        method: "PATCH",
        cookie: operator1.cookie,
        body: { status: "InProgress" },
      });
      assert.equal(inProgress.status, 200, inProgress.text);
      assert.equal(inProgress.json?.data?.status, "InProgress");

      const completed = await call(`/api/v1/appointments/${appointmentId}/status`, {
        method: "PATCH",
        cookie: operator1.cookie,
        body: { status: "Completed" },
      });
      assert.equal(completed.status, 200, completed.text);
      assert.equal(completed.json?.data?.status, "Completed");

      const repeat = await call(`/api/v1/appointments/${appointmentId}/status`, {
        method: "PATCH",
        cookie: operator1.cookie,
        body: { status: "Completed" },
      });
      assert.equal(repeat.status, 409, repeat.text);
      assert.equal(repeat.json?.error?.code, "INVALID_TRANSITION");
    });

    const slot3 = await call("/api/v1/slots", {
      method: "POST",
      cookie: operator1.cookie,
      body: {
        date: day(5).toISOString(),
        startTime: "14:00",
        endTime: "15:00",
        consultationFee: 800,
        mode: "In-Person",
      },
    });
    const slot3Id = slot3.json?.data?._id;
    const cancelledBooking = await call("/api/v1/appointments", {
      method: "POST",
      cookie: patientB.cookie,
      body: { slotId: slot3Id, symptoms: "Follow-up" },
    });

    await check("Patient cancels; the released slot can then be deleted", async () => {
      const cancel = await call(
        `/api/v1/appointments/${cancelledBooking.json?.data?._id}/cancel`,
        { method: "PATCH", cookie: patientB.cookie, body: { reason: "Schedule conflict" } },
      );
      assert.equal(cancel.status, 200, cancel.text);
      assert.equal(cancel.json?.data?.status, "Cancelled");

      const remove = await call(`/api/v1/slots/${slot3Id}`, {
        method: "DELETE",
        cookie: operator1.cookie,
      });
      assert.equal(remove.status, 200, remove.text);
    });

    // ── Records ───────────────────────────────────────────────────────
    console.log("\n[records] prescriptions and consultation notes");

    await check("Operator issues a prescription on the completed appointment (201)", async () => {
      const res = await call(`/api/v1/prescriptions/${appointmentId}`, {
        method: "POST",
        cookie: operator1.cookie,
        body: {
          medicines: [
            { name: "Atorvastatin", dosage: "10mg", frequency: "Once daily", duration: "30 days" },
          ],
          diagnosis: "Stable angina",
          advice: "Walk 30 minutes daily and report any chest pain.",
        },
      });
      assert.equal(res.status, 201, res.text);
      assert.equal(res.json?.data?.diagnosis, "Stable angina");
    });

    await check("Prescription privacy: patient owner 200, other patient 403, anonymous 401", async () => {
      const owner = await call(`/api/v1/prescriptions/${appointmentId}`, {
        cookie: winnerCookie,
      });
      assert.equal(owner.status, 200, owner.text);
      const other = await call(`/api/v1/prescriptions/${appointmentId}`, {
        cookie: loserCookie,
      });
      assert.equal(other.status, 403, other.text);
      const anonymous = await call(`/api/v1/prescriptions/${appointmentId}`);
      assert.equal(anonymous.status, 401, anonymous.text);
    });

    await check("Operator writes a consultation note; patient reads it, stranger gets 403", async () => {
      const created = await call(`/api/v1/notes/${appointmentId}`, {
        method: "POST",
        cookie: operator1.cookie,
        body: { title: "Consultation summary", content: "Reviewed symptoms and ECG." },
      });
      assert.equal(created.status, 201, created.text);

      const owner = await call(`/api/v1/notes/${appointmentId}`, { cookie: winnerCookie });
      assert.equal(owner.status, 200, owner.text);
      const other = await call(`/api/v1/notes/${appointmentId}`, { cookie: loserCookie });
      assert.equal(other.status, 403, other.text);
    });

    // ── Admin console — Challenge 3 ───────────────────────────────────
    console.log("\n[admin] verification, roles, audit logs, transactions");

    await check("Admin routes are 403 for patients and operators, 200 for admin", async () => {
      assert.equal((await call("/api/v1/admin/audit-logs", { cookie: patientA.cookie })).status, 403);
      assert.equal((await call("/api/v1/admin/audit-logs", { cookie: operator1.cookie })).status, 403);
      const asAdmin = await call("/api/v1/admin/audit-logs", { cookie: admin.cookie });
      assert.equal(asAdmin.status, 200, asAdmin.text);
      assert.equal(asAdmin.json?.success, true);
    });

    await check("Admin approves the unverified doctor; public search then finds them", async () => {
      const review = await call(`/api/v1/admin/doctors/${op2._id}/verify`, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { decision: "Approved" },
      });
      assert.equal(review.status, 200, review.text);
      assert.equal(review.json?.data?.isVerified, true);

      const res = await call(`/api/v1/doctors?search=${encodeURIComponent("Dash Unverified")}`);
      const ids = (res.json?.data ?? []).map((doc: { _id: string }) => doc._id);
      assert.ok(ids.includes(String(op2._id)), "approved doctor not publicly listed");
    });

    await check("Admin changes a user's role and it lands in the audit log", async () => {
      const promote = await call(`/api/v1/admin/users/${patientB.id}/role`, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { role: "OPERATOR" },
      });
      assert.equal(promote.status, 200, promote.text);
      assert.equal(promote.json?.data?.role, "OPERATOR");

      const revert = await call(`/api/v1/admin/users/${patientB.id}/role`, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { role: "USER" },
      });
      assert.equal(revert.status, 200, revert.text);

      const logs = await call("/api/v1/admin/audit-logs?action=USER_ROLE_CHANGED", {
        cookie: admin.cookie,
      });
      assert.equal(logs.status, 200, logs.text);
      const hit = (logs.json?.data ?? []).find(
        (entry: { summary?: string }) => entry.summary?.includes(patientB.email),
      );
      assert.ok(hit, "USER_ROLE_CHANGED audit entry not found");
    });

    // ── Admin-managed operator accounts ───────────────────────────────
    console.log("\n[admin-operators] admin-only creation + lifecycle");

    const managedEmail = `dash-managed-${suffix}@example.test`;
    const managedPhone = `+8803${suffix.slice(-9)}`;
    let managedOperatorId = "";
    let managedUserId = "";
    let managedTempPassword = "";

    await check("Public registration cannot self-assign ADMIN or OPERATOR", async () => {
      const email = `dash-signup-${suffix}@example.test`;
      const registered = await raw("/api/auth/sign-up/email", {
        method: "POST",
        body: { name: "Dash Escalation Attempt", email, password: "PatientX1", role: "ADMIN" },
      });
      assert.ok(registered.status === 200 || registered.status === 201, registered.text);
      const session = await raw("/api/auth/get-session", { cookie: registered.cookie });
      const id = session.json?.user?.id;
      if (id) userIds.push(String(id));
      assert.equal(session.json?.user?.role, "USER");
      assert.equal(
        (await call("/api/v1/admin/audit-logs", { cookie: registered.cookie })).status,
        403,
      );
    });

    await check("Operator account endpoints are admin-only (401 anonymous, 403 patient/operator)", async () => {
      assert.equal((await call("/api/v1/admin/operators")).status, 401);
      for (const cookie of [patientA.cookie, operator1.cookie]) {
        assert.equal((await call("/api/v1/admin/operators", { cookie })).status, 403);
        const create = await call("/api/v1/admin/operators", {
          method: "POST",
          cookie,
          body: {
            operatorType: "Clinic",
            name: "Forbidden Clinic",
            email: `forbidden-${suffix}@example.test`,
            phone: "+880000000000",
            city: "Dhaka",
            country: "Bangladesh",
            clinicName: "Forbidden Clinic",
          },
        });
        assert.equal(create.status, 403, create.text);
      }
    });

    await check("Admin creates a Doctor operator account; OPERATOR role assigned server-side", async () => {
      const res = await call("/api/v1/admin/operators", {
        method: "POST",
        cookie: admin.cookie,
        body: {
          operatorType: "Doctor",
          name: `Dr. Managed ${suffix}`,
          email: managedEmail,
          phone: managedPhone,
          city: "Dhaka",
          country: "Bangladesh",
          specialization: "Neurology",
          qualification: "MBBS, FCPS",
          experience: 8,
          consultationFee: 950,
          department: String(department._id),
          modes: ["In-Person", "Online"],
        },
      });
      assert.equal(res.status, 201, res.text);
      const created = res.json?.data?.operator;
      managedOperatorId = created?._id;
      managedUserId = created?.userId;
      managedTempPassword = res.json?.data?.temporaryPassword;
      assert.ok(managedOperatorId, "operator id missing");
      createdOperatorIds.push(managedOperatorId);
      if (managedUserId) userIds.push(String(managedUserId));

      assert.equal(created?.email, managedEmail);
      assert.equal(created?.account?.role, "OPERATOR");
      assert.equal(created?.operatorType, "Doctor");
      assert.equal(created?.specialization, "Neurology");
      assert.ok(
        typeof managedTempPassword === "string" && managedTempPassword.length >= 8,
        "generated temporary password missing",
      );
      assert.ok(
        !JSON.stringify(created).includes(managedTempPassword),
        "plaintext password leaked into the operator record",
      );

      const audit = await call("/api/v1/admin/audit-logs?action=OPERATOR_CREATED&limit=50", {
        cookie: admin.cookie,
      });
      assert.equal(audit.status, 200, audit.text);
      assert.ok(
        (audit.json?.data ?? []).some(
          (entry: { targetId?: string }) => entry.targetId === managedOperatorId,
        ),
        "OPERATOR_CREATED audit entry missing",
      );
    });

    await check("Created operator signs in with the one-time password and has a linked profile", async () => {
      const cookie = await signIn(managedEmail, managedTempPassword);
      assert.ok(cookie, "operator sign-in failed");
      const session = await raw("/api/auth/get-session", { cookie });
      assert.equal(session.json?.user?.role, "OPERATOR");
      const me = await call("/api/v1/operators/me", { cookie });
      assert.equal(me.status, 200, me.text);
      assert.equal(me.json?.data?.email, managedEmail);
    });

    await check("Duplicate email/phone and weak passwords are rejected", async () => {
      const base = {
        operatorType: "Clinic",
        name: "Duplicate Clinic",
        city: "Dhaka",
        country: "Bangladesh",
        clinicName: "Duplicate Clinic",
      };
      const dupEmail = await call("/api/v1/admin/operators", {
        method: "POST",
        cookie: admin.cookie,
        body: {
          ...base,
          email: managedEmail,
          phone: `+8804${suffix.slice(-9)}`,
        },
      });
      assert.equal(dupEmail.status, 409, dupEmail.text);
      assert.equal(dupEmail.json?.error?.code, "EMAIL_IN_USE");

      const dupPhone = await call("/api/v1/admin/operators", {
        method: "POST",
        cookie: admin.cookie,
        body: {
          ...base,
          email: `dash-dup-phone-${suffix}@example.test`,
          phone: managedPhone,
        },
      });
      assert.equal(dupPhone.status, 409, dupPhone.text);
      assert.equal(dupPhone.json?.error?.code, "PHONE_IN_USE");

      const weak = await call("/api/v1/admin/operators", {
        method: "POST",
        cookie: admin.cookie,
        body: {
          ...base,
          email: `dash-weak-${suffix}@example.test`,
          phone: `+8805${suffix.slice(-9)}`,
          password: "abcdef",
        },
      });
      assert.equal(weak.status, 400, weak.text);
      assert.ok(
        ["WEAK_PASSWORD", "VALIDATION_ERROR"].includes(weak.json?.error?.code),
        `unexpected weak-password error code: ${weak.json?.error?.code}`,
      );

      const missing = await call("/api/v1/admin/operators", {
        method: "POST",
        cookie: admin.cookie,
        body: {
          operatorType: "Doctor",
          name: "Doctor Without Details",
          email: `dash-missing-${suffix}@example.test`,
          phone: `+8806${suffix.slice(-9)}`,
          city: "Dhaka",
          country: "Bangladesh",
        },
      });
      assert.equal(missing.status, 400, missing.text);
    });

    await check("Admin searches, filters, paginates and opens operator details", async () => {
      const list = await call(
        `/api/v1/admin/operators?search=${encodeURIComponent(`Managed ${suffix}`)}` +
          `&operatorType=Doctor&page=1&limit=5`,
        { cookie: admin.cookie },
      );
      assert.equal(list.status, 200, list.text);
      assert.ok(
        (list.json?.data ?? []).some(
          (operator: { _id: string }) => operator._id === managedOperatorId,
        ),
        "created operator missing from the list",
      );
      assert.equal(list.json?.meta?.page, 1);
      assert.equal(list.json?.meta?.limit, 5);

      const detail = await call(`/api/v1/admin/operators/${managedOperatorId}`, {
        cookie: admin.cookie,
      });
      assert.equal(detail.status, 200, detail.text);
      assert.equal(detail.json?.data?.account?.role, "OPERATOR");
      assert.equal(detail.json?.data?.department?.name, department.name);
    });

    await check("Admin updates, deactivates and reactivates the operator", async () => {
      const updated = await call(`/api/v1/admin/operators/${managedOperatorId}`, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { name: `Dr. Managed Updated ${suffix}`, consultationFee: 1000, city: "Sylhet" },
      });
      assert.equal(updated.status, 200, updated.text);
      assert.equal(updated.json?.data?.name, `Dr. Managed Updated ${suffix}`);
      assert.equal(updated.json?.data?.consultationFee, 1000);
      assert.equal(updated.json?.data?.city, "Sylhet");

      const off = await call(`/api/v1/admin/operators/${managedOperatorId}/status`, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { isActive: false },
      });
      assert.equal(off.status, 200, off.text);
      const offDetail = await call(`/api/v1/admin/operators/${managedOperatorId}`, {
        cookie: admin.cookie,
      });
      assert.equal(offDetail.json?.data?.isActive, false);

      const on = await call(`/api/v1/admin/operators/${managedOperatorId}/status`, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { isActive: true },
      });
      assert.equal(on.status, 200, on.text);
      const onDetail = await call(`/api/v1/admin/operators/${managedOperatorId}`, {
        cookie: admin.cookie,
      });
      assert.equal(onDetail.json?.data?.isActive, true);
    });

    await check("Delete removes profile + auth account; operators with history are protected (409)", async () => {
      const blocked = await call(`/api/v1/admin/operators/${op1._id}`, {
        method: "DELETE",
        cookie: admin.cookie,
      });
      assert.equal(blocked.status, 409, blocked.text);
      assert.equal(blocked.json?.error?.code, "OPERATOR_HAS_HISTORY");

      const removed = await call(`/api/v1/admin/operators/${managedOperatorId}`, {
        method: "DELETE",
        cookie: admin.cookie,
      });
      assert.equal(removed.status, 200, removed.text);
      assert.equal(removed.json?.data?.deleted, true);

      const gone = await call(`/api/v1/admin/operators/${managedOperatorId}`, {
        cookie: admin.cookie,
      });
      assert.equal(gone.status, 404, gone.text);

      const orphan = await User.findOne({ email: managedEmail }).lean();
      assert.ok(!orphan, "auth user remained after operator deletion");
      const relogin = await raw("/api/auth/sign-in/email", {
        method: "POST",
        body: { email: managedEmail, password: managedTempPassword },
      });
      assert.notEqual(relogin.status, 200, "deleted operator could still sign in");
    });

    // ── Payments (stubbed SSLCommerz sandbox) ─────────────────────────
    console.log("\n[payments] initiate → gateway verify → Paid");

    const slot4 = await call("/api/v1/slots", {
      method: "POST",
      cookie: operator1.cookie,
      body: {
        date: day(7).toISOString(),
        startTime: "16:00",
        endTime: "17:00",
        consultationFee: 1200,
        mode: "Online",
      },
    });
    const payable = await call("/api/v1/appointments", {
      method: "POST",
      cookie: patientA.cookie,
      body: { slotId: slot4.json?.data?._id, symptoms: "Annual review" },
    });
    const payableId = payable.json?.data?._id;
    let paymentId = "";

    await check("Initiating a payment creates an Initiated record (201, sandbox stub)", async () => {
      const res = await call("/api/v1/payments/initiate", {
        method: "POST",
        cookie: patientA.cookie,
        body: { appointmentId: payableId },
      });
      assert.equal(res.status, 201, res.text);
      assert.ok(res.json?.data?.gatewayUrl?.includes("sslcommerz"), "gateway URL missing");
      assert.ok(stubTranId, "gateway never received a tran_id");
    });

    await check("Server-side verification marks the payment Paid and confirms the booking", async () => {
      const res = await call("/api/v1/payments/callback/success", {
        method: "POST",
        body: { tran_id: stubTranId, val_id: "VAL-STUB-001" },
      });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json?.data?.status, "Paid");

      const appointment = await Appointment.findById(payableId).lean();
      assert.equal(appointment?.paymentStatus, "Paid");
      assert.equal(appointment?.status, "Confirmed");
    });

    await check("Payment history is private and never exposes gatewayResponse", async () => {
      const mine = await call("/api/v1/payments/mine", { cookie: patientA.cookie });
      assert.equal(mine.status, 200, mine.text);
      const record = (mine.json?.data ?? []).find(
        (payment: { transactionId: string }) => payment.transactionId === stubTranId,
      );
      assert.ok(record, "paid payment missing from /payments/mine");
      paymentId = record._id;
      assert.ok(!("gatewayResponse" in record), "gatewayResponse leaked to the client");

      const other = await call("/api/v1/payments/mine", { cookie: patientB.cookie });
      const leak = (other.json?.data ?? []).some(
        (payment: { transactionId: string }) => payment.transactionId === stubTranId,
      );
      assert.ok(!leak, "another patient can see this payment");
    });

    await check("Receipt: owner 200, other patient 403; re-initiating gives 409", async () => {
      const owner = await call(`/api/v1/payments/${paymentId}/receipt`, {
        cookie: patientA.cookie,
      });
      assert.equal(owner.status, 200, owner.text);
      const other = await call(`/api/v1/payments/${paymentId}/receipt`, {
        cookie: patientB.cookie,
      });
      assert.equal(other.status, 403, other.text);

      const again = await call("/api/v1/payments/initiate", {
        method: "POST",
        cookie: patientA.cookie,
        body: { appointmentId: payableId },
      });
      assert.equal(again.status, 409, again.text);
      assert.equal(again.json?.error?.code, "ALREADY_PAID");
    });

    await check("Admin transaction list contains the Paid transaction", async () => {
      const res = await call("/api/v1/admin/transactions?status=Paid&limit=50", {
        cookie: admin.cookie,
      });
      assert.equal(res.status, 200, res.text);
      const hit = (res.json?.data ?? []).some(
        (payment: { transactionId: string }) => payment.transactionId === stubTranId,
      );
      assert.ok(hit, "Paid transaction missing from the admin list");
    });

    // ── Analytics — Challenge 1 ───────────────────────────────────────
    console.log("\n[analytics] aggregation + Paid-only revenue");

    await check("GET /analytics/operator returns the aggregation shape", async () => {
      const res = await call("/api/v1/analytics/operator", { cookie: operator1.cookie });
      assert.equal(res.status, 200, res.text);
      const data = res.json?.data;
      assert.ok(Array.isArray(data?.monthly), "monthly[] missing");
      assert.ok(data?.totals && typeof data.totals.totalRevenue === "number");
      assert.ok(typeof data.totals.totalAppointments === "number");
      assert.ok(Array.isArray(data?.statusBreakdown));
      assert.equal(
        (await call("/api/v1/analytics/operator", { cookie: patientA.cookie })).status,
        403,
      );
    });

    await check("Revenue counts only verified Paid transactions", async () => {
      const res = await call("/api/v1/analytics/operator", { cookie: operator1.cookie });
      assert.equal(res.status, 200, res.text);
      // The only Paid payment for this operator in this run is the 1200 fee.
      assert.equal(res.json?.data?.totals?.totalRevenue, 1200);
    });

    await check("GET /analytics/admin reports totals for the admin console", async () => {
      const res = await call("/api/v1/analytics/admin", { cookie: admin.cookie });
      assert.equal(res.status, 200, res.text);
      assert.equal(typeof res.json?.data?.totalRevenue, "number");
      assert.equal(typeof res.json?.data?.totalDoctors, "number");
    });
  } finally {
    globalThis.fetch = realFetch;

    const operatorIds = [op1?._id, op2?._id, ...createdOperatorIds].filter(Boolean);
    await Prescription.deleteMany({ operator: { $in: operatorIds } });
    await ConsultationNote.deleteMany({ operator: { $in: operatorIds } });
    await Payment.deleteMany({ patient: { $in: userIds } });
    await Appointment.deleteMany({
      $or: [{ patient: { $in: userIds } }, { operator: { $in: operatorIds } }],
    });
    await Slot.deleteMany({ operator: { $in: operatorIds } });
    await Notification.deleteMany({ recipient: { $in: userIds } });
    await AuditLog.deleteMany({ $or: [{ actor: { $in: userIds } }, { targetId: { $in: [...operatorIds, ...userIds] } }] });
    await VerificationRequest.deleteMany({ operator: { $in: operatorIds } });
    await Operator.deleteMany({ _id: { $in: operatorIds } });
    await Department.deleteMany({ slug: `dash-cardiology-${suffix}` });
    await User.deleteMany({ _id: { $in: userIds } });
    const ownerIdVariants = userIds.flatMap((id) =>
      mongoose.Types.ObjectId.isValid(id) ? [id, new mongoose.Types.ObjectId(id)] : [id],
    );
    await mongoose.connection.db?.collection("session").deleteMany({
      userId: { $in: ownerIdVariants },
    });
    await mongoose.connection.db?.collection("account").deleteMany({
      userId: { $in: ownerIdVariants },
    });

    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await mongoose.disconnect();
    await closeAuthDatabase();
  }

  console.log(`\n${results.length} dashboard checks, exit code ${process.exitCode ?? 0}\n`);
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});

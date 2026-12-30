/**
 * Real Better Auth verification — no forged credentials, no mocked sessions.
 *
 *   npx tsx scripts/verify-auth.ts
 *
 * Exercises registration (including password policy and server-assigned roles),
 * login/logout, persistent cookie sessions, the JWT plugin's /token endpoint,
 * 401/403 for each role, and cross-user privacy.
 */
process.env.NODE_ENV ||= "test";

import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";

const results: string[] = [];
async function check(label: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    results.push(label);
    console.log(`  ✓ ${label}`);
  } catch (error) {
    results.push(`FAILED: ${label}`);
    console.error(`  ✗ ${label}:`, error);
    process.exitCode = 1;
  }
}

const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const userIds: string[] = [];

type Resp = { status: number; json: Record<string, any> | null; cookies: string; text: string };

async function main() {
  const mongoose = (await import("mongoose")).default;
  const { default: connectDB } = await import("../src/config/db.js");
  const { default: app } = await import("../src/app.js");
  const { User } = await import("../src/modules/user/user.model.js");
  const { Operator } = await import("../src/modules/operator/operator.model.js");
  const { Slot } = await import("../src/modules/slot/slot.model.js");
  const { Appointment } = await import("../src/modules/appointment/appointment.model.js");
  const { OperatorService } = await import("../src/modules/operator/operator.service.js");
  const { SlotService } = await import("../src/modules/slot/slot.service.js");
  const { AppointmentService } = await import("../src/modules/appointment/appointment.service.js");
  const { closeAuthDatabase } = await import("../src/config/auth.js");

  await connectDB();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function request(path: string, options: { method?: string; body?: object; cookie?: string; bearer?: string } = {}): Promise<Resp> {
    const headers: Record<string, string> = { origin: "http://localhost:3000" };
    if (options.body) headers["content-type"] = "application/json";
    if (options.cookie) headers.cookie = options.cookie;
    if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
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
      // HTML/error body — kept as `text` for diagnostics.
    }
    const cookies = (response.headers.getSetCookie?.() ?? [])
      .map((value) => value.split(";")[0])
      .join("; ");
    return { status: response.status, json, cookies, text };
  }

  async function signUp(name: string, email: string, password: string, role?: string): Promise<Resp & { user: Record<string, any>; token: string }> {
    const registered = await request("/api/auth/sign-up/email", {
      method: "POST",
      body: { name, email, password, ...(role ? { role } : {}) },
    });
    const session = await request("/api/auth/get-session", { cookie: registered.cookies });
    const tokenResponse = await request("/api/auth/token", { cookie: registered.cookies });
    const user = session.json?.user ?? {};
    if (user.id) userIds.push(String(user.id));
    return { ...registered, user, token: tokenResponse.json?.token ?? "" };
  }

  try {
    console.log("\n[auth] Better Auth + JWT authorization");

    await check("Weak password (no uppercase) is rejected by the server", async () => {
      const res = await request("/api/auth/sign-up/email", {
        method: "POST",
        body: { name: "Weak User", email: `weak-${suffix}@example.test`, password: "abcdef" },
      });
      assert.equal(res.status, 400);
      assert.match(res.text, /uppercase|Password must/);
    });

    const patient = await signUp("Auth Patient", `auth-patient-${suffix}@example.test`, "Patient1");
    await check("Patient registers with a valid password and gets USER role", async () => {
      assert.ok([200, 201].includes(patient.status), `sign-up status ${patient.status}: ${patient.text}`);
      assert.equal(patient.user.role, "USER");
      assert.ok(patient.token, "JWT plugin did not issue a token");
    });

    const escalator = await signUp("Role Escalator", `auth-escalator-${suffix}@example.test`, "Escalator1", "ADMIN");
    await check("Public registration cannot select ADMIN (forced to USER)", async () => {
      assert.equal(escalator.user.role, "USER");
    });

    const operatorEmail = `auth-operator-${suffix}@example.test`;
    const operator = await signUp("Auth Doctor", operatorEmail, "Operator1", "OPERATOR");
    await check("Public registration cannot select OPERATOR (assigned USER)", async () => {
      assert.equal(operator.user.role, "USER");
    });
    // Operator accounts are provisioned server-side; promote this fixture for access checks below.
    await User.updateOne({ email: operatorEmail }, { $set: { role: "OPERATOR" } });

    const adminUser = await signUp("Auth Admin", `auth-admin-${suffix}@example.test`, "AdminUser1");
    await User.updateOne({ email: `auth-admin-${suffix}@example.test` }, { $set: { role: "ADMIN" } });
    const adminLogin = await request("/api/auth/sign-in/email", {
      method: "POST",
      body: { email: `auth-admin-${suffix}@example.test`, password: "AdminUser1" },
    });
    const adminTokenRes = await request("/api/auth/token", { cookie: adminLogin.cookies });
    const admin = { cookies: adminLogin.cookies, token: adminTokenRes.json?.token ?? "", user: { id: adminUser.user.id, role: "ADMIN" } };

    await check("Controlled server-side provisioning creates an ADMIN", async () => {
      assert.equal((await User.findById(adminUser.user.id))?.role, "ADMIN");
      assert.ok(admin.token);
    });

    await check("Wrong password is rejected, correct password signs in", async () => {
      const wrong = await request("/api/auth/sign-in/email", {
        method: "POST",
        body: { email: `auth-patient-${suffix}@example.test`, password: "WrongPass1" },
      });
      assert.equal(wrong.status, 401);
      const right = await request("/api/auth/sign-in/email", {
        method: "POST",
        body: { email: `auth-patient-${suffix}@example.test`, password: "Patient1" },
      });
      assert.equal(right.status, 200);
      assert.ok(right.cookies.length > 0, "no session cookie was set");
    });

    // Operator profile is required for operator-scoped endpoints.
    const operatorProfile = await OperatorService.createOperator(operator.user.id as never, {
      operatorType: "Doctor",
      name: "Dr. Auth",
      email: `auth-operator-profile-${suffix}@example.test`,
      phone: `+8806${suffix.slice(-9)}`,
      city: "Dhaka",
      country: "Bangladesh",
      specialization: "General Medicine",
      experience: 6,
      consultationFee: 600,
    } as never);
    await Operator.updateOne({ _id: operatorProfile._id }, { $set: { isVerified: true } });

    await check("Session cookie works on a protected API route (server-side JWT exchange)", async () => {
      const res = await request("/api/v1/users/me", { cookie: patient.cookies });
      assert.equal(res.status, 200);
      assert.equal(res.json?.data?._id, patient.user.id);
    });

    await check("Verified JWT from /api/auth/token works as a Bearer token", async () => {
      const res = await request("/api/v1/users/me", { bearer: patient.token });
      assert.equal(res.status, 200);
      assert.equal(res.json?.data?._id, patient.user.id);
    });

    await check("No credentials → 401; forged HS256 token → 401", async () => {
      assert.equal((await request("/api/v1/users/me")).status, 401);
      const forged = jwt.sign({ sub: patient.user.id, role: "ADMIN" }, process.env.BETTER_AUTH_SECRET!, {
        expiresIn: "1h",
      });
      const res = await request("/api/v1/users/me", { bearer: forged });
      assert.equal(res.status, 401);
    });

    await check("Patient and Operator are denied admin routes (403); Admin allowed (200)", async () => {
      assert.equal((await request("/api/v1/users", { cookie: patient.cookies })).status, 403);
      assert.equal((await request("/api/v1/users", { cookie: operator.cookies })).status, 403);
      assert.equal((await request("/api/v1/users", { cookie: admin.cookies })).status, 200);
    });

    await check("Operator analytics is 200 for Operator, 403 for Patient and Admin", async () => {
      assert.equal((await request("/api/v1/analytics/operator", { cookie: operator.cookies })).status, 200);
      assert.equal((await request("/api/v1/analytics/operator", { cookie: patient.cookies })).status, 403);
      assert.equal((await request("/api/v1/analytics/operator", { cookie: admin.cookies })).status, 403);
    });

    await check("Admin analytics is 200 for Admin, 403 for Patient", async () => {
      assert.equal((await request("/api/v1/analytics/admin", { cookie: admin.cookies })).status, 200);
      assert.equal((await request("/api/v1/analytics/admin", { cookie: patient.cookies })).status, 403);
    });

    await check("Slot creation is 403 for Patient, 201 for Operator", async () => {
      const body = {
        date: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        startTime: "10:00",
        endTime: "11:00",
        consultationFee: 600,
        mode: "Online",
      };
      assert.equal((await request("/api/v1/slots", { method: "POST", cookie: patient.cookies, body })).status, 403);
      const created = await request("/api/v1/slots", { method: "POST", cookie: operator.cookies, body });
      assert.equal(created.status, 201);
      const slotId = created.json?.data?._id;
      if (slotId) await Slot.deleteOne({ _id: slotId });
    });

    // Ownership: an appointment belonging to patient A is private.
    const slot = await SlotService.create(
      { userId: operator.user.id, role: "OPERATOR", email: operator.user.email } as never,
      {
        date: new Date(Date.now() + 6 * 86_400_000),
        startTime: "12:00",
        endTime: "13:00",
        consultationFee: 600,
        mode: "Online",
      } as never,
    );
    const appointment = await AppointmentService.create(
      { userId: patient.user.id, role: "USER", email: patient.user.email } as never,
      { slotId: String(slot._id), symptoms: "Follow-up" } as never,
    );

    await check("Another patient cannot read patient A's appointment (403)", async () => {
      const res = await request(`/api/v1/appointments/${String(appointment._id)}`, { cookie: escalator.cookies });
      assert.equal(res.status, 403);
    });

    await check("The owning patient can read their appointment (200)", async () => {
      const res = await request(`/api/v1/appointments/${String(appointment._id)}`, { cookie: patient.cookies });
      assert.equal(res.status, 200);
    });

    await check("Logout invalidates the session cookie", async () => {
      const out = await request("/api/auth/sign-out", { method: "POST", cookie: patient.cookies });
      assert.ok([200, 204].includes(out.status), `sign-out status ${out.status}`);
      const after = await request("/api/v1/users/me", { cookie: patient.cookies });
      assert.equal(after.status, 401);
    });
  } finally {
    for (const id of userIds) {
      await mongoose.connection.db?.collection("session").deleteMany({ userId: String(id) });
      await mongoose.connection.db?.collection("account").deleteMany({ userId: String(id) });
    }
    const operatorIds = await Operator.find({ userId: { $in: userIds } }).distinct("_id");
    await User.deleteMany({ _id: { $in: userIds } });
    await Operator.deleteMany({ userId: { $in: userIds } });
    await Appointment.deleteMany({ patient: { $in: userIds } });
    await Slot.deleteMany({ operator: { $in: operatorIds } });
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    await mongoose.disconnect();
    await closeAuthDatabase();
  }

  console.log(`\n${results.length} auth checks, exit code ${process.exitCode ?? 0}\n`);
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});

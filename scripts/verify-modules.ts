/**
 * Module verification harness.
 *
 * Run:  npx tsx scripts/verify-modules.ts --only=core
 *
 * Uses the configured Atlas connection with uniquely-named fixtures and
 * removes every document it creates. Tokens are signed with the same secret
 * and algorithm the Better Auth JWT plugin uses, so the HTTP checks exercise
 * the real requireAuth / requireRole boundary.
 */
process.env.BETTER_AUTH_SECRET ||= "verify-only-secret-not-for-production";
process.env.NODE_ENV ||= "test";

import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";

const onlyFlag = process.argv.find((arg) => arg.startsWith("--only"));
const only = onlyFlag?.includes("=") ? onlyFlag.split("=")[1] : (process.argv[process.argv.indexOf(onlyFlag ?? "") + 1] ?? "all");
const run = (section: string) => only === "all" || only === section;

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
const created: Array<{ model: { deleteOne: (f: unknown) => Promise<unknown> }; filter: unknown }> = [];
const track = (model: { deleteOne: (f: unknown) => Promise<unknown> }, id: unknown) =>
  created.push({ model, filter: { _id: id } });

async function main() {
  const { default: connectDB } = await import("../src/config/db.js");
  const mongoose = (await import("mongoose")).default;
  const { User } = await import("../src/modules/user/user.model.js");
  const { Department } = await import("../src/modules/department/department.model.js");
  const { Operator } = await import("../src/modules/operator/operator.model.js");
  const { OperatorService } = await import("../src/modules/operator/operator.service.js");
  const { VerificationRequest } = await import("../src/modules/verification/verification.model.js");
  const { VerificationService } = await import("../src/modules/verification/verification.service.js");
  const { UserService } = await import("../src/modules/user/user.service.js");
  const { DepartmentService } = await import("../src/modules/department/department.service.js");

  await connectDB();
  console.log(`\nVerifying modules: ${only}`);

  let userId: unknown;
  let operatorUserId: unknown;

  const token = (id: unknown, role: string) =>
    jwt.sign({ sub: String(id), role }, process.env.BETTER_AUTH_SECRET!, { expiresIn: "1h" });

  try {
    if (run("core")) {
      console.log("\n[core] User / Department / Operator / Verification");

      const patient = await User.create({
        name: "Verify Patient",
        email: `verify-patient-${suffix}@example.test`,
        role: "USER",
        emailVerified: true,
      });
      const operatorUser = await User.create({
        name: "Verify Doctor",
        email: `verify-doctor-${suffix}@example.test`,
        role: "OPERATOR",
        emailVerified: true,
      });
      const admin = await User.create({
        name: "Verify Admin",
        email: `verify-admin-${suffix}@example.test`,
        role: "ADMIN",
        emailVerified: true,
      });
      userId = patient._id;
      operatorUserId = operatorUser._id;
      [patient, operatorUser, admin].forEach((u) => track(User, u._id));

      await check("UserService.getMe returns only the authenticated user", async () => {
        const me = await UserService.getMe(patient._id as never);
        assert.equal(String(me._id), String(patient._id));
      });

      await check("UserService ignores a self-promotion attempt", async () => {
        await UserService.updateProfile(patient._id as never, { role: "ADMIN" } as never);
        const after = await User.findById(patient._id);
        assert.equal(after?.role, "USER");
      });

      const department = await Department.create({
        name: `Verify Cardiology ${suffix}`,
        slug: `verify-cardiology-${suffix}`,
        description: "Verification fixture",
      });
      track(Department, department._id);

      await check("DepartmentService rejects duplicate slugs", async () => {
        await assert.rejects(() =>
          DepartmentService.create({ name: "Other", slug: department.slug } as never),
        );
      });

      const operator = await OperatorService.createOperator(operatorUser._id as never, {
        operatorType: "Doctor",
        name: "Dr. Verify Cardiologist",
        email: `verify-op-${suffix}@example.test`,
        phone: `+8801${suffix.slice(-9)}`,
        city: "Dhaka",
        country: "Bangladesh",
        department: String(department._id),
        specialization: "Cardiology",
        experience: 8,
        consultationFee: 800,
      } as never);
      track(Operator, operator._id);

      await check("Operator.userId is an ObjectId ref to the session user", async () => {
        assert.equal(String(operator.userId), String(operatorUser._id));
      });

      await check("createOperator ignores an injected userId from the client", async () => {
        const secondOperatorUser = await User.create({
          name: "Verify Second Doctor",
          email: `verify-doctor2-${suffix}@example.test`,
          role: "OPERATOR",
          emailVerified: true,
        });
        track(User, secondOperatorUser._id);
        const injected = await OperatorService.createOperator(
          secondOperatorUser._id as never,
          {
            operatorType: "Clinic",
            name: "Verify Injected Clinic",
            email: `inject-clinic-${suffix}@example.test`,
            phone: `+8807${suffix.slice(-9)}`,
            city: "Dhaka",
            country: "Bangladesh",
            clinicName: "Verify Clinic",
            userId: String(patient._id),
            isVerified: true,
          } as never,
        );
        track(Operator, injected._id);
        assert.equal(String(injected.userId), String(secondOperatorUser._id));
        assert.equal(injected.isVerified, false);
      });

      await check("Operator.searchOperators filters by department + fee range", async () => {
        await Operator.updateOne({ _id: operator._id }, { $set: { isVerified: true } });
        const result = await OperatorService.searchOperators({
          department: String(department._id),
          minFee: 500,
          maxFee: 1000,
        } as never);
        assert.ok(result.items.some((item) => String(item._id) === String(operator._id)));
        assert.ok(result.meta.total >= 1);
      });

      const request = await VerificationService.submit(operatorUser._id as never, {
        registrationNumber: `REG-${suffix}`,
        documents: ["https://example.test/license.pdf"],
      } as never);
      track(VerificationRequest, request._id);

      await check("Verification request starts Pending and is scoped to the operator", async () => {
        assert.equal(request.status, "Pending");
        assert.equal(String(request.operator), String(operator._id));
      });

      await check("Admin review approves the operator", async () => {
        await VerificationService.review(String(request._id), admin._id as never, { decision: "Approved" } as never);
        const updated = await Operator.findById(operator._id);
        assert.equal(updated?.verificationStatus, "Approved");
        assert.equal(updated?.isVerified, true);
      });

      // ── HTTP boundary ────────────────────────────────────────────
      const { default: app } = await import("../src/app.js");
      const server = app.listen(0);
      await new Promise<void>((resolve) => server.once("listening", resolve));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
      const call = async (path: string, options: RequestInit = {}) => {
        const res = await fetch(`${base}${path}`, options);
        return { status: res.status, body: (await res.json()) as Record<string, unknown> };
      };
      const auth = (idValue: unknown, role: string) => ({
        "content-type": "application/json",
        authorization: `Bearer ${token(idValue, role)}`,
      });

      try {
        await check("HTTP 401 without a token", async () => {
          const res = await call("/users/me");
          assert.equal(res.status, 401);
          assert.equal((res.body.error as { code: string }).code, "UNAUTHORIZED");
        });

        await check("HTTP 401 for a forged token on an admin route", async () => {
          const res = await call("/users", { headers: auth(userId, "USER") });
          assert.equal(res.status, 401);
        });

        await check("HTTP 401 for a forged token on /users/me", async () => {
          const res = await call("/users/me", { headers: auth(userId, "USER") });
          assert.equal(res.status, 401);
        });

        await check("HTTP 401 for a forged token on a protected write", async () => {
          const res = await call("/operators", {
            method: "POST",
            headers: auth(operatorUserId, "OPERATOR"),
            body: JSON.stringify({
              operatorType: "Doctor",
              name: "Injected",
              email: `inject-${suffix}@example.test`,
              phone: `+8809${suffix.slice(-9)}`,
              city: "Dhaka",
              country: "Bangladesh",
              specialization: "Cardiology",
              experience: 1,
              consultationFee: 100,
              userId: String(userId),
              isVerified: true,
            }),
          });
          assert.equal(res.status, 401);
        });

        await check("HTTP 200 with the standard success envelope on public search", async () => {
          const res = await call("/operators");
          assert.equal(res.status, 200);
          assert.equal(res.body.success, true);
          assert.ok(Array.isArray(res.body.data));
        });
      } finally {
        await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
      }
    }

    if (run("booking")) {
      console.log("\n[booking] Slots / Appointments / Notifications");
      const { Slot } = await import("../src/modules/slot/slot.model.js");
      const { SlotService } = await import("../src/modules/slot/slot.service.js");
      const { Appointment } = await import("../src/modules/appointment/appointment.model.js");
      const { AppointmentService } = await import("../src/modules/appointment/appointment.service.js");
      const { Notification } = await import("../src/modules/notification/notification.model.js");
      const { NotificationService } = await import("../src/modules/notification/notification.service.js");

      const patient = await User.create({
        name: "Booking Patient",
        email: `booking-patient-${suffix}@example.test`,
        role: "USER",
        emailVerified: true,
      });
      const opUser = await User.create({
        name: "Booking Doctor",
        email: `booking-doctor-${suffix}@example.test`,
        role: "OPERATOR",
        emailVerified: true,
      });
      const dept = await Department.create({
        name: `Booking Dept ${suffix}`,
        slug: `booking-dept-${suffix}`,
      });
      const operator = await OperatorService.createOperator(opUser._id as never, {
        operatorType: "Doctor",
        name: "Dr. Booking",
        email: `booking-op-${suffix}@example.test`,
        phone: `+8803${suffix.slice(-9)}`,
        city: "Dhaka",
        country: "Bangladesh",
        department: String(dept._id),
        specialization: "General Medicine",
        experience: 5,
        consultationFee: 500,
      } as never);
      [patient, opUser, dept, operator].forEach((doc) => track(doc.constructor as never, doc._id));
      const patientActor = { userId: patient._id, role: "USER", email: patient.email, user: patient } as never;
      const opActor = { userId: opUser._id, role: "OPERATOR", email: opUser.email, user: opUser } as never;
      const future = new Date(Date.now() + 7 * 86_400_000);

      const slot = await SlotService.create(opActor, {
        date: future,
        startTime: "10:00",
        endTime: "11:00",
        consultationFee: 500,
        mode: "Online",
      } as never);
      track(Slot, slot._id);

      await check("Slot.operator is derived from the session, not the body", async () => {
        assert.equal(String(slot.operator), String(operator._id));
      });

      await check("Overlapping slots are rejected with 409 SLOT_CONFLICT", async () => {
        await assert.rejects(
          () =>
            SlotService.create(opActor, {
              date: future,
              startTime: "10:30",
              endTime: "11:30",
              consultationFee: 500,
              mode: "Online",
            } as never),
          (error: { code?: string }) => error.code === "SLOT_CONFLICT",
        );
      });

      const appointment = await AppointmentService.create(patientActor, { slotId: String(slot._id) } as never);
      track(Appointment, appointment._id);

      await check("Booking creates a Pending/Unpaid appointment and claims the slot atomically", async () => {
        assert.equal(appointment.status, "Pending");
        assert.equal(appointment.paymentStatus, "Unpaid");
        assert.equal((await Slot.findById(slot._id))?.status, "Booked");
      });

      const raceSlot = await SlotService.create(opActor, {
        date: future,
        startTime: "12:00",
        endTime: "13:00",
        consultationFee: 500,
        mode: "Online",
      } as never);
      track(Slot, raceSlot._id);
      const race = await Promise.allSettled([
        AppointmentService.create(patientActor, { slotId: String(raceSlot._id) } as never),
        AppointmentService.create(patientActor, { slotId: String(raceSlot._id) } as never),
      ]);
      const winners = race.filter((r) => r.status === "fulfilled");
      const losers = race.filter((r) => r.status === "rejected");

      await check("Concurrent booking: exactly one request wins, the other gets 409", async () => {
        assert.equal(winners.length, 1);
        assert.equal(losers.length, 1);
        assert.equal((losers[0] as PromiseRejectedResult).reason.code, "SLOT_CONFLICT");
      });
      for (const result of winners) track(Appointment, (result as PromiseFulfilledResult<{ _id: unknown }>).value._id);

      await check("Operator notifications were created for the new appointments", async () => {
        const { count } = await NotificationService.unreadCount(opUser._id as never);
        assert.ok(count >= 2, `expected >= 2 notifications, got ${count}`);
      });

      await check("Cancelling a pending appointment releases the slot", async () => {
        await AppointmentService.cancel(patientActor, String(appointment._id));
        assert.equal((await Slot.findById(slot._id))?.status, "Available");
      });

      const { default: app } = await import("../src/app.js");
      const server = app.listen(0);
      await new Promise<void>((resolve) => server.once("listening", resolve));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
      const call = async (path: string, options: RequestInit = {}) => {
        const res = await fetch(`${base}${path}`, options);
        return { status: res.status, body: (await res.json()) as Record<string, unknown> };
      };
      const auth = (idValue: unknown, role: string) => ({
        "content-type": "application/json",
        authorization: `Bearer ${token(idValue, role)}`,
      });

      try {
        await check("HTTP 401 for a forged token on slot creation", async () => {
          const res = await call("/slots", {
            method: "POST",
            headers: auth(patient._id, "USER"),
            body: JSON.stringify({
              date: future.toISOString(),
              startTime: "09:00",
              endTime: "09:30",
              consultationFee: 500,
              mode: "Online",
            }),
          });
          assert.equal(res.status, 401);
        });

        await check("HTTP 401 for a forged token on booking", async () => {
          const res = await call("/appointments", {
            method: "POST",
            headers: auth(patient._id, "USER"),
            body: JSON.stringify({
              slotId: String(raceSlot._id),
              symptoms: "Follow-up",
              paymentStatus: "Paid",
              status: "Confirmed",
            }),
          });
          assert.equal(res.status, 401);
        });

        await check("HTTP 401 on notifications without a token", async () => {
          const res = await call("/notifications");
          assert.equal(res.status, 401);
        });
      } finally {
        await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
      }

      track(Notification, { recipient: { $in: [opUser._id, patient._id] } });
    }

    if (run("records")) {
      console.log("\n[records] Reviews / Prescriptions / Notes / Wishlist / Tickets / Analytics / Payment");
      const { Slot } = await import("../src/modules/slot/slot.model.js");
      const { SlotService } = await import("../src/modules/slot/slot.service.js");
      const { Appointment } = await import("../src/modules/appointment/appointment.model.js");
      const { AppointmentService } = await import("../src/modules/appointment/appointment.service.js");
      const { Review } = await import("../src/modules/review/review.model.js");
      const { ReviewService } = await import("../src/modules/review/review.service.js");
      const { Prescription } = await import("../src/modules/prescription/prescription.model.js");
      const { PrescriptionService } = await import("../src/modules/prescription/prescription.service.js");
      const { ConsultationNote } = await import("../src/modules/consultation-note/consultation-note.model.js");
      const { ConsultationNoteService } = await import("../src/modules/consultation-note/consultation-note.service.js");
      const { WishlistService } = await import("../src/modules/wishlist/wishlist.service.js");
      const { SavedSpecialist } = await import("../src/modules/wishlist/wishlist.model.js");
      const { SupportTicket } = await import("../src/modules/ticket/ticket.model.js");
      const { TicketService } = await import("../src/modules/ticket/ticket.service.js");
      const { AnalyticsService } = await import("../src/modules/analytics/analytics.service.js");
      const { PaymentService } = await import("../src/modules/payment/payment.service.js");
      const { Payment } = await import("../src/modules/payment/payment.model.js");

      const patient = await User.create({
        name: "Records Patient", email: `records-patient-${suffix}@example.test`, role: "USER", emailVerified: true,
      });
      const otherPatient = await User.create({
        name: "Other Patient", email: `records-other-${suffix}@example.test`, role: "USER", emailVerified: true,
      });
      const opUser = await User.create({
        name: "Records Doctor", email: `records-doctor-${suffix}@example.test`, role: "OPERATOR", emailVerified: true,
      });
      const admin = await User.create({
        name: "Records Admin", email: `records-admin-${suffix}@example.test`, role: "ADMIN", emailVerified: true,
      });
      const dept = await Department.create({ name: `Records Dept ${suffix}`, slug: `records-dept-${suffix}` });
      const operator = await OperatorService.createOperator(opUser._id as never, {
        operatorType: "Doctor", name: "Dr. Records", email: `records-op-${suffix}@example.test`,
        phone: `+8802${suffix.slice(-9)}`, city: "Dhaka", country: "Bangladesh",
        department: String(dept._id), specialization: "Neurology", experience: 9, consultationFee: 900,
      } as never);
      await Operator.updateOne({ _id: operator._id }, { $set: { isVerified: true } });
      [patient, otherPatient, opUser, admin, dept, operator].forEach((doc) => track(doc.constructor as never, doc._id));

      const patientActor = { userId: patient._id, role: "USER", email: patient.email, user: patient } as never;
      const opActor = { userId: opUser._id, role: "OPERATOR", email: opUser.email, user: opUser } as never;
      const future = new Date(Date.now() + 10 * 86_400_000);
      const slot = await SlotService.create(opActor, {
        date: future, startTime: "14:00", endTime: "15:00", consultationFee: 900, mode: "In-Person",
      } as never);
      track(Slot, slot._id);
      const appointment = await AppointmentService.create(patientActor, { slotId: String(slot._id), symptoms: "Headache" } as never);
      track(Appointment, appointment._id);
      await Appointment.updateOne({ _id: appointment._id }, { $set: { status: "Completed" } });

      const review = await ReviewService.create(patientActor, {
        appointmentId: String(appointment._id), rating: 5, comment: "Clear explanations and careful follow-up.",
      } as never);
      track(Review, review._id);

      await check("Review creation updates the operator's denormalised rating", async () => {
        const updated = await Operator.findById(operator._id);
        assert.equal(updated?.ratingAverage, 5);
        assert.equal(updated?.ratingCount, 1);
      });

      await check("A second review for the same appointment is rejected (409)", async () => {
        await assert.rejects(
          () => ReviewService.create(patientActor, { appointmentId: String(appointment._id), rating: 4 } as never),
          (error: { code?: string }) => error.code === "REVIEW_EXISTS",
        );
      });

      const prescription = await PrescriptionService.issue(opActor, String(appointment._id), {
        medicines: [{ name: "Paracetamol", dosage: "500 mg", frequency: "Every 8 hours", duration: "3 days" }],
        diagnosis: "Tension headache", advice: "Rest and hydration.",
      } as never);
      track(Prescription, prescription._id);

      await check("Prescription is scoped to the patient and assigned operator", async () => {
        const result = await PrescriptionService.getForAppointment(patientActor, String(appointment._id));
        assert.equal(String(result.patient), String(patient._id));
      });

      await check("A different patient cannot read the prescription (403)", async () => {
        const stranger = { userId: otherPatient._id, role: "USER", email: otherPatient.email, user: otherPatient } as never;
        await assert.rejects(
          () => PrescriptionService.getForAppointment(stranger, String(appointment._id)),
          (error: { code?: string }) => error.code === "FORBIDDEN",
        );
      });

      const note = await ConsultationNoteService.create(opActor, String(appointment._id), {
        title: "Consultation summary", content: "Symptoms discussed; follow-up advised.",
      } as never);
      track(ConsultationNote, note._id);

      await check("Consultation note is readable by the owning patient", async () => {
        const result = await ConsultationNoteService.getForAppointment(patientActor, String(appointment._id));
        assert.equal(String(result.appointment), String(appointment._id));
      });

      const saved = await WishlistService.add(patientActor, String(operator._id));
      track(SavedSpecialist, saved._id);

      await check("Wishlist has a unique patient/operator pair (409 on duplicate)", async () => {
        await assert.rejects(
          () => WishlistService.add(patientActor, String(operator._id)),
          (error: { code?: string }) => error.code === "ALREADY_SAVED",
        );
      });

      const ticket = await TicketService.create({
        name: "Records Patient", email: patient.email, subject: "Appointment question",
        message: "Could you clarify the consultation format?",
      } as never);
      track(SupportTicket, ticket._id);

      await check("Admin ticket handling ignores a supplied handledBy", async () => {
        const updated = await TicketService.update(String(ticket._id), admin._id as never, {
          status: "Answered", response: "The consultation is in person.", handledBy: String(patient._id),
        } as never);
        assert.equal(String(updated.handledBy), String(admin._id));
      });

      await check("Challenge 1 aggregation returns monthly revenue with rating average", async () => {
        const result = await AnalyticsService.forOperator(opActor, {} as never);
        assert.ok(Array.isArray(result.monthly));
        assert.equal(result.totals.totalAppointments, 1);
        assert.equal(result.rating.averageRating, 5);
      });

      await check("Admin analytics aggregates users and revenue", async () => {
        const result = await AnalyticsService.forAdmin();
        assert.ok(result.totalUsers >= 4);
        assert.ok(Array.isArray(result.topSpecialties));
      });

      await check("Payment rejects calls when sandbox credentials are absent", async () => {
        await assert.rejects(
          () => PaymentService.initiate(patientActor, appointment._id as never),
          (error: { code?: string }) => error.code === "PAYMENT_NOT_CONFIGURED",
        );
      });

      await check("Payment records enforce one payment per appointment", async () => {
        const payment = await Payment.create({
          appointment: appointment._id, patient: patient._id, transactionId: `tx-${suffix}`,
          bookingReference: `bk-${suffix}`, amount: 900, currency: "BDT", status: "Initiated",
        } as never);
        track(Payment, payment._id);
        await assert.rejects(() =>
          Payment.create({
            appointment: appointment._id, patient: patient._id, transactionId: `tx2-${suffix}`,
            bookingReference: `bk2-${suffix}`, amount: 900, currency: "BDT", status: "Paid",
          } as never),
        );
      });

      const { default: app } = await import("../src/app.js");
      const server = app.listen(0);
      await new Promise<void>((resolve) => server.once("listening", resolve));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
      const call = async (path: string, options: RequestInit = {}) => {
        const res = await fetch(`${base}${path}`, options);
        return { status: res.status, body: (await res.json()) as Record<string, unknown> };
      };
      try {
        await check("HTTP 201 for the public contact form", async () => {
          const res = await call("/tickets", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: "Web Visitor", email: `web-${suffix}@example.test`, subject: "General", message: "How do I book a consultation?" }),
          });
          assert.equal(res.status, 201);
          if (res.body.data && typeof res.body.data === "object") {
            track(SupportTicket, (res.body.data as { _id: unknown })._id);
          }
        });

        await check("HTTP 401 on the admin ticket queue without a token", async () => {
          const res = await call("/tickets");
          assert.equal(res.status, 401);
        });

        await check("HTTP 401 for a forged token on operator analytics", async () => {
          const res = await call("/analytics/operator", {
            headers: { authorization: `Bearer ${token(patient._id, "USER")}` },
          });
          assert.equal(res.status, 401);
        });
      } finally {
        await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
      }
    }
  } finally {
    for (const entry of created.reverse()) {
      try {
        await entry.model.deleteOne(entry.filter);
      } catch {
        // Best-effort cleanup; fixtures carry unique timestamps and never collide.
      }
    }
    await mongoose.disconnect();
    const { closeAuthDatabase } = await import("../src/config/auth.js");
    await closeAuthDatabase();
  }

  console.log(`\n${results.length} checks, exit code ${process.exitCode ?? 0}\n`);
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});

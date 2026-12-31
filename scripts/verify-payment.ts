/**
 * Payment integration verification script (SSLCommerz Sandbox mocked via fetch).
 *
 * Exercises:
 *   1. Initiate payment — amount derived from DB appointment, unique transactionId
 *   2. Security — reject wrong owner (403) and cancelled appointment (409)
 *   3. Failed callback — keeps appointment Pending, preserves attempt in history
 *   4. Cancelled callback — keeps appointment Pending, preserves attempt in history
 *   5. Retry after Failed/Cancelled — creates NEW transactionId, preserves prior history
 *   6. Invalid / tampered amount callback — rejected (400), does not confirm
 *   7. Valid success callback — atomically marks Paid, confirms appointment, sets paidAt + transactionId
 *   8. Duplicate success callback (idempotency) — returns Paid without double-confirming
 *   9. Duplicate initiation after Paid — rejected (409 ALREADY_PAID)
 *
 * Run: `npx tsx scripts/verify-payment.ts`
 * Note: connects to the configured DATABASE_URL and cleans up all test records in `finally`.
 */
import assert from "node:assert/strict";
import { Types } from "mongoose";

// Ensure sandbox credentials exist BEFORE importing env.ts
process.env.SSLCOMMERZ_STORE_ID ??= "test_store_id";
process.env.SSLCOMMERZ_STORE_PASSWORD ??= "test_store_password";
process.env.SSLCOMMERZ_IS_LIVE ??= "false";

import connectDB, { closeDB } from "../src/config/db.js";
import { User } from "../src/modules/user/user.model.js";
import { Appointment } from "../src/modules/appointment/appointment.model.js";
import { Payment } from "../src/modules/payment/payment.model.js";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import { Notification } from "../src/modules/notification/notification.model.js";
import type { AuthContext } from "../src/middlewares/auth.js";

const realFetch = globalThis.fetch;

type MockResponseBody = Record<string, unknown>;
let nextGatewayInit: MockResponseBody = {};
let nextValidation: MockResponseBody = {};
let lastInitBody = "";

function installFetchMock() {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("/gwprocess/v4/api.php")) {
      lastInitBody = String(init?.body ?? "");
      return new Response(JSON.stringify(nextGatewayInit), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("/validator/api/validationserverAPI.php")) {
      return new Response(JSON.stringify(nextValidation), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return realFetch(input, init);
  }) as typeof fetch;
}

async function run() {
  await connectDB();
  installFetchMock();

  // Ensure the new partial unique index replaces any legacy unique `appointment_1` index.
  const indexes = await Payment.collection.indexes();
  const legacyUnique = indexes.find(
    (idx) => idx.name === "appointment_1" && idx.unique === true && !idx.partialFilterExpression,
  );
  if (legacyUnique) {
    console.log("ℹ️  Dropping legacy unique index appointment_1 to allow retry history...");
    await Payment.collection.dropIndex("appointment_1");
  }
  await Payment.syncIndexes();

  const patientId = new Types.ObjectId();
  const otherUserId = new Types.ObjectId();
  const operatorId = new Types.ObjectId();
  const slotId = new Types.ObjectId();
  const cancelledSlotId = new Types.ObjectId();

  const actor: AuthContext = {
    userId: patientId,
    role: "USER",
    email: `paytest-${patientId.toHexString()}@caresync.test`,
    name: "Payment Test Patient",
    sessionId: "test-session",
  };
  const otherActor: AuthContext = {
    userId: otherUserId,
    role: "USER",
    email: `other-${otherUserId.toHexString()}@caresync.test`,
    name: "Other Patient",
    sessionId: "other-session",
  };

  let createdAppointmentId: Types.ObjectId | null = null;
  let cancelledAppointmentId: Types.ObjectId | null = null;

  try {
    await User.collection.insertOne({
      _id: patientId,
      name: actor.name,
      email: actor.email,
      role: "USER",
      phone: "01700000000",
    });

    const appt = await Appointment.create({
      patient: patientId,
      operator: operatorId,
      slot: slotId,
      date: new Date("2027-01-15T00:00:00.000Z"),
      startTime: "10:00",
      endTime: "10:30",
      consultationFee: 1500,
      mode: "Online",
      status: "Pending",
      paymentStatus: "Unpaid",
      symptoms: "Routine checkup",
      attended: false,
      videoRoomId: "",
    });
    createdAppointmentId = appt._id as Types.ObjectId;

    const cancelledAppt = await Appointment.create({
      patient: patientId,
      operator: operatorId,
      slot: cancelledSlotId,
      date: new Date("2027-01-16T00:00:00.000Z"),
      startTime: "11:00",
      endTime: "11:30",
      consultationFee: 1200,
      mode: "In-Person",
      status: "Cancelled",
      paymentStatus: "Unpaid",
      symptoms: "Cancelled test",
      attended: false,
      videoRoomId: "",
    });
    cancelledAppointmentId = cancelledAppt._id as Types.ObjectId;

    // 1. Initiate payment (amount must come from DB: 1500)
    nextGatewayInit = {
      status: "SUCCESS",
      GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/test-1",
      sessionkey: "sess-1",
    };
    const init1 = await PaymentService.initiate(actor, createdAppointmentId);
    assert.equal(init1.gatewayUrl, "https://sandbox.sslcommerz.com/EasyCheckOut/test-1");
    assert.equal(init1.payment?.amount, 1500);
    assert.equal(init1.payment?.status, "Initiated");
    assert.ok(lastInitBody.includes("total_amount=1500"), "total_amount must come from DB");
    const tx1 = init1.payment!.transactionId;
    console.log("✔ 1. Payment initiated with DB fee and unique transactionId");

    // 2. Wrong owner & cancelled appointment rejected
    await assert.rejects(
      () => PaymentService.initiate(otherActor, createdAppointmentId!),
      (err: { status?: number }) => err.status === 403,
    );
    await assert.rejects(
      () => PaymentService.initiate(actor, cancelledAppointmentId!),
      (err: { status?: number }) => err.status === 409,
    );
    console.log("✔ 2. Wrong-owner (403) and cancelled-appointment (409) rejected");

    // 2b. Invalid GatewayPageURL / SSLCommerz init failure returns 503
    nextGatewayInit = {
      status: "FAILED",
      GatewayPageURL: "javascript:alert(1)",
      failedreason: "Invalid store credentials",
    };
    await assert.rejects(
      () => PaymentService.initiate(actor, createdAppointmentId!),
      (err: { status?: number }) => err.status === 503,
    );
    console.log("✔ 2b. Invalid GatewayPageURL / SSLCommerz init failure rejected (503)");

    // 3. Failed callback keeps appointment Pending & preserves payment history
    const failed = await PaymentService.markFailure({ tran_id: tx1 }, "Failed");
    assert.equal(failed.status, "Failed");
    const afterFail = await Appointment.findById(createdAppointmentId).lean();
    assert.equal(afterFail?.status, "Pending", "Failed payment must NOT confirm or cancel appointment");
    assert.equal(afterFail?.paymentStatus, "Failed");
    console.log("✔ 3. Failed callback keeps appointment Pending for retry");

    // 4. Retry creates NEW payment record (tx2) and preserves tx1 in history
    nextGatewayInit = {
      status: "SUCCESS",
      GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/test-2",
      sessionkey: "sess-2",
    };
    const init2 = await PaymentService.initiate(actor, createdAppointmentId);
    const tx2 = init2.payment!.transactionId;
    assert.notEqual(tx2, tx1, "Retry must generate a new unique transactionId");
    const cancelled = await PaymentService.markFailure({ tran_id: tx2 }, "Cancelled");
    assert.equal(cancelled.status, "Cancelled");
    const afterCancel = await Appointment.findById(createdAppointmentId).lean();
    assert.equal(afterCancel?.status, "Pending", "Cancelled payment must keep appointment Pending");
    assert.equal(afterCancel?.paymentStatus, "Cancelled");
    console.log("✔ 4. Cancelled callback keeps appointment Pending & preserves history");

    // 5. Third attempt (retry after Cancelled)
    nextGatewayInit = {
      status: "SUCCESS",
      GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/test-3",
      sessionkey: "sess-3",
    };
    const init3 = await PaymentService.initiate(actor, createdAppointmentId);
    const tx3 = init3.payment!.transactionId;
    assert.notEqual(tx3, tx1);
    assert.notEqual(tx3, tx2);

    const historyBeforePay = await PaymentService.listByAppointment(actor, String(createdAppointmentId));
    assert.equal(historyBeforePay.length, 3, "All 3 payment attempts must be kept in history");
    console.log("✔ 5. Retry creates new transaction while keeping all prior attempts");

    // 6. Invalid / tampered amount rejected
    nextValidation = {
      status: "VALID",
      tran_id: tx3,
      amount: "100",
      currency: "BDT",
      bank_tran_id: "BANK-TAMPER",
    };
    await assert.rejects(
      () => PaymentService.verify({ tran_id: tx3, val_id: "VAL-TAMPER" }),
      (err: { status?: number }) => err.status === 400,
    );
    const afterTamper = await Appointment.findById(createdAppointmentId).lean();
    assert.equal(afterTamper?.status, "Pending", "Tampered amount must NOT confirm appointment");
    console.log("✔ 6. Tampered amount rejected (400)");

    // 7. Valid success callback confirms appointment atomically
    nextValidation = {
      status: "VALID",
      tran_id: tx3,
      amount: "1500.00",
      currency: "BDT",
      bank_tran_id: "BANK-OK-123",
      card_type: "VISA-Dutch Bangla",
    };
    const paid = await PaymentService.verify({ tran_id: tx3, val_id: "VAL-OK-123" });
    assert.equal(paid.status, "Paid");
    assert.equal(paid.validationStatus, "Valid");
    assert.equal(paid.paymentMethod, "VISA-Dutch Bangla");
    assert.ok(paid.paidAt);

    const afterPaid = await Appointment.findById(createdAppointmentId).lean();
    assert.equal(afterPaid?.status, "Confirmed");
    assert.equal(afterPaid?.paymentStatus, "Paid");
    assert.equal(afterPaid?.transactionId, tx3);
    assert.ok(afterPaid?.paidAt);
    console.log("✔ 7. Verified success marks Paid, confirms appointment, stores paidAt & transactionId");

    // 8. Duplicate success callback is idempotent
    const paidAgain = await PaymentService.verify({ tran_id: tx3, val_id: "VAL-OK-123" });
    assert.equal(paidAgain.status, "Paid");
    assert.equal(String(paidAgain._id), String(paid._id));
    console.log("✔ 8. Duplicate success callback / IPN is idempotent");

    // 9. Duplicate payment initiation after Paid is rejected
    await assert.rejects(
      () => PaymentService.initiate(actor, createdAppointmentId!),
      (err: { status?: number }) => err.status === 409,
    );
    console.log("✔ 9. Duplicate payment initiation after Paid rejected (409)");

    console.log("\n✅ All 9 payment integration checks passed!");
  } finally {
    globalThis.fetch = realFetch;
    if (createdAppointmentId || cancelledAppointmentId) {
      const ids = [createdAppointmentId, cancelledAppointmentId].filter(Boolean);
      await Payment.deleteMany({ appointment: { $in: ids } });
      await Appointment.deleteMany({ _id: { $in: ids } });
    }
    await Notification.deleteMany({ recipient: patientId });
    await User.collection.deleteOne({ _id: patientId });
    await closeDB();
  }
}

run().catch((error) => {
  console.error("\n✖ Payment verification failed:", error);
  process.exit(1);
});

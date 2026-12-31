import { Types } from "mongoose";
import type { QueryFilter } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { Appointment } from "../appointment/appointment.model.js";
import { OperatorService } from "../operator/operator.service.js";
import type { ISlot } from "./slot.interface.js";
import { Slot } from "./slot.model.js";
import type { CreateBulkSlotsInput, CreateSlotInput, SlotQueryInput, UpdateSlotInput } from "./slot.schema.js";

type SlotFilter = QueryFilter<ISlot>;

/** Normalise a date to UTC midnight so all day comparisons are consistent. */
export function dayStart(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function isPastDay(date: Date): boolean {
  return date.getTime() < dayStart(new Date()).getTime();
}

function isDuplicateKey(error: unknown): boolean {
  return (error as { code?: number } | null)?.code === 11000;
}

function overlaps(operator: Types.ObjectId, date: Date, start: string, end: string, exceptId?: Types.ObjectId) {
  const filter: SlotFilter = {
    operator,
    date,
    $or: [{ startTime: { $lt: end }, endTime: { $gt: start } }],
  };
  if (exceptId) filter._id = { $ne: exceptId };
  return Slot.exists(filter);
}

const create = async (actor: AuthContext, payload: CreateSlotInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const date = dayStart(payload.date);
  if (isPastDay(date)) {
    throw AppError.unprocessable("SLOT_IN_PAST", "Choose today or a future date for a new slot.");
  }
  if (await overlaps(operator._id as Types.ObjectId, date, payload.startTime, payload.endTime)) {
    throw AppError.conflict("SLOT_CONFLICT", "A slot already overlaps that time.", [
      { path: "startTime", message: "Overlaps an existing slot" },
    ]);
  }
  try {
    return await Slot.create({
      ...payload,
      date,
      operator: operator._id,
      status: "Available",
    });
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw AppError.conflict("SLOT_CONFLICT", "A slot already exists at that start time.", [
        { path: "startTime", message: "Duplicate slot" },
      ]);
    }
    throw error;
  }
};

const update = async (actor: AuthContext, id: string, payload: UpdateSlotInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const slot = await Slot.findById(id);
  if (!slot) throw AppError.notFound("Slot not found.", "SLOT_NOT_FOUND");
  if (String(slot.operator) !== String(operator._id)) {
    throw AppError.forbidden("You can only edit your own slots.");
  }
  const wantsReschedule = Boolean(payload.date || payload.startTime || payload.endTime);
  const hasActiveBooking =
    slot.status === "Booked" ||
    Boolean(
      await Appointment.exists({
        slot: slot._id,
        status: { $in: ["Pending", "Confirmed", "InProgress"] },
      }),
    );
  if (hasActiveBooking && wantsReschedule) {
    throw AppError.conflict("SLOT_BOOKED", "A slot with an active booking cannot be rescheduled.");
  }

  const date = payload.date ? dayStart(payload.date) : slot.date;
  if (payload.date && isPastDay(date)) {
    throw AppError.unprocessable("SLOT_IN_PAST", "Choose today or a future date for a slot.");
  }
  const start = payload.startTime ?? slot.startTime;
  const end = payload.endTime ?? slot.endTime;
  if (end <= start) throw AppError.unprocessable("INVALID_TIME_RANGE", "End time must be after start time.");
  if (await overlaps(operator._id as Types.ObjectId, date, start, end, slot._id as Types.ObjectId)) {
    throw AppError.conflict("SLOT_CONFLICT", "A slot already overlaps that time.");
  }

  Object.assign(slot, { ...payload, date });
  try {
    await slot.save();
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw AppError.conflict("SLOT_CONFLICT", "A slot already exists at that start time.");
    }
    throw error;
  }
  return slot;
};

const remove = async (actor: AuthContext, id: string) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const slot = await Slot.findById(id);
  if (!slot) throw AppError.notFound("Slot not found.", "SLOT_NOT_FOUND");
  if (String(slot.operator) !== String(operator._id)) {
    throw AppError.forbidden("You can only remove your own slots.");
  }
  const activeBooking = await Appointment.exists({
    slot: slot._id,
    status: { $in: ["Pending", "Confirmed", "InProgress"] },
  });
  if (slot.status === "Booked" || activeBooking) {
    throw AppError.conflict("SLOT_BOOKED", "A slot with an active booking cannot be removed.");
  }
  await slot.deleteOne();
  return { id };
};

const listPublic = async (query: SlotQueryInput) => {
  const pagination = parsePagination(query);
  const filter: SlotFilter = query.includeBooked
    ? { status: { $in: ["Available", "Booked", "Blocked"] } }
    : { status: "Available" };
  if (query.date) {
    filter.date = dayStart(query.date);
  } else if (query.includeBooked) {
    filter.date = { $gte: dayStart(new Date()) };
  }
  if (query.operator) filter.operator = new Types.ObjectId(query.operator);
  if (query.branch) filter.branch = new Types.ObjectId(query.branch);
  if (query.mode) filter.mode = query.mode;

  const [items, total] = await Promise.all([
    Slot.find(filter)
      .populate("operator", "name specialization operatorType consultationFee city")
      .populate("branch", "name code city address status")
      .sort({ date: 1, startTime: 1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Slot.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

/**
 * Operator slot list enriched with the active booking (if any) so the
 * schedule UI can show status + booked patient count without extra calls.
 */
const listMine = async (actor: AuthContext) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const items = await Slot.aggregate([
    { $match: { operator: operator._id } },
    { $sort: { date: 1, startTime: 1, _id: 1 } },
    {
      $lookup: {
        from: "appointments",
        let: { slotId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$slot", "$$slotId"] },
                  { $ne: ["$status", "Cancelled"] },
                ],
              },
            },
          },
          { $sort: { createdAt: -1 } },
          { $limit: 1 },
          {
            $project: {
              _id: 1,
              status: 1,
              paymentStatus: 1,
              patient: 1,
              symptoms: 1,
            },
          },
        ],
        as: "activeBookings",
      },
    },
    {
      $lookup: {
        from: "user",
        localField: "activeBookings.patient",
        foreignField: "_id",
        as: "patients",
      },
    },
    {
      $project: {
        _id: 1,
        operator: 1,
        branch: 1,
        date: 1,
        startTime: 1,
        endTime: 1,
        consultationFee: 1,
        mode: 1,
        status: 1,
        createdAt: 1,
        updatedAt: 1,
        booking: {
          $let: {
            vars: {
              appointment: { $arrayElemAt: ["$activeBookings", 0] },
              patient: { $arrayElemAt: ["$patients", 0] },
            },
            in: {
              $cond: [
                { $ifNull: ["$$appointment", false] },
                {
                  appointmentId: "$$appointment._id",
                  status: "$$appointment.status",
                  paymentStatus: "$$appointment.paymentStatus",
                  symptoms: "$$appointment.symptoms",
                  patient: {
                    _id: "$$patient._id",
                    name: "$$patient.name",
                    email: "$$patient.email",
                    phone: "$$patient.phone",
                    image: "$$patient.image",
                  },
                },
                null,
              ],
            },
          },
        },
        bookedPatientCount: { $cond: [{ $gt: [{ $size: "$activeBookings" }, 0] }, 1, 0] },
      },
    },
  ]);
  return items;
};

const getById = async (id: string) => {
  const slot = await Slot.findById(id).lean();
  if (!slot) throw AppError.notFound("Slot not found.", "SLOT_NOT_FOUND");
  return slot;
};

/** Challenge 2 — atomic claim. Returns null when another request already won. */
const claim = async (slotId: Types.ObjectId | string) =>
  Slot.findOneAndUpdate(
    { _id: slotId, status: "Available" },
    { $set: { status: "Booked" } },
    { returnDocument: "after" },
  ).lean();

const release = async (slotId: Types.ObjectId | string) =>
  Slot.findOneAndUpdate(
    { _id: slotId, status: "Booked" },
    { $set: { status: "Available" } },
    { returnDocument: "after" },
  ).lean();

function timeToMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Generate non-overlapping consultation slots for a single date window.
 * Existing overlapping slots are skipped rather than failing the whole batch.
 */
const createBulk = async (actor: AuthContext, payload: CreateBulkSlotsInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const date = dayStart(payload.date);
  if (isPastDay(date)) {
    throw AppError.unprocessable("SLOT_IN_PAST", "Choose today or a future date for new slots.");
  }

  const startMin = timeToMinutes(payload.startTime);
  const endMin = timeToMinutes(payload.endTime);
  const step = payload.durationMinutes;

  const candidateWindows: Array<{ startTime: string; endTime: string }> = [];
  for (let t = startMin; t + step <= endMin; t += step) {
    candidateWindows.push({
      startTime: minutesToTime(t),
      endTime: minutesToTime(t + step),
    });
  }

  if (candidateWindows.length === 0) {
    throw AppError.unprocessable(
      "INVALID_TIME_RANGE",
      `The time window must fit at least one ${step}-minute slot.`,
    );
  }

  if (candidateWindows.length > 48) {
    throw AppError.unprocessable(
      "TOO_MANY_SLOTS",
      "A single availability batch can create at most 48 slots.",
    );
  }

  const existingSlots = await Slot.find({
    operator: operator._id,
    date,
  })
    .select("startTime endTime")
    .lean();

  const docsToCreate = candidateWindows
    .filter(
      (win) =>
        !existingSlots.some(
          (existing) => existing.startTime < win.endTime && existing.endTime > win.startTime,
        ),
    )
    .map((win) => ({
      operator: operator._id,
      ...(payload.branch ? { branch: payload.branch } : {}),
      date,
      startTime: win.startTime,
      endTime: win.endTime,
      consultationFee: payload.consultationFee,
      mode: payload.mode,
      status: "Available" as const,
    }));

  const skippedCount = candidateWindows.length - docsToCreate.length;

  if (docsToCreate.length === 0) {
    throw AppError.conflict(
      "SLOT_CONFLICT",
      "All slots in that time range overlap with existing availability.",
    );
  }

  const created = await Slot.insertMany(docsToCreate, { ordered: false });
  return {
    slots: created,
    createdCount: created.length,
    skippedCount,
  };
};

export const SlotService = {
  create,
  createBulk,
  update,
  remove,
  listPublic,
  listMine,
  getById,
  claim,
  release,
  dayStart,
};

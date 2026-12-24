import { Types } from "mongoose";
import type { QueryFilter } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { OperatorService } from "../operator/operator.service.js";
import type { ISlot } from "./slot.interface.js";
import { Slot } from "./slot.model.js";
import type { CreateSlotInput, SlotQueryInput, UpdateSlotInput } from "./slot.schema.js";

type SlotFilter = QueryFilter<ISlot>;

/** Normalise a date to UTC midnight so all day comparisons are consistent. */
export function dayStart(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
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
  if (await overlaps(operator._id as Types.ObjectId, date, payload.startTime, payload.endTime)) {
    throw AppError.conflict("SLOT_CONFLICT", "A slot already overlaps that time.", [
      { path: "startTime", message: "Overlaps an existing slot" },
    ]);
  }
  return Slot.create({
    ...payload,
    date,
    operator: operator._id,
    status: "Available",
  });
};

const update = async (actor: AuthContext, id: string, payload: UpdateSlotInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const slot = await Slot.findById(id);
  if (!slot) throw AppError.notFound("Slot not found.", "SLOT_NOT_FOUND");
  if (String(slot.operator) !== String(operator._id)) {
    throw AppError.forbidden("You can only edit your own slots.");
  }
  if (slot.status === "Booked" && (payload.date || payload.startTime || payload.endTime)) {
    throw AppError.conflict("SLOT_BOOKED", "A booked slot cannot be rescheduled.");
  }

  const date = payload.date ? dayStart(payload.date) : slot.date;
  const start = payload.startTime ?? slot.startTime;
  const end = payload.endTime ?? slot.endTime;
  if (end <= start) throw AppError.unprocessable("INVALID_TIME_RANGE", "End time must be after start time.");
  if (await overlaps(operator._id as Types.ObjectId, date, start, end, slot._id as Types.ObjectId)) {
    throw AppError.conflict("SLOT_CONFLICT", "A slot already overlaps that time.");
  }

  Object.assign(slot, { ...payload, date });
  await slot.save();
  return slot;
};

const remove = async (actor: AuthContext, id: string) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const slot = await Slot.findById(id);
  if (!slot) throw AppError.notFound("Slot not found.", "SLOT_NOT_FOUND");
  if (String(slot.operator) !== String(operator._id)) {
    throw AppError.forbidden("You can only remove your own slots.");
  }
  if (slot.status === "Booked") {
    throw AppError.conflict("SLOT_BOOKED", "A booked slot cannot be removed.");
  }
  await slot.deleteOne();
  return { id };
};

const listPublic = async (query: SlotQueryInput) => {
  const pagination = parsePagination(query);
  const filter: SlotFilter = { status: "Available" };
  if (query.date) filter.date = dayStart(query.date);
  if (query.operator) filter.operator = new Types.ObjectId(query.operator);
  if (query.mode) filter.mode = query.mode;

  const [items, total] = await Promise.all([
    Slot.find(filter)
      .populate("operator", "name specialization operatorType consultationFee city")
      .sort({ date: 1, startTime: 1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Slot.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const listMine = async (actor: AuthContext) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  return Slot.find({ operator: operator._id }).sort({ date: 1, startTime: 1 }).lean();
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

export const SlotService = { create, update, remove, listPublic, listMine, getById, claim, release, dayStart };

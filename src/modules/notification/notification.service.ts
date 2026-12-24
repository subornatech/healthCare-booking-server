import type { Types } from "mongoose";

import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import type { CreateNotificationInput, NotificationQueryInput } from "./notification.schema.js";
import { Notification } from "./notification.model.js";

/** Called by other services; recipients are resolved server-side. */
const create = async (payload: CreateNotificationInput) => Notification.create(payload);

const listMine = async (recipient: Types.ObjectId, query: NotificationQueryInput) => {
  const pagination = parsePagination(query);
  const filter = query.unreadOnly ? { recipient, isRead: false } : { recipient };
  const [items, total] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Notification.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const markRead = async (recipient: Types.ObjectId, id: string) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: id, recipient },
    { $set: { isRead: true } },
    { returnDocument: "after" },
  );
  if (!notification) throw AppError.notFound("Notification not found.", "NOTIFICATION_NOT_FOUND");
  return notification;
};

const markAllRead = async (recipient: Types.ObjectId) => {
  const result = await Notification.updateMany({ recipient, isRead: false }, { $set: { isRead: true } });
  return { modified: result.modifiedCount };
};

const unreadCount = async (recipient: Types.ObjectId) => ({
  count: await Notification.countDocuments({ recipient, isRead: false }),
});

export const NotificationService = { create, listMine, markRead, markAllRead, unreadCount };

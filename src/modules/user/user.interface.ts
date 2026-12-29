import type { Document, Types } from "mongoose";

export type Role = "USER" | "OPERATOR" | "ADMIN";

export interface IUser {
  /** Better Auth owns `user`; this model only extends it with app fields. */
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string;
  role: Role;
  bio?: string;
  phone?: string;
  address?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export type UserDocument = Document<unknown, object, IUser> & IUser & { _id: Types.ObjectId };

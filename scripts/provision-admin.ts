/**
 * Controlled admin provisioning — the ONLY supported way to create an ADMIN.
 *
 * Public sign-up cannot set a role (`user.additionalFields.role.input: false`),
 * so an attacker can never self-register as ADMIN. This script runs on the
 * server, creates the account through Better Auth (so the password is hashed
 * with the same policy), then promotes that server-side record to ADMIN.
 *
 *   npm run seed:admin
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run seed:admin
 */
import mongoose from "mongoose";

import { auth, closeAuthDatabase } from "../src/config/auth.js";
import env from "../src/config/env.js";
import connectDB from "../src/config/db.js";
import { User } from "../src/modules/user/user.model.js";
import { validatePasswordPolicy } from "../src/shared/password.js";
import { logger } from "../src/shared/logger.js";

const log = logger.child("seed:admin");
const email = (env.ADMIN_EMAIL ?? "admin@caresync.com").trim().toLowerCase();
const password = env.ADMIN_PASSWORD ?? "Admin@1234";

validatePasswordPolicy(password);
await connectDB();

try {
  const existing = await User.findOne({ email });
  if (!existing) {
    await auth.api.signUpEmail({
      body: {
        name: "CareSync Administrator",
        email,
        password,
      },
    });
    log.info("Admin account created through Better Auth", { email });
  } else {
    log.info("Admin account already exists — ensuring role", { email });
  }

  await User.updateOne({ email }, { $set: { role: "ADMIN" } });
  const admin = await User.findOne({ email }).lean();
  log.info("Admin provisioned", { email: admin?.email, role: admin?.role });
} finally {
  await mongoose.disconnect();
  await closeAuthDatabase();
}

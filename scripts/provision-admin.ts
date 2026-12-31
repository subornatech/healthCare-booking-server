/**
 * Controlled admin provisioning — the ONLY supported way to create an ADMIN.
 *
 * Public sign-up cannot set a role (`user.additionalFields.role.input: false`),
 * so an attacker can never self-register as ADMIN. This script runs on the
 * server, creates the account through Better Auth (so the password is hashed
 * with the same policy), then promotes that server-side record to ADMIN.
 *
 *   ADMIN_EMAIL=admin@caresync.com ADMIN_PASSWORD=your-password npm run seed:admin
 *   # Or set ADMIN_EMAIL and ADMIN_PASSWORD in api/.env, then run:
 *   npm run seed:admin
 */
import { z } from "zod";

import { auth, closeAuthDatabase } from "../src/config/auth.js";
import env from "../src/config/env.js";
import connectDB, { DATABASE_NAME } from "../src/config/db.js";
import { User } from "../src/modules/user/user.model.js";
import { validatePasswordPolicy } from "../src/shared/password.js";
import { logger } from "../src/shared/logger.js";

const log = logger.child("seed:admin");

const rawEmail = env.ADMIN_EMAIL?.trim().toLowerCase();
const password = env.ADMIN_PASSWORD;

if (!rawEmail || !password) {
  log.error("Missing required admin provisioning environment variables", {
    ADMIN_EMAIL: rawEmail ? "set" : "missing",
    ADMIN_PASSWORD: password ? "set" : "missing",
  });
  console.error(
    "\n✖ ADMIN_EMAIL and ADMIN_PASSWORD are required.\n" +
      "  Set them in api/.env or pass them inline when running:\n" +
      "  ADMIN_EMAIL=<email> ADMIN_PASSWORD=<password> npm run seed:admin\n",
  );
  process.exit(1);
}

const emailCheck = z.email().safeParse(rawEmail);
if (!emailCheck.success) {
  log.error("Invalid ADMIN_EMAIL format", { email: rawEmail });
  process.exit(1);
}

const email = emailCheck.data;

try {
  validatePasswordPolicy(password);
} catch (error) {
  log.error("ADMIN_PASSWORD does not meet password policy", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
}

try {
  await connectDB();

  const existing = await User.findOne({ email }).lean();
  if (!existing) {
    await auth.api.signUpEmail({
      body: {
        name: "CareSync Administrator",
        email,
        password,
      },
    });
    log.info("Admin account created through Better Auth", { email, database: DATABASE_NAME });
  } else {
    log.info("Admin account already exists — ensuring role", { email, database: DATABASE_NAME });
  }

  await User.updateOne({ email }, { $set: { role: "ADMIN" } });
  const admin = await User.findOne({ email }).lean();
  if (!admin || admin.role !== "ADMIN") {
    throw new Error(`Failed to verify ADMIN role for ${email}`);
  }

  log.info("Admin provisioned", {
    email: admin.email,
    role: admin.role,
    database: DATABASE_NAME,
    collection: User.collection.name,
  });
} catch (error) {
  log.error("Admin provisioning failed", {
    email,
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
} finally {
  await closeAuthDatabase();
}

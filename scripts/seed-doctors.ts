/**
 * Idempotent demo seed for CareSync departments, verified doctors, and sample slots.
 *
 * Usage (from `api/`):
 *   npm run seed:doctors
 *
 * Safe to re-run: existing departments, users, operators, and slots are preserved.
 * Default password for seeded demo operator accounts can be overridden with
 * `SEED_OPERATOR_PASSWORD` in your environment.
 */
import mongoose from "mongoose";

import { auth, closeAuthDatabase } from "../src/config/auth.js";
import connectDB from "../src/config/db.js";
import { Department } from "../src/modules/department/department.model.js";
import { Operator } from "../src/modules/operator/operator.model.js";
import { Slot } from "../src/modules/slot/slot.model.js";
import { User } from "../src/modules/user/user.model.js";
import { validatePasswordPolicy } from "../src/shared/password.js";
import { logger } from "../src/shared/logger.js";

const log = logger.child("seed:doctors");
const DEFAULT_PASSWORD = process.env.SEED_OPERATOR_PASSWORD?.trim() || "Doctor@1234";

const DEPARTMENTS = [
  {
    name: "Cardiology",
    slug: "cardiology",
    description: "Heart health, blood pressure, ECG evaluation, and preventive cardiac care.",
    icon: "heart-pulse",
    displayOrder: 1,
  },
  {
    name: "Neurology",
    slug: "neurology",
    description: "Migraine, headaches, nerve conditions, and neurological consultations.",
    icon: "brain",
    displayOrder: 2,
  },
  {
    name: "Pediatrics",
    slug: "pediatrics",
    description: "Child growth, immunizations, fever care, and family pediatric consultations.",
    icon: "baby",
    displayOrder: 3,
  },
  {
    name: "Dermatology",
    slug: "dermatology",
    description: "Skin, hair, nail conditions, rashes, eczema, and clinical dermatology.",
    icon: "sparkles",
    displayOrder: 4,
  },
  {
    name: "Orthopedics",
    slug: "orthopedics",
    description: "Bone, joint, back pain, sports injuries, and mobility care.",
    icon: "bone",
    displayOrder: 5,
  },
  {
    name: "General Medicine",
    slug: "general-medicine",
    description: "Everyday illness, fever, fatigue, preventive checkups, and primary care.",
    icon: "stethoscope",
    displayOrder: 6,
  },
];

const DEMO_DOCTORS = [
  {
    departmentSlug: "cardiology",
    name: "Dr. Mahfuz Rahman (Demo)",
    email: "demo.cardiology@caresync.com",
    phone: "+8801700000101",
    specialization: "Interventional Cardiology",
    qualification: "MBBS, FCPS (Medicine), MD (Cardiology)",
    experience: 14,
    consultationFee: 1500,
    city: "Dhaka",
    clinicName: "CareSync Heart Centre (Demo)",
    address: "Dhanmondi 27, Dhaka",
    registrationNumber: "BMDC-DEMO-1001",
    modes: ["In-Person", "Online"],
    bio: "Demo cardiologist profile for exploring CareSync search, filtering, and booking flows.",
    ratingAverage: 4.9,
    ratingCount: 18,
  },
  {
    departmentSlug: "neurology",
    name: "Dr. Nusrat Jahan (Demo)",
    email: "demo.neurology@caresync.com",
    phone: "+8801700000102",
    specialization: "Clinical Neurology",
    qualification: "MBBS, MD (Neurology)",
    experience: 11,
    consultationFee: 1400,
    city: "Dhaka",
    clinicName: "NeuroCare Specialist Chamber (Demo)",
    address: "Banani, Dhaka",
    registrationNumber: "BMDC-DEMO-1002",
    modes: ["In-Person", "Online"],
    bio: "Demo neurologist profile for CareSync department filtering and slot booking tests.",
    ratingAverage: 4.8,
    ratingCount: 12,
  },
  {
    departmentSlug: "pediatrics",
    name: "Dr. Tania Chowdhury (Demo)",
    email: "demo.pediatrics@caresync.com",
    phone: "+8801700000103",
    specialization: "Child Health & Pediatrics",
    qualification: "MBBS, DCH, FCPS (Pediatrics)",
    experience: 9,
    consultationFee: 1000,
    city: "Chattogram",
    clinicName: "CareSync Kids Clinic (Demo)",
    address: "GEC Circle, Chattogram",
    registrationNumber: "BMDC-DEMO-1003",
    modes: ["In-Person", "Online"],
    bio: "Demo pediatrician profile for testing CareSync consultation booking and prescriptions.",
    ratingAverage: 4.9,
    ratingCount: 15,
  },
  {
    departmentSlug: "dermatology",
    name: "Dr. Farzana Akter (Demo)",
    email: "demo.dermatology@caresync.com",
    phone: "+8801700000104",
    specialization: "Clinical Dermatology",
    qualification: "MBBS, DDV, FCPS (Dermatology)",
    experience: 8,
    consultationFee: 1200,
    city: "Sylhet",
    clinicName: "Skin & Wellness Care (Demo)",
    address: "Zindabazar, Sylhet",
    registrationNumber: "BMDC-DEMO-1004",
    modes: ["Online", "In-Person"],
    bio: "Demo dermatologist profile for testing telehealth video consultations on CareSync.",
    ratingAverage: 4.7,
    ratingCount: 9,
  },
  {
    departmentSlug: "orthopedics",
    name: "Dr. Kamrul Hasan (Demo)",
    email: "demo.orthopedics@caresync.com",
    phone: "+8801700000105",
    specialization: "Orthopedic & Spine Care",
    qualification: "MBBS, MS (Orthopedics)",
    experience: 16,
    consultationFee: 1600,
    city: "Dhaka",
    clinicName: "Metro Ortho Centre (Demo)",
    address: "Uttara Sector 7, Dhaka",
    registrationNumber: "BMDC-DEMO-1005",
    modes: ["In-Person"],
    bio: "Demo orthopedic specialist profile for exploring fee/experience sorting in CareSync.",
    ratingAverage: 4.8,
    ratingCount: 14,
  },
  {
    departmentSlug: "general-medicine",
    name: "Dr. Rafiqul Islam (Demo)",
    email: "demo.general@caresync.com",
    phone: "+8801700000106",
    specialization: "Internal & General Medicine",
    qualification: "MBBS, FCPS (Medicine)",
    experience: 12,
    consultationFee: 800,
    city: "Rajshahi",
    clinicName: "CareSync Primary Care (Demo)",
    address: "Shaheb Bazar, Rajshahi",
    registrationNumber: "BMDC-DEMO-1006",
    modes: ["Online", "In-Person"],
    bio: "Demo general physician profile for everyday consultations and follow-up visits.",
    ratingAverage: 4.9,
    ratingCount: 21,
  },
];

function futureUtcDay(daysAhead: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysAhead));
}

validatePasswordPolicy(DEFAULT_PASSWORD);
await connectDB();

try {
  // 1. Seed departments
  const departmentMap = new Map<string, mongoose.Types.ObjectId>();
  for (const dept of DEPARTMENTS) {
    const doc = await Department.findOneAndUpdate(
      { slug: dept.slug },
      { $setOnInsert: { ...dept, isActive: true } },
      { upsert: true, returnDocument: "after" },
    );
    departmentMap.set(dept.slug, doc._id as mongoose.Types.ObjectId);
  }
  log.info("Departments ensured", { count: departmentMap.size });

  // 2. Seed demo verified doctors + upcoming available slots
  let createdOperators = 0;
  let createdSlots = 0;

  for (const item of DEMO_DOCTORS) {
    let user = await User.findOne({ email: item.email });
    if (!user) {
      await auth.api.signUpEmail({
        body: {
          name: item.name,
          email: item.email,
          password: DEFAULT_PASSWORD,
          role: "OPERATOR",
        },
      });
      await User.updateOne({ email: item.email }, { $set: { role: "OPERATOR" } });
      user = await User.findOne({ email: item.email });
    }

    if (!user) continue;

    let operator = await Operator.findOne({ userId: user._id });
    if (!operator) {
      operator = await Operator.create({
        userId: user._id,
        operatorType: "Doctor",
        name: item.name,
        email: item.email,
        phone: item.phone,
        department: departmentMap.get(item.departmentSlug) ?? null,
        specialization: item.specialization,
        qualification: item.qualification,
        experience: item.experience,
        consultationFee: item.consultationFee,
        city: item.city,
        country: "Bangladesh",
        clinicName: item.clinicName,
        address: item.address,
        registrationNumber: item.registrationNumber,
        modes: item.modes,
        bio: item.bio,
        verificationStatus: "Approved",
        isVerified: true,
        isActive: true,
        ratingAverage: item.ratingAverage,
        ratingCount: item.ratingCount,
      });
      createdOperators += 1;
    }

    // Create 3 upcoming demo slots per doctor if none exist on those dates
    const slotTemplates = [
      { dayOffset: 1, startTime: "10:00", endTime: "10:30", mode: "Online" as const },
      { dayOffset: 1, startTime: "14:00", endTime: "14:30", mode: "In-Person" as const },
      { dayOffset: 2, startTime: "11:00", endTime: "11:30", mode: "Online" as const },
    ];

    for (const template of slotTemplates) {
      const date = futureUtcDay(template.dayOffset);
      const exists = await Slot.exists({
        operator: operator._id,
        date,
        startTime: template.startTime,
      });
      if (!exists) {
        await Slot.create({
          operator: operator._id,
          date,
          startTime: template.startTime,
          endTime: template.endTime,
          consultationFee: item.consultationFee,
          mode: item.modes.includes(template.mode) ? template.mode : item.modes[0],
          status: "Available",
        });
        createdSlots += 1;
      }
    }
  }

  log.info("Demo verified doctors seed complete", {
    totalDoctors: DEMO_DOCTORS.length,
    createdOperators,
    createdSlots,
  });
} finally {
  await mongoose.disconnect();
  await closeAuthDatabase();
}

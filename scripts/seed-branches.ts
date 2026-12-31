/**
 * Idempotent demo seed for 8 CareSync clinic/hospital branches.
 *
 * Usage (from `api/`):
 *   npm run seed:branches
 *
 * Safe to re-run: branches are matched by `(parentOperator, code)` so existing
 * records are skipped and no duplicates are created.
 * Does NOT invent or insert invalid parent Operator IDs.
 */
import mongoose, { Types } from "mongoose";

import connectDB from "../src/config/db.js";
import { Branch } from "../src/modules/branch/branch.model.js";
import { Department } from "../src/modules/department/department.model.js";
import { Operator } from "../src/modules/operator/operator.model.js";
import { logger } from "../src/shared/logger.js";

const log = logger.child("seed:branches");

type BranchSeed = {
  code: string;
  name: string;
  address: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  openTime: string;
  closeTime: string;
  departmentSlugs: string[];
  description: string;
};

const DEMO_BRANCHES: BranchSeed[] = [
  {
    code: "CS-DHK-001",
    name: "CareSync Dhaka Main Branch",
    address: "House 24, Road 27, Dhanmondi, Dhaka 1209",
    city: "Dhaka",
    country: "Bangladesh",
    phone: "+8801700990001",
    email: "dhaka.demo@caresync.example",
    openTime: "08:00",
    closeTime: "22:00",
    departmentSlugs: [
      "cardiology",
      "neurology",
      "pediatrics",
      "dermatology",
      "orthopedics",
      "general-medicine",
    ],
    description:
      "Flagship CareSync multi-specialty clinic and diagnostic branch in Dhanmondi, Dhaka (demo record).",
  },
  {
    code: "CS-CTG-002",
    name: "CareSync Chattogram Branch",
    address: "Plot 12, Zakir Hossain Road, Nasirabad, Chattogram 4202",
    city: "Chattogram",
    country: "Bangladesh",
    phone: "+8801700990002",
    email: "chattogram.demo@caresync.example",
    openTime: "08:30",
    closeTime: "21:30",
    departmentSlugs: ["cardiology", "pediatrics", "orthopedics", "general-medicine"],
    description:
      "Full-service outpatient clinic and telehealth hub serving Chattogram residents (demo record).",
  },
  {
    code: "CS-KHL-003",
    name: "CareSync Khulna Branch",
    address: "45 KDA Avenue, Shib Bari More, Khulna 9100",
    city: "Khulna",
    country: "Bangladesh",
    phone: "+8801700990003",
    email: "khulna.demo@caresync.example",
    openTime: "08:30",
    closeTime: "21:00",
    departmentSlugs: ["cardiology", "neurology", "general-medicine"],
    description:
      "Regional clinic branch providing specialist consultations and digital follow-ups in Khulna (demo record).",
  },
  {
    code: "CS-RAJ-004",
    name: "CareSync Rajshahi Branch",
    address: "18 Greater Road, Laxmipur, Rajshahi 6000",
    city: "Rajshahi",
    country: "Bangladesh",
    phone: "+8801700990004",
    email: "rajshahi.demo@caresync.example",
    openTime: "09:00",
    closeTime: "21:00",
    departmentSlugs: ["pediatrics", "dermatology", "general-medicine"],
    description:
      "Patient-focused clinic offering family medicine, dermatology, and pediatric care in Rajshahi (demo record).",
  },
  {
    code: "CS-SYL-005",
    name: "CareSync Sylhet Branch",
    address: "House 7, Zindabazar Main Road, Sylhet 3100",
    city: "Sylhet",
    country: "Bangladesh",
    phone: "+8801700990005",
    email: "sylhet.demo@caresync.example",
    openTime: "08:30",
    closeTime: "21:30",
    departmentSlugs: ["cardiology", "dermatology", "orthopedics", "general-medicine"],
    description:
      "Modern outpatient clinic and consultation center in central Sylhet (demo record).",
  },
  {
    code: "CS-JSR-006",
    name: "CareSync Jashore Branch",
    address: "32 Jess Tower Road, Daratana, Jashore 7400",
    city: "Jashore",
    country: "Bangladesh",
    phone: "+8801700990006",
    email: "jashore.demo@caresync.example",
    openTime: "09:00",
    closeTime: "20:30",
    departmentSlugs: ["pediatrics", "orthopedics", "general-medicine"],
    description:
      "Accessible community clinic and telehealth coordination center in Jashore (demo record).",
  },
  {
    code: "CS-CXB-007",
    name: "CareSync Cox's Bazar Branch",
    address: "Plot 9, Kolatoli Marine Drive Link Road, Cox's Bazar 4700",
    city: "Cox's Bazar",
    country: "Bangladesh",
    phone: "+8801700990007",
    email: "coxsbazar.demo@caresync.example",
    openTime: "08:00",
    closeTime: "22:00",
    departmentSlugs: ["cardiology", "dermatology", "general-medicine"],
    description:
      "Coastal clinic branch supporting both resident families and visiting patients in Cox's Bazar (demo record).",
  },
  {
    code: "CS-KUS-008",
    name: "CareSync Kushtia Branch",
    address: "14 NS Road, Court Para, Kushtia 7000",
    city: "Kushtia",
    country: "Bangladesh",
    phone: "+8801700990008",
    email: "kushtia.demo@caresync.example",
    openTime: "09:00",
    closeTime: "20:30",
    departmentSlugs: ["neurology", "pediatrics", "general-medicine"],
    description:
      "Neighborhood diagnostic and specialist consultation branch serving Kushtia (demo record).",
  },
];

async function run() {
  await connectDB();

  const clinics = await Operator.find({ operatorType: "Clinic" })
    .select("_id name clinicName city isActive isVerified")
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  if (clinics.length === 0) {
    log.error("No parent Clinic/Hospital Operator records found.");
    console.log(
      [
        "",
        "Seed aborted: no parent clinic/hospital Operator records exist in the database.",
        "To avoid inserting invalid parent references, no branches were created.",
        "",
        "How to create a parent clinic/hospital first:",
        "  1. Log in as ADMIN at /dashboard/admin/operators",
        "  2. Click 'Create Operator' and set Operator Type to 'Clinic'",
        "  3. Fill in the required clinic details (clinicName, name, email, phone, city, country)",
        "  4. Re-run: npm run seed:branches",
        "",
      ].join("\n"),
    );
    return;
  }

  const primaryClinic = clinics[0];
  const parentId = primaryClinic._id as Types.ObjectId;
  const parentLabel = primaryClinic.clinicName || primaryClinic.name;

  const departments = await Department.find({ isActive: true })
    .select("_id name slug")
    .lean();
  const deptBySlug = new Map<string, Types.ObjectId>(
    departments.map((dept) => [String(dept.slug).toLowerCase(), dept._id as Types.ObjectId]),
  );
  const allDeptIds = departments.map((dept) => dept._id as Types.ObjectId);

  log.info("Starting idempotent branch seed", {
    parentOperatorId: String(parentId),
    parentLabel,
    availableClinics: clinics.length,
    availableDepartments: departments.length,
  });

  let created = 0;
  let skipped = 0;

  for (const seed of DEMO_BRANCHES) {
    const existing = await Branch.findOne({
      parentOperator: parentId,
      code: seed.code,
    })
      .select("_id code name")
      .lean();

    if (existing) {
      skipped += 1;
      console.log(`SKIP    ${seed.code} — ${seed.name} (already exists)`);
      continue;
    }

    const matchedDepartments = seed.departmentSlugs
      .map((slug) => deptBySlug.get(slug))
      .filter((id): id is Types.ObjectId => Boolean(id));

    const branchDepartments =
      matchedDepartments.length > 0 ? matchedDepartments : allDeptIds.slice(0, 3);

    await Branch.create({
      parentOperator: parentId,
      name: seed.name,
      code: seed.code,
      address: seed.address,
      city: seed.city,
      country: seed.country,
      phone: seed.phone,
      email: seed.email,
      openTime: seed.openTime,
      closeTime: seed.closeTime,
      departments: branchDepartments,
      description: seed.description,
      status: "Active",
    });

    created += 1;
    console.log(
      `CREATE  ${seed.code} — ${seed.name} (${branchDepartments.length} departments)`,
    );
  }

  console.log(
    `\nSummary: parent="${parentLabel}" (${String(parentId)}), created=${created}, skipped=${skipped}, total=${DEMO_BRANCHES.length}`,
  );
}

run()
  .catch((error) => {
    log.error("Branch seed failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => undefined);
  });

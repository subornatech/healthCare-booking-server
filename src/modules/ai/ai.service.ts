import env from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import { Department } from "../department/department.model.js";
import { Operator } from "../operator/operator.model.js";
import type { AiChatInput } from "./ai.schema.js";

const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";

const EMERGENCY_PATTERNS = [
  /\bchest pain\b/i,
  /\bchest tightness\b/i,
  /\bshortness of breath\b/i,
  /\bdifficulty breathing\b/i,
  /\bcan'?t breathe\b/i,
  /\bstroke\b/i,
  /\bfacial droop\b/i,
  /\bslurred speech\b/i,
  /\bsevere bleeding\b/i,
  /\bunconscious\b/i,
  /\bfaint(ing|ed)\b/i,
  /\bseizure\b/i,
  /\banaphylaxis\b/i,
  /\bsevere allergic\b/i,
  /\bsuicid(e|al)\b/i,
  /\bself[- ]harm\b/i,
  /\bheart attack\b/i,
  /\bpoison(ing|ed)?\b/i,
  /\boverdose\b/i,
];

const DISCLAIMER =
  "CareSync AI provides general health information only. It is not a medical diagnosis, does not prescribe medications or dosages, and does not replace consultation with a licensed doctor.";

export type RecommendedDepartment = {
  _id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
};

export type SuggestedSpecialist = {
  _id: string;
  name: string;
  specialization?: string;
  qualification?: string;
  city?: string;
  consultationFee?: number;
  ratingAverage?: number;
  profileImage?: string;
  operatorType?: string;
  department?: { _id: string; name: string; slug: string } | null;
};

export type AiChatResponse = {
  reply: string;
  isEmergency: boolean;
  emergencyAdvice?: string;
  disclaimer: string;
  recommendedDepartments: RecommendedDepartment[];
  suggestedSpecialists: SuggestedSpecialist[];
};

function detectEmergency(text: string): boolean {
  return EMERGENCY_PATTERNS.some((pattern) => pattern.test(text));
}

function buildEmergencyAdvice(): string {
  return "Your message mentions symptoms that may require urgent medical attention. Please seek immediate emergency care at the nearest hospital emergency department or contact your local emergency services right away. Do not wait for an online consultation.";
}

function matchDepartmentsByText(
  text: string,
  departments: RecommendedDepartment[],
): RecommendedDepartment[] {
  const lower = text.toLowerCase();
  const keywordMap: Array<{ keywords: string[]; deptHints: string[] }> = [
    { keywords: ["heart", "chest", "blood pressure", "palpitation", "cardiac"], deptHints: ["cardio", "heart"] },
    { keywords: ["skin", "rash", "itch", "acne", "eczema", "hair", "allergy"], deptHints: ["derma", "skin"] },
    { keywords: ["child", "baby", "infant", "kid", "toddler", "pediatric"], deptHints: ["pediatr", "child"] },
    { keywords: ["brain", "migraine", "headache", "dizz", "numb", "nerve", "seizure"], deptHints: ["neuro"] },
    { keywords: ["bone", "joint", "knee", "back pain", "fracture", "sprain", "shoulder"], deptHints: ["ortho", "bone"] },
    { keywords: ["fever", "cough", "cold", "flu", "throat", "stomach", "fatigue", "general"], deptHints: ["general", "internal", "medicine"] },
    { keywords: ["eye", "vision", "blurry", "red eye"], deptHints: ["ophthalm", "eye"] },
    { keywords: ["ear", "nose", "sinus", "hearing"], deptHints: ["ent"] },
    { keywords: ["anxiety", "stress", "sleep", "depress", "mental"], deptHints: ["psych", "mental"] },
    { keywords: ["pregnancy", "period", "gynec", "women"], deptHints: ["gynec", "obstet", "women"] },
  ];

  const matched = new Map<string, RecommendedDepartment>();
  for (const dept of departments) {
    const slugOrName = `${dept.name} ${dept.slug}`.toLowerCase();
    if (lower.includes(dept.name.toLowerCase()) || lower.includes(dept.slug.toLowerCase())) {
      matched.set(dept._id, dept);
    }
    for (const entry of keywordMap) {
      if (
        entry.keywords.some((kw) => lower.includes(kw)) &&
        entry.deptHints.some((hint) => slugOrName.includes(hint))
      ) {
        matched.set(dept._id, dept);
      }
    }
  }
  return [...matched.values()].slice(0, 3);
}

async function fetchSpecialistsForDepartments(
  departmentIds: string[],
): Promise<SuggestedSpecialist[]> {
  const filter: Record<string, unknown> = {
    isVerified: true,
    isActive: true,
    operatorType: "Doctor",
  };
  if (departmentIds.length > 0) {
    filter.department = { $in: departmentIds };
  }

  const docs = await Operator.find(filter)
    .select("name specialization qualification city consultationFee ratingAverage profileImage operatorType department")
    .populate("department", "name slug")
    .sort({ ratingAverage: -1, ratingCount: -1 })
    .limit(3)
    .lean();

  return docs.map((doc) => {
    const dept = doc.department as { _id?: unknown; name?: string; slug?: string } | null | undefined;
    return {
      _id: String(doc._id),
      name: doc.name,
      specialization: doc.specialization,
      qualification: doc.qualification,
      city: doc.city,
      consultationFee: doc.consultationFee,
      ratingAverage: doc.ratingAverage,
      profileImage: doc.profileImage,
      operatorType: doc.operatorType,
      department:
        dept && dept._id && dept.name && dept.slug
          ? { _id: String(dept._id), name: dept.name, slug: dept.slug }
          : null,
    };
  });
}

async function callGemini(
  messages: AiChatInput["messages"],
  departments: RecommendedDepartment[],
): Promise<{ reply: string; recommendedSlugs: string[] }> {
  if (!env.GEMINI_API_KEY) {
    throw AppError.serviceUnavailable(
      "AI_NOT_CONFIGURED",
      "The AI Health Assistant is not configured on this server yet.",
      { expose: true },
    );
  }

  const departmentList = departments
    .map((d) => `${d.slug}: ${d.name}${d.description ? ` (${d.description})` : ""}`)
    .join("\n");

  const systemInstruction = [
    "You are CareSync AI, a safe healthcare information and visit-preparation assistant.",
    "STRICT SAFETY RULES:",
    "- You MUST NOT diagnose diseases or claim certainty about a condition.",
    "- You MUST NOT prescribe medications, drug names, or dosages.",
    "- Never present your guidance as a replacement for a licensed physician.",
    "- If symptoms sound urgent or life-threatening, clearly advise immediate emergency medical care.",
    "- Do NOT ask for personal identifiers (full name, phone, national ID, address, payment info).",
    "- Keep responses calm, clear, structured, and concise (2-5 short paragraphs or bullet points).",
    "- Suggest at most 2 relevant medical department slugs from the list below when appropriate.",
    departmentList ? `\nAvailable CareSync departments:\n${departmentList}` : "",
    '\nReturn valid JSON only with shape: {"reply":"...","recommendedDepartmentSlugs":["slug"]}',
  ].join("\n");

  const contents = messages.map((msg) => ({
    role: msg.role === "assistant" ? "model" : "user",
    parts: [{ text: msg.content }],
  }));

  const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(env.GEMINI_API_KEY)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 512,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (response.status === 429) {
    throw AppError.tooManyRequests(
      "The AI assistant is temporarily busy. Please try again in a moment.",
    );
  }

  if (!response.ok) {
    throw new AppError(
      502,
      "AI_PROVIDER_ERROR",
      "The AI assistant could not generate a response right now. Please try again shortly.",
      { expose: true },
    );
  }

  const body = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
  if (!rawText) {
    throw new AppError(
      502,
      "AI_EMPTY_RESPONSE",
      "The AI assistant returned an empty response. Please try again.",
      { expose: true },
    );
  }

  try {
    const parsed = JSON.parse(rawText) as {
      reply?: unknown;
      recommendedDepartmentSlugs?: unknown;
    };
    const reply =
      typeof parsed.reply === "string" && parsed.reply.trim()
        ? parsed.reply.trim()
        : rawText;
    const recommendedSlugs = Array.isArray(parsed.recommendedDepartmentSlugs)
      ? parsed.recommendedDepartmentSlugs.filter((s): s is string => typeof s === "string")
      : [];
    return { reply, recommendedSlugs };
  } catch {
    return { reply: rawText, recommendedSlugs: [] };
  }
}

/**
 * Stateless AI guidance endpoint — never persists patient symptom chat text.
 * Always reads real departments & verified specialists from MongoDB.
 */
const chat = async (payload: AiChatInput): Promise<AiChatResponse> => {
  const latestUserMessage = payload.messages[payload.messages.length - 1]?.content ?? "";
  const isEmergency = detectEmergency(latestUserMessage);

  const rawDepartments = await Department.find({ isActive: true })
    .select("name slug description icon")
    .sort({ displayOrder: 1, name: 1 })
    .lean();

  const departments: RecommendedDepartment[] = rawDepartments.map((d) => ({
    _id: String(d._id),
    name: d.name,
    slug: d.slug,
    description: d.description,
    icon: d.icon,
  }));

  // Deterministic safety path for emergency symptoms: respond immediately
  // without risking provider latency or outage.
  if (isEmergency) {
    const emergencyDepts = matchDepartmentsByText(latestUserMessage, departments);
    const specialists = await fetchSpecialistsForDepartments(
      emergencyDepts.map((d) => d._id),
    );
    return {
      reply:
        "I noticed symptoms in your message that could be serious. I cannot diagnose medical conditions, so please seek immediate in-person emergency evaluation right away.",
      isEmergency: true,
      emergencyAdvice: buildEmergencyAdvice(),
      disclaimer: DISCLAIMER,
      recommendedDepartments: emergencyDepts,
      suggestedSpecialists: specialists,
    };
  }

  const aiResult = await callGemini(payload.messages, departments);

  const deptBySlug = new Map(departments.map((d) => [d.slug.toLowerCase(), d]));
  const aiRecommended = aiResult.recommendedSlugs
    .map((slug) => deptBySlug.get(slug.toLowerCase()))
    .filter((d): d is RecommendedDepartment => Boolean(d));

  const fallbackMatched =
    aiRecommended.length > 0
      ? aiRecommended
      : matchDepartmentsByText(`${latestUserMessage} ${aiResult.reply}`, departments);

  const recommendedDepartments = fallbackMatched.slice(0, 3);
  const suggestedSpecialists = await fetchSpecialistsForDepartments(
    recommendedDepartments.map((d) => d._id),
  );

  return {
    reply: aiResult.reply,
    isEmergency: false,
    disclaimer: DISCLAIMER,
    recommendedDepartments,
    suggestedSpecialists,
  };
};

export const AiService = { chat };

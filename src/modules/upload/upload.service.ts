import env from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import { User } from "../user/user.model.js";

const IMGBB_ENDPOINT = "https://api.imgbb.com/1/upload";

type ImgbbResponse = {
  success?: boolean;
  data?: { url?: string; display_url?: string };
  error?: { message?: string };
};

/**
 * Upload a base64 image to ImgBB from the server, then store the returned URL
 * on the authenticated user's profile. The API key never reaches the browser.
 */
const uploadProfileImage = async (userId: string, dataUrl: string) => {
  if (!env.IMGBB_API_KEY) {
    throw AppError.serviceUnavailable(
      "UPLOAD_NOT_CONFIGURED",
      "Image uploads are not configured on this server yet.",
      { expose: true },
    );
  }

  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const form = new URLSearchParams({ image: base64, name: `caresync-profile-${userId}` });

  let response: Response;
  try {
    response = await fetch(`${IMGBB_ENDPOINT}?key=${encodeURIComponent(env.IMGBB_API_KEY)}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw AppError.serviceUnavailable(
      "UPLOAD_GATEWAY_ERROR",
      "The image host is unavailable. Please try again shortly.",
      { expose: true },
    );
  }

  const payload = (await response.json().catch(() => null)) as ImgbbResponse | null;
  if (!response.ok || !payload?.success || !payload.data?.url) {
    throw AppError.serviceUnavailable(
      "UPLOAD_FAILED",
      payload?.error?.message || "The image could not be uploaded.",
      { expose: true },
    );
  }

  const url = payload.data.url;
  const user = await User.findByIdAndUpdate(userId, { $set: { image: url } }, { returnDocument: "after" });
  if (!user) throw AppError.notFound("User not found.", "USER_NOT_FOUND");

  return { url };
};

export const UploadService = { uploadProfileImage };

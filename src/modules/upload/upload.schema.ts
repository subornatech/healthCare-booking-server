import { z } from "zod";

/** Data URLs only — the browser reads the chosen file and sends base64. */
export const profileImageUploadSchema = z
  .object({
    image: z
      .string()
      .min(20, "Image is required")
      .max(8_000_000, "Image is too large (max ~5 MB)")
      .regex(
        /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/,
        "Provide a base64 PNG, JPEG, WebP or GIF data URL",
      ),
  })
  .strict();

export type ProfileImageUploadInput = z.infer<typeof profileImageUploadSchema>;

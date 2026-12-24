import { userIdOf } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import { UploadService } from "./upload.service.js";

const profileImage = asyncHandler(async (req, res) => {
  const { image } = req.body;
  sendSuccess(res, await UploadService.uploadProfileImage(String(userIdOf(req)), image), {
    status: 201,
    message: "Profile image uploaded.",
  });
});

export const UploadController = { profileImage };

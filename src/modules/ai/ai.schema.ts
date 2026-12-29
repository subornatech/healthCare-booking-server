import { z } from "zod";

export const aiMessageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z
      .string()
      .trim()
      .min(1, "Message cannot be empty.")
      .max(1000, "Message must be 1000 characters or fewer."),
  })
  .strict();

export const aiChatSchema = z
  .object({
    messages: z
      .array(aiMessageSchema)
      .min(1, "At least one message is required.")
      .max(12, "Conversation history is limited to 12 messages per request."),
  })
  .strict()
  .refine(
    (data) => data.messages[data.messages.length - 1]?.role === "user",
    {
      message: "The latest message must be from the user.",
      path: ["messages"],
    },
  );

export type AiChatInput = z.infer<typeof aiChatSchema>;
export type AiMessageInput = z.infer<typeof aiMessageSchema>;

import { z } from "zod";

export const PreviewConfigSchema = z.object({
  version: z.literal(1),
  build: z.object({
    context: z.string().default("."),
    dockerfile: z.string().default("Dockerfile"),
  }),
  runtime: z.object({
    port: z.number(),
    healthcheck: z.string().default("/"),
    timeoutMinutes: z.number().default(30),
  }),
  preview: z.object({
    ttlHours: z.number().default(72),
  }),
});

export type PreviewConfig = z.infer<typeof PreviewConfigSchema>;

export function parsePreviewConfig(data: unknown) {
  return PreviewConfigSchema.parse(data);
}

export function safeParsePreviewConfig(data: unknown) {
  return PreviewConfigSchema.safeParse(data);
}

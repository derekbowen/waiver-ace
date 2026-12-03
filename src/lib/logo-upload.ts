export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
const extensions: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export function validateLogo(file: Pick<File, "type" | "size">): string | null {
  if (!extensions[file.type]) return "Choose a PNG, JPG, or WebP logo.";
  if (file.size === 0 || file.size > LOGO_MAX_BYTES) return "Choose a logo up to 5 MB.";
  return null;
}
export function logoPath(orgId: string, type: string) {
  const extension = extensions[type];
  if (!extension || !/^[a-f0-9-]{36}$/i.test(orgId)) throw new Error("Invalid logo upload");
  return `${orgId}/${crypto.randomUUID()}.${extension}`;
}
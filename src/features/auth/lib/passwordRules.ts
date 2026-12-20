import { z } from 'zod';
import { isApiError } from '@/lib/apiErrors';

/** bcrypt only looks at the first 72 bytes; the API rejects longer ones. */
export const MAX_PASSWORD_BYTES = 72;

export const utf8Length = (value: string) => new TextEncoder().encode(value).length;

/**
 * The new-password rule shared by «Change password» and «Reset password»:
 * mirrors `NewPassword` in the API (8 characters minimum, 72 UTF-8 bytes
 * maximum, which also keeps it under the 128-character cap).
 */
export const newPasswordField = z
  .string()
  .min(1, 'New password is required')
  .min(8, 'New password must be at least 8 characters')
  .refine((v) => utf8Length(v) <= MAX_PASSWORD_BYTES, {
    message: `New password cannot exceed ${MAX_PASSWORD_BYTES} bytes`,
  });

export const confirmPasswordField = z.string().min(1, 'Confirm the new password');

/**
 * The message to show for a failed auth form request. Only an ApiError whose
 * `detail` is text (or absent: network, timeout) carries a message meant for
 * the user; a validation 422 (`detail` is a list) or anything else gets the
 * form's generic text.
 */
export function formErrorMessage(error: unknown, generic: string): string {
  if (!isApiError(error)) return generic;
  const detail: unknown = error.detail;
  if (detail !== undefined && typeof detail !== 'string') return generic;
  return typeof error.message === 'string' && error.message.trim()
    ? error.message
    : generic;
}

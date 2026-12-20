import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Loader2 } from 'lucide-react';
import { isApiError } from '@/lib/apiErrors';
import { authService } from '../services/authService';
import {
  confirmPasswordField,
  formErrorMessage,
  newPasswordField,
} from '../lib/passwordRules';

const GENERIC_ERROR = "Couldn't reset the password. Please try again.";
const INVALID_LINK = 'Reset link is invalid or has expired';

/** Same new-password rules as «Change password» (and the API's `NewPassword`). */
const resetPasswordSchema = z
  .object({
    new_password: newPasswordField,
    confirm_password: confirmPasswordField,
  })
  .superRefine((data, ctx) => {
    if (data.confirm_password !== data.new_password) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirm_password'],
        message: 'Passwords do not match',
      });
    }
  });

type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;

interface ResetPasswordFormProps {
  /** The token from the emailed link, held in memory by the page. */
  token: string;
  /** 200: the password changed (the API does not sign the user in). */
  onSuccess: () => void;
  /** 400: the link is unknown, expired, used or revoked. */
  onInvalidLink: (message: string) => void;
}

/**
 * ResetPasswordForm — «New password» + «Confirm new password» for the
 * /reset-password page. Sends `{token, new_password}`; a 422 (its `detail` is
 * a list) or a network failure shows a generic message and keeps the form.
 */
export function ResetPasswordForm({
  token,
  onSuccess,
  onInvalidLink,
}: ResetPasswordFormProps) {
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { new_password: '', confirm_password: '' },
  });

  const onSubmit = async (data: ResetPasswordFormData) => {
    setApiError(null);
    try {
      await authService.resetPassword({ token, new_password: data.new_password });
      onSuccess();
    } catch (error) {
      if (isApiError(error) && error.status === 400) {
        onInvalidLink(formErrorMessage(error, INVALID_LINK));
        return;
      }
      setApiError(formErrorMessage(error, GENERIC_ERROR));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      {apiError && (
        <div className="login-alert error" role="alert">
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{apiError}</span>
        </div>
      )}

      <div className="login-fields">
        <div className="login-field">
          <div className="login-field-head">
            <label htmlFor="reset-new-password">New password</label>
          </div>
          <input
            id="reset-new-password"
            type="password"
            autoComplete="new-password"
            disabled={isSubmitting}
            className="login-input"
            placeholder="At least 8 characters"
            aria-invalid={errors.new_password ? true : undefined}
            aria-describedby={
              errors.new_password ? 'reset-new-password-error' : undefined
            }
            {...register('new_password')}
          />
          {errors.new_password && (
            <div id="reset-new-password-error" className="login-field-error">
              {errors.new_password.message}
            </div>
          )}
        </div>

        <div className="login-field">
          <div className="login-field-head">
            <label htmlFor="reset-confirm-password">Confirm new password</label>
          </div>
          <input
            id="reset-confirm-password"
            type="password"
            autoComplete="new-password"
            disabled={isSubmitting}
            className="login-input"
            placeholder="Repeat the new password"
            aria-invalid={errors.confirm_password ? true : undefined}
            aria-describedby={
              errors.confirm_password ? 'reset-confirm-password-error' : undefined
            }
            {...register('confirm_password')}
          />
          {errors.confirm_password && (
            <div id="reset-confirm-password-error" className="login-field-error">
              {errors.confirm_password.message}
            </div>
          )}
        </div>

        <button
          type="submit"
          className="login-cta"
          disabled={isSubmitting}
          aria-busy={isSubmitting || undefined}
        >
          {isSubmitting ? (
            <>
              <Loader2
                size={16}
                style={{ animation: 'spin 0.9s linear infinite' }}
              />
              Updating password…
            </>
          ) : (
            'Update password'
          )}
        </button>
      </div>
    </form>
  );
}

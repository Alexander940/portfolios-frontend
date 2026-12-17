import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Lock } from 'lucide-react';
import { Button, Input, Modal, toast } from '@/components/ui';
import { isApiError } from '@/lib/apiErrors';
import { useAuthStore } from '../stores/authStore';
import { useModalStore } from '../stores/modalStore';

const CHANGE_PASSWORD_MODAL_ID = 'change-password';

/** bcrypt only looks at the first 72 bytes; the API rejects longer ones. */
const MAX_PASSWORD_BYTES = 72;

const GENERIC_ERROR = "Couldn't update the password. Please try again.";

const utf8Length = (value: string) => new TextEncoder().encode(value).length;

/**
 * Client-side checks mirror `PasswordChange` in the API (current: 1–128
 * chars; new: 8 chars minimum, 72 UTF-8 bytes maximum). The byte limit has to be checked here: the API's
 * 422 carries `detail` as a list, which the shared error mapper cannot turn
 * into a message.
 */
const changePasswordSchema = z
  .object({
    current_password: z
      .string()
      .min(1, 'Current password is required')
      .max(128, 'Current password cannot exceed 128 characters'),
    new_password: z
      .string()
      .min(1, 'New password is required')
      .min(8, 'New password must be at least 8 characters')
      .refine((v) => utf8Length(v) <= MAX_PASSWORD_BYTES, {
        message: `New password cannot exceed ${MAX_PASSWORD_BYTES} bytes`,
      }),
    confirm_password: z.string().min(1, 'Confirm the new password'),
  })
  .superRefine((data, ctx) => {
    if (data.confirm_password !== data.new_password) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirm_password'],
        message: 'Passwords do not match',
      });
    }
    if (data.new_password === data.current_password) {
      ctx.addIssue({
        code: 'custom',
        path: ['new_password'],
        message: 'New password must be different from the current one',
      });
    }
  });

type ChangePasswordFormData = z.infer<typeof changePasswordSchema>;

interface ChangePasswordFormProps {
  onSuccess: () => void;
}

function ChangePasswordForm({ onSuccess }: ChangePasswordFormProps) {
  const changePassword = useAuthStore((s) => s.changePassword);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormData>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      current_password: '',
      new_password: '',
      confirm_password: '',
    },
  });

  const onSubmit = async (data: ChangePasswordFormData) => {
    setApiError(null);
    try {
      await changePassword({
        current_password: data.current_password,
        new_password: data.new_password,
      });
      onSuccess();
    } catch (error) {
      // Only an ApiError carries a message meant for the user; anything else
      // (e.g. the mapper failing on a list `detail`) gets the generic text.
      const message =
        isApiError(error) &&
        typeof error.message === 'string' &&
        error.message.trim()
          ? error.message
          : GENERIC_ERROR;
      setApiError(message);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {apiError && (
        <div
          className="flex items-center gap-2 p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg"
          role="alert"
        >
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{apiError}</span>
        </div>
      )}

      <Input
        id="change-password-current"
        label="Current password"
        type="password"
        autoComplete="current-password"
        leftIcon={<Lock size={20} />}
        error={errors.current_password?.message}
        disabled={isSubmitting}
        {...register('current_password')}
      />

      <Input
        id="change-password-new"
        label="New password"
        type="password"
        autoComplete="new-password"
        leftIcon={<Lock size={20} />}
        error={errors.new_password?.message}
        disabled={isSubmitting}
        {...register('new_password')}
      />

      <Input
        id="change-password-confirm"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        leftIcon={<Lock size={20} />}
        error={errors.confirm_password?.message}
        disabled={isSubmitting}
        {...register('confirm_password')}
      />

      <p className="text-sm text-gray-500">
        You will be signed out on other devices.
      </p>

      <Button
        type="submit"
        className="w-full"
        size="lg"
        isLoading={isSubmitting}
        disabled={isSubmitting}
      >
        {isSubmitting ? 'Updating password…' : 'Update password'}
      </Button>
    </form>
  );
}

/**
 * ChangePasswordModal — opened from the user menu in the Topbar.
 *
 * The modal store is shared with the login page's RegisterModal, so this
 * modal closes itself when the route changes or when it unmounts (sign-out,
 * expired session): it never comes back open on the next sign-in. Closing
 * remounts the form, so typed passwords never survive a close.
 */
export function ChangePasswordModal() {
  const activeModal = useModalStore((s) => s.activeModal);
  const closeModal = useModalStore((s) => s.closeModal);
  const isOpen = activeModal === CHANGE_PASSWORD_MODAL_ID;
  const { pathname } = useLocation();
  const [formKey, setFormKey] = useState(0);

  const handleClose = () => {
    closeModal();
    setFormKey((k) => k + 1);
  };

  const handleSuccess = () => {
    toast('success', 'Password updated');
    handleClose();
  };

  // Close on navigation and on unmount, but only if this modal is the open one.
  useEffect(() => {
    return () => {
      const store = useModalStore.getState();
      if (store.activeModal === CHANGE_PASSWORD_MODAL_ID) store.closeModal();
    };
  }, [pathname]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Change password"
      description="Enter your current password and choose a new one"
      size="md"
    >
      <ChangePasswordForm key={formKey} onSuccess={handleSuccess} />
    </Modal>
  );
}

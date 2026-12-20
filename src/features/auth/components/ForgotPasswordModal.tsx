import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, CheckCircle, Mail } from 'lucide-react';
import { Button, Input, Modal } from '@/components/ui';
import { authService } from '../services/authService';
import { useModalStore } from '../stores/modalStore';

export const FORGOT_PASSWORD_MODAL_ID = 'forgot-password';

/**
 * Shown after any 200, whatever the address: the API answers the same way
 * whether or not the account exists, and so does the interface (D2).
 */
const SENT_MESSAGE =
  "If an account exists for that email, we've sent a link to reset your password. It expires in 30 minutes.";

const GENERIC_ERROR = "Couldn't send the reset link. Please try again.";

const forgotPasswordSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email'),
});

type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;

interface ForgotPasswordFormProps {
  onClose: () => void;
}

function ForgotPasswordForm({ onClose }: ForgotPasswordFormProps) {
  const [sent, setSent] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (data: ForgotPasswordFormData) => {
    setApiError(null);
    try {
      await authService.forgotPassword(data.email);
      setSent(true);
    } catch {
      // Network failure, 5xx or an unexpected 422: one generic text, and the
      // user can try again. Never a message that depends on the address.
      setApiError(GENERIC_ERROR);
    }
  };

  if (sent) {
    return (
      <div className="space-y-4">
        <div
          className="flex items-start gap-2 p-4 text-sm text-green-800 bg-green-50 border border-green-200 rounded-lg"
          role="status"
        >
          <CheckCircle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
          <span>{SENT_MESSAGE}</span>
        </div>
        <Button type="button" className="w-full" size="lg" onClick={onClose}>
          Back to sign in
        </Button>
      </div>
    );
  }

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
        id="forgot-password-email"
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        leftIcon={<Mail size={20} />}
        error={errors.email?.message}
        disabled={isSubmitting}
        {...register('email')}
      />

      <Button
        type="submit"
        className="w-full"
        size="lg"
        isLoading={isSubmitting}
        disabled={isSubmitting}
      >
        {isSubmitting ? 'Sending…' : 'Send reset link'}
      </Button>
    </form>
  );
}

/**
 * ForgotPasswordModal — opened from «Forgot password?» on the login page
 * (and from «Request a new link» on the reset page).
 *
 * Closing remounts the form, so neither the typed address nor the "sent"
 * notice survive a close.
 */
export function ForgotPasswordModal() {
  const activeModal = useModalStore((s) => s.activeModal);
  const closeModal = useModalStore((s) => s.closeModal);
  const isOpen = activeModal === FORGOT_PASSWORD_MODAL_ID;
  const [formKey, setFormKey] = useState(0);

  const handleClose = () => {
    closeModal();
    setFormKey((k) => k + 1);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Reset your password"
      description="Enter your account email and we'll send you a link to choose a new password"
      size="md"
    >
      <ForgotPasswordForm key={formKey} onClose={handleClose} />
    </Modal>
  );
}

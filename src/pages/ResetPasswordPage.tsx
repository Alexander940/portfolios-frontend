import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import {
  FORGOT_PASSWORD_MODAL_ID,
  ForgotPasswordModal,
  ResetPasswordForm,
  useAuthStore,
  useModalStore,
} from '@/features/auth';
import { LoginArt } from './LoginArt';

const NO_TOKEN_MESSAGE = 'This reset link is invalid or has expired';
const UPDATED_MESSAGE = 'Password updated. Sign in with your new password.';

/** `#token=…` from the emailed link (the fragment never reaches the server). */
function readTokenFromHash(): string | null {
  const fragment = window.location.hash.replace(/^#/, '');
  if (!fragment) return null;
  const token = new URLSearchParams(fragment).get('token');
  return token && token.trim() ? token : null;
}

/**
 * ResetPasswordPage — `/reset-password#token=…`, the link in the reset email.
 *
 * Public and outside `PublicRoute`: it has to open even with a session saved
 * in this browser. The token is read once into component state (memory only,
 * never web storage) and the fragment is then removed from the address bar,
 * so it does not stay in the history. Reading is pure and the clean-up runs
 * in an effect, so StrictMode's double render/effect keeps the token.
 *
 * On success the local session (if any) is closed — the API has already
 * invalidated every token — and the user lands on /login with a notice.
 */
export function ResetPasswordPage() {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const openModal = useModalStore((s) => s.openModal);
  const setSuccessMessage = useModalStore((s) => s.setSuccessMessage);

  const [token] = useState(readTokenFromHash);
  const [linkError, setLinkError] = useState<string | null>(
    token ? null : NO_TOKEN_MESSAGE
  );

  useEffect(() => {
    if (!window.location.hash) return;
    const { pathname, search } = window.location;
    // Keep the router's history state; only the URL loses its fragment.
    window.history.replaceState(window.history.state, '', pathname + search);
  }, []);

  const handleSuccess = () => {
    // Before navigating: PublicRoute must not see a stale session on /login.
    useAuthStore.getState().logout();
    setSuccessMessage(UPDATED_MESSAGE);
    navigate('/login', { replace: true });
  };

  const requestNewLink = () => {
    openModal(FORGOT_PASSWORD_MODAL_ID);
    // With a saved session /login would bounce to the dashboard, so the
    // modal opens here instead.
    if (!isAuthenticated) navigate('/login');
  };

  return (
    <div className="login-app">
      <div className="login-art-pane">
        <LoginArt />
      </div>

      <div className="login-form-pane">
        <div className="login-form-wrap">
          <div className="login-brand">
            <div className="brand-mark" aria-hidden="true">
              P
            </div>
            <span className="brand-name">Portafolios</span>
          </div>

          <div className="login-form">
            <h2 className="login-title">Set a new password</h2>
            <div className="login-sub">
              Choose a new password for your account. You will be signed out
              on every device.
            </div>

            {linkError || !token ? (
              <>
                <div className="login-alert error" role="alert">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{linkError ?? NO_TOKEN_MESSAGE}</span>
                </div>
                <button type="button" className="login-cta" onClick={requestNewLink}>
                  Request a new link
                </button>
              </>
            ) : (
              <ResetPasswordForm
                token={token}
                onSuccess={handleSuccess}
                onInvalidLink={setLinkError}
              />
            )}

            <div className="login-foot">
              Remembered it?{' '}
              <button
                type="button"
                className="login-link"
                onClick={() => navigate('/login')}
              >
                Back to sign in
              </button>
            </div>
          </div>

          <div className="login-legal">
            <div>© {new Date().getFullYear()} Portafolios</div>
            <div>Private use · access by invitation</div>
          </div>
        </div>
      </div>

      {isAuthenticated && <ForgotPasswordModal />}
    </div>
  );
}

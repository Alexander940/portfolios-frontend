import type { User } from '@/types';

/**
 * Authentication-related type definitions
 * Based on auth-api.md documentation
 */

// =============================================================================
// Request Types
// =============================================================================

/**
 * Login credentials
 * Note: API uses OAuth2 password flow with form-urlencoded
 * The 'username' field actually expects the email
 */
export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe?: boolean;
}

/**
 * Registration data
 * POST /auth/register - expects JSON body
 */
export interface RegisterData {
  email: string;
  username: string;
  password: string;
  first_name?: string;
  last_name?: string;
}

/**
 * Password change data
 * POST /auth/change-password - expects JSON body.
 * Answers 200 with a fresh `LoginApiResponse` (the old token stops working
 * once session invalidation is deployed) and 400 for a wrong current password.
 */
export interface ChangePasswordData {
  current_password: string;
  new_password: string;
}

/**
 * Password reset data
 * POST /auth/reset-password - public, expects JSON body. `token` comes from
 * the emailed link. 200 `MessageResponse`; 400 "Reset link is invalid or has
 * expired"; 422 (detail is a list) for a password outside the rules.
 */
export interface ResetPasswordData {
  token: string;
  new_password: string;
}

// =============================================================================
// Response Types
// =============================================================================

/**
 * Login response from API
 * POST /auth/login returns: { access_token: string, token_type: "bearer" }
 */
export interface LoginApiResponse {
  access_token: string;
  token_type: string;
}

/**
 * Plain `{message}` answer (forgot-password, reset-password)
 */
export interface MessageResponse {
  message: string;
}

/**
 * Register response from API
 * POST /auth/register returns user data with optional fields
 */
export interface RegisterApiResponse {
  user_id: string;
  email: string;
  username: string;
  first_name: string | null;
  last_name: string | null;
  subscription_tier: string;
  is_active: boolean;
  created_at: string;
}

/**
 * Current user response from API
 * GET /auth/me returns: { id: number, username: string, email: string }
 */
export type CurrentUserResponse = User;

// =============================================================================
// Store Types
// =============================================================================

/**
 * Auth state for Zustand store
 */
export interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;
}

/**
 * Auth actions for Zustand store
 */
export interface AuthActions {
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  /**
   * Change the signed-in user's password and keep the session alive with the
   * token the API returns. Errors are thrown to the caller (the modal), never
   * written to the global `error`.
   */
  changePassword: (data: ChangePasswordData) => Promise<void>;
  logout: () => void;
  clearError: () => void;
  setUser: (user: User) => void;
  checkAuth: () => Promise<void>;
  initialize: () => Promise<void>;
}

/**
 * Combined auth store type
 */
export type AuthStore = AuthState & AuthActions;

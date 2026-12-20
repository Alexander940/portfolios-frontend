import { apiClient } from '@/lib/axios';
import type {
  LoginCredentials,
  LoginApiResponse,
  RegisterData,
  RegisterApiResponse,
  CurrentUserResponse,
  ChangePasswordData,
  MessageResponse,
  ResetPasswordData,
} from '../types';

/**
 * Authentication API Service
 *
 * Handles all authentication-related API calls.
 * Based on auth-api.md documentation.
 *
 * Endpoints:
 * - POST /auth/register - Register new user (JSON)
 * - POST /auth/login - Login (form-urlencoded, OAuth2 flow)
 * - GET /auth/me - Get current user (requires auth)
 * - POST /auth/change-password - Change own password (requires auth, JSON)
 * - POST /auth/forgot-password - Request a reset link by email (public, JSON)
 * - POST /auth/reset-password - Set a new password with the link's token (public, JSON)
 *
 * The two reset calls never touch the session store.
 */

export const authService = {
  /**
   * Authenticate user with email and password
   *
   * POST /auth/login
   * Content-Type: application/x-www-form-urlencoded
   *
   * Note: The API expects 'username' field but actually uses email.
   * This is standard OAuth2 password flow behavior.
   *
   * @param credentials - User email and password
   * @returns Access token and token type
   */
  async login(credentials: LoginCredentials): Promise<LoginApiResponse> {
    // API uses OAuth2 password flow with form-urlencoded
    const formData = new URLSearchParams();
    formData.append('username', credentials.email); // API expects email in 'username' field
    formData.append('password', credentials.password);

    const response = await apiClient.post<LoginApiResponse>(
      '/auth/login',
      formData,
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      }
    );

    return response.data;
  },

  /**
   * Register a new user account
   *
   * POST /auth/register
   * Content-Type: application/json
   *
   * @param data - Registration data (username, email, password)
   * @returns Created user info (without password)
   */
  async register(data: RegisterData): Promise<RegisterApiResponse> {
    const response = await apiClient.post<RegisterApiResponse>(
      '/auth/register',
      data
    );

    return response.data;
  },

  /**
   * Get the currently authenticated user's information
   *
   * GET /auth/me
   * Requires: Authorization: Bearer <token>
   *
   * @returns Current user info
   */
  async getCurrentUser(): Promise<CurrentUserResponse> {
    const response = await apiClient.get<CurrentUserResponse>('/auth/me');
    return response.data;
  },

  /**
   * Change the current user's password
   *
   * POST /auth/change-password
   * Content-Type: application/json
   * Requires: Authorization: Bearer <token>
   *
   * A wrong current password answers 400 (not 401, so the axios interceptor
   * does not end the session).
   *
   * @param data - Current and new password
   * @returns A new access token for this session
   */
  async changePassword(data: ChangePasswordData): Promise<LoginApiResponse> {
    const response = await apiClient.post<LoginApiResponse>(
      '/auth/change-password',
      data
    );

    return response.data;
  },

  /**
   * Ask for a password reset link
   *
   * POST /auth/forgot-password
   * Content-Type: application/json
   *
   * Always 200 with the same message, whether or not the account exists;
   * 422 only for a malformed address.
   */
  async forgotPassword(email: string): Promise<MessageResponse> {
    const response = await apiClient.post<MessageResponse>(
      '/auth/forgot-password',
      { email }
    );

    return response.data;
  },

  /**
   * Set a new password with the token from the reset link
   *
   * POST /auth/reset-password
   * Content-Type: application/json
   *
   * 200 → the password changed and every session was closed (no token is
   * returned: the user signs in again); 400 → the link is invalid or expired.
   */
  async resetPassword(data: ResetPasswordData): Promise<MessageResponse> {
    const response = await apiClient.post<MessageResponse>(
      '/auth/reset-password',
      data
    );

    return response.data;
  },
};

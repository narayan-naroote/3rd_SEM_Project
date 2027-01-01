import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, X } from 'lucide-react';
import { ApiError, apiRequest, type AuthDebugMeta } from '../utils/api';
import { getDefaultAvatarForRole, type AuthUser, type UserRole } from '../types/marketplace';
import { BrandLogo } from './BrandLogo';

const DEBUG_AUTH = import.meta.env.DEV;

interface AuthPageProps {
  initialRole?: UserRole;
  initialMode?: 'login' | 'register';
  onAuthSuccess: (user: AuthUser, token: string) => void;
  onCancel: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface PasswordRule {
  label: string;
  met: boolean;
}

function getPasswordRules(value: string): PasswordRule[] {
  return [
    { label: 'At least 8 characters', met: value.length >= 8 },
    { label: 'One uppercase letter (A-Z)', met: /[A-Z]/.test(value) },
    { label: 'One lowercase letter (a-z)', met: /[a-z]/.test(value) },
    { label: 'One number (0-9)', met: /[0-9]/.test(value) },
    { label: 'One special character (!@#$...)', met: /[^A-Za-z0-9]/.test(value) },
  ];
}

/**
 * Unified Login and Sign Up view supporting both 'customer' and 'owner' roles.
 */
export function AuthPage({
  initialRole = 'customer',
  initialMode = 'login',
  onAuthSuccess,
  onCancel,
}: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [role, setRole] = useState<UserRole>(initialRole);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [profilePreviewUrl, setProfilePreviewUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const passwordRules = getPasswordRules(password);
  const allPasswordRulesMet = passwordRules.every((rule) => rule.met);

  useEffect(() => {
    return () => {
      if (profilePreviewUrl) {
        URL.revokeObjectURL(profilePreviewUrl);
      }
    };
  }, [profilePreviewUrl]);

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    setAvatarError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setAvatarError('Please choose a JPG, PNG, or WebP image file.');
      event.target.value = '';
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setAvatarError(`Image is too large (${sizeMb} MB). Maximum allowed size is 2 MB.`);
      event.target.value = '';
      return;
    }

    if (profilePreviewUrl) {
      URL.revokeObjectURL(profilePreviewUrl);
    }
    setProfileFile(file);
    setProfilePreviewUrl(URL.createObjectURL(file));
  }

  function handleRemoveAvatar() {
    if (profilePreviewUrl) {
      URL.revokeObjectURL(profilePreviewUrl);
    }
    setProfileFile(null);
    setProfilePreviewUrl(null);
    setAvatarError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setEmailError(null);
    setPasswordError(null);

    const normalizedEmail = email.trim().toLowerCase();
    setEmail(normalizedEmail);
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setEmailError('Please enter a valid email address (for example: name@example.com).');
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!allPasswordRulesMet) {
        setPasswordError(
          'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.'
        );
        return;
      }
    }

    setLoading(true);

    try {
      if (mode === 'register') {
        if (avatarError) {
          setLoading(false);
          return;
        }
        let body: FormData | Record<string, string>;
        if (profileFile) {
          const formData = new FormData();
          formData.append('name', name.trim());
          formData.append('email', normalizedEmail);
          formData.append('password', password);
          formData.append('role', role);
          formData.append('profile_image', profileFile);
          body = formData;
        } else {
          body = { name: name.trim(), email: normalizedEmail, password, role };
        }
        const res = await apiRequest<{
          token: string;
          user: AuthUser;
          debug?: AuthDebugMeta;
        }>('/api/auth/register', {
          method: 'POST',
          body,
        });
        if (DEBUG_AUTH) {
          console.info('[DEBUG_AUTH][Sign-Up]', {
            storage: res.debug?.storage ?? 'sqlite:marketplace.db (table: users)',
            totalUsers: res.debug?.totalUsers,
            role: res.user.role,
            email: res.user.email,
          });
        }
        onAuthSuccess(res.user, res.token);
      } else {
        const res = await apiRequest<{
          token: string;
          user: AuthUser;
          debug?: AuthDebugMeta;
        }>('/api/auth/login', {
          method: 'POST',
          body: { email: normalizedEmail, password },
        });
        if (DEBUG_AUTH) {
          console.info('[DEBUG_AUTH][Sign-In]', {
            storage: res.debug?.storage ?? 'sqlite:marketplace.db (table: users)',
            totalUsers: res.debug?.totalUsers,
            result: 'OK',
            role: res.user.role,
            email: res.user.email,
          });
        }
        onAuthSuccess(res.user, res.token);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (DEBUG_AUTH) {
          console.info(`[DEBUG_AUTH][${mode === 'register' ? 'Sign-Up' : 'Sign-In'}]`, {
            storage: err.debug?.storage ?? 'sqlite:marketplace.db (table: users)',
            totalUsers: err.debug?.totalUsers,
            result: err.code ?? `HTTP_${err.status}`,
            email: normalizedEmail,
          });
        }
        if (err.code === 'EMAIL_NOT_FOUND' || err.code === 'EMAIL_EXISTS' || err.code === 'INVALID_EMAIL') {
          setEmailError(err.message);
        } else if (err.code === 'WRONG_PASSWORD') {
          setPasswordError(err.message);
        } else if (err.code === 'NETWORK_ERROR' || err.code === 'TIMEOUT') {
          setError(err.message);
        } else if (err.code === 'STORAGE_ERROR') {
          setError(`Database error: ${err.message}`);
        } else {
          setError(err.message);
        }
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to complete sign-in right now. Please try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="max-w-md mx-auto px-4 py-12 sm:py-16">
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandLogo variant="full" size="lg" layout="stacked" showTagline />
        </div>

        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {mode === 'login' ? 'Sign in to your account' : 'Create a new account'}
          </h1>
          <p className="text-sm text-slate-600">
            {mode === 'login'
              ? 'Access your Customer bookings or Business Owner dashboard.'
              : 'Choose whether you are booking local services or managing a business.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
              setEmailError(null);
              setPasswordError(null);
            }}
            className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
              setEmailError(null);
              setPasswordError(null);
            }}
            className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div className="space-y-1.5">
                <span className="block text-sm font-medium text-slate-700">Account Role</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRole('customer')}
                    className={`px-3 py-2.5 text-sm font-medium rounded-lg border transition-colors text-center ${
                      role === 'customer'
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('owner')}
                    className={`px-3 py-2.5 text-sm font-medium rounded-lg border transition-colors text-center ${
                      role === 'owner'
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Business Owner
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-sm font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-sm font-medium text-slate-700">
                  Profile Picture <span className="font-normal text-slate-400">(Optional)</span>
                </span>
                <div className="flex items-center gap-4 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="relative shrink-0">
                    <img
                      src={profilePreviewUrl || getDefaultAvatarForRole(role)}
                      alt={profilePreviewUrl ? 'Profile preview' : `Default ${role} avatar`}
                      className="w-16 h-16 rounded-full object-cover object-top border-2 border-white shadow-sm bg-slate-100"
                    />
                    {profilePreviewUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        aria-label="Remove selected profile picture"
                        className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-slate-900 text-white hover:bg-red-600 flex items-center justify-center shadow transition-colors"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <input
                      ref={fileInputRef}
                      id="auth-avatar"
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      onChange={handleAvatarChange}
                      className="sr-only"
                    />
                    <label
                      htmlFor="auth-avatar"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded-lg cursor-pointer transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{profileFile ? 'Change Photo' : 'Upload Photo'}</span>
                    </label>
                    <p className="text-[11px] text-slate-500">
                      {profileFile
                        ? profileFile.name
                        : role === 'owner'
                          ? 'Used across your account & shops · JPG, PNG, or WebP · Max 2 MB'
                          : 'JPG, PNG, or WebP · Max 2 MB'}
                    </p>
                  </div>
                </div>
                {avatarError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {avatarError}
                  </p>
                )}
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
              onBlur={() => setEmail((prev) => prev.trim().toLowerCase())}
              aria-invalid={Boolean(emailError)}
              placeholder="you@example.com"
              className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                emailError
                  ? 'border-red-400 focus:ring-red-500 focus:border-red-500'
                  : 'border-slate-300 focus:ring-blue-600 focus:border-blue-600'
              }`}
            />
            {emailError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {emailError}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (passwordError) setPasswordError(null);
              }}
              aria-invalid={Boolean(passwordError)}
              placeholder={
                mode === 'register'
                  ? 'Min 8 chars with A-Z, a-z, 0-9 & symbol'
                  : 'Enter your password'
              }
              className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                passwordError
                  ? 'border-red-400 focus:ring-red-500 focus:border-red-500'
                  : 'border-slate-300 focus:ring-blue-600 focus:border-blue-600'
              }`}
            />
            {passwordError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {passwordError}
              </p>
            )}
            {mode === 'register' && (
              <ul className="pt-1 space-y-1 text-xs" aria-label="Password requirements">
                {passwordRules.map((rule) => (
                  <li
                    key={rule.label}
                    className={`flex items-center gap-1.5 ${
                      rule.met ? 'text-emerald-700 font-medium' : 'text-slate-500'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block w-1.5 h-1.5 rounded-full ${
                        rule.met ? 'bg-emerald-600' : 'bg-slate-300'
                      }`}
                    />
                    <span>{rule.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-2 flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : `Register as ${role === 'owner' ? 'Business Owner' : 'Customer'}`}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Back
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}

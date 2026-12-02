import { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  BookOpenCheck,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { publicApiRequest } from '../lib/api.ts';
import type { SplmsUser, UserRole } from '../types/splms.ts';

interface SignInScreenProps {
  initialError?: string | null;
  onGoogleSignInStart: () => void;
  onCustomAuthSuccess: (token: string, user: SplmsUser) => Promise<void>;
}

interface RecognitionState {
  recognizedRole: UserRole;
  roleLabel: string;
  source: 'directory' | 'ai';
  confidence: 'high' | 'medium';
  reason: string;
}

type AuthFormMode = 'signin' | 'register' | 'claim_admin';

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function getRoleIcon(role: UserRole) {
  if (role === 'admin') return ShieldCheck;
  if (role === 'supervisor') return BookOpenCheck;
  return GraduationCap;
}

export function SignInScreen({
  initialError,
  onGoogleSignInStart,
  onCustomAuthSuccess,
}: SignInScreenProps) {
  const [formMode, setFormMode] = useState<AuthFormMode>('signin');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [recognition, setRecognition] = useState<RecognitionState | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const [recognitionError, setRecognitionError] = useState<string | null>(null);

  const [busyAction, setBusyAction] = useState<
    'password' | 'google' | 'register' | 'claim_admin' | null
  >(null);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [imgFailed, setImgFailed] = useState(false);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regAcademicId, setRegAcademicId] = useState('');
  const [regDepartment, setRegDepartment] = useState(
    'Computer Science & Engineering'
  );
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // First-run Administrator password setup
  const [adminPasswordClaimed, setAdminPasswordClaimed] = useState<boolean | null>(
    null
  );
  const [claimEmail, setClaimEmail] = useState('');
  const [claimName, setClaimName] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [showClaimPassword, setShowClaimPassword] = useState(false);

  useEffect(() => {
    setError(initialError ?? null);
    if (initialError) {
      setBusyAction(null);
    }
  }, [initialError]);

  useEffect(() => {
    let active = true;
    publicApiRequest<{ adminPasswordClaimed: boolean }>(
      '/api/auth/bootstrap-status'
    )
      .then((res) => {
        if (active) setAdminPasswordClaimed(res.adminPasswordClaimed);
      })
      .catch(() => {
        if (active) setAdminPasswordClaimed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Automatic debounced AI & directory role recognition as user types Login ID
  useEffect(() => {
    if (formMode !== 'signin') return;
    const trimmed = loginId.trim();
    if (trimmed.length < 3) {
      setRecognition(null);
      setRecognitionError(null);
      setRecognizing(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setRecognizing(true);
      setRecognitionError(null);
      try {
        const res = await publicApiRequest<RecognitionState>(
          '/api/auth/recognize-role',
          {
            method: 'POST',
            body: JSON.stringify({ identifier: trimmed }),
          }
        );
        if (!cancelled) {
          setRecognition(res);
        }
      } catch (err: any) {
        if (!cancelled) {
          setRecognition(null);
          setRecognitionError(
            err?.message || 'Role preview unavailable before sign-in.'
          );
        }
      } finally {
        if (!cancelled) setRecognizing(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loginId, formMode]);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedId = loginId.trim();
    if (!trimmedId || !password) {
      setError('Enter both Login ID and password.');
      return;
    }

    setBusyAction('password');
    try {
      const res = await publicApiRequest<{ token: string; user: SplmsUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ loginId: trimmedId, password }),
        }
      );
      await onCustomAuthSuccess(res.token, res.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to sign in with these credentials.');
      setBusyAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusyAction('google');
    onGoogleSignInStart();
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      setError(err?.message || 'Unable to complete Google sign-in.');
      setBusyAction(null);
    }
  };

  const handleStudentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusyAction('register');

    try {
      const res = await publicApiRequest<{ token: string; user: SplmsUser }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            name: regName,
            email: regEmail,
            academicId: regAcademicId,
            department: regDepartment,
            password: regPassword,
          }),
        }
      );
      await onCustomAuthSuccess(res.token, res.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to register account.');
      setBusyAction(null);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusyAction('claim_admin');

    try {
      const res = await publicApiRequest<{ token: string; user: SplmsUser }>(
        '/api/auth/claim-admin',
        {
          method: 'POST',
          body: JSON.stringify({
            email: claimEmail,
            name: claimName,
            password: claimPassword,
          }),
        }
      );
      await onCustomAuthSuccess(res.token, res.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to configure administrator password.');
      setBusyAction(null);
    }
  };

  const DetectedIcon = recognition
    ? getRoleIcon(recognition.recognizedRole)
    : Sparkles;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            ProjTrack
          </span>
          <p className="hidden sm:block text-xs text-slate-500 whitespace-nowrap">
            Automatic AI & Directory Role Recognition · Student · Supervisor · Admin
          </p>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Single Unified Login Card */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
                Unified Institutional Login
              </p>
              <h1
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-tight mt-1.5"
                style={{ textWrap: 'balance' }}
              >
                {formMode === 'register'
                  ? 'Create your ProjTrack account'
                  : formMode === 'claim_admin'
                  ? 'First-time Administrator setup'
                  : 'Sign in to ProjTrack'}
              </h1>
              <p className="text-slate-600 text-sm leading-relaxed mt-2">
                {formMode === 'register'
                  ? 'New accounts start with the Student role. Faculty and Administrator permissions are assigned by an Administrator.'
                  : formMode === 'claim_admin'
                  ? 'Configure the initial Administrator password for Login ID sign-in. Once claimed, this setup closes automatically.'
                  : 'Enter your Login ID and password, or continue with Google. AI automatically detects whether your account is Student, Supervisor, or Administrator.'}
              </p>

              {error && (
                <div className="mt-5 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
                  {error}
                </div>
              )}

              {formMode === 'register' ? (
                <form onSubmit={handleStudentRegister} className="mt-6 space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g. Aarav Mehta"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Login ID (Institutional Email)
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@university.edu"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Academic ID
                      </label>
                      <input
                        type="text"
                        value={regAcademicId}
                        onChange={(e) => setRegAcademicId(e.target.value)}
                        placeholder="STU-2026-109"
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Department
                      </label>
                      <input
                        type="text"
                        value={regDepartment}
                        onChange={(e) => setRegDepartment(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={
                          showRegPassword ? 'Hide password' : 'Show password'
                        }
                      >
                        {showRegPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="w-full py-2.5 px-4 bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>
                      {busyAction === 'register'
                        ? 'Creating account...'
                        : 'Register & Sign In'}
                    </span>
                  </button>
                </form>
              ) : formMode === 'claim_admin' ? (
                <form onSubmit={handleClaimAdmin} className="mt-6 space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Administrator Email (Login ID)
                    </label>
                    <input
                      type="email"
                      required
                      value={claimEmail}
                      onChange={(e) => setClaimEmail(e.target.value)}
                      placeholder="admin@university.edu"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Full Name (optional if existing)
                    </label>
                    <input
                      type="text"
                      value={claimName}
                      onChange={(e) => setClaimName(e.target.value)}
                      placeholder="Department Coordinator"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      New Admin Password
                    </label>
                    <div className="relative">
                      <input
                        type={showClaimPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={claimPassword}
                        onChange={(e) => setClaimPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowClaimPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={
                          showClaimPassword ? 'Hide password' : 'Show password'
                        }
                      >
                        {showClaimPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="w-full py-2.5 px-4 bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {busyAction === 'claim_admin'
                        ? 'Configuring Admin...'
                        : 'Save Admin Password & Sign In'}
                    </span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handlePasswordLogin} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="unified-login-id"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Login ID
                    </label>
                    <input
                      id="unified-login-id"
                      type="text"
                      autoComplete="username"
                      value={loginId}
                      onChange={(e) => {
                        setLoginId(e.target.value);
                        setError(null);
                      }}
                      placeholder="Email or Academic ID (e.g. FAC-201, CS-2026-104, ADM-001)"
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                    />

                    {/* Automatic AI & Directory Role Recognition Readout */}
                    {(recognizing || recognition || recognitionError) && (
                      <div className="mt-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md flex items-start gap-2.5">
                        <DetectedIcon className="w-4 h-4 text-[#1E3A8A] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          {recognizing ? (
                            <p className="text-xs text-slate-600">
                              Recognizing role from Login ID...
                            </p>
                          ) : recognition ? (
                            <>
                              <p className="text-xs font-semibold text-slate-900">
                                Recognized Role: {recognition.roleLabel}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {recognition.reason}
                              </p>
                            </>
                          ) : (
                            <p className="text-[11px] text-slate-500">
                              {recognitionError}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="unified-password"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="unified-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setError(null);
                        }}
                        placeholder="Enter your password"
                        className="w-full pl-3 pr-9 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={
                          showPassword ? 'Hide password' : 'Show password'
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="w-full py-2.5 px-4 bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      {busyAction === 'password'
                        ? 'Signing in...'
                        : recognition
                        ? `Sign in (${recognition.roleLabel})`
                        : 'Sign In'}
                    </span>
                  </button>
                </form>
              )}
            </div>

            {/* Continue with Google + Account Helpers */}
            <div className="mt-6 pt-5 border-t border-slate-200 space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  or
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busyAction !== null}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <GoogleMark />
                <span>
                  {busyAction === 'google'
                    ? 'Verifying Google account...'
                    : 'Continue with Google'}
                </span>
              </button>

              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                {formMode === 'signin' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setFormMode('register');
                        setError(null);
                      }}
                      className="font-semibold text-[#1E3A8A] hover:underline cursor-pointer"
                    >
                      New student? Create account
                    </button>

                    {adminPasswordClaimed === false && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormMode('claim_admin');
                          setError(null);
                        }}
                        className="font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                      >
                        Set initial Admin password
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFormMode('signin');
                      setError(null);
                    }}
                    className="font-semibold text-[#1E3A8A] hover:underline cursor-pointer"
                  >
                    Back to unified Login ID sign-in
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Column Institutional Overview Visual */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
            <div className="relative flex-1 min-h-[380px] bg-slate-100">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/login_academic_studio_1795884853735.jpg"
                  alt="University engineering studio and library workspace"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-500 p-8 text-center">
                  <ShieldCheck className="w-10 h-10 text-slate-400 mb-3" />
                  <p className="text-sm font-semibold text-slate-700">
                    ProjTrack Institutional Workspace
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Department of Computer Science & Engineering
                  </p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-6">
                <p className="text-xs font-medium text-slate-300">
                  Single-Entry Institutional Sign-In · Fall 2026
                </p>
                <p className="font-display text-lg font-semibold text-white mt-1">
                  One login automatically routes Students, Supervisors, and
                  Administrators to their verified workspace.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

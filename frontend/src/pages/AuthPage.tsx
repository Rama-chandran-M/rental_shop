import { FormEvent, useState } from 'react';
import { Eye, EyeOff, KeyRound, Server, UserPlus, Wrench } from 'lucide-react';
import { serverUrlStorage } from '../config/env';
import { api, authStorage } from '../services/api';
import { AuthUser, PublicConfig } from '../types';

interface AuthPageProps {
  config: PublicConfig;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthPage({ config, onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => serverUrlStorage.get());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const switchMode = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode);
    setError('');
    setPin('');
    setConfirmPin('');
  };

  const handlePinChange = (
    value: string,
    setter: (v: string) => void,
  ) => {
    setter(value.replace(/\D/g, '').slice(0, 4));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setError('Username is required.');
      return;
    }

    if (!/^\d{4}$/.test(pin)) {
      setError('PIN must be exactly 4 digits.');
      return;
    }

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setError('Full name must be at least 2 characters.');
        return;
      }
      if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(trimmedUsername)) {
        setError(
          'Username must be 3 to 30 characters (letters, numbers, _, ., or -).',
        );
        return;
      }
      if (pin !== confirmPin) {
        setError('PIN and Confirm PIN do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res =
        mode === 'signup'
          ? await api.signUp({
              fullName: fullName.trim(),
              username: trimmedUsername,
              pin,
              confirmPin,
            })
          : await api.login({
              username: trimmedUsername,
              pin,
            });

      authStorage.setToken(res.accessToken);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center shadow-lg mx-auto">
            <Wrench className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">
            {config.shopName}
          </h1>
          <p className="text-xs text-slate-400">
            Sign in with your username &amp; 4-digit PIN to manage rentals
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 bg-slate-100 p-1.5 gap-1.5 border-b border-slate-200">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-4 h-4" /> Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-4 h-4" /> Sign Up
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
                {error}
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                Username *
              </label>
              <input
                type="text"
                required
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                4-Digit PIN *
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  autoComplete={
                    mode === 'signup' ? 'new-password' : 'current-password'
                  }
                  value={pin}
                  onChange={(e) => handlePinChange(e.target.value, setPin)}
                  placeholder="••••"
                  className="w-full px-3.5 py-2.5 pr-11 border border-slate-300 rounded-xl text-base sm:text-sm tracking-[0.4em] font-bold focus:ring-2 focus:ring-amber-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  {showPin ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                  Confirm 4-Digit PIN *
                </label>
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  autoComplete="new-password"
                  value={confirmPin}
                  onChange={(e) =>
                    handlePinChange(e.target.value, setConfirmPin)
                  }
                  placeholder="••••"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm tracking-[0.4em] font-bold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm shadow-sm disabled:opacity-50 cursor-pointer mt-2"
            >
              {submitting
                ? mode === 'signup'
                  ? 'Creating Account...'
                  : 'Signing In...'
                : mode === 'signup'
                ? 'Create Account'
                : 'Sign In'}
            </button>

            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowServerConfig((prev) => !prev)}
                className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <Server className="w-3.5 h-3.5" />
                <span>
                  {showServerConfig ? 'Hide Server URL' : 'Configure Server URL'}
                </span>
              </button>

              {showServerConfig && (
                <div className="mt-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block text-[11px] font-semibold text-slate-600 uppercase">
                    Backend API URL
                  </label>
                  <input
                    type="url"
                    value={serverUrl}
                    onChange={(e) => {
                      setServerUrl(e.target.value);
                      serverUrlStorage.set(e.target.value);
                    }}
                    placeholder="https://your-api.com/api"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                  <div className="flex justify-between items-center text-[11px] text-slate-500">
                    <span>Used for API requests on this device</span>
                    <button
                      type="button"
                      onClick={() => {
                        serverUrlStorage.reset();
                        setServerUrl(serverUrlStorage.getDefault());
                      }}
                      className="text-amber-700 font-semibold hover:underline cursor-pointer"
                    >
                      Reset Default
                    </button>
                  </div>
                </div>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

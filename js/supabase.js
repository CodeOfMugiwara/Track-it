/**
 * Track-IT — Supabase Client & Authentication Service.
 *
 * Mirrors Spendly's proven singleton client, configuration validation,
 * persistent sessions, email/password + Google OAuth flows, password reset,
 * and friendly error formatting.
 */

import { createClient } from './vendor/supabase.js';

let clientInstance = null;

/** Strip trailing `/rest/v1` or slashes to obtain the root Supabase URL. */
export function normalizeSupabaseUrl(url) {
  if (!url || typeof url !== 'string') return '';
  return url.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
}

/** Read Supabase config from Vite env, globalThis.__ENV__, or process.env. */
export function getSupabaseConfig() {
  const env = (typeof import.meta !== 'undefined' && import.meta?.env)
    ? import.meta.env
    : (globalThis.__ENV__ || (typeof process !== 'undefined' && process.env ? process.env : {}));

  const rawUrl = env.VITE_SUPABASE_URL || globalThis.__VITE_SUPABASE_URL__ || '';
  const rawKey = env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    globalThis.__VITE_SUPABASE_PUBLISHABLE_KEY__ ||
    '';

  return {
    url: normalizeSupabaseUrl(rawUrl),
    publishableKey: String(rawKey || '').trim()
  };
}

export function hasSupabaseConfig() {
  const { url, publishableKey } = getSupabaseConfig();
  if (!url || !publishableKey) return false;
  if (/your-trackit-project|your-supabase-publishable-key/i.test(url + publishableKey)) return false;
  return true;
}

export function getSupabase() {
  if (clientInstance) return clientInstance;

  const { url, publishableKey } = getSupabaseConfig();
  if (!url || !publishableKey) {
    throw new Error(
      'Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.'
    );
  }

  clientInstance = createClient(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: globalThis.localStorage,
      storageKey: 'trackit.auth.token'
    }
  });

  return clientInstance;
}

/** For unit tests: inject or reset a mock Supabase client. */
export function setSupabaseClient(client) {
  clientInstance = client;
}

export async function signUpUser({ email, password, options = {} }) {
  const supabase = getSupabase();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: options.emailRedirectTo || origin,
      data: options.data || {}
    }
  });
  if (error) throw error;
  return data;
}

export async function signInUser({ email, password }) {
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signInWithGoogle(options = {}) {
  const supabase = getSupabase();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: options.redirectTo || origin,
      queryParams: options.queryParams || {
        access_type: 'offline',
        prompt: 'select_account'
      },
      skipBrowserRedirect: options.skipBrowserRedirect || false
    }
  });
  if (error) throw error;
  return data;
}

export async function signOutUser() {
  const supabase = getSupabase();
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.warn('Sign out encountered network error, clearing local session:', error);
  }
}

export async function requestPasswordReset(email) {
  const supabase = getSupabase();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}#type=recovery`
  });
  if (error) throw error;
  return data;
}

export async function updateUserPassword(newPassword) {
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return data;
}

export async function resendVerification(email) {
  const supabase = getSupabase();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const { data, error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: origin }
  });
  if (error) throw error;
  return data;
}

function formatOAuthErrorMessage(error, description) {
  const raw = `${error || ''} ${description || ''}`.trim();
  if (/access_denied|user.*(cancelled|canceled)|consent_denied/i.test(raw)) {
    return 'Google sign-in was cancelled.';
  }
  if (/provider_disabled|unsupported_provider/i.test(raw)) {
    return 'Google sign-in is not configured yet in Supabase.';
  }
  return description || error || 'Google sign-in failed. Please try again.';
}

export function parseOAuthErrorFromUrl(urlOrLocation = '') {
  if (!urlOrLocation) return null;
  const str = String(urlOrLocation);
  for (const sep of ['?', '#']) {
    if (!str.includes(sep)) continue;
    const segment = sep === '?' ? str.split('?')[1].split('#')[0] : str.split('#')[1];
    const params = new URLSearchParams(segment);
    const error = params.get('error') || params.get('error_code');
    const description = params.get('error_description');
    if (error || description) return formatOAuthErrorMessage(error, description);
  }
  return null;
}

export function formatAuthError(error) {
  if (!error) return '';
  const message = error.message || String(error);
  if (/access_denied|user.*(cancelled|canceled)|consent_denied/i.test(message)) {
    return 'Google sign-in was cancelled.';
  }
  if (/provider_disabled|unsupported_provider/i.test(message)) {
    return 'Google sign-in is not enabled in Supabase project settings.';
  }
  if (/invalid login credentials/i.test(message)) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (/email not confirmed/i.test(message)) {
    return 'Please verify your email address before signing in. Check your inbox for the link.';
  }
  if (/user already registered|already exists/i.test(message)) {
    return 'An account with this email already exists. Try signing in or reset your password.';
  }
  if (/password.*(at least|short|length)/i.test(message)) {
    return 'Password must be at least 6 characters.';
  }
  if (/rate limit|too many requests/i.test(message)) {
    return 'Too many attempts. Please wait a few moments and try again.';
  }
  if (/network|fetch failed|failed to fetch/i.test(message) || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return 'Network connection issue. Please check your internet connection.';
  }
  return message;
}

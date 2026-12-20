import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAuthError,
  getSupabaseConfig,
  hasSupabaseConfig,
  normalizeSupabaseUrl,
  parseOAuthErrorFromUrl
} from '../../js/supabase.js';

test('normalizeSupabaseUrl strips trailing /rest/v1 and slashes', () => {
  assert.equal(normalizeSupabaseUrl('https://abc.supabase.co/rest/v1/'), 'https://abc.supabase.co');
  assert.equal(normalizeSupabaseUrl('https://abc.supabase.co///'), 'https://abc.supabase.co');
});

test('hasSupabaseConfig returns false for missing or placeholder env vars', () => {
  globalThis.__ENV__ = {
    VITE_SUPABASE_URL: 'https://your-trackit-project.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'your-supabase-publishable-key'
  };
  assert.equal(hasSupabaseConfig(), false);

  globalThis.__ENV__ = {
    VITE_SUPABASE_URL: 'https://real-trackit.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_real_key'
  };
  assert.equal(hasSupabaseConfig(), true);
  assert.equal(getSupabaseConfig().url, 'https://real-trackit.supabase.co');
  delete globalThis.__ENV__;
});

test('auth and oauth error formatters produce friendly messages', () => {
  assert.match(formatAuthError(new Error('Invalid login credentials')), /Incorrect email or password/i);
  assert.match(formatAuthError(new Error('Email not confirmed')), /verify your email/i);
  assert.match(parseOAuthErrorFromUrl('https://app.test/?error=access_denied'), /cancelled/i);
  assert.equal(parseOAuthErrorFromUrl('https://app.test/'), null);
});

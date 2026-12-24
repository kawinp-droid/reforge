/**
 * The only file that imports supabase-js. Reached by dynamic import alone, so it and the library
 * build into their own chunk (assets/supabase-*.js) that a guest never downloads.
 */
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

export const makeClient = (storageKey: string) =>
  createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { storageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });

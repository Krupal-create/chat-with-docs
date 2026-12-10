import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Used for login only; documents go through our API. Null before setup. */
export const supabase = url && key ? createClient(url, key) : null;

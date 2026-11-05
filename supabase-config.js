const SUPABASE_URL = "https://myjbfnwkfprmyouqoqbc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_rrALVuYMvZFH7I2KV5Q19Q_XwvOIZCF";

window.ashkroSupabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);
-- 011_word_lookups.sql
-- Saves every word a student looks up, so the admin panel can show it.
-- Safe to run more than once. Changes no existing table.

CREATE TABLE IF NOT EXISTS public.word_lookups (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    word TEXT NOT NULL CHECK (char_length(word) BETWEEN 1 AND 100),
    translation TEXT CHECK (char_length(translation) <= 300),
    source_lang TEXT NOT NULL CHECK (char_length(source_lang) <= 5),
    target_lang TEXT NOT NULL CHECK (char_length(target_lang) <= 5),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_word_lookups_created_at ON public.word_lookups(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_word_lookups_user_id ON public.word_lookups(user_id);

ALTER TABLE public.word_lookups ENABLE ROW LEVEL SECURITY;

-- Students can add their own words but not read the table, and cannot set the time.
REVOKE ALL ON public.word_lookups FROM anon, authenticated;
GRANT SELECT ON public.word_lookups TO authenticated;
GRANT INSERT (user_id, word, translation, source_lang, target_lang) ON public.word_lookups TO authenticated;

DROP POLICY IF EXISTS "Users Add Own Lookups" ON public.word_lookups;
CREATE POLICY "Users Add Own Lookups" ON public.word_lookups
FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins Read Lookups" ON public.word_lookups;
CREATE POLICY "Admins Read Lookups" ON public.word_lookups
FOR SELECT TO authenticated USING (public.is_admin());

-- Totals for the admin panel. Runs with the caller's rights, so only an admin gets rows.
CREATE OR REPLACE FUNCTION public.word_lookup_stats()
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
    SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM word_lookups),
        'daily', (SELECT coalesce(jsonb_object_agg(day, n), '{}') FROM (
            SELECT to_char(created_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') AS day, count(*) AS n
            FROM word_lookups WHERE created_at > now() - interval '8 days' GROUP BY 1) d),
        'top', (SELECT coalesce(jsonb_agg(t), '[]') FROM (
            SELECT word, count(*) AS count FROM word_lookups
            GROUP BY word ORDER BY count(*) DESC, word LIMIT 20) t)
    );
$$;
REVOKE ALL ON FUNCTION public.word_lookup_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.word_lookup_stats() TO authenticated;

-- 013_shared_dictionary.sql
-- One shared word list. The first student to tap a word adds it; everyone after
-- that gets it from here, without a Google call. Admins can correct or delete.
-- Safe to run more than once. Changes no existing table.

CREATE TABLE IF NOT EXISTS public.dictionary (
    source_lang TEXT NOT NULL CHECK (char_length(source_lang) <= 5),
    target_lang TEXT NOT NULL CHECK (char_length(target_lang) <= 5),
    word TEXT NOT NULL CHECK (char_length(word) BETWEEN 1 AND 100),
    translation TEXT NOT NULL CHECK (char_length(translation) BETWEEN 1 AND 300),
    created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (source_lang, target_lang, word)
);

CREATE INDEX IF NOT EXISTS idx_dictionary_created_at ON public.dictionary(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dictionary_created_by ON public.dictionary(created_by);

ALTER TABLE public.dictionary ENABLE ROW LEVEL SECURITY;

-- Students can read words and add missing ones. They cannot change a saved word.
REVOKE ALL ON public.dictionary FROM anon, authenticated;
GRANT SELECT (source_lang, target_lang, word, translation, created_at) ON public.dictionary TO authenticated;
GRANT INSERT (source_lang, target_lang, word, translation) ON public.dictionary TO authenticated;
GRANT UPDATE (translation), DELETE ON public.dictionary TO authenticated;

DROP POLICY IF EXISTS "Signed In Read Dictionary" ON public.dictionary;
CREATE POLICY "Signed In Read Dictionary" ON public.dictionary
FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Signed In Add Words" ON public.dictionary;
CREATE POLICY "Signed In Add Words" ON public.dictionary
FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Admins Correct Words" ON public.dictionary;
CREATE POLICY "Admins Correct Words" ON public.dictionary
FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins Delete Words" ON public.dictionary;
CREATE POLICY "Admins Delete Words" ON public.dictionary
FOR DELETE TO authenticated USING (public.is_admin());

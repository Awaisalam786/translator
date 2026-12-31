-- 015_word_synonyms.sql
-- Every time a student taps a word and the "Similar" words show up, those words are
-- saved here with a count. Students never read this table. Only admins can read it.
-- It has no learner ID, so it can be shared without exposing anyone.
-- Safe to run more than once. Changes no existing table.

CREATE TABLE IF NOT EXISTS public.word_synonyms (
    source_lang TEXT NOT NULL CHECK (char_length(source_lang) <= 5),
    word TEXT NOT NULL CHECK (char_length(word) BETWEEN 1 AND 100),
    synonym TEXT NOT NULL CHECK (char_length(synonym) BETWEEN 1 AND 100),
    times_seen INTEGER NOT NULL DEFAULT 1 CHECK (times_seen >= 1),
    first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (source_lang, word, synonym)
);

CREATE INDEX IF NOT EXISTS idx_word_synonyms_word ON public.word_synonyms(source_lang, word);

ALTER TABLE public.word_synonyms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.word_synonyms FROM anon, authenticated;
GRANT SELECT ON public.word_synonyms TO authenticated;

DROP POLICY IF EXISTS "Admins Read Synonyms" ON public.word_synonyms;
CREATE POLICY "Admins Read Synonyms" ON public.word_synonyms
FOR SELECT TO authenticated USING (public.is_admin());

-- The only way in: a student sends the word and its synonyms, and the function
-- adds them. Anything past these limits is dropped, so the table cannot be flooded.
CREATE OR REPLACE FUNCTION public.save_word_synonyms(p_source_lang TEXT, p_word TEXT, p_synonyms TEXT[])
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    saved INTEGER := 0;
    s TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN 0;
    END IF;
    IF p_source_lang IS NULL OR char_length(p_source_lang) > 5
       OR p_word IS NULL OR char_length(btrim(p_word)) NOT BETWEEN 1 AND 100 THEN
        RETURN 0;
    END IF;

    FOREACH s IN ARRAY coalesce(p_synonyms, ARRAY[]::TEXT[]) LOOP
        EXIT WHEN saved >= 20;
        s := btrim(s);
        IF char_length(s) BETWEEN 1 AND 100 AND lower(s) <> lower(btrim(p_word)) THEN
            INSERT INTO public.word_synonyms (source_lang, word, synonym)
            VALUES (p_source_lang, btrim(p_word), s)
            ON CONFLICT (source_lang, word, synonym)
            DO UPDATE SET times_seen = public.word_synonyms.times_seen + 1, last_seen = NOW();
            saved := saved + 1;
        END IF;
    END LOOP;
    RETURN saved;
END;
$$;

REVOKE ALL ON FUNCTION public.save_word_synonyms(TEXT, TEXT, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_word_synonyms(TEXT, TEXT, TEXT[]) TO authenticated;

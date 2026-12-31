-- 014_payments_and_announcements.sql
-- 1. Approving a payment happens in one step: the payment is marked and the licence
--    is created together, once, however often the button is pressed.
-- 2. Creates the announcement table (010 was never run on the live database).
--    Only admins can write to it; 010 would have let any signed-in student do so.
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.approve_payment(p_payment_id TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_user UUID;
    v_key TEXT;
    v_from TIMESTAMPTZ;
    v_random TEXT := upper(replace(gen_random_uuid()::text, '-', ''));
BEGIN
    IF public.is_admin() IS NOT TRUE THEN
        RAISE EXCEPTION 'Only an admin can approve payments';
    END IF;

    v_key := 'LESE-' || substr(v_random, 1, 4) || '-' || substr(v_random, 5, 4);

    UPDATE payments SET status = 'Approved', generated_key = v_key
    WHERE id = p_payment_id AND status = 'Pending'
    RETURNING user_id INTO v_user;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'This payment was already handled';
    END IF;
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'This payment is not linked to a student account';
    END IF;

    -- Someone who renews early keeps the days they still have
    SELECT greatest(now(), max(expires_at)) INTO v_from
    FROM licenses WHERE user_id = v_user AND status = 'Active';

    INSERT INTO licenses (key, user_id, type, status, created_at, expires_at)
    VALUES (v_key, v_user, '1 Month', 'Active', now(), coalesce(v_from, now()) + interval '30 days');

    RETURN v_key;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_payment(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_payment(TEXT) TO authenticated;

CREATE TABLE IF NOT EXISTS public.site_announcements (
    id TEXT PRIMARY KEY DEFAULT 'default_announcement',
    announcement_text TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    enabled BOOLEAN NOT NULL DEFAULT true,
    is_active BOOLEAN NOT NULL DEFAULT true,
    speed TEXT NOT NULL DEFAULT 'normal',
    background_color TEXT NOT NULL DEFAULT '#d97706',
    text_color TEXT NOT NULL DEFAULT '#ffffff',
    font_size TEXT NOT NULL DEFAULT '14px',
    font_weight TEXT NOT NULL DEFAULT '600',
    pause_on_hover BOOLEAN NOT NULL DEFAULT true,
    loop BOOLEAN NOT NULL DEFAULT true,
    show_icon BOOLEAN NOT NULL DEFAULT true,
    icon TEXT NOT NULL DEFAULT '📢',
    link_url TEXT DEFAULT '',
    is_scrolling BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.site_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to active announcements" ON public.site_announcements;
CREATE POLICY "Allow public read access to active announcements"
ON public.site_announcements FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow admin full access to announcements" ON public.site_announcements;
CREATE POLICY "Allow admin full access to announcements"
ON public.site_announcements FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

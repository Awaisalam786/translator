-- 012_lock_role_and_trial.sql
-- Until now a student could make themselves an admin, either by changing "role" in
-- their own profile or by sending role=admin at sign-up, and could restart their
-- trial by changing trial_started_at. This stops all three.
-- The SQL Editor and service key can still change these columns.

CREATE OR REPLACE FUNCTION public.protect_profile_columns()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND public.is_admin() IS NOT TRUE THEN
        NEW.role := OLD.role;
        NEW.trial_started_at := OLD.trial_started_at;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_columns ON public.profiles;
CREATE TRIGGER protect_profile_columns
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.protect_profile_columns();

-- Same as 008, but the role no longer comes from raw_user_meta_data,
-- which the person signing up controls.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO public.profiles (id, email, role, trial_started_at, full_name, phone_number)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_app_meta_data->>'role', 'student'),
        NOW(),
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'phone_number'
    )
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        phone_number = COALESCE(EXCLUDED.phone_number, public.profiles.phone_number);
    RETURN NEW;
END;
$$;

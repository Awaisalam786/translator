-- 017_google_profiles.sql
-- "Continue with Google" needs no new table or column. The trigger on_auth_user_created
-- (handle_new_user, from 012) already fires for every new row in auth.users, Google
-- included, and sets trial_started_at = NOW() exactly as for an email sign-up.
-- The only gap: Google's profile data may arrive as "name" instead of "full_name".
-- This keeps 012 exactly as it is (role still never comes from the user's own data)
-- and only adds the fallback. Safe to run more than once.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO public.profiles (id, email, role, trial_started_at, full_name, phone_number)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_app_meta_data->>'role', 'student'),
        NOW(),
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name')), ''),
        NEW.raw_user_meta_data->>'phone_number'
    )
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(public.profiles.full_name, EXCLUDED.full_name),
        phone_number = COALESCE(public.profiles.phone_number, EXCLUDED.phone_number);
    RETURN NEW;
END;
$$;

-- Make sure the trigger exists (it is already there from 000/003/006; this changes nothing if so)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

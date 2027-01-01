-- Trial switch: the admin turns the 3-day trial on or off under "Price and accounts".
-- Off (the default) means no trial line and no payment wall; the app keeps working for everyone.
ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS trial_enabled BOOLEAN NOT NULL DEFAULT FALSE;

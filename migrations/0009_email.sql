-- Notifications also go out by email (Resend) when it's set up; each person can turn it off.
ALTER TABLE users ADD COLUMN email_notifications INTEGER NOT NULL DEFAULT 1;

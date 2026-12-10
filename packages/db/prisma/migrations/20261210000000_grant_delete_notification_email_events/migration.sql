-- Allow ON DELETE CASCADE from public.notifications to delete child rows in
-- public.notification_email_events while keeping rows immutable (no UPDATE).
GRANT DELETE ON TABLE public.notification_email_events TO postgres;

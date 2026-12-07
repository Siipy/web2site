-- Update 10: point review requests at the Google review page.
-- Run once in the Supabase SQL editor. It sets the link used in the
-- "Leave a review" button of the review-request email (Automations tab).
update public.automation_settings
   set google_review_url = 'https://g.page/r/CZLmRzFSNue3ECE/review', updated_at = now()
 where id = 1;

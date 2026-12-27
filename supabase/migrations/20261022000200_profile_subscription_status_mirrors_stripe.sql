-- profiles.subscription_status mirrors the Stripe subscription status.
--
-- The CHECK allowed 'active', 'canceled' and 'past_due'. Stripe has eight
-- statuses (stripe 19.1.0, types/Subscriptions.d.ts, Subscription.Status), and
-- the subscription webhook writes the one Stripe sends. A trial start
-- ('trialing'), a first payment still pending ('incomplete') or a subscription
-- out of retries ('unpaid') violated the CHECK, so the webhook threw on every
-- delivery of that event and Stripe retried it until giving up.
--
-- What a user may do is decided by subscription_tier, which the webhook sets
-- from the price while the status is active, trialing or past_due and to 'free'
-- otherwise (ADR-0016, amended 2026-10-22). This column only says where the
-- subscription stands, so it takes every value Stripe can send.
--
-- Every value the old CHECK allowed is allowed by the new one.
ALTER TABLE public.profiles DROP CONSTRAINT profiles_subscription_status_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_subscription_status_check
  CHECK (subscription_status IN (
    'active', 'canceled', 'incomplete', 'incomplete_expired',
    'past_due', 'paused', 'trialing', 'unpaid'
  ));

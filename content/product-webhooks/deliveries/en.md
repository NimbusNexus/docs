---
title: Deliveries and retries
description: What happens to each event after it fans out — delivery states, the retry schedule, the dead-letter queue, and how to send things again.
publishedAt: 2026-10-19
updatedAt: 2026-12-30
kind: concept
---

# Deliveries and retries

Publishing an event creates one **delivery** for each endpoint that subscribes to its type. A delivery is the unit we send, retry, and record: you can see every attempt it made and what came back, and send it again whenever you need to.

## Delivery states {#states}

| State | Meaning |
|---|---|
| `queued` | Waiting for its first attempt. |
| `sending` | An attempt is in flight. |
| `sent` | The endpoint answered 2xx. Done. A delivery its endpoint's [transformation](/docs/product-webhooks/transformations#dropped) chose not to send is `sent` too, with `"dropped": true`. |
| `failed` | The last attempt failed and another is scheduled (`next_attempt_at`). Also a delivery that is waiting (`"held": true`), for example because its endpoint is [disabled](#auto-disable) or its endpoint's [transformation is paused](/docs/product-webhooks/transformations#versions). |
| `dead` | Out of attempts, ended by the endpoint's `410 Gone`, held back unsent because its endpoint must pass [verification](/docs/product-webhooks/endpoint-verification#gated) first, or failed by its endpoint's [transformation](/docs/product-webhooks/transformations#failures). Kept in the dead-letter queue until you send it again. |

Anything other than a 2xx counts as a failure and is tried again: a 4xx or 5xx status, a redirect (we never follow one), a timeout, a connection or TLS error. The one answer we don't try again after is `410 Gone`, which says the address is gone for good: the delivery ends at once, and its endpoint is [disabled](#auto-disable). Each attempt waits up to 10 seconds for an answer, or the endpoint's own `delivery_timeout_ms` (100 ms to 60 s).

## The retry schedule {#retries}

A failed delivery is tried again after 5 seconds, then after 5 minutes, 30 minutes, 2 hours, 5 hours and 10 hours, and from then on every 10 hours. Each pause is up to 20% shorter or longer, so that retries don't all arrive at the same moment. A `Retry-After` header in your endpoint's answer can lengthen a pause to up to one hour; it never shortens one.

The attempts end at the endpoint's `max_attempts`. Your plan sets the highest number, which is also what a new endpoint gets if you don't set one:

| Plan | Attempts | The last one comes |
|---|---|---|
| Free | 5 | about 2.5 hours after the first |
| Starter | 8 | about 27.5 hours after the first |
| Pro | 10 | about 2 days after the first |

When the default curve does not suit the receiver, give the endpoint a `retry_schedule` — the delay in seconds before each retry:

```bash
curl -sX PATCH {{WEBHOOKS_BASE_URL}}/v1/endpoints/ep_3f9a… \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"retry_schedule": [10, 60, 300, 1800]}'
```

Every attempt sends the same bytes, re-signed with a fresh timestamp, so a delivery that lands an hour late still verifies.

## When an endpoint keeps failing {#auto-disable}

When every attempt to an endpoint has failed for 5 days, the endpoint is disabled automatically, with the reason recorded, and we send an `endpoint.disabled` [operational webhook](#operational) so you hear about it. An earlier warning, `endpoint.degraded`, comes once, after the first day of failures. One successful delivery ends the count, and the number of failed attempts makes no difference, so an outage over a weekend doesn't disable your endpoint. An endpoint that answers `410 Gone` is disabled at once.

Nothing is lost while an endpoint is disabled. What was still being retried waits, and so does every new event it subscribes to (`"held": true`), for as long as [events are kept](#retention). These deliveries count toward your [monthly quota](/docs/product-webhooks#objects) like any others. Fix the receiver, then enable the endpoint (`POST /v1/endpoints/{id}/enable`, or **Enable** in the console): everything that waited goes out once, oldest first. An endpoint you disable yourself keeps its deliveries in the same way.

If the fix is a new URL and [verification is required](/docs/product-webhooks/endpoint-verification#required), verify the endpoint before you enable it: otherwise what waited goes to the dead-letter queue unsent. Events you publish between the change and the verification get no delivery.

Deliveries that had already ended, because they were out of attempts or were answered `410 Gone`, are in the dead-letter queue, for you to [send again](#replay). After an outage of 5 days, that is usually most of what you published during it.

## Seeing what happened {#attempts}

In the console, **Deliveries** lists every delivery with its status, attempts and last error; open one to see each attempt — status code, error, duration — and the payload that was sent. Through the API:

```bash
curl -s "{{WEBHOOKS_BASE_URL}}/v1/deliveries?status=failed&endpoint_id=ep_3f9a…" \
  -H "Authorization: Bearer $READ_KEY"

curl -s {{WEBHOOKS_BASE_URL}}/v1/deliveries/dlv_…/attempts \
  -H "Authorization: Bearer $READ_KEY"
```

Where the deployment records them, an attempt also carries the first part of the endpoint's response body and the headers we sent (with credentials masked).

When the endpoint has a [transformation](/docs/product-webhooks/transformations#deliveries), the delivery also shows the run that shaped it — the version, the body it sent, its logs or its error — and `GET /v1/deliveries/{id}/transform` returns it.

## Sending again {#replay}

| What | How |
|---|---|
| One delivery | `POST /v1/deliveries/{id}/redeliver` — from `dead`, `failed` or `sent`. |
| Every dead (or failed) delivery | `POST /v1/deliveries/redeliver` with `{"status": "dead"}`, optionally narrowed by `endpoint_id` or `project_id`. |
| Deliveries in a time window | `POST /v1/deliveries/replay` with `from`, `to` and `status` — for "the receiver was down from 02:00 to 04:00". Admin keys only; at most 10,000 per call. |
| An event, to an endpoint of your choice | `POST /v1/events/{id}/replay` with `{"endpoint_id": "ep_…"}` — even one that was not subscribed. Admin keys only. |

All four create new attempts of the stored event; they do not publish a new event, so the event id your endpoint deduplicates on stays the same. An endpoint that must pass [verification](/docs/product-webhooks/endpoint-verification#gated) and has not is refused (`409 endpoint_not_verified`) or, in the two bulk forms, left out and counted in `skipped_unverified`.

A delivery that is waiting (`"held": true`) goes out by itself once the reason it waits is gone, for example when you enable its endpoint. It can't be sent again by hand: redelivering it is refused (`409 delivery_held`), and the two bulk forms leave it out and count it in `skipped_held`.

## Operational webhooks {#operational}

To hear about delivery trouble without watching the console, subscribe an endpoint of your own to our operational events: `endpoint.disabled`, `endpoint.degraded`, `endpoint.recovered`, `message.attempt.exhausted` (a delivery went `dead`) and `transformation.disabled` (a [transformation](/docs/product-webhooks/transformations#failures) was turned off after failing). Add one under **Operational webhooks** in the console, or with `POST /v1/operational-endpoints`. They are signed like any other delivery.

Where [verification is required](/docs/product-webhooks/endpoint-verification#required), an operational endpoint has to pass it too, and receives nothing until then: choose **Verify** next to it in the console, or call `POST /v1/operational-endpoints/{id}/verify`. If you change its URL, verify it again.

After 20 failed attempts in a row an operational endpoint is disabled, and we email the workspace owner. Alerts already queued for it wait, and go out once you enable it again (`PATCH /v1/operational-endpoints/{id}` with `{"status": "enabled"}`, or **Enable** in the console); alerts raised while it is disabled are not sent to it.

## How long deliveries are kept {#retention}

Events, their deliveries and their attempts are kept for 90 days.

## What's next {#next-steps}

- [Endpoint verification](/docs/product-webhooks/endpoint-verification) — why a matching endpoint can receive no delivery at all.
- [Signature verification](/docs/product-webhooks/signatures) — checking each delivery on your side.
- [Webhooks overview](/docs/product-webhooks) — events, endpoints and subscriptions.

---
title: "Receiving forwards"
description: "How your server checks and handles what Inboxes forwards to it — the signature and how to verify it, the headers, repeats, retries, and which answers count as delivered."
publishedAt: 2026-12-28
updatedAt: 2026-12-28
kind: concept
---

# Receiving forwards

An inbox with a forward URL sends each message it stores on to your own server, as a `POST` with a JSON body. This page is for the server that receives it: how to tell a real forward from a forged one, how to spot a repeat, when a forward is tried again, and which answers count as delivered.

> **Forwarding isn't switched on yet.** It is not available on production, so this page describes what your server will receive once it is. Nothing here can be tried against a live inbox today.

## What arrives {#sent}

```http
POST /hooks/mail HTTP/1.1
Host: your-app.example.com
Content-Type: application/json
X-Inboxes-Timestamp: 1763410800
X-Inboxes-Signature: sha256=4d2c8f19e6b07d3f...
X-Inboxes-Forward: fwd_...
X-Inboxes-Message: msg_...
X-Inboxes-Inbox: inb_...

{ "id": "...", "type": "email.received", "created_at": "...", "data": { "from": "...", "to": "...", "subject": "...", "text": "...", "auth": { "spf": "pass", "dkim": "pass", "dmarc": "pass" }, "truncated": false } }
```

| Header | What it carries |
| --- | --- |
| `X-Inboxes-Timestamp` | The time the forward was signed, in Unix seconds. It is part of the signature. |
| `X-Inboxes-Signature` | `sha256=` and a hex HMAC-SHA256, described [below](#signature). |
| `X-Inboxes-Forward` | The forward's id. It is the same on every attempt at the same forward, so it is the id to [spot a repeat](#repeats) by. |
| `X-Inboxes-Message` | The id of the message in the inbox, to read the whole message over the API. |
| `X-Inboxes-Inbox` | The id of the inbox it arrived at. |
| `X-Inboxes-Truncated` | `true`, only when the text was cut to fit. |

If the inbox has a pipeline, it can change the body, add headers and skip messages, but never these headers: they are set after the pipeline, over the bytes that are actually sent.

## Checking the signature {#signature}

The signature shows that a forward came from Inboxes and that nobody changed it on the way. Check it before you do anything with the body.

The inbox's **signing secret** is made the first time the inbox gets a forward URL, shown once, and replaced when you ask for a new one. It begins with `fwsec_`. Keep it in your secrets store, not in source code: anyone who has it can forge a forward.

The signature is built like this:

1. Take the time from `X-Inboxes-Timestamp`, as the text that was sent.
2. Join it, a dot (`.`) and the body exactly as it arrived, byte for byte. This is the signed text: `<timestamp>.<body>`.
3. Compute the HMAC-SHA256 of the signed text with the signing secret as the key, and write the result in lowercase hex.
4. The header holds `sha256=` followed by that hex.

So check it on the **raw body**, before any JSON parsing: a body that has been parsed and written out again is not the same bytes. Compare in constant time, and refuse the forward when the time in the header is more than 5 minutes from your server's clock, so a copy that someone recorded can't be sent again later.

```python
import hashlib
import hmac


def signature_ok(secret: str, body: bytes, timestamp: str, signature: str) -> bool:
    signed = timestamp.encode("ascii") + b"." + body
    digest = hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return hmac.compare_digest(("sha256=" + digest).encode(), signature.encode())
```

```js
import { createHmac, timingSafeEqual } from 'node:crypto'

export function signatureOk(secret, body, timestamp, signature) {
  // body is the raw Buffer, not parsed JSON
  const digest = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex')
  const expected = Buffer.from(`sha256=${digest}`)
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}
```

Both return `true` or `false`. Where you call them, also reject a timestamp that isn't whole seconds within 5 minutes of `time.time()` or `Date.now() / 1000`.

## The same forward can arrive twice {#repeats}

Forwards are sent **at least once**. If your server answers too slowly, or the answer is lost on the way, the forward is sent again, so your server may see it twice. The attempts of one forward carry the same `X-Inboxes-Forward`. Keep the ids you have handled, and when one comes again, answer `200` and do nothing more.

Forwards also aren't kept in order: one that is tried again can reach you after one for a message that arrived later.

## Which answers count {#answers}

Your server has 10 seconds to answer, counted from the connection and again from the request.

| Your server | What happens |
| --- | --- |
| Answers `2xx` | Delivered. |
| Answers with a redirect (`3xx`) | Failed at once, and not tried again. The redirect is not followed. Set the forward URL to the final address. |
| Answers `408`, `429` or `5xx`, can't be reached, or times out | Tried again, up to the plan's attempts. |
| Answers any other `4xx` | Failed at once. Sending the same forward again would not change a `400` or a `404`. |

A `Retry-After` on a `408`, `429` or `5xx` that asks for a longer wait is respected, up to an hour.

## When it is tried again {#retries}

A failed attempt is tried again 30 seconds later, then 2 minutes, 10 minutes and 30 minutes after each attempt that follows, until the plan's attempts are used up:

| Plan | Attempts | Waits between them | The last attempt comes about |
| --- | --- | --- | --- |
| Starter | 3 | 30 seconds, 2 minutes | 2½ minutes after the first |
| Pro | 5 | 30 seconds, 2 minutes, 10 minutes, 30 minutes | 43 minutes after the first |
| Custom | 5 | the same as Pro | 43 minutes after the first |

Free has no forwarding. After the last attempt the forward stays failed; the message is still in the inbox.

## Who sets the address {#owner}

Only the workspace **owner** can set or move the forward URL, and save a pipeline. Anyone who can write to the inbox can clear the URL, remove a pipeline, or resume a paused inbox. A resume answers `409` `forward_url_changed` if the URL moved in between; read the inbox again and retry. The owner gets an email at each set, change and clear, naming the host only. People who can't change the address see the host, never the full URL.

## What's next {#next-steps}

- [Inboxes](/docs/product-inboxes) — what an inbox is and what it stores.
- [Platform webhooks](/docs/webhooks) — the same kind of signature, with other header names.

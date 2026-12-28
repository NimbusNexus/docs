---
title: "Weiterleitungen empfangen"
description: "Wie Ihr Server prüft und verarbeitet, was Inboxes an ihn weiterleitet — die Signatur und ihre Prüfung, die Header, Wiederholungen, erneute Versuche und welche Antworten als zugestellt gelten."
publishedAt: 2026-12-28
updatedAt: 2026-12-28
kind: concept
---

# Weiterleitungen empfangen

Eine Inbox mit einer Weiterleitungs-URL schickt jede Nachricht, die sie speichert, als `POST` mit JSON-Body an Ihren eigenen Server. Diese Seite ist für den Server, der sie empfängt: wie Sie eine echte von einer gefälschten Weiterleitung unterscheiden, wie Sie eine Wiederholung erkennen, wann eine Weiterleitung erneut versucht wird und welche Antworten als zugestellt gelten.

> **Weiterleitung ist noch nicht eingeschaltet.** Sie ist auf Produktion nicht verfügbar. Diese Seite beschreibt, was Ihr Server erhält, sobald sie es ist. Heute lässt sich nichts davon an einer echten Inbox ausprobieren.

## Was ankommt {#sent}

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

| Header | Was er enthält |
| --- | --- |
| `X-Inboxes-Timestamp` | Der Zeitpunkt, zu dem die Weiterleitung signiert wurde, in Unix-Sekunden. Er ist Teil der Signatur. |
| `X-Inboxes-Signature` | `sha256=` und ein hexadezimaler HMAC-SHA256, [unten](#signature) beschrieben. |
| `X-Inboxes-Forward` | Die ID der Weiterleitung. Sie ist bei jedem Versuch derselben Weiterleitung gleich, also die ID, an der Sie [eine Wiederholung erkennen](#repeats). |
| `X-Inboxes-Message` | Die ID der Nachricht in der Inbox, um die ganze Nachricht über die API zu lesen. |
| `X-Inboxes-Inbox` | Die ID der Inbox, bei der sie angekommen ist. |
| `X-Inboxes-Truncated` | `true`, nur wenn der Text gekürzt wurde, damit er passt. |

Hat die Inbox eine Pipeline, darf sie den Body ändern, Header hinzufügen und Nachrichten überspringen, aber nie diese Header: Sie werden nach der Pipeline gesetzt, über die Bytes, die tatsächlich gesendet werden.

## Die Signatur prüfen {#signature}

Die Signatur zeigt, dass eine Weiterleitung von Inboxes kommt und unterwegs niemand sie verändert hat. Prüfen Sie sie, bevor Sie etwas mit dem Body tun.

Das **Signaturgeheimnis** der Inbox entsteht, wenn die Inbox zum ersten Mal eine Weiterleitungs-URL bekommt, wird einmal angezeigt und ersetzt, wenn Sie ein neues anfordern. Es beginnt mit `fwsec_`. Bewahren Sie es in Ihrem Secrets-Speicher auf, nicht im Quellcode: Wer es hat, kann Weiterleitungen fälschen.

So wird die Signatur gebildet:

1. Nehmen Sie die Zeit aus `X-Inboxes-Timestamp`, als den Text, der gesendet wurde.
2. Fügen Sie sie, einen Punkt (`.`) und den Body genau so, wie er ankam, Byte für Byte zusammen. Das ist der signierte Text: `<timestamp>.<body>`.
3. Berechnen Sie den HMAC-SHA256 des signierten Textes mit dem Signaturgeheimnis als Schlüssel und schreiben Sie das Ergebnis in kleinen Hex-Ziffern.
4. Der Header enthält `sha256=` gefolgt von diesem Hex.

Prüfen Sie also am **rohen Body**, vor jedem JSON-Parsen: Ein Body, der geparst und wieder geschrieben wurde, besteht nicht aus denselben Bytes. Vergleichen Sie in konstanter Zeit, und weisen Sie die Weiterleitung ab, wenn die Zeit im Header mehr als 5 Minuten von der Uhr Ihres Servers abweicht, damit eine mitgeschnittene Kopie später nicht erneut gesendet werden kann.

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

Beide geben `true` oder `false` zurück. Lehnen Sie dort, wo Sie sie aufrufen, auch einen Zeitstempel ab, der keine ganzen Sekunden innerhalb von 5 Minuten um `time.time()` oder `Date.now() / 1000` ist.

## Dieselbe Weiterleitung kann zweimal ankommen {#repeats}

Weiterleitungen werden **mindestens einmal** gesendet. Antwortet Ihr Server zu langsam oder geht die Antwort unterwegs verloren, wird die Weiterleitung erneut gesendet, Ihr Server sieht sie also womöglich zweimal. Die Versuche einer Weiterleitung tragen dasselbe `X-Inboxes-Forward`. Merken Sie sich die IDs, die Sie verarbeitet haben, und antworten Sie, wenn eine wiederkommt, mit `200` und tun Sie nichts weiter.

Weiterleitungen bleiben auch nicht in Reihenfolge: Eine, die erneut versucht wird, kann nach einer für eine später eingetroffene Nachricht bei Ihnen ankommen.

## Welche Antworten zählen {#answers}

Ihr Server hat 10 Sekunden zum Antworten, gezählt ab dem Verbindungsaufbau und noch einmal ab der Anfrage.

| Ihr Server | Was passiert |
| --- | --- |
| Antwortet `2xx` | Zugestellt. |
| Antwortet mit einer Weiterleitung (`3xx`) | Sofort fehlgeschlagen und nicht erneut versucht. Der Weiterleitung wird nicht gefolgt. Setzen Sie die Weiterleitungs-URL auf die endgültige Adresse. |
| Antwortet `408`, `429` oder `5xx`, ist nicht erreichbar oder läuft in ein Timeout | Erneut versucht, bis zu den Versuchen des Tarifs. |
| Antwortet mit einem anderen `4xx` | Sofort fehlgeschlagen. Dieselbe Weiterleitung erneut zu senden würde an einem `400` oder `404` nichts ändern. |

Ein `Retry-After` bei `408`, `429` oder `5xx`, das eine längere Wartezeit verlangt, wird beachtet, bis zu einer Stunde.

## Wann erneut versucht wird {#retries}

Ein fehlgeschlagener Versuch wird 30 Sekunden später wiederholt, danach nach 2 Minuten, 10 Minuten und 30 Minuten nach jedem weiteren Versuch, bis die Versuche des Tarifs aufgebraucht sind:

| Tarif | Versuche | Wartezeiten dazwischen | Der letzte Versuch kommt etwa |
| --- | --- | --- | --- |
| Starter | 3 | 30 Sekunden, 2 Minuten | 2½ Minuten nach dem ersten |
| Pro | 5 | 30 Sekunden, 2 Minuten, 10 Minuten, 30 Minuten | 43 Minuten nach dem ersten |
| Custom | 5 | wie Pro | 43 Minuten nach dem ersten |

Free hat keine Weiterleitung. Nach dem letzten Versuch bleibt die Weiterleitung fehlgeschlagen; die Nachricht liegt weiterhin in der Inbox.

## Wer die Adresse setzt {#owner}

Nur der **Owner** des Workspace kann die Weiterleitungs-URL setzen oder ändern und eine Pipeline speichern. Wer in die Inbox schreiben darf, kann die URL löschen, eine Pipeline entfernen oder eine pausierte Inbox fortsetzen. Ein Fortsetzen antwortet mit `409` `forward_url_changed`, wenn die URL zwischenzeitlich geändert wurde; lesen Sie die Inbox neu und versuchen Sie es erneut. Der Owner bekommt bei jedem Setzen, Ändern und Löschen eine E-Mail, die nur den Host nennt. Wer die Adresse nicht ändern darf, sieht den Host, nie die ganze URL.

## Nächste Schritte {#next-steps}

- [Inboxes](/docs/product-inboxes) — was eine Inbox ist und was sie speichert.
- [Plattform-Webhooks](/docs/webhooks) — dieselbe Art von Signatur, mit anderen Header-Namen.

---
title: "Zustellungen und Retries"
description: "Was mit jedem Event nach der Verteilung geschieht — Zustellstatus, der Retry-Zeitplan, die Dead-Letter-Queue und wie Sie erneut senden."
publishedAt: 2026-10-19
updatedAt: 2026-12-30
kind: concept
---

# Zustellungen und Retries

Wenn Sie ein Event veröffentlichen, entsteht eine **Zustellung** für jeden Endpoint, der seinen Typ abonniert hat. Eine Zustellung ist die Einheit, die wir senden, wiederholen und aufzeichnen: Sie sehen jeden ihrer Versuche und was zurückkam, und Sie können sie jederzeit erneut senden.

## Zustellstatus {#states}

| Status | Bedeutung |
|---|---|
| `queued` | Wartet auf den ersten Versuch. |
| `sending` | Ein Versuch läuft. |
| `sent` | Der Endpoint hat mit 2xx geantwortet. Erledigt. Eine Zustellung, die von der [Transformation](/docs/product-webhooks/transformations#dropped) ihres Endpoints verworfen wurde, hat ebenfalls den Status `sent`, mit `"dropped": true`. |
| `failed` | Der letzte Versuch ist fehlgeschlagen, und ein weiterer ist geplant (`next_attempt_at`). Ebenso eine Zustellung, die wartet (`"held": true`), etwa weil ihr Endpoint [deaktiviert](#auto-disable) oder dessen [Transformation pausiert](/docs/product-webhooks/transformations#versions) ist. |
| `dead` | Keine Versuche mehr übrig, durch ein `410 Gone` des Endpoints beendet, ungesendet zurückgehalten, weil ihr Endpoint zuerst die [Verifizierung](/docs/product-webhooks/endpoint-verification#gated) bestehen muss, oder an der [Transformation](/docs/product-webhooks/transformations#failures) ihres Endpoints gescheitert. Bleibt in der Dead-Letter-Queue, bis Sie sie erneut senden. |

Alles außer 2xx zählt als Fehlschlag und wird erneut versucht: ein Status 4xx oder 5xx, eine Weiterleitung (der wir nie folgen), ein Timeout, ein Verbindungs- oder TLS-Fehler. Die einzige Ausnahme ist `410 Gone`, das besagt, dass es die Adresse endgültig nicht mehr gibt: Die Zustellung endet sofort, und ihr Endpoint wird [deaktiviert](#auto-disable). Jeder Versuch wartet bis zu 10 Sekunden auf eine Antwort oder so lange, wie `delivery_timeout_ms` des Endpoints festlegt (100 ms bis 60 s).

## Der Retry-Zeitplan {#retries}

Eine fehlgeschlagene Zustellung wird nach 5 Sekunden erneut versucht, dann nach 5 Minuten, 30 Minuten, 2 Stunden, 5 Stunden und 10 Stunden und von da an alle 10 Stunden. Jede Pause ist bis zu 20 % kürzer oder länger, damit nicht alle Retries im selben Moment ankommen. Antwortet Ihr Endpoint mit einem Header `Retry-After`, warten wir mindestens so lange, höchstens jedoch eine Stunde.

Die Versuche enden bei `max_attempts` des Endpoints. Ihr Tarif legt die Höchstzahl fest, und diese Zahl bekommt auch ein neuer Endpoint, wenn Sie keine angeben:

| Tarif | Versuche | Der letzte kommt |
|---|---|---|
| Free | 5 | etwa 2,5 Stunden nach dem ersten |
| Starter | 8 | etwa 27,5 Stunden nach dem ersten |
| Pro | 10 | etwa 2 Tage nach dem ersten |

Wenn die Standardkurve nicht zum Empfänger passt, geben Sie dem Endpoint einen `retry_schedule` — die Verzögerung in Sekunden vor jedem Retry:

```bash
curl -sX PATCH {{WEBHOOKS_BASE_URL}}/v1/endpoints/ep_3f9a… \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"retry_schedule": [10, 60, 300, 1800]}'
```

Jeder Versuch sendet dieselben Bytes, neu signiert mit einem frischen Timestamp, sodass sich auch eine Zustellung, die eine Stunde zu spät ankommt, noch verifizieren lässt.

## Wenn ein Endpoint wiederholt fehlschlägt {#auto-disable}

Wenn 5 Tage lang jeder Versuch an einen Endpoint fehlgeschlagen ist, wird er automatisch deaktiviert, der Grund wird festgehalten, und wir senden einen [Betriebs-Webhook](#operational) `endpoint.disabled`, damit Sie davon erfahren. Eine frühere Warnung, `endpoint.degraded`, kommt einmal, nach dem ersten Tag mit Fehlschlägen. Eine einzige erfolgreiche Zustellung beendet die Zählung, und wie viele Versuche fehlschlagen, spielt keine Rolle: Ein Ausfall über ein Wochenende deaktiviert Ihren Endpoint also nicht. Ein Endpoint, der mit `410 Gone` antwortet, wird sofort deaktiviert.

Solange ein Endpoint deaktiviert ist, geht nichts verloren. Was noch wiederholt wurde, wartet, und ebenso jedes neue Event, das er abonniert hat (`"held": true`), solange [Events aufbewahrt werden](#retention). Beheben Sie das Problem beim Empfänger und aktivieren Sie dann den Endpoint (`POST /v1/endpoints/{id}/enable` oder **Enable** in der Konsole): Alles, was gewartet hat, wird einmal gesendet, das Älteste zuerst. Nur Zustellungen, die ihre Versuche schon vorher aufgebraucht hatten, liegen in der Dead-Letter-Queue und müssen von Ihnen [erneut gesendet](#replay) werden. Ein Endpoint, den Sie selbst deaktivieren, behält seine Zustellungen auf dieselbe Weise.

## Nachvollziehen, was passiert ist {#attempts}

In der Konsole listet **Deliveries** jede Zustellung mit Status, Versuchen und letztem Fehler auf; öffnen Sie eine, um jeden Versuch zu sehen — Statuscode, Fehler, Dauer — sowie die gesendete Payload. Über die API:

```bash
curl -s "{{WEBHOOKS_BASE_URL}}/v1/deliveries?status=failed&endpoint_id=ep_3f9a…" \
  -H "Authorization: Bearer $READ_KEY"

curl -s {{WEBHOOKS_BASE_URL}}/v1/deliveries/dlv_…/attempts \
  -H "Authorization: Bearer $READ_KEY"
```

Wo das Deployment sie aufzeichnet, enthält ein Versuch außerdem den Anfang des Response-Bodys des Endpoints und die Header, die wir gesendet haben (mit maskierten Credentials).

Wenn der Endpoint eine [Transformation](/docs/product-webhooks/transformations#deliveries) hat, zeigt die Zustellung außerdem die Ausführung, die sie geformt hat — die Version, den gesendeten Body, die Logs oder den Fehler —, und `GET /v1/deliveries/{id}/transform` liefert sie.

## Erneut senden {#replay}

| Was | Wie |
|---|---|
| Eine Zustellung | `POST /v1/deliveries/{id}/redeliver` — aus `dead`, `failed` oder `sent`. |
| Jede Zustellung im Status `dead` (oder `failed`) | `POST /v1/deliveries/redeliver` mit `{"status": "dead"}`, optional eingegrenzt mit `endpoint_id` oder `project_id`. |
| Zustellungen in einem Zeitfenster | `POST /v1/deliveries/replay` mit `from`, `to` und `status` — für „der Empfänger war von 02:00 bis 04:00 Uhr ausgefallen“. Nur mit Admin-Keys; höchstens 10.000 pro Aufruf. |
| Ein Event an einen Endpoint Ihrer Wahl | `POST /v1/events/{id}/replay` mit `{"endpoint_id": "ep_…"}` — auch an einen, der es nicht abonniert hatte. Nur mit Admin-Keys. |

Alle vier erzeugen neue Versuche des gespeicherten Events; sie veröffentlichen kein neues Event, daher bleibt die Event-ID, anhand derer Ihr Endpoint dedupliziert, dieselbe. Ein Endpoint, der die [Verifizierung](/docs/product-webhooks/endpoint-verification#gated) bestehen muss und das noch nicht getan hat, wird abgewiesen (`409 endpoint_not_verified`) oder bei den beiden Sammelvarianten ausgelassen und in `skipped_unverified` gezählt.

Eine Zustellung, die wartet (`"held": true`), wird von selbst gesendet und lässt sich deshalb nicht von Hand erneut senden: Eine erneute Zustellung wird abgewiesen (`409 delivery_held`), und die beiden Sammelvarianten lassen sie aus und zählen sie in `skipped_held`.

## Betriebs-Webhooks {#operational}

Um von Zustellproblemen zu erfahren, ohne die Konsole zu beobachten, lassen Sie einen eigenen Endpoint unsere Betriebs-Events abonnieren: `endpoint.disabled`, `endpoint.degraded`, `endpoint.recovered`, `message.attempt.exhausted` (eine Zustellung ging in den Status `dead`) und `transformation.disabled` (eine [Transformation](/docs/product-webhooks/transformations#failures) wurde nach Fehlschlägen ausgeschaltet). Fügen Sie einen in der Konsole unter **Operational webhooks** hinzu oder mit `POST /v1/operational-endpoints`. Sie werden wie jede andere Zustellung signiert.

Wo die [Verifizierung verlangt wird](/docs/product-webhooks/endpoint-verification#required), muss auch ein Betriebs-Endpoint sie bestehen und empfängt bis dahin nichts: Wählen Sie in der Konsole **Verify** neben ihm, oder rufen Sie `POST /v1/operational-endpoints/{id}/verify` auf. Wenn Sie seine URL ändern, verifizieren Sie ihn erneut.

Nach 20 fehlgeschlagenen Versuchen in Folge wird ein Betriebs-Endpoint deaktiviert, und wir benachrichtigen den Owner des Workspaces per E-Mail. Meldungen, die schon für ihn in der Warteschlange stehen, warten und werden gesendet, sobald Sie ihn wieder aktivieren (`PATCH /v1/operational-endpoints/{id}` mit `{"status": "enabled"}` oder **Enable** in der Konsole); Meldungen, die entstehen, während er deaktiviert ist, erhält er nicht.

## Wie lange Zustellungen aufbewahrt werden {#retention}

Events, ihre Zustellungen und deren Versuche werden 90 Tage lang aufbewahrt.

## Nächste Schritte {#next-steps}

- [Endpoint-Verifizierung](/docs/product-webhooks/endpoint-verification) — warum ein passender Endpoint womöglich gar keine Zustellung erhält.
- [Signaturprüfung](/docs/product-webhooks/signatures) — jede Zustellung auf Ihrer Seite prüfen.
- [Überblick über Webhooks](/docs/product-webhooks) — Events, Endpoints und Abos.

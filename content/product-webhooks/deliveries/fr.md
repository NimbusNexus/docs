---
title: "Livraisons et réessais"
description: "Ce qu’il advient de chaque événement après sa diffusion — les états d’une livraison, le calendrier des réessais, la dead-letter queue et comment effectuer des renvois."
publishedAt: 2026-10-19
updatedAt: 2026-12-30
kind: concept
---

# Livraisons et réessais

Publier un événement crée une **livraison** pour chaque endpoint abonné à son type. Une livraison est l’unité que nous envoyons, réessayons et enregistrons : vous pouvez voir chacune de ses tentatives et ce qui a été répondu, et la renvoyer chaque fois que nécessaire.

## États d’une livraison {#states}

| État | Signification |
|---|---|
| `queued` | En attente de sa première tentative. |
| `sending` | Une tentative est en cours. |
| `sent` | L’endpoint a répondu 2xx. Terminé. Une livraison que la [transformation](/docs/product-webhooks/transformations#dropped) de son endpoint a choisi de ne pas envoyer est aussi `sent`, avec `"dropped": true`. |
| `failed` | La dernière tentative a échoué et une autre est planifiée (`next_attempt_at`). C’est aussi l’état d’une livraison qui attend (`"held": true`), par exemple parce que son endpoint est [désactivé](#auto-disable) ou que la [transformation de son endpoint est en pause](/docs/product-webhooks/transformations#versions). |
| `dead` | Plus de tentatives disponibles, terminée par un `410 Gone` de l’endpoint, retenue sans être envoyée parce que son endpoint doit d’abord passer la [vérification](/docs/product-webhooks/endpoint-verification#gated), ou mise en échec par la [transformation](/docs/product-webhooks/transformations#failures) de son endpoint. Conservée dans la dead-letter queue jusqu’à ce que vous la renvoyiez. |

Tout ce qui n’est pas un 2xx compte comme un échec et donne lieu à une nouvelle tentative : un statut 4xx ou 5xx, une redirection (nous n’en suivons jamais), un timeout, une erreur de connexion ou de TLS. La seule réponse après laquelle nous n’essayons plus est `410 Gone`, qui signifie que l’adresse a disparu pour de bon : la livraison s’arrête aussitôt et son endpoint est [désactivé](#auto-disable). Chaque tentative attend une réponse jusqu’à 10 secondes, ou le `delivery_timeout_ms` propre à l’endpoint (de 100 ms à 60 s).

## Le calendrier des réessais {#retries}

Une livraison échouée est réessayée après 5 secondes, puis après 5 minutes, 30 minutes, 2 heures, 5 heures et 10 heures, et ensuite toutes les 10 heures. Chaque pause est jusqu’à 20 % plus courte ou plus longue, pour que les réessais n’arrivent pas tous au même moment. Un header `Retry-After` dans la réponse de votre endpoint peut allonger une pause jusqu’à une heure, mais jamais la raccourcir.

Les tentatives s’arrêtent au `max_attempts` de l’endpoint. Votre plan fixe le nombre maximal, qui est aussi celui que reçoit un nouvel endpoint si vous n’en indiquez pas :

| Plan | Tentatives | La dernière arrive |
|---|---|---|
| Free | 5 | environ 2,5 heures après la première |
| Starter | 8 | environ 27,5 heures après la première |
| Pro | 10 | environ 2 jours après la première |

Quand la courbe par défaut ne convient pas au récepteur, donnez à l’endpoint un `retry_schedule` — le délai en secondes avant chaque réessai :

```bash
curl -sX PATCH {{WEBHOOKS_BASE_URL}}/v1/endpoints/ep_3f9a… \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"retry_schedule": [10, 60, 300, 1800]}'
```

Chaque tentative envoie les mêmes octets, signés à nouveau avec un timestamp frais : une livraison qui arrive avec une heure de retard se vérifie donc toujours.

## Quand un endpoint échoue sans cesse {#auto-disable}

Quand toutes les tentatives vers un endpoint échouent depuis 5 jours, l’endpoint est désactivé automatiquement, avec la raison enregistrée, et nous envoyons un [webhook opérationnel](#operational) `endpoint.disabled` pour que vous en soyez informé. Un premier avertissement, `endpoint.degraded`, arrive une seule fois, après le premier jour d’échecs. Une seule livraison réussie met fin au décompte, et le nombre de tentatives échouées ne change rien : une panne d’un week-end ne désactive donc pas votre endpoint. Un endpoint qui répond `410 Gone` est désactivé aussitôt.

Rien n’est perdu tant qu’un endpoint est désactivé. Ce qui était encore en cours de réessai attend, tout comme chaque nouvel événement auquel il est abonné (`"held": true`), aussi longtemps que [les événements sont conservés](#retention). Ces livraisons comptent dans votre [quota mensuel](/docs/product-webhooks#objects) comme les autres. Réparez le récepteur, puis activez l’endpoint (`POST /v1/endpoints/{id}/enable`, ou **Enable** dans la console) : tout ce qui attendait part une fois, le plus ancien d’abord. Un endpoint que vous désactivez vous-même garde ses livraisons de la même façon.

Si la solution est une nouvelle URL et que la [vérification est exigée](/docs/product-webhooks/endpoint-verification#required), vérifiez l’endpoint avant de l’activer : sinon, ce qui attendait part dans la dead-letter queue sans être envoyé. Les événements que vous publiez entre le changement et la vérification ne créent aucune livraison.

Les livraisons déjà terminées, parce qu’elles avaient épuisé leurs tentatives ou reçu un `410 Gone`, sont dans la dead-letter queue : c’est à vous de les [renvoyer](#replay). Après une panne de 5 jours, c’est en général l’essentiel de ce que vous avez publié pendant ce temps.

## Voir ce qui s’est passé {#attempts}

Dans la console, **Deliveries** liste chaque livraison avec son statut, ses tentatives et sa dernière erreur ; ouvrez-en une pour voir chaque tentative — code de statut, erreur, durée — et le payload envoyé. Via l’API :

```bash
curl -s "{{WEBHOOKS_BASE_URL}}/v1/deliveries?status=failed&endpoint_id=ep_3f9a…" \
  -H "Authorization: Bearer $READ_KEY"

curl -s {{WEBHOOKS_BASE_URL}}/v1/deliveries/dlv_…/attempts \
  -H "Authorization: Bearer $READ_KEY"
```

Là où le déploiement les enregistre, une tentative porte aussi le début du corps de la réponse de l’endpoint et les headers que nous avons envoyés (avec les justificatifs d’identité masqués).

Quand l’endpoint a une [transformation](/docs/product-webhooks/transformations#deliveries), la livraison montre aussi l’exécution qui l’a mise en forme — la version, le corps envoyé, ses logs ou son erreur — et `GET /v1/deliveries/{id}/transform` renvoie cette exécution.

## Renvoyer {#replay}

| Quoi | Comment |
|---|---|
| Une livraison | `POST /v1/deliveries/{id}/redeliver` — depuis `dead`, `failed` ou `sent`. |
| Toutes les livraisons mortes (ou en échec) | `POST /v1/deliveries/redeliver` avec `{"status": "dead"}`, éventuellement restreint par `endpoint_id` ou `project_id`. |
| Les livraisons d’une fenêtre de temps | `POST /v1/deliveries/replay` avec `from`, `to` et `status` — pour « le récepteur était en panne de 02:00 à 04:00 ». Clés admin uniquement ; 10,000 au plus par appel. |
| Un événement, vers l’endpoint de votre choix | `POST /v1/events/{id}/replay` avec `{"endpoint_id": "ep_…"}` — même un endpoint qui n’était pas abonné. Clés admin uniquement. |

Ces quatre opérations créent de nouvelles tentatives de l’événement stocké ; elles ne publient pas de nouvel événement, si bien que l’identifiant d’événement sur lequel votre endpoint déduplique reste le même. Un endpoint qui doit passer la [vérification](/docs/product-webhooks/endpoint-verification#gated) et ne l’a pas passée est refusé (`409 endpoint_not_verified`) ou, dans les deux formes en masse, écarté et compté dans `skipped_unverified`.

Une livraison qui attend (`"held": true`) part d’elle-même dès que la raison de l’attente a disparu, par exemple quand vous activez son endpoint. Elle ne peut pas être renvoyée à la main : la relivrer est refusé (`409 delivery_held`), et les deux formes en masse l’écartent et la comptent dans `skipped_held`.

## Webhooks opérationnels {#operational}

Pour être informé des problèmes de livraison sans surveiller la console, abonnez un de vos propres endpoints à nos événements opérationnels : `endpoint.disabled`, `endpoint.degraded`, `endpoint.recovered`, `message.attempt.exhausted` (une livraison est passée à `dead`) et `transformation.disabled` (une [transformation](/docs/product-webhooks/transformations#failures) a été désactivée après avoir échoué). Ajoutez-en un sous **Operational webhooks** dans la console, ou avec `POST /v1/operational-endpoints`. Ils sont signés comme n’importe quelle autre livraison.

Là où la [vérification est exigée](/docs/product-webhooks/endpoint-verification#required), un endpoint opérationnel doit la passer lui aussi et ne reçoit rien d’ici là : choisissez **Verify** à côté de lui dans la console, ou appelez `POST /v1/operational-endpoints/{id}/verify`. Si vous changez son URL, vérifiez-le à nouveau.

Après 20 tentatives échouées d’affilée, un endpoint opérationnel est désactivé, et nous envoyons un e-mail au propriétaire de l’espace de travail. Les alertes déjà en file pour lui attendent et partent dès que vous le réactivez (`PATCH /v1/operational-endpoints/{id}` avec `{"status": "enabled"}`, ou **Enable** dans la console) ; celles qui surviennent pendant qu’il est désactivé ne lui sont pas envoyées.

## Durée de conservation des livraisons {#retention}

Les événements, leurs livraisons et leurs tentatives sont conservés 90 jours.

## Étapes suivantes {#next-steps}

- [Vérification des endpoints](/docs/product-webhooks/endpoint-verification) — pourquoi un endpoint correspondant peut ne recevoir aucune livraison.
- [Vérification de signature](/docs/product-webhooks/signatures) — vérifier chaque livraison de votre côté.
- [Vue d’ensemble de Webhooks](/docs/product-webhooks) — événements, endpoints et abonnements.

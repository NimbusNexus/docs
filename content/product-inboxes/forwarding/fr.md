---
title: "Recevoir les transferts"
description: "Comment votre serveur vérifie et traite ce qu’Inboxes lui transfère : la signature et sa vérification, les en-têtes, les doublons, les nouvelles tentatives et les réponses qui comptent comme livrées."
publishedAt: 2026-12-28
updatedAt: 2026-12-28
kind: concept
---

# Recevoir les transferts

Une boîte qui a une URL de transfert envoie chaque message qu’elle stocke à votre propre serveur, par un `POST` au corps JSON. Cette page s’adresse au serveur qui le reçoit : comment distinguer un vrai transfert d’un transfert falsifié, comment repérer un doublon, quand un transfert est retenté et quelles réponses comptent comme livrées.

> **Le transfert n’est pas encore activé.** Il n’est pas disponible en production. Cette page décrit ce que votre serveur recevra quand il le sera. Rien de tout cela ne peut être essayé aujourd’hui sur une vraie boîte.

## Ce qui arrive {#sent}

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

| En-tête | Ce qu’il contient |
| --- | --- |
| `X-Inboxes-Timestamp` | L’heure à laquelle le transfert a été signé, en secondes Unix. Elle fait partie de la signature. |
| `X-Inboxes-Signature` | `sha256=` et un HMAC-SHA256 en hexadécimal, décrit [plus bas](#signature). |
| `X-Inboxes-Forward` | L’identifiant du transfert. Il est le même à chaque tentative du même transfert : c’est l’identifiant qui permet de [repérer un doublon](#repeats). |
| `X-Inboxes-Message` | L’identifiant du message dans la boîte, pour lire le message entier par l’API. |
| `X-Inboxes-Inbox` | L’identifiant de la boîte où il est arrivé. |
| `X-Inboxes-Truncated` | `true`, seulement quand le texte a été coupé pour tenir. |

Si la boîte a un pipeline, il peut changer le corps, ajouter des en-têtes et ignorer des messages, mais jamais ces en-têtes : ils sont posés après le pipeline, sur les octets réellement envoyés.

## Vérifier la signature {#signature}

La signature montre qu’un transfert vient d’Inboxes et que personne ne l’a modifié en route. Vérifiez-la avant de faire quoi que ce soit du corps.

Le **secret de signature** de la boîte est créé la première fois que la boîte reçoit une URL de transfert, affiché une seule fois, et remplacé quand vous en demandez un nouveau. Il commence par `fwsec_`. Gardez-le dans votre gestionnaire de secrets, pas dans le code source : qui le possède peut falsifier des transferts.

La signature se construit ainsi :

1. Prenez l’heure de `X-Inboxes-Timestamp`, comme le texte qui a été envoyé.
2. Joignez-la, un point (`.`) et le corps tel qu’il est arrivé, octet pour octet. C’est le texte signé : `<timestamp>.<body>`.
3. Calculez le HMAC-SHA256 du texte signé avec le secret de signature comme clé, et écrivez le résultat en hexadécimal minuscule.
4. L’en-tête contient `sha256=` suivi de cet hexadécimal.

Vérifiez donc sur le **corps brut**, avant tout analyse du JSON : un corps analysé puis réécrit n’est pas les mêmes octets. Comparez en temps constant, et refusez le transfert quand l’heure de l’en-tête s’écarte de plus de 5 minutes de l’horloge de votre serveur, pour qu’une copie enregistrée ne puisse pas être renvoyée plus tard.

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

Les deux renvoient `true` ou `false`. Là où vous les appelez, refusez aussi une heure qui n’est pas en secondes entières à moins de 5 minutes de `time.time()` ou de `Date.now() / 1000`.

## Un même transfert peut arriver deux fois {#repeats}

Les transferts sont envoyés **au moins une fois**. Si votre serveur répond trop lentement, ou si la réponse se perd en route, le transfert est renvoyé : votre serveur peut donc le voir deux fois. Les tentatives d’un même transfert portent le même `X-Inboxes-Forward`. Gardez les identifiants que vous avez traités et, quand l’un revient, répondez `200` sans rien faire de plus.

Les transferts ne restent pas non plus dans l’ordre : un transfert retenté peut vous parvenir après celui d’un message arrivé plus tard.

## Quelles réponses comptent {#answers}

Votre serveur a 10 secondes pour répondre, comptées depuis la connexion puis de nouveau depuis la requête.

| Votre serveur | Ce qui se passe |
| --- | --- |
| Répond `2xx` | Livré. |
| Répond par une redirection (`3xx`) | Échoue tout de suite et n’est pas retenté. La redirection n’est pas suivie. Mettez l’adresse finale comme URL de transfert. |
| Répond `408`, `429` ou `5xx`, est injoignable ou dépasse le délai | Retenté, jusqu’aux tentatives du plan. |
| Répond par tout autre `4xx` | Échoue tout de suite. Renvoyer le même transfert ne changerait rien à un `400` ou à un `404`. |

Un `Retry-After` sur un `408`, `429` ou `5xx` qui demande une attente plus longue est respecté, jusqu’à une heure.

## Quand il est retenté {#retries}

Une tentative échouée est refaite 30 secondes plus tard, puis 2 minutes, 10 minutes et 30 minutes après chaque tentative suivante, jusqu’à épuisement des tentatives du plan :

| Plan | Tentatives | Attentes entre elles | La dernière arrive environ |
| --- | --- | --- | --- |
| Starter | 3 | 30 secondes, 2 minutes | 2½ minutes après la première |
| Pro | 5 | 30 secondes, 2 minutes, 10 minutes, 30 minutes | 43 minutes après la première |
| Custom | 5 | comme Pro | 43 minutes après la première |

Free n’a pas de transfert. Après la dernière tentative, le transfert reste échoué ; le message est toujours dans la boîte.

## Qui fixe l’adresse {#owner}

Seul le **propriétaire** du workspace peut définir ou déplacer l’URL de transfert et enregistrer un pipeline. Toute personne qui peut écrire dans la boîte peut effacer l’URL, retirer un pipeline ou reprendre une boîte en pause. Une reprise répond `409` `forward_url_changed` si l’URL a changé entre-temps ; relisez la boîte et réessayez. Le propriétaire reçoit un e-mail à chaque définition, changement et effacement, qui ne nomme que l’hôte. Les personnes qui ne peuvent pas changer l’adresse voient l’hôte, jamais l’URL complète.

## Pour aller plus loin {#next-steps}

- [Inboxes](/docs/product-inboxes) — ce qu’est une boîte et ce qu’elle stocke.
- [Webhooks de la plateforme](/docs/webhooks) — le même type de signature, avec d’autres noms d’en-têtes.

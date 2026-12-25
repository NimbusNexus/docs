---
title: "Transfert"
description: "Un bin peut transférer chaque requête qu’il enregistre vers votre propre serveur et conserver ce que votre serveur a répondu — ce qui est envoyé, un pipeline qui ajoute le justificatif qu’attend votre serveur ou remodèle la requête, les réessais, les limites et l’adresse d’où viennent les transferts."
publishedAt: 2026-10-26
updatedAt: 2026-12-25
kind: concept
---

# Transfert

Donnez une URL de transfert à un bin : chaque requête qu’il enregistre est aussi transférée vers votre propre serveur, telle qu’elle est arrivée ou en passant par un [pipeline](#pipeline) qui ajoute le justificatif qu’attend votre serveur, modifie les headers, écarte des requêtes ou remodèle le corps. L’expéditeur reçoit toujours immédiatement le `200` du bin. Le bin transfère la requête de lui-même, réessaie quand votre serveur échoue et conserve la réponse de votre serveur à côté de la requête : un seul endroit montre ainsi ce qu’un expéditeur a envoyé et ce que votre endpoint en a fait.

## Qui peut transférer, et vers où {#target}

Le transfert est inclus dans Starter, Pro et Custom. Sur Free, définir une URL de transfert donne `402` `not_entitled`, avec `details.feature` `forwarding`.

Un bin transfère vers une seule URL, et cette URL doit être :

- **En https**, sur n’importe quel port. Le certificat est vérifié par rapport au nom d’hôte de l’URL.
- **Sans nom d’utilisateur ni mot de passe.**
- **Sur l’internet public.** Chaque adresse en laquelle son hôte se résout doit être publique : une adresse privée, de bouclage, lien-local ou réservée à un autre titre est refusée, tout comme un hôte qui ne se résout pas.
- **Pas l’une des nôtres.** `nnbin.net`, `nimbusnexus.net` et tous les noms sous eux sont refusés, de même que tout nom qui se résout en l’une de nos propres adresses : un bin ne peut pas transférer vers un bin, ni vers les propres services de NimbusNexus.
- **Longue de 2,048 caractères au plus.**

L’URL est vérifiée quand vous la définissez et de nouveau avant chaque envoi, et chaque envoi ne part que vers les adresses trouvées par cette vérification : un changement de DNS entre-temps ne peut donc pas la faire pointer ailleurs. Les redirections ne sont pas suivies : une réponse `3xx` est conservée comme réponse de votre serveur, et le transfert compte comme envoyé, car une redirection pourrait mener vers n’importe quel endroit que la vérification n’a jamais vu.

Le chemin et la query string de chaque requête sont ajoutés à l’URL de transfert. Avec l’URL de transfert `https://api.example.com/hooks`, une requête vers `https://nnbin.net/b/k7xq2mbn9tfa/stripe/events?x=1` part vers `https://api.example.com/hooks/stripe/events?x=1`. Une requête vers l’URL de bin seule part vers l’URL de transfert telle que vous l’avez définie, et une query string que porte l’URL de transfert vient en premier.

Définissez l’URL avec **Set up forwarding** sur la carte **Forwarding** du bin dans la console, ou avec `forward_url` sur `PATCH /v1/bins/{id}` :

```bash
curl -X PATCH https://bins.nimbusnexus.net/v1/bins/bin_3f9a1c7e5b2d8f4a6c0e9b17 \
  -H "Authorization: Bearer $BINS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"forward_url": "https://api.example.com/hooks"}'
```

La réponse est le bin, avec `forward_url` défini. **Stop forwarding** sur la carte, ou `"forward_url": null`, désactive le transfert. Définir l’URL exige le rôle de membre, ou une clé avec **Read & write**. Une URL qui enfreint l’une des règles ci-dessus est refusée avec `422`, et la [référence](/docs/product-bins/reference#forwarding) liste chaque raison.

## Vérifier d’abord l’URL {#test}

**Send a test** sur la carte Forwarding, ou `POST /v1/bins/{id}/forward-test`, envoie tout de suite un petit événement JSON à votre serveur et montre ce qu’il a répondu, pour que vous sachiez que l’URL fonctionne avant que du vrai trafic en dépende :

```bash
curl -X POST https://bins.nimbusnexus.net/v1/bins/bin_3f9a1c7e5b2d8f4a6c0e9b17/forward-test \
  -H "Authorization: Bearer $BINS_API_KEY"
```

```json
{
  "ok": true,
  "answer": {
    "status": 200,
    "headers": [
      {"name": "content-type", "value": "text/plain"}
    ],
    "body_base64": "b2s=",
    "truncated": false
  },
  "duration_ms": 142,
  "error": ""
}
```

Votre serveur reçoit un `POST` dont le corps est `{"type":"request_bins.forward_test","bin":"<slug>","sent_at":"<when>"}`, avec `Content-Type: application/json`, `User-Agent: NimbusNexus-Request-Bins (forward test)`, `X-Request-Bins-Request: test`, ainsi que les headers `Via` et `X-Forwarded-Host` que porte chaque transfert. `ok` vaut `true` pour une réponse `2xx` ou `3xx`. Quand aucune réponse n’arrive, `answer` vaut `null` et `error` indique pourquoi, comme un timeout. Un bin peut envoyer 10 tests par minute.

## Ce qui est envoyé {#sent}

Un transfert, c’est la requête telle que le bin l’a enregistrée, sauf si le [pipeline](#pipeline) du bin la modifie :

- **la méthode**, quelle qu’elle soit ;
- **le corps, octet pour octet** ;
- **les headers, dans leur ordre d’arrivée**, moins ceux ci-dessous, puis les nôtres.

**Retirés**, car ils appartiennent à une connexion ou à un saut plutôt qu’à la requête : `Connection` et chaque header qu’il nomme, `Keep-Alive`, `Proxy-Connection`, `Proxy-Authenticate`, `TE`, `Trailer`, `Transfer-Encoding` et `Upgrade` ; `Host`, qui devient celui de votre serveur, et `Content-Length`, qui est recalculé ; et `X-Real-IP`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `CDN-Loop` et chaque header `CF-*`, qui décrivent un saut antérieur ; le transfert définit ses propres `X-Forwarded-Proto` et `X-Forwarded-Host`. Le `X-Request-Bins-Request` propre à un expéditeur est retiré aussi : celui que lit votre serveur est donc le nôtre.

**Non transférés : les justificatifs d’identité.** `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie` et `X-Api-Key` ne quittent jamais le bin. Une URL de bin est publique : un bin remplace donc ces valeurs par `[redacted]` avant tout stockage, et rien de ce qu’un expéditeur y a mis n’est conservé, pas même pour l’instant où un transfert en aurait besoin. Les headers de signature, comme `Stripe-Signature` ou `X-Hub-Signature-256`, ne sont pas des justificatifs et sont transférés. Le corps est inchangé : ils se vérifient donc toujours, même si un réessai peut arriver après l’expiration de la tolérance d’une signature horodatée. Un serveur qui authentifie son appelant avec l’un de ces cinq headers refuse les requêtes transférées, sauf si le pipeline du bin ajoute le justificatif propre à votre serveur avec une [étape de justificatif](#pipeline).

**Ajoutés**, après les headers de l’expéditeur :

| Header | Valeur |
| --- | --- |
| `X-Forwarded-For` | Les entrées `X-Forwarded-For` propres à l’expéditeur, s’il en a envoyé, puis l’adresse de l’expéditeur, le `source_ip` de la requête. |
| `Forwarded` | Les éléments `Forwarded` propres à l’expéditeur, puis le nôtre : `for=<sender>;proto=https;host=nnbin.net`. |
| `Via` | `1.1 nnbin.net`, après tout `Via` ajouté par les propres proxys de l’expéditeur. |
| `X-Forwarded-Proto` | `https` |
| `X-Forwarded-Host` | `nnbin.net` |
| `X-Request-Bins-Request` | L’`id` de la requête, par exemple `req_8d2e6b1f4a9c3e7d5b0f2a61`, pour que les logs de votre serveur mènent jusqu’à elle. |

## Un pipeline avant chaque transfert {#pipeline}

Le pipeline d’un bin est une courte liste d’étapes que chaque transfert exécute, dans l’ordre, juste avant son envoi. Ce sont les étapes déclaratives d’une transformation Webhooks, et aucune n’exécute de code. Le pipeline est inclus avec le transfert, sur Starter, Pro et Custom.

| Étape | Ce qu’elle fait |
| --- | --- |
| **Credential** (`auth`) | Ajoute le justificatif qu’attend votre serveur, tiré d’un [secret](#secrets) stocké : un token Bearer, une authentification Basic, ou une clé API dans un header, après un préfixe comme `Token` suivi d’un espace, ou dans la query string. |
| **Headers** (`headers`) | Définit, retire ou renomme les headers de l’expéditeur. Une valeur peut lire des données de la requête, comme `{{ $meta.bin.label }}`. |
| **Filter** (`filter`) | Ne transfère que les requêtes qui correspondent, ou au contraire écarte celles qui correspondent. |
| **Remove fields** (`drop`), **Set fields** (`set`), **Reshape the body** (`map`) | Modifient un corps JSON. |

**Les étapes de justificatif, de headers et de filtre préservent la signature de l’expéditeur.** Le corps part toujours octet pour octet : `Stripe-Signature` et ses semblables se vérifient donc toujours. Un filtre ne fait que décider si une requête est transférée.

**Une étape qui modifie le corps casse la signature.** Le transfert porte alors le JSON produit par le pipeline au lieu des octets que l’expéditeur a signés : une signature calculée sur le corps ne se vérifie donc plus. Enregistrer un tel pipeline demande d’abord une confirmation : dans la console, par une boîte de dialogue, et via l’API, avec `"forward_pipeline_changes_body": true`. Un corps modifié est envoyé en `application/json`, sauf si le pipeline définit son propre `Content-Type`.

Ce que lisent les étapes :

- **le corps**, analysé comme du JSON. Un corps qui n’est pas du JSON, comme un envoi de formulaire, passe quand même par les étapes de justificatif et de headers, et par un filtre sur les headers ou sur `$meta`, mais une étape qui lit le corps fait échouer ce transfert ;
- **les headers de l’expéditeur**, tels que le transfert les porte. `Authorization`, `Cookie` et `X-Api-Key` n’en font jamais partie, puisqu’aucun bin ne les conserve ;
- **`$meta`** : `{"bin": {"id", "label"}, "method", "path", "query", "request_id"}`.

Les headers listés sous [Ajoutés](#sent) viennent après le pipeline, et un pipeline ne peut ni les définir ni les retirer.

### Secrets {#secrets}

Une étape de justificatif désigne un secret par son identifiant, jamais par sa valeur : un pipeline relu depuis la console ou l’API ne contient donc aucun justificatif. Stockez-en un depuis la liste **Secret** de l’étape de justificatif dans la console, sous **New secret…**, ou avec `POST /v1/secrets` :

```bash
curl -X POST https://bins.nimbusnexus.net/v1/secrets \
  -H "Authorization: Bearer $BINS_API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"Orders API\", \"value\": \"$ORDERS_API_TOKEN\"}"
```

```json
{
  "id": "sec_4b7d2e9a1c6f3e8b0d5a7c21",
  "name": "Orders API",
  "bin_count": 0,
  "created_at": "2026-11-03T10:15:00Z",
  "updated_at": "2026-11-03T10:15:00Z"
}
```

- **En écriture seule.** Un secret est chiffré dès son stockage, et aucune page ni aucune route n’affiche plus jamais sa valeur. Vous pouvez le renommer, ou remplacer sa valeur : chaque transfert envoie la nouvelle dès sa prochaine tentative.
- **Une valeur** s’écrit en ASCII imprimable, jusqu’à 4,096 caractères.
- **Jamais enregistré.** Les transferts d’une requête montrent le header ajouté par une étape de justificatif avec sa valeur masquée, sous la forme `Bearer ••••`. Si la réponse de votre serveur reprend le justificatif, elle est conservée avec celui-ci remplacé par `[redacted]`.
- **Conservé tant qu’il est utilisé.** Un secret que désigne le pipeline d’un bin ne peut pas être supprimé : la réponse est `409` `secret_in_use`. Modifiez d’abord le pipeline.
- **Réservé aux propriétaires et aux admins.** Stocker un secret, enregistrer un pipeline dont l’étape de justificatif en désigne un, et changer l’URL de transfert d’un bin dont le pipeline en envoie un exigent chacun le rôle de propriétaire ou d’admin, ou une clé avec **Read & write**. Un membre peut toujours relancer un tel bin, arrêter son transfert ou retirer son pipeline.

### Définir un pipeline {#pipeline-set}

Sur la carte **Forwarding** du bin, **Add a pipeline** ouvre l’éditeur. Ajoutez des étapes une à une, partez d’un modèle (un message Slack, Discord ou Microsoft Teams, Keep only these fields ou Drop personal data), ou modifiez le pipeline entier en JSON. **Test on the newest request** montre ce qu’enverrait un transfert de la requête la plus récente du bin, avec le justificatif masqué, ou quelle étape l’écarterait ou le ferait échouer. Rien n’est envoyé. Via l’API, définissez `forward_pipeline` avec `PATCH /v1/bins/{id}` :

```bash
curl -X PATCH https://bins.nimbusnexus.net/v1/bins/bin_3f9a1c7e5b2d8f4a6c0e9b17 \
  -H "Authorization: Bearer $BINS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"forward_pipeline": {"version": 1, "steps": [
        {"headers": {"set": {"X-Source": "request-bins"}}},
        {"auth": {"type": "bearer", "secret": "sec_4b7d2e9a1c6f3e8b0d5a7c21"}}
      ]}}'
```

La réponse est le bin. Il porte `forward_pipeline`, `forward_pipeline_version`, qui change à chaque modification, et `forward_pipeline_changes_body`. `"forward_pipeline": null` retire le pipeline. Un pipeline qui ne pourrait jamais s’exécuter est refusé avec `422` `invalid_pipeline`, qui nomme l’étape, le chemin et la raison ; la [référence](/docs/product-bins/reference#pipeline) liste chaque raison.

`POST /v1/bins/{id}/forward-pipeline/test` exécute un pipeline sans l’enregistrer. **Send a test** exécute le pipeline enregistré du bin sur l’événement de test : il vérifie donc aussi que votre serveur accepte le justificatif.

### Ce qu’en fait un transfert {#pipeline-forwards}

| Le pipeline | Le transfert |
| --- | --- |
| S’exécute | Envoyé normalement, avec les headers du pipeline, puis les nôtres. |
| Écarte la requête avec un filtre | Non transféré, avec la raison `filtered`. Il n’est pas réessayé et ne compte pas pour la [mise en pause](#paused). |
| Échoue, par exemple quand une étape porte sur un corps qui n’est pas du JSON, ou qu’un secret n’existe plus | Échec immédiat. `last_error` vaut `pipeline_failed: step <index>: <reason>: …`, l’étape étant numérotée à partir de 0, comme dans `steps`. Il ne compte pas pour la [mise en pause](#paused) et ne fait pas repartir les décomptes de zéro : rien n’a été envoyé, donc il ne dit rien de votre serveur. Il compte tout de même comme une tentative où [rien n’est passé](#failing). |

Chaque tentative exécute le pipeline tel que le bin le détient à ce moment-là, et relit ses secrets : la nouvelle valeur d’un secret remplacé part donc dès la tentative suivante. Les transferts d’une requête montrent la version qui s’est exécutée, l’étape qui a écarté le transfert ou l’a fait échouer, si le corps a été réécrit, et les headers envoyés, justificatif masqué.

## Livraison et réessais {#delivery}

L’expéditeur reçoit immédiatement `200` et `{"status":"accepted"}`, comme avec n’importe quel bin, quoi que fasse votre serveur, et ne voit jamais la réponse de votre serveur. Le bin envoie le transfert de lui-même, généralement dans les secondes qui suivent l’enregistrement de la requête.

Une tentative expire quand votre serveur met plus de 10 secondes à accepter la connexion, ou plus de 10 secondes à répondre. La suite dépend de la façon dont la tentative s’est terminée :

| La tentative s’est terminée par | Ce qui se passe |
| --- | --- |
| Une réponse `2xx` ou `3xx` | Envoyé. Une redirection n’est pas suivie. |
| Une erreur de connexion, un timeout, `408`, `429` ou un `5xx` | Réessayé, jusqu’à épuisement des tentatives du plan. Un `408` ou un `429` ne compte pas pour la [mise en pause](#paused). |
| Tout autre `4xx` | Échec immédiat : renvoyer la même requête ne changera rien à un `400` ni à un `404`. Il ne compte pas pour la [mise en pause](#paused). |
| Une URL de transfert qui ne passe plus [les vérifications](#target) | Échec immédiat. |

Une tentative échouée est réessayée 30 secondes plus tard, puis 2 minutes, 10 minutes et 30 minutes après chacune des tentatives suivantes, jusqu’à épuisement des tentatives du plan : 3 sur Starter, si bien que la dernière arrive environ deux minutes et demie après la première, et 5 sur Pro et Custom, environ 43 minutes après. Quand une réponse `408`, `429` ou `5xx` porte un `Retry-After` qui demande une attente plus longue, le bin attend plutôt ce délai, jusqu’à une heure.

Avant chaque tentative, le bin vérifie de nouveau qu’il peut envoyer. Un transfert est abandonné, et marqué comme non transféré, dès que le bin a été supprimé ou suspendu, que le transfert a été arrêté ou [mis en pause](#paused), que l’espace de travail a été suspendu, ou que le plan n’inclut plus le transfert. Chaque tentative part vers l’URL que le bin détient à ce moment-là : si vous changez l’URL, un transfert qui attend part donc vers la nouvelle dès sa tentative suivante. Si le justificatif que le pipeline ajoute à la query string porte l’URL à plus de 8,192 caractères, le transfert échoue immédiatement et n’est pas réessayé, et son `last_error` commence par `unsendable:`. Pour l’éviter, placez la clé API dans un header, pas dans la query string.

Seules les requêtes qui arrivent pendant qu’un bin transfère sont envoyées : activer le transfert n’envoie rien de ce que le bin a enregistré avant. Chaque requête est transférée séparément : une requête envoyée deux fois est donc enregistrée deux fois et transférée deux fois. L’ordre des requêtes n’est pas conservé : une requête réessayée peut atteindre votre serveur après une requête arrivée plus tard.

## Voir ce qui s’est passé {#forwards}

Dans la console, ouvrez une requête. Sa section **Forwarding** montre où elle a été envoyée et où elle en est (**Queued**, **Sending**, **Sent**, **Retrying**, **Failed** ou **Not forwarded** avec la raison), les tentatives faites jusqu’ici, la dernière erreur et la réponse de votre serveur : son statut, ses headers et les premiers 8 KiB de son corps. La carte Forwarding du bin montre le dernier envoi en échec.

Via l’API, `GET /v1/requests/{id}` liste les transferts de la requête dans `forwards`, du plus récent au plus ancien. L’un d’eux :

```json
{
  "id": "fwd_5a1e8c3b7d2f9a4e6c0b1d83",
  "state": "sent",
  "reason": "",
  "url": "https://api.example.com/hooks/orders?source=quickstart",
  "attempts": 1,
  "max_attempts": 3,
  "next_attempt_at": null,
  "last_error": "",
  "answer": {
    "status": 200,
    "headers": [
      {"name": "content-type", "value": "application/json"}
    ],
    "body_base64": "eyJyZWNlaXZlZCI6dHJ1ZX0=",
    "truncated": false
  },
  "duration_ms": 142,
  "created_at": "2026-10-26T09:12:04Z",
  "sent_at": "2026-10-26T09:12:05Z"
}
```

La [référence](/docs/product-bins/reference#forwards) donne chaque champ, chaque état et chaque raison. La réponse de votre serveur est conservée aussi longtemps que la requête, et supprimée avec elle. Sur le bin, `forward_last_error` et `forward_last_error_at` indiquent ce qui s’est mal passé lors du dernier envoi en échec, comme `HTTP 503` ou un timeout, et jamais ce que contenait la requête.

## Limites {#limits}

| | Starter | Pro | Custom |
| --- | --- | --- | --- |
| Plus grand corps transféré | 256 KiB | 1 MiB | 1 MiB |
| Transferts par minute, par bin | 60 | 300 | 600 |
| Tentatives par requête | 3 | 5 | 5 |

- **Un corps plus grand est enregistré et non transféré**, avec la raison `body_too_large`. Il en va de même pour un corps de plus de 1 MiB sur tous les plans, puisqu’un bin ne le stocke que jusqu’à 1 MiB ([Ce qu’un bin enregistre](/docs/product-bins/reference#edge-records)).
- **Au-delà des transferts par minute d’un bin**, les transferts attendent leur tour. Aucun n’est abandonné pour autant.
- **Un bin détient au plus 1,000 transferts non terminés** : en file d’attente, en cours d’envoi ou en attente d’un réessai. Une requête qui arrive alors qu’il en détient autant est enregistrée et non transférée, avec la raison `queue_full`.
- **L’URL de transfert, à laquelle s’ajoutent le chemin et la query string d’une requête,** doit tenir en 8,192 caractères, sinon la requête n’est pas transférée (`url_too_long`).
- **Le transfert ne consomme aucune requête supplémentaire.** Une requête transférée compte une fois dans les requêtes du mois, quand elle est enregistrée, et ses tentatives ne comptent pas. Une requête que le bin n’a pas enregistrée, parce que les requêtes du mois étaient épuisées ou que le bin était suspendu, n’est pas transférée non plus.

## Quand le transfert se met en pause {#paused}

Quand votre serveur échoue sans cesse, le bin cesse de lui envoyer des requêtes : après 20 tentatives échouées d’affilée, ou après une heure pendant laquelle toutes les tentatives ont échoué, il interroge lui-même votre serveur, et le transfert ne se met en pause que si cela échoue aussi. Une seule tentative réussie fait repartir les deux décomptes de zéro.

**Ce qui compte.** Une tentative échouée est une réponse `5xx`, un timeout, une connexion qui échoue, ou une URL de transfert qui ne passe plus [les vérifications](#target), un hôte qui ne se résout pas compris. **Ce qui ne compte pas :** toute réponse `4xx`, `408` et `429` comprises, puisque votre serveur a répondu et refusé ce qu’il a reçu ; un pipeline en échec, et une requête que le bin n’a pas pu transmettre telle quelle, puisque rien n’a été envoyé ; et une tentative qui échoue parce que la résolution de noms du bin lui-même est en panne. Aucune n’ajoute aux décomptes, et aucune ne les fait repartir de zéro.

**Avant de se mettre en pause, le bin interroge votre serveur.** Il envoie jusqu’à deux requêtes qu’aucun expéditeur n’a écrites, l’une après l’autre, et s’arrête à la première à laquelle votre serveur répond par un statut inférieur à `500` : un simple `GET` vers l’URL de transfert telle que vous l’avez définie, sans le chemin ni la query string d’une requête, sans corps et sans justificatif ; et, si cela échoue, l’[événement de test](#test) à travers le pipeline du bin, tel que **Send a test** l’envoie. Une réponse inférieure à `500`, y compris un `404` ou un `405`, signifie que votre serveur est en marche : le bin ne se met pas en pause, et les deux décomptes repartent de zéro. Il ne se met en pause que si les deux échouent. Si le pipeline écarte l’événement ou échoue dessus, aucun événement n’est envoyé, et le `GET` décide seul. Le bin ne garde pas ce que votre serveur répond à ces deux requêtes. Un serveur qui répond au `GET` n’est donc pas mis en pause, même s’il fait échouer chaque transfert : dans ce cas, [le bin vous avertit](#failing).

**Les deux requêtes peuvent apparaître dans les logs de votre serveur** alors que personne n’a choisi **Send a test**. Elles portent les headers du test, `User-Agent: NimbusNexus-Request-Bins (forward test)` et `X-Request-Bins-Request: test`, ce qui permet de les distinguer d’un transfert. Un serveur qui agit sur un `GET`, comme certains hooks de déploiement, agit aussi sur celui-ci.

Tant que le transfert est en pause, le bin continue d’enregistrer mais n’envoie rien : chaque requête qui arrive, et chaque transfert en attente quand sa prochaine tentative arrive, est marqué non transféré, avec la raison `paused`, et aucun n’est envoyé plus tard. Un transfert qui attend encore quand vous reprenez est envoyé à sa prochaine tentative. Le bin indique quand et pourquoi il s’est mis en pause : **Paused** sur sa carte Forwarding, et `forward_paused_at` et `forward_paused_reason` (`failed_in_a_row` ou `failing_for_an_hour`) dans l’API.

**L’espace de travail en est averti**, une fois par pause, comme il l’est pour les requêtes du mois : par e-mail, envoyé au propriétaire de l’espace de travail sauf si vous choisissez une autre adresse, et par un webhook si vous en configurez un. Les deux se trouvent sous **Notifications** dans votre console de compte. La reprise n’envoie rien.

L’e-mail, « Request Bins: forwarding was paused on one of your bins », nomme le bin par son libellé et son URL, ainsi que l’hôte vers lequel il transférait, jamais le chemin ni la query string. Il indique pourquoi le bin s’est mis en pause, avec la dernière erreur, et que le bin a vérifié lui-même votre serveur et que cela a échoué aussi. Il indique que les requêtes sont toujours enregistrées mais qu’aucune n’est transférée : celles enregistrées entre-temps ne seront donc pas transférées plus tard, pas plus que celles qui attendaient, sauf si vous reprenez avant leur prochaine tentative. Il se termine en indiquant comment reprendre.

Le type d’événement du webhook est `bind.forwarding.paused`, et son corps est :

```json
{
  "type": "bind.forwarding.paused",
  "workspace_id": "{{WORKSPACE_ID}}",
  "data": {
    "bin_id": "bin_3f9a1c7e5b2d8f4a6c0e9b17",
    "label": "Quickstart",
    "url": "https://nnbin.net/b/w4tz8hcv2qnd",
    "forward_host": "api.example.com",
    "reason": "failed_in_a_row",
    "paused_at": "2026-10-26T14:05:12.345678Z",
    "failures": 20,
    "last_error": "HTTP 503"
  }
}
```

`reason` vaut `failed_in_a_row` ou `failing_for_an_hour`, et `failures` est le nombre d’envois consécutifs que la mise en pause a comptés, ce qui n’est pas le `failures` d’un événement [`bind.forwarding.failing`](#failing). `last_error` est ce qui s’est mal passé lors de la dernière tentative échouée, comptée ou non : ce peut donc être une réponse `4xx`, comme `HTTP 404`, qui ne fait pas partie des `failures`. `forward_host` est l’hôte seul de l’URL de transfert : un avis ne porte jamais le chemin ni la query string de l’URL, qui peuvent contenir un secret.

Pour reprendre une fois votre serveur réparé, choisissez **Resume** sur la carte Forwarding, ou définissez de nouveau `forward_url` avec `PATCH /v1/bins/{id}`, à la même URL ou à une nouvelle. Le transfert reprend avec la prochaine requête que le bin enregistre, et **Send a test** montre si votre serveur répond.

## Quand rien ne passe {#failing}

Tous les transferts d’un bin peuvent échouer sans qu’il se mette jamais en pause : votre serveur refuse chacun par un `4xx`, ou fait échouer chacun tout en répondant encore à un `GET`, ou le pipeline du bin fait échouer chacun avant que rien ne soit envoyé. Le transfert continue : le bin continue d’enregistrer les requêtes et d’essayer de transférer chacune, mais une requête dont toutes les tentatives ont échoué n’est pas renvoyée. Le bin avertit donc l’espace de travail, et n’arrête rien.

**Ce qui est compté**, ce sont les tentatives d’affilée où rien n’est passé, quelle qu’en soit la raison : une réponse `4xx` ou `5xx`, un timeout, une connexion ou un hôte qui échoue, une adresse à laquelle le bin n’envoie pas, un pipeline en échec, ou une requête qu’il n’a pas pu transmettre telle quelle. Seule une tentative qui échoue parce que la résolution de noms du bin lui-même est en panne n’est pas comptée. Une réponse `2xx` ou `3xx` arrête le décompte, tout comme définir ou effacer l’URL de transfert, ou modifier le pipeline. Une réponse à la vérification propre au bin, avant une mise en pause, ne l’arrête pas.

**L’espace de travail en est averti** quand le décompte atteint les limites d’une mise en pause : 20 tentatives d’affilée, ou une heure pendant laquelle rien n’est passé. Il l’est une fois par décompte, et au plus une fois par jour pour chaque bin : aucun second avis n’arrive avant que quelque chose soit passé, ou que vous ayez modifié l’URL de transfert ou le pipeline du bin. L’avis part par e-mail au propriétaire de l’espace de travail sauf si vous choisissez une autre adresse, et par un webhook si vous en configurez un, tous deux sous **Notifications** dans votre console de compte. Aucun n’est envoyé tant qu’un bin est [en pause](#paused), car la pause a son propre avis, ni quand il ne transfère plus.

L’e-mail, « Request Bins: nothing is getting through from one of your bins », nomme le bin par son libellé et son URL, ainsi que l’hôte vers lequel il transfère, jamais le chemin ni la query string. Il indique depuis quand rien ne passe et combien de tentatives d’affilée ont échoué, et, quand il peut le dire, pourquoi la dernière a échoué. Il indique que le transfert est toujours actif, et où regarder : la carte Forwarding du bin, qui montre le dernier échec, et **Send a test**, pour vérifier votre serveur une fois réparé. Il indique aussi que votre serveur fonctionne peut-être très bien si vous n’attendez pas ces requêtes, car toute personne qui a l’URL du bin peut lui en envoyer, et que **Stop forwarding** arrête le transfert si vous n’en avez plus besoin.

Le type d’événement du webhook est `bind.forwarding.failing`, et son corps est :

```json
{
  "type": "bind.forwarding.failing",
  "workspace_id": "{{WORKSPACE_ID}}",
  "data": {
    "bin_id": "bin_3f9a1c7e5b2d8f4a6c0e9b17",
    "label": "Quickstart",
    "url": "https://nnbin.net/b/w4tz8hcv2qnd",
    "forward_host": "api.example.com",
    "failures": 20,
    "failing_since": "2026-10-26T13:41:08.123456Z",
    "last_failure": "refused",
    "last_status": 404,
    "last_failure_at": "2026-10-26T14:05:12.345678Z"
  }
}
```

`failures` est le nombre de tentatives d’affilée où rien n’est passé. Ce n’est pas le `failures` d’une mise en pause, qui ne compte que les envois qui comptent pour une mise en pause. `failing_since` est le moment où le décompte a commencé, et `last_failure_at` celui où la dernière tentative a échoué. `last_failure` dit pourquoi elle a échoué, et `last_status` est le statut renvoyé par votre serveur, ou `null` quand il n’a pas répondu. `forward_host` est l’hôte seul, et rien de ce qu’un expéditeur ou un pipeline a écrit ne figure dans l’événement.

| `last_failure` | Ce qui s’est passé |
| --- | --- |
| `refused` | Votre serveur a répondu par un `4xx`. |
| `server_error` | Votre serveur a répondu par un `5xx`. |
| `no_answer` | Un timeout, une connexion qui a échoué, ou un hôte qui ne se résout pas. |
| `address_refused` | Le bin n’envoie pas à l’adresse qu’a maintenant votre hôte. |
| `pipeline_failed` | Le pipeline du bin a échoué, donc rien n’a été envoyé. |
| `unsendable` | La requête n’a pas pu être transmise telle quelle. |

`last_failure` vaut `null` quand le bin ne peut pas dire pourquoi. Traitez-le comme une chaîne ouverte et prévoyez un cas par défaut pour une valeur que vous ne connaissez pas.

## D’où viennent les transferts {#source-address}

Les transferts et les envois de test atteignent votre serveur depuis `23.247.240.155`, en IPv4 : un serveur dont l’hôte n’a que des adresses IPv6 ne peut donc pas les recevoir. C’est l’adresse actuelle, et elle peut changer : cette page l’indiquera avant que ce soit le cas. Si votre serveur n’accepte que les requêtes d’adresses qu’il connaît, autorisez celle-ci.

## Ce que le transfert n’est pas {#not}

- **Un proxy.** L’expéditeur reçoit le `200` du bin, jamais la réponse de votre serveur, et un bin ne peut pas répondre avec un statut, des headers ou un corps de votre choix.
- **Un rejeu.** Une requête enregistrée ne peut pas être renvoyée à la demande : chacune est transférée une fois, à son arrivée, avec ses réessais.
- **Une diffusion.** Un bin transfère vers une seule URL. Pour vérifier les signatures d’un fournisseur et livrer ses webhooks à plusieurs de vos endpoints, avec une dead-letter queue et la relivraison, utilisez une [source Webhooks](/docs/product-webhooks/sources).

## Étapes suivantes {#next-steps}

- [Référence Request Bins](/docs/product-bins/reference#forwarding) — `forward_url`, l’envoi de test et chaque champ d’un transfert.
- [Vue d’ensemble du produit](/docs/product-bins) — ce qu’un bin enregistre, et les limites de chaque plan.
- [Sources Webhooks](/docs/product-webhooks/sources) — les webhooks d’un fournisseur, vérifiés et livrés à vos endpoints.

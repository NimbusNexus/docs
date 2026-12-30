---
title: "Entregas e retentativas"
description: "O que acontece com cada evento depois que ele é distribuído — estados de entrega, o cronograma de retentativas, a dead-letter queue e como reenviar."
publishedAt: 2026-10-19
updatedAt: 2026-12-30
kind: concept
---

# Entregas e retentativas

Publicar um evento cria uma **entrega** para cada endpoint inscrito no tipo dele. Uma entrega é a unidade que enviamos, repetimos e registramos: você pode ver cada tentativa que ela fez e o que voltou, e enviá-la de novo sempre que precisar.

## Estados de entrega {#states}

| Estado | Significado |
|---|---|
| `queued` | Esperando a primeira tentativa. |
| `sending` | Uma tentativa está em andamento. |
| `sent` | O endpoint respondeu 2xx. Concluída. Uma entrega que a [transformação](/docs/product-webhooks/transformations#dropped) do endpoint decidiu não enviar também fica como `sent`, com `"dropped": true`. |
| `failed` | A última tentativa falhou e outra está agendada (`next_attempt_at`). Também é o caso de uma entrega que está esperando (`"held": true`), por exemplo porque o endpoint está [desativado](#auto-disable) ou a [transformação do endpoint está pausada](/docs/product-webhooks/transformations#versions). |
| `dead` | Sem tentativas restantes, encerrada por um `410 Gone` do endpoint, retida sem envio porque o endpoint precisa passar pela [verificação](/docs/product-webhooks/endpoint-verification#gated) antes, ou com falha na [transformação](/docs/product-webhooks/transformations#failures) do endpoint. Fica na dead-letter queue até você enviá-la de novo. |

Qualquer coisa que não seja 2xx conta como falha, e nós tentamos de novo: um status 4xx ou 5xx, um redirecionamento (nunca seguimos nenhum), um timeout, um erro de conexão ou de TLS. A única resposta depois da qual não tentamos de novo é `410 Gone`, que diz que o endereço deixou de existir para sempre: a entrega termina na hora e o endpoint é [desativado](#auto-disable). Cada tentativa espera até 10 segundos por uma resposta, ou o `delivery_timeout_ms` do próprio endpoint (de 100 ms a 60 s).

## O cronograma de retentativas {#retries}

Uma entrega que falhou é tentada de novo após 5 segundos, depois após 5 minutos, 30 minutos, 2 horas, 5 horas e 10 horas, e daí em diante a cada 10 horas. Cada pausa é até 20% mais curta ou mais longa, para que as retentativas não cheguem todas no mesmo momento. Um header `Retry-After` na resposta do seu endpoint pode alongar uma pausa para até uma hora, mas nunca encurtá-la.

As tentativas terminam no `max_attempts` do endpoint. O seu plano define o número máximo, que também é o que um endpoint novo recebe se você não definir nenhum:

| Plano | Tentativas | A última chega |
|---|---|---|
| Free | 5 | cerca de 2,5 horas depois da primeira |
| Starter | 8 | cerca de 27,5 horas depois da primeira |
| Pro | 10 | cerca de 2 dias depois da primeira |

Quando a curva padrão não serve para o receptor, dê ao endpoint um `retry_schedule` — o intervalo, em segundos, antes de cada retentativa:

```bash
curl -sX PATCH {{WEBHOOKS_BASE_URL}}/v1/endpoints/ep_3f9a… \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"retry_schedule": [10, 60, 300, 1800]}'
```

Toda tentativa envia os mesmos bytes, assinados de novo com um timestamp novo, então uma entrega que chega uma hora atrasada ainda passa na verificação.

## Quando um endpoint continua falhando {#auto-disable}

Quando todas as tentativas para um endpoint falham durante 5 dias, o endpoint é desativado automaticamente, com o motivo registrado, e enviamos um [webhook operacional](#operational) `endpoint.disabled` para que você fique sabendo. Antes disso chega um aviso, `endpoint.degraded`, uma única vez, depois do primeiro dia de falhas. Uma única entrega bem-sucedida encerra a contagem, e o número de tentativas com falha não faz diferença, então uma queda de um fim de semana não desativa o seu endpoint. Um endpoint que responde `410 Gone` é desativado na hora.

Nada se perde enquanto um endpoint está desativado. O que ainda estava sendo repetido espera, assim como cada novo evento em que ele está inscrito (`"held": true`), pelo tempo em que [os eventos são mantidos](#retention). Essas entregas contam para a sua [cota mensal](/docs/product-webhooks#objects) como qualquer outra. Corrija o receptor e depois ative o endpoint (`POST /v1/endpoints/{id}/enable`, ou **Enable** no console): tudo o que estava esperando é enviado uma vez, do mais antigo para o mais novo. Um endpoint que você mesmo desativa guarda as entregas da mesma forma.

Se a correção for uma URL nova e a [verificação for obrigatória](/docs/product-webhooks/endpoint-verification#required), verifique o endpoint antes de ativá-lo: caso contrário, o que estava esperando vai para a dead-letter queue sem ser enviado. Os eventos que você publicar entre a mudança e a verificação não geram nenhuma entrega.

As entregas que já tinham terminado, porque esgotaram as tentativas ou receberam um `410 Gone`, estão na dead-letter queue, para você [reenviar](#replay). Depois de uma queda de 5 dias, isso costuma ser a maior parte do que você publicou nesse período.

## Ver o que aconteceu {#attempts}

No console, **Deliveries** lista todas as entregas com o status, as tentativas e o último erro; abra uma para ver cada tentativa — código de status, erro, duração — e o payload enviado. Pela API:

```bash
curl -s "{{WEBHOOKS_BASE_URL}}/v1/deliveries?status=failed&endpoint_id=ep_3f9a…" \
  -H "Authorization: Bearer $READ_KEY"

curl -s {{WEBHOOKS_BASE_URL}}/v1/deliveries/dlv_…/attempts \
  -H "Authorization: Bearer $READ_KEY"
```

Quando a implantação registra esses dados, uma tentativa também traz a primeira parte do corpo da resposta do endpoint e os headers que enviamos (com as credenciais mascaradas).

Quando o endpoint tem uma [transformação](/docs/product-webhooks/transformations#deliveries), a entrega também mostra a execução que a moldou — a versão, o corpo enviado, os logs ou o erro — e `GET /v1/deliveries/{id}/transform` retorna essa execução.

## Reenviar {#replay}

| O quê | Como |
|---|---|
| Uma entrega | `POST /v1/deliveries/{id}/redeliver` — a partir de `dead`, `failed` ou `sent`. |
| Todas as entregas mortas (ou com falha) | `POST /v1/deliveries/redeliver` com `{"status": "dead"}`, opcionalmente restrito por `endpoint_id` ou `project_id`. |
| Entregas em uma janela de tempo | `POST /v1/deliveries/replay` com `from`, `to` e `status` — para "o receptor ficou fora do ar das 02:00 às 04:00". Somente chaves admin; no máximo 10.000 por chamada. |
| Um evento, para um endpoint à sua escolha | `POST /v1/events/{id}/replay` com `{"endpoint_id": "ep_…"}` — mesmo um que não estava inscrito. Somente chaves admin. |

As quatro formas criam novas tentativas do evento armazenado; elas não publicam um evento novo, então o id do evento pelo qual o seu endpoint deduplica continua o mesmo. Um endpoint que precisa passar pela [verificação](/docs/product-webhooks/endpoint-verification#gated) e ainda não passou é recusado (`409 endpoint_not_verified`) ou, nas duas formas em lote, deixado de fora e contado em `skipped_unverified`.

Uma entrega que está esperando (`"held": true`) sai sozinha assim que o motivo da espera deixa de existir, por exemplo quando você ativa o endpoint dela. Não dá para reenviá-la manualmente: o reenvio dela é recusado (`409 delivery_held`), e as duas formas em lote a deixam de fora e a contam em `skipped_held`.

## Webhooks operacionais {#operational}

Para ficar sabendo de problemas de entrega sem ficar olhando o console, inscreva um endpoint seu nos nossos eventos operacionais: `endpoint.disabled`, `endpoint.degraded`, `endpoint.recovered`, `message.attempt.exhausted` (uma entrega foi para `dead`) e `transformation.disabled` (uma [transformação](/docs/product-webhooks/transformations#failures) foi desativada depois de falhar). Adicione um em **Operational webhooks** no console, ou com `POST /v1/operational-endpoints`. Eles são assinados como qualquer outra entrega.

Onde a [verificação é obrigatória](/docs/product-webhooks/endpoint-verification#required), um endpoint operacional também precisa passar por ela e não recebe nada até lá: escolha **Verify** ao lado dele no console, ou chame `POST /v1/operational-endpoints/{id}/verify`. Se você mudar a URL dele, verifique-o de novo.

Depois de 20 tentativas com falha seguidas, um endpoint operacional é desativado, e enviamos um e-mail ao proprietário do workspace. Os alertas que já estavam na fila para ele esperam e são enviados quando você o ativa de novo (`PATCH /v1/operational-endpoints/{id}` com `{"status": "enabled"}`, ou **Enable** no console); os alertas que surgem enquanto ele está desativado não são enviados a ele.

## Por quanto tempo as entregas são mantidas {#retention}

Os eventos, as entregas e as tentativas deles são mantidos por 90 dias.

## Próximos passos {#next-steps}

- [Verificação de endpoint](/docs/product-webhooks/endpoint-verification) — por que um endpoint correspondente pode não receber nenhuma entrega.
- [Verificação de assinatura](/docs/product-webhooks/signatures) — como verificar cada entrega do seu lado.
- [Visão geral de Webhooks](/docs/product-webhooks) — eventos, endpoints e inscrições.

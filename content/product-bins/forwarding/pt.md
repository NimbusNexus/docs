---
title: "Encaminhamento"
description: "Um bin pode repassar cada requisição que registra para o seu próprio servidor e guardar o que o seu servidor respondeu — o que é enviado, um pipeline que acrescenta a credencial do seu servidor ou remodela a requisição, as retentativas, os limites e o endereço de onde vêm os encaminhamentos."
publishedAt: 2026-10-26
updatedAt: 2026-12-25
kind: concept
---

# Encaminhamento

Dê a um bin uma URL de encaminhamento, e toda requisição que ele registra também é repassada para o seu próprio servidor, tal como chegou ou passando por um [pipeline](#pipeline) que acrescenta a credencial do seu servidor, altera headers, pula requisições ou remodela o corpo. O remetente continua recebendo na hora o `200` do bin. O bin repassa a requisição por conta própria, tenta de novo quando o seu servidor falha e guarda a resposta do seu servidor junto à requisição, para que um só lugar mostre o que um remetente enviou e o que o seu endpoint fez com isso.

## Quem pode encaminhar e para onde {#target}

O encaminhamento está incluído no Starter, no Pro e no Custom. No Free, definir uma URL de encaminhamento tem como resposta `402` `not_entitled`, com `details.feature` `forwarding`.

Um bin encaminha para uma única URL, e essa URL precisa:

- **Ser https**, em qualquer porta. O certificado é verificado em relação ao nome do host da URL.
- **Não ter nome de usuário nem senha.**
- **Estar na internet pública.** Todos os endereços para os quais o host dela resolve precisam ser públicos: um endereço privado, de loopback, link-local ou reservado de outra forma é recusado, assim como um host que não resolve.
- **Não ser nossa.** `nnbin.net`, `nimbusnexus.net` e todos os nomes sob eles são recusados, assim como qualquer nome que resolva para um dos nossos próprios endereços: um bin não pode encaminhar para um bin, nem para os próprios serviços da NimbusNexus.
- **Ter no máximo 2.048 caracteres.**

A URL é verificada quando você a define e de novo antes de cada envio, e cada envio vai só para os endereços que essa verificação encontrou, então uma mudança de DNS nesse meio-tempo não consegue apontá-lo para outro lugar. Os redirecionamentos não são seguidos: uma resposta `3xx` é guardada como a resposta do seu servidor e o encaminhamento conta como enviado, já que um redirecionamento poderia levar a qualquer lugar que a verificação nunca viu.

O caminho e a query de cada requisição são acrescentados à URL de encaminhamento. Com a URL de encaminhamento `https://api.example.com/hooks`, uma requisição para `https://nnbin.net/b/k7xq2mbn9tfa/stripe/events?x=1` vai para `https://api.example.com/hooks/stripe/events?x=1`. Uma requisição para a URL do bin sem nada depois vai para a URL de encaminhamento como você a definiu, e uma query string que a URL de encaminhamento traga vem primeiro.

Defina a URL com **Set up forwarding**, no card **Forwarding** do bin no console, ou com `forward_url` em `PATCH /v1/bins/{id}`:

```bash
curl -X PATCH https://bins.nimbusnexus.net/v1/bins/bin_3f9a1c7e5b2d8f4a6c0e9b17 \
  -H "Authorization: Bearer $BINS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"forward_url": "https://api.example.com/hooks"}'
```

A resposta é o bin, com `forward_url` definido. **Stop forwarding**, no card, ou `"forward_url": null` desliga o encaminhamento. Definir a URL exige a função de membro, ou uma chave com **Read & write**. Uma URL que viola uma das regras acima é recusada com `422`, e a [referência](/docs/product-bins/reference#forwarding) lista cada motivo.

## Verificar a URL antes {#test}

**Send a test**, no card Forwarding, ou `POST /v1/bins/{id}/forward-test` envia agora ao seu servidor um pequeno evento JSON e mostra o que ele respondeu, para que você saiba que a URL funciona antes que o tráfego real dependa dela:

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

O seu servidor recebe um `POST` cujo corpo é `{"type":"request_bins.forward_test","bin":"<slug>","sent_at":"<when>"}`, com `Content-Type: application/json`, `User-Agent: NimbusNexus-Request-Bins (forward test)`, `X-Request-Bins-Request: test` e o `Via` e o `X-Forwarded-Host` que todo encaminhamento leva. `ok` é `true` para uma resposta `2xx` ou `3xx`. Quando nenhuma resposta vem, `answer` é `null` e `error` diz por quê, por exemplo, um timeout. Um bin pode enviar 10 testes por minuto.

## O que é enviado {#sent}

Um encaminhamento é a requisição tal como o bin a registrou, a menos que o [pipeline](#pipeline) do bin a altere:

- **o método**, qualquer que tenha sido;
- **o corpo, byte a byte**;
- **os headers, na ordem em que chegaram**, exceto os listados abaixo, e depois os nossos.

**Descartados**, porque pertencem a uma conexão ou a um salto, e não à requisição: `Connection` e todo header que ele nomeia, `Keep-Alive`, `Proxy-Connection`, `Proxy-Authenticate`, `TE`, `Trailer`, `Transfer-Encoding` e `Upgrade`; `Host`, que passa a ser o do seu servidor, e `Content-Length`, que é contado de novo; e `X-Real-IP`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `CDN-Loop` e todo header `CF-*`, que descrevem um salto anterior; o encaminhamento define os seus próprios `X-Forwarded-Proto` e `X-Forwarded-Host`. O `X-Request-Bins-Request` do próprio remetente também é descartado, para que o que o seu servidor lê seja o nosso.

**Não encaminhadas: as credenciais.** `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie` e `X-Api-Key` nunca saem do bin. A URL de um bin é pública, por isso um bin substitui esses valores por `[redacted]` antes que qualquer coisa seja armazenada, e nada do que um remetente colocou neles é guardado, nem mesmo pelo instante em que um encaminhamento precisaria disso. Os headers de assinatura, como `Stripe-Signature` ou `X-Hub-Signature-256`, não são credenciais e são encaminhados. O corpo não é alterado, então eles continuam passando na verificação, embora uma retentativa possa chegar depois que a tolerância de uma assinatura com timestamp tiver se esgotado. Um servidor que autentica quem o chama com um desses cinco headers recusa as requisições encaminhadas, a menos que o pipeline do bin acrescente a própria credencial do seu servidor com uma [etapa de credencial](#pipeline).

**Acrescentados**, depois dos headers do remetente:

| Header | Valor |
| --- | --- |
| `X-Forwarded-For` | As entradas de `X-Forwarded-For` do próprio remetente, se ele enviou alguma, e depois o endereço do remetente, o `source_ip` da requisição. |
| `Forwarded` | Os elementos de `Forwarded` do próprio remetente, e depois o nosso: `for=<sender>;proto=https;host=nnbin.net`. |
| `Via` | `1.1 nnbin.net`, depois de qualquer `Via` que os próprios proxies do remetente tenham acrescentado. |
| `X-Forwarded-Proto` | `https` |
| `X-Forwarded-Host` | `nnbin.net` |
| `X-Request-Bins-Request` | O `id` da requisição, como `req_8d2e6b1f4a9c3e7d5b0f2a61`, para que os logs do seu servidor levem de volta a ela. |

## Um pipeline antes de cada encaminhamento {#pipeline}

O pipeline de um bin é uma lista curta de etapas que todo encaminhamento executa, em ordem, logo antes de ser enviado. São as etapas declarativas de uma transformação de Webhooks, e nenhuma delas executa código. O pipeline vem junto com o encaminhamento, no Starter, no Pro e no Custom.

| Etapa | O que faz |
| --- | --- |
| **Credential** (`auth`) | Acrescenta a credencial do seu servidor a partir de um [segredo](#secrets) armazenado: um token Bearer, autenticação básica ou uma chave de API em um header, depois de um prefixo como `Token` e um espaço, ou na query string. |
| **Headers** (`headers`) | Define, remove ou renomeia os headers do remetente. Um valor pode ler dados da requisição, como `{{ $meta.bin.label }}`. |
| **Filter** (`filter`) | Encaminha só as requisições que correspondem, ou pula justamente essas. |
| **Remove fields** (`drop`), **Set fields** (`set`), **Reshape the body** (`map`) | Alteram um corpo JSON. |

**As etapas de credencial, de headers e de filtro preservam a assinatura do remetente.** O corpo continua sendo enviado byte a byte, então `Stripe-Signature` e afins continuam passando na verificação. Um filtro só decide se uma requisição é encaminhada.

**Uma etapa que altera o corpo quebra essa assinatura.** O encaminhamento leva então o JSON do pipeline em vez dos bytes que o remetente assinou, e uma assinatura sobre o corpo deixa de passar na verificação. Para salvar um pipeline assim, você precisa confirmar isso antes: no console, em uma caixa de diálogo, e pela API, com `"forward_pipeline_changes_body": true`. Um corpo alterado é enviado como `application/json`, a menos que o pipeline defina um `Content-Type` próprio.

O que as etapas leem:

- **o corpo**, interpretado como JSON. Um corpo que não é JSON, como um envio de formulário, ainda passa pelas etapas de credencial e de headers e por um filtro sobre os headers ou sobre `$meta`, mas uma etapa que lê o corpo faz esse encaminhamento falhar;
- **os headers do remetente**, como o encaminhamento os leva. `Authorization`, `Cookie` e `X-Api-Key` nunca estão entre eles, já que nenhum bin os guarda;
- **`$meta`**: `{"bin": {"id", "label"}, "method", "path", "query", "request_id"}`.

Os headers listados em [Acrescentados](#sent) entram depois do pipeline, e um pipeline não pode defini-los nem removê-los.

### Segredos {#secrets}

Uma etapa de credencial referencia um segredo pelo id dele, nunca pelo valor, então um pipeline lido de volta no console ou na API não contém nenhuma credencial. Armazene um segredo no console, pela lista **Secret** da etapa de credencial, em **New secret…**, ou com `POST /v1/secrets`:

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

- **Somente escrita.** Um segredo é criptografado quando é armazenado, e nenhuma página ou rota volta a mostrar o valor dele. Você pode renomeá-lo ou substituir o valor dele, e todo encaminhamento passa a enviar o novo valor a partir da próxima tentativa.
- **O valor** é ASCII imprimível, com até 4.096 caracteres.
- **Nunca registrado.** Os encaminhamentos de uma requisição mostram o header que uma etapa de credencial acrescentou com o valor mascarado, como `Bearer ••••`. Se a resposta do seu servidor devolver a credencial, a resposta é guardada com ela substituída por `[redacted]`.
- **Mantido enquanto está em uso.** Um segredo que o pipeline de um bin referencia não pode ser excluído: a resposta é `409` `secret_in_use`. Altere o pipeline antes.
- **Para proprietários e admins.** Armazenar um segredo, salvar um pipeline cuja etapa de credencial referencia um segredo e mudar a URL de encaminhamento de um bin cujo pipeline envia um segredo exigem, cada um, a função de proprietário ou de admin, ou uma chave com **Read & write**. Um membro ainda pode retomar um bin assim, interromper o encaminhamento dele ou remover o pipeline dele.

### Definir um pipeline {#pipeline-set}

No card **Forwarding** do bin, **Add a pipeline** abre o editor. Adicione as etapas uma a uma, comece por um template (uma mensagem do Slack, do Discord ou do Microsoft Teams, Keep only these fields ou Drop personal data) ou edite o pipeline inteiro como JSON. **Test on the newest request** mostra o que um encaminhamento da requisição mais nova do bin enviaria, com a credencial mascarada, ou qual etapa pula esse encaminhamento ou o faz falhar. Nada é enviado. Pela API, defina `forward_pipeline` com `PATCH /v1/bins/{id}`:

```bash
curl -X PATCH https://bins.nimbusnexus.net/v1/bins/bin_3f9a1c7e5b2d8f4a6c0e9b17 \
  -H "Authorization: Bearer $BINS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"forward_pipeline": {"version": 1, "steps": [
        {"headers": {"set": {"X-Source": "request-bins"}}},
        {"auth": {"type": "bearer", "secret": "sec_4b7d2e9a1c6f3e8b0d5a7c21"}}
      ]}}'
```

A resposta é o bin. Ele traz `forward_pipeline`, `forward_pipeline_version`, que muda a cada alteração, e `forward_pipeline_changes_body`. `"forward_pipeline": null` remove o pipeline. Um pipeline que nunca poderia rodar é recusado com `422` `invalid_pipeline`, indicando a etapa, o caminho e o motivo; a [referência](/docs/product-bins/reference#pipeline) lista todos os motivos.

`POST /v1/bins/{id}/forward-pipeline/test` executa um pipeline sem salvá-lo. **Send a test** executa o próprio pipeline do bin sobre o evento de teste, então também verifica se o seu servidor aceita a credencial.

### O que um encaminhamento faz com o pipeline {#pipeline-forwards}

| O pipeline | O encaminhamento |
| --- | --- |
| Roda | Enviado normalmente, com os headers do pipeline e depois os nossos. |
| Pula a requisição com um filtro | Não encaminhado, com o motivo `filtered`. Não é tentado de novo e não conta para uma [pausa](#paused). |
| Falha, como quando uma etapa que lê o corpo recebe um corpo que não é JSON, ou quando um segredo não existe mais | Falha na hora. `last_error` é `pipeline_failed: step <index>: <reason>: …`, com a etapa contada a partir de 0, como em `steps`. Não conta para uma [pausa](#paused) e não reinicia as contagens: nada foi enviado, então isso não diz nada sobre o seu servidor. Conta, sim, como uma tentativa em que [nada passou](#failing). |

Cada tentativa executa o pipeline tal como ele está no bin naquele momento e lê de novo os segredos dele, então um segredo substituído passa a ser enviado a partir da próxima tentativa. Os encaminhamentos de uma requisição mostram a versão que rodou, a etapa que pulou o encaminhamento ou o fez falhar, se o corpo foi reescrito e os headers enviados, com a credencial mascarada.

## Entrega e retentativas {#delivery}

O remetente recebe na hora `200` e `{"status":"accepted"}`, como de qualquer bin, faça o seu servidor o que fizer, e nunca vê a resposta do seu servidor. O bin envia o encaminhamento por conta própria, geralmente poucos segundos depois de registrar a requisição.

Uma tentativa termina em timeout quando o seu servidor leva mais de 10 segundos para aceitar a conexão, ou mais de 10 segundos para responder. O que acontece depois depende de como a tentativa terminou:

| A tentativa terminou com | O que acontece |
| --- | --- |
| Uma resposta `2xx` ou `3xx` | Enviado. Um redirecionamento não é seguido. |
| Um erro de conexão, um timeout, `408`, `429` ou um `5xx` | Tentado de novo, até que as tentativas do plano se esgotem. Um `408` ou um `429` não conta para uma [pausa](#paused). |
| Qualquer outro `4xx` | Falha na hora: enviar a mesma requisição de novo não vai mudar um `400` ou um `404`. Não conta para uma [pausa](#paused). |
| Uma URL de encaminhamento que não passa mais nas [verificações](#target) | Falha na hora. |

Uma tentativa que falhou é repetida 30 segundos depois e, em seguida, 2 minutos, 10 minutos e 30 minutos depois de cada tentativa seguinte, até que as tentativas do plano se esgotem: 3 no Starter, então a última vem cerca de dois minutos e meio depois da primeira, e 5 no Pro e no Custom, cerca de 43 minutos depois. Quando uma resposta `408`, `429` ou `5xx` traz `Retry-After` pedindo uma espera maior, o bin espera esse tempo em vez disso, até uma hora.

Antes de cada tentativa, o bin verifica de novo se pode enviar. Um encaminhamento é descartado, como não encaminhado, se o bin tiver sido excluído ou suspenso, o encaminhamento tiver sido interrompido ou [pausado](#paused), o workspace tiver sido suspenso ou o plano não incluir mais o encaminhamento. Cada tentativa vai para a URL que o bin tem naquele momento, então, se você mudar a URL, um encaminhamento que está esperando vai para a nova a partir da próxima tentativa. Se a credencial que o pipeline põe na query string fizer a URL passar de 8.192 caracteres, o encaminhamento falha na hora e não é tentado de novo, e o `last_error` dele começa com `unsendable:`. Para evitar isso, ponha a chave de API em um header, não na query string.

Só são enviadas as requisições que chegam enquanto um bin encaminha: ativar o encaminhamento não envia nada do que o bin registrou antes. Cada requisição é encaminhada separadamente, então uma requisição enviada duas vezes é registrada duas vezes e encaminhada duas vezes. A ordem das requisições não é mantida: uma requisição cujo envio é repetido pode chegar ao seu servidor depois de outra que chegou mais tarde.

## Ver o que aconteceu {#forwards}

No console, abra uma requisição. A seção **Forwarding** dela mostra para onde ela foi e em que situação está (**Queued**, **Sending**, **Sent**, **Retrying**, **Failed** ou **Not forwarded**, com o motivo), as tentativas até agora, o último erro e a resposta do seu servidor: o status, os headers e os primeiros 8 KiB do corpo dela. O card Forwarding do bin mostra o último envio que falhou.

Pela API, `GET /v1/requests/{id}` lista os encaminhamentos da requisição em `forwards`, do mais novo para o mais antigo. Um deles:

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

A [referência](/docs/product-bins/reference#forwards) traz todos os campos, estados e motivos. A resposta do seu servidor é mantida pelo mesmo tempo que a requisição, e excluída com ela. No bin, `forward_last_error` e `forward_last_error_at` dizem o que deu errado no último envio que falhou, como `HTTP 503` ou um timeout, e nunca o que a requisição continha.

## Limites {#limits}

| | Starter | Pro | Custom |
| --- | --- | --- | --- |
| Maior corpo encaminhado | 256 KiB | 1 MiB | 1 MiB |
| Encaminhamentos por minuto, por bin | 60 | 300 | 600 |
| Tentativas por requisição | 3 | 5 | 5 |

- **Um corpo maior é registrado e não é encaminhado**, com o motivo `body_too_large`. O mesmo vale para um corpo acima de 1 MiB em qualquer plano, já que um bin armazena só o primeiro 1 MiB dele ([O que um bin registra](/docs/product-bins/reference#edge-records)).
- **Depois de esgotados os encaminhamentos por minuto de um bin**, os encaminhamentos esperam a sua vez. Nenhum é descartado por causa disso.
- **Um bin mantém no máximo 1.000 encaminhamentos não concluídos**: na fila, sendo enviados ou esperando uma nova tentativa. Uma requisição que chega enquanto ele mantém esse número é registrada e não é encaminhada, com o motivo `queue_full`.
- **A URL de encaminhamento com o caminho e a query de uma requisição acrescentados** precisa caber em 8.192 caracteres, ou a requisição não é encaminhada (`url_too_long`).
- **O encaminhamento não consome requisições à parte.** Uma requisição encaminhada conta uma vez para as requisições do mês, quando é registrada, e as tentativas dela não contam. Uma requisição que o bin não registrou, porque as requisições do mês se esgotaram ou o bin estava suspenso, também não é encaminhada.

## Quando o encaminhamento é pausado {#paused}

Quando o seu servidor continua falhando, o bin para de enviar para ele: depois de 20 tentativas seguidas que falharam, ou depois de uma hora em que todas as tentativas falharam, ele mesmo verifica o seu servidor, e o encaminhamento só é pausado se isso também falhar. Uma tentativa bem-sucedida reinicia as duas contagens.

**O que conta.** Uma tentativa que falhou é uma resposta `5xx`, um timeout, uma conexão que falha, ou uma URL de encaminhamento que não passa mais nas [verificações](#target), inclusive um host que não resolve. **O que não conta:** qualquer resposta `4xx`, inclusive `408` e `429`, porque o seu servidor respondeu e recusou o que recebeu; um pipeline que falha, e uma requisição que o bin não conseguiu enviar como estava, porque nada foi enviado; e uma tentativa que falha porque a resolução de nomes do próprio bin está fora do ar. Nenhuma delas soma às contagens, e nenhuma as reinicia.

**Antes de pausar, o bin verifica o seu servidor.** Ele envia até duas requisições que nenhum remetente escreveu, uma depois da outra, e para na primeira à qual o seu servidor responde com algo abaixo de `500`: um `GET` simples para a URL de encaminhamento como você a definiu, sem o caminho nem a query de uma requisição, sem corpo e sem credencial; e, se esse falhar, o [evento de teste](#test) pelo pipeline do bin, como o **Send a test** o envia. Uma resposta abaixo de `500`, inclusive um `404` ou um `405`, significa que o seu servidor está no ar: o bin não pausa, e as duas contagens são reiniciadas. Ele só pausa se os dois falharem. Se o pipeline descarta o evento ou falha nele, nenhum evento é enviado, e o `GET` decide sozinho. O bin não guarda o que o seu servidor responde a essas duas. Assim, um servidor que responde ao `GET` não é pausado, mesmo que falhe em todos os encaminhamentos: em vez disso, [o bin avisa você](#failing).

**As duas requisições podem aparecer nos logs do seu servidor**, embora ninguém tenha escolhido **Send a test**. Elas levam os headers do teste, `User-Agent: NimbusNexus-Request-Bins (forward test)` e `X-Request-Bins-Request: test`, então você pode distingui-las de um encaminhamento. Um servidor que age diante de um `GET`, como alguns hooks de deploy, age também diante deste.

Enquanto o encaminhamento está pausado, o bin continua registrando, mas não envia nada: cada requisição que chega, e cada encaminhamento que está esperando quando chega a próxima tentativa dele, é marcado como não encaminhado, com o motivo `paused`, e nenhum deles é enviado depois. Um encaminhamento que ainda está esperando quando você retoma é enviado na próxima tentativa dele. O bin mostra quando e por que o encaminhamento foi pausado: **Paused** no card Forwarding dele, e `forward_paused_at` e `forward_paused_reason` (`failed_in_a_row` ou `failing_for_an_hour`) na API.

**O workspace é avisado**, uma vez a cada pausa, da mesma forma que é avisado sobre as requisições do mês: por e-mail, que vai para o proprietário do workspace, a menos que você escolha outro endereço, e por um webhook, se você configurar um. Os dois ficam em **Notifications** no seu console da conta. Retomar não envia nada.

O e-mail, "Request Bins: forwarding was paused on one of your bins", cita o bin, pelo rótulo e pela URL, e o host para o qual ele encaminhava, nunca o caminho nem a query. Ele diz por que o encaminhamento foi pausado, com o último erro, e que o próprio bin verificou o seu servidor e isso também falhou. Ele diz que as requisições continuam sendo registradas, mas nenhuma é encaminhada, então as registradas nesse meio-tempo não serão encaminhadas depois, nem as que estavam esperando, a menos que você retome antes da próxima tentativa delas. No fim, ele explica como retomar.

O tipo de evento do webhook é `bind.forwarding.paused`, e o corpo dele é:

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

`reason` é `failed_in_a_row` ou `failing_for_an_hour`, e `failures` é quantos envios seguidos a pausa contou, o que não é o `failures` de um evento [`bind.forwarding.failing`](#failing). `last_error` é o que deu errado na última tentativa que falhou, tenha ela contado ou não, então pode ser uma resposta `4xx`, como `HTTP 404`, que não está entre os `failures`. `forward_host` é só o host da URL de encaminhamento: um aviso nunca leva o caminho nem a query da URL, que podem conter um segredo.

Para retomar depois que o seu servidor for corrigido, escolha **Resume** no card Forwarding, ou defina `forward_url` de novo com `PATCH /v1/bins/{id}`, com a mesma URL ou uma nova. O encaminhamento recomeça com a próxima requisição que o bin registrar, e **Send a test** mostra se o seu servidor responde.

## Quando nada passa {#failing}

Todos os encaminhamentos de um bin podem falhar sem que ele seja pausado: o seu servidor recusa cada um com um `4xx`, ou falha em cada um enquanto ainda responde a um `GET`, ou o pipeline do bin falha em cada um antes de qualquer coisa ser enviada. O encaminhamento continua: o bin segue registrando requisições e tentando encaminhar cada uma, mas uma requisição cujas tentativas todas falharam não é enviada de novo. Por isso o bin avisa o workspace e não interrompe nada.

**O que ele conta** são tentativas seguidas em que nada passou, seja qual for o motivo: uma resposta `4xx` ou `5xx`, um timeout, uma conexão ou um host que falha, um endereço para o qual o bin não envia, um pipeline que falha, ou uma requisição que ele não conseguiu enviar como estava. Só uma tentativa que falha porque a resolução de nomes do próprio bin está fora do ar não é contada. Uma resposta `2xx` ou `3xx` encerra a contagem, assim como definir ou limpar a URL de encaminhamento ou alterar o pipeline. Uma resposta à verificação do próprio bin, antes de uma pausa, não a encerra.

**O workspace é avisado** quando a contagem chega aos limites de uma pausa: 20 tentativas seguidas, ou uma hora em que nada passou. Ele é avisado uma vez a cada contagem, e no máximo uma vez por dia para cada bin: nenhum segundo aviso chega até que algo tenha passado ou você tenha alterado a URL de encaminhamento ou o pipeline do bin. O aviso vai por e-mail para o proprietário do workspace, a menos que você escolha outro endereço, e por um webhook, se você configurar um, ambos em **Notifications** no seu console da conta. Nenhum é enviado enquanto um bin está [pausado](#paused), que tem o seu próprio aviso, nem quando ele não encaminha mais.

O e-mail, "Request Bins: nothing is getting through from one of your bins", cita o bin, pelo rótulo e pela URL, e o host para o qual ele encaminha, nunca o caminho nem a query. Ele diz desde quando nada passa e quantas tentativas seguidas falharam e, quando consegue dizer, por que a última falhou. Diz que o encaminhamento continua ligado e onde olhar: o card Forwarding do bin, que mostra a última falha, e o **Send a test**, para verificar o seu servidor depois de corrigido. Diz também que o seu servidor pode estar bem se você não espera essas requisições, porque qualquer pessoa que tenha a URL do bin pode enviar para ele, e que **Stop forwarding** desliga o encaminhamento se você não precisa mais dele.

O tipo de evento do webhook é `bind.forwarding.failing`, e o corpo dele é:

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

`failures` é o número de tentativas seguidas em que nada passou. Não é o `failures` de uma pausa, que conta só os envios que contam para uma pausa. `failing_since` é quando a contagem começou, e `last_failure_at` é quando a última tentativa falhou. `last_failure` diz por que ela falhou, e `last_status` é o status com que o seu servidor respondeu, ou `null` quando ele não respondeu. `forward_host` é só o host, e nada do que um remetente ou um pipeline escreveu vai no evento.

| `last_failure` | O que aconteceu |
| --- | --- |
| `refused` | O seu servidor respondeu com um `4xx`. |
| `server_error` | O seu servidor respondeu com um `5xx`. |
| `no_answer` | Um timeout, uma conexão que falhou ou um host que não resolve. |
| `address_refused` | O bin não envia para o endereço que o seu host tem agora. |
| `pipeline_failed` | O pipeline do bin falhou, então nada foi enviado. |
| `unsendable` | A requisição não pôde ser enviada como estava. |

`last_failure` é `null` quando o bin não consegue dizer por quê. Trate-o como uma string aberta e mantenha um caso padrão para um valor que você não conhece.

## De onde vêm os encaminhamentos {#source-address}

Os encaminhamentos e os envios de teste chegam ao seu servidor a partir de `23.247.240.155`, por IPv4, então um servidor cujo host só tem endereços IPv6 não consegue recebê-los. Esse é o endereço hoje, e ele pode mudar: esta página vai avisar antes que isso aconteça. Se o seu servidor só aceita requisições de endereços que conhece, libere este.

## O que o encaminhamento não é {#not}

- **Um proxy.** O remetente recebe o `200` do bin, nunca a resposta do seu servidor, e um bin não pode responder com um status, headers ou corpo escolhidos por você.
- **Reenvio.** Uma requisição registrada não pode ser enviada de novo sob demanda: cada uma é encaminhada uma vez, assim que chega, com as suas retentativas.
- **Distribuição.** Um bin encaminha para uma única URL. Para verificar as assinaturas de um provedor e entregar os webhooks dele a vários endpoints seus, com uma dead-letter queue e reenvio, use uma [fonte de Webhooks](/docs/product-webhooks/sources).

## Próximos passos {#next-steps}

- [Referência de Request Bins](/docs/product-bins/reference#forwarding) — `forward_url`, o envio de teste e todos os campos de um encaminhamento.
- [Visão geral do produto](/docs/product-bins) — o que um bin registra e os limites de cada plano.
- [Fontes de Webhooks](/docs/product-webhooks/sources) — os webhooks de um provedor, verificados e entregues aos seus endpoints.

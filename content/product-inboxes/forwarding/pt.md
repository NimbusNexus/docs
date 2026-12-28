---
title: "Receber encaminhamentos"
description: "Como o seu servidor verifica e trata o que o Inboxes encaminha para ele: a assinatura e como verificá-la, os cabeçalhos, as repetições, as novas tentativas e quais respostas contam como entregues."
publishedAt: 2026-12-28
updatedAt: 2026-12-28
kind: concept
---

# Receber encaminhamentos

Uma caixa de entrada com uma URL de encaminhamento envia cada mensagem que armazena para o seu próprio servidor, como um `POST` com corpo JSON. Esta página é para o servidor que o recebe: como distinguir um encaminhamento verdadeiro de um forjado, como reconhecer uma repetição, quando um encaminhamento é tentado de novo e quais respostas contam como entregues.

> **O encaminhamento ainda não está ligado.** Ele não está disponível em produção. Esta página descreve o que o seu servidor receberá quando estiver. Hoje nada disto pode ser testado com uma caixa de entrada real.

## O que chega {#sent}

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

| Cabeçalho | O que ele carrega |
| --- | --- |
| `X-Inboxes-Timestamp` | A hora em que o encaminhamento foi assinado, em segundos Unix. Faz parte da assinatura. |
| `X-Inboxes-Signature` | `sha256=` e um HMAC-SHA256 em hexadecimal, descrito [abaixo](#signature). |
| `X-Inboxes-Forward` | O id do encaminhamento. É o mesmo em cada tentativa do mesmo encaminhamento, então é o id para [reconhecer uma repetição](#repeats). |
| `X-Inboxes-Message` | O id da mensagem na caixa de entrada, para ler a mensagem inteira pela API. |
| `X-Inboxes-Inbox` | O id da caixa de entrada em que ela chegou. |
| `X-Inboxes-Truncated` | `true`, só quando o texto foi cortado para caber. |

Se a caixa de entrada tem um pipeline, ele pode mudar o corpo, adicionar cabeçalhos e pular mensagens, mas nunca estes cabeçalhos: eles são definidos depois do pipeline, sobre os bytes que realmente são enviados.

## Verificar a assinatura {#signature}

A assinatura mostra que um encaminhamento veio do Inboxes e que ninguém o alterou no caminho. Verifique-a antes de fazer qualquer coisa com o corpo.

O **segredo de assinatura** da caixa de entrada é criado na primeira vez que ela recebe uma URL de encaminhamento, mostrado uma única vez e substituído quando você pede um novo. Ele começa com `fwsec_`. Guarde-o no seu cofre de segredos, não no código-fonte: quem o tem pode forjar encaminhamentos.

A assinatura é montada assim:

1. Pegue a hora de `X-Inboxes-Timestamp`, como o texto que foi enviado.
2. Junte-a, um ponto (`.`) e o corpo exatamente como chegou, byte a byte. Esse é o texto assinado: `<timestamp>.<body>`.
3. Calcule o HMAC-SHA256 do texto assinado com o segredo de assinatura como chave e escreva o resultado em hexadecimal minúsculo.
4. O cabeçalho contém `sha256=` seguido desse hexadecimal.

Por isso, verifique sobre o **corpo bruto**, antes de qualquer análise do JSON: um corpo analisado e escrito de novo não tem os mesmos bytes. Compare em tempo constante e recuse o encaminhamento quando a hora do cabeçalho diferir mais de 5 minutos do relógio do seu servidor, para que uma cópia gravada não possa ser reenviada depois.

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

As duas devolvem `true` ou `false`. Onde as chamar, recuse também um carimbo de hora que não seja em segundos inteiros dentro de 5 minutos de `time.time()` ou `Date.now() / 1000`.

## O mesmo encaminhamento pode chegar duas vezes {#repeats}

Os encaminhamentos são enviados **pelo menos uma vez**. Se o seu servidor responde devagar demais, ou a resposta se perde no caminho, o encaminhamento é enviado de novo, então o seu servidor pode vê-lo duas vezes. As tentativas de um mesmo encaminhamento carregam o mesmo `X-Inboxes-Forward`. Guarde os ids que você já tratou e, quando um voltar, responda `200` e não faça mais nada.

Os encaminhamentos também não ficam em ordem: um que é tentado de novo pode chegar depois de um de uma mensagem que chegou mais tarde.

## Quais respostas contam {#answers}

O seu servidor tem 10 segundos para responder, contados a partir da conexão e de novo a partir da requisição.

| O seu servidor | O que acontece |
| --- | --- |
| Responde `2xx` | Entregue. |
| Responde com um redirecionamento (`3xx`) | Falha na hora e não é tentado de novo. O redirecionamento não é seguido. Defina a URL de encaminhamento como o endereço final. |
| Responde `408`, `429` ou `5xx`, não é alcançado ou estoura o tempo | Tentado de novo, até as tentativas do plano. |
| Responde qualquer outro `4xx` | Falha na hora. Enviar o mesmo encaminhamento de novo não mudaria um `400` nem um `404`. |

Um `Retry-After` em um `408`, `429` ou `5xx` que peça uma espera maior é respeitado, até uma hora.

## Quando é tentado de novo {#retries}

Uma tentativa que falha é repetida 30 segundos depois, depois 2 minutos, 10 minutos e 30 minutos após cada tentativa seguinte, até as tentativas do plano acabarem:

| Plano | Tentativas | Esperas entre elas | A última tentativa chega cerca de |
| --- | --- | --- | --- |
| Starter | 3 | 30 segundos, 2 minutos | 2½ minutos depois da primeira |
| Pro | 5 | 30 segundos, 2 minutos, 10 minutos, 30 minutos | 43 minutos depois da primeira |
| Custom | 5 | igual ao Pro | 43 minutos depois da primeira |

O Free não tem encaminhamento. Depois da última tentativa o encaminhamento continua como falho; a mensagem continua na caixa de entrada.

## Quem define o endereço {#owner}

Só o **proprietário** do workspace pode definir ou mudar a URL de encaminhamento e salvar um pipeline. Quem pode escrever na caixa de entrada pode limpar a URL, remover um pipeline ou retomar uma caixa pausada. Retomar responde `409` `forward_url_changed` se a URL mudou nesse meio-tempo; leia a caixa de novo e tente outra vez. O proprietário recebe um e-mail a cada definição, mudança e limpeza, citando só o host. Quem não pode mudar o endereço vê o host, nunca a URL completa.

## Próximos passos {#next-steps}

- [Inboxes](/docs/product-inboxes) — o que é uma caixa de entrada e o que ela armazena.
- [Webhooks da plataforma](/docs/webhooks) — o mesmo tipo de assinatura, com outros nomes de cabeçalho.

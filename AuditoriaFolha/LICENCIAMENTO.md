# Licença por CNPJ · desenho

Status: proposta, nada implementado. Fica para depois de compilar a `DBTZAUD` e validar a extração e a leitura dos dados com uma base real. Os reforços de segurança estão na seção 11.

## 1. Objetivo e premissas

- Cobrar por grupo de empresas (CNPJ raiz) e por faixa de vidas, sem quebrar a promessa de que **os dados da folha não saem do navegador nem do Protheus**.
- O controle fica na rotina `DBTZAUD`, que é entregue compilada (RPO ou `.ptm`, sem o fonte) e já conhece a empresa. A página só aceita como "licenciado" um pacote que traga uma licença assinada por nós.
- **Limite honesto:** a página é estática. Quem editar o JavaScript consegue pular a verificação. O objetivo é impedir o compartilhamento casual entre empresas e fazer valer o plano contratado. Não é DRM. O cliente-alvo (empresa média ou grande, com compliance e auditoria) não roda cópia adulterada de ferramenta de auditoria, e a licença também dá o que ele precisa: CNPJ e validade no relatório.

## 2. Visão geral

```
 Nosso servidor (Supabase)             Protheus do cliente                    Navegador
 ─────────────────────────             ───────────────────                    ─────────
 chave privada Ed25519
 tabela de licenças
        │  (1) licença assinada (offline)
        │      ou atestado por pacote (online)
        └──────────────────────────────►  U_DBTZAUD
                                           - lê CNPJ (SM0), conta vidas
                                           - calcula SHA-256 de cada CSV
                                           - põe licenca.json no ZIP ────────►  página
                                                                                - chave pública embutida
                                                                                - confere assinatura, CNPJ,
                                                                                  validade, vidas e hashes
                                                                                - modo licenciado / carência /
                                                                                  demonstração
```

Só saem do cliente: CNPJ, competência, número de vidas e os hashes dos arquivos. Nada de nome, CPF ou valor.

## 3. A licença

Um JSON assinado com **Ed25519**. A chave privada fica só no servidor (secret da Edge Function). A chave pública vai embutida no `app.js`.

```json
{
  "tipo": "licenca",
  "id": "LIC-2027-0042",
  "cliente": "Razão Social do Grupo",
  "cnpjRaiz": ["12345678", "87654321"],
  "plano": "profissional",
  "vidasMax": 1500,
  "validoDe": "2027-01-01",
  "validoAte": "2027-12-31",
  "carenciaDias": 30,
  "emitida": "2026-12-15T10:00:00-03:00",
  "v": 1
}
```

Arquivo `licenca.json`: `{ "dados": "<JSON acima em base64url>", "assinatura": "<base64url>" }`. A assinatura cobre os bytes exatos de `dados`, o que evita problema de serialização entre ADVPL e JS.

- **CNPJ raiz (8 dígitos)** cobre todas as filiais do grupo. Grupo com mais de uma raiz lista todas.
- **Vidas** são as matrículas distintas (filial + matrícula) com movimento na SRC/SRD na competência. Num pacote com várias competências, vale a maior.
- A renovação é uma licença nova. Não existe licença "eterna".

## 4. Na rotina DBTZAUD

### 4.1 Mudanças no pacote
- `manifest.json` ganha `cnpj` (`SM0->M0_CGC` de cada filial exportada, numa lista), `cnpjRaiz`, `vidas` por competência e `hashes` (`{"SRA.csv": "<sha256 hex>", ...}`).
- O ZIP ganha `licenca.json` (modo offline) ou `atestado.json` (modo online).

### 4.2 Dois modos

**Online (preferido).** Com o ZIP pronto, a rotina chama `POST /emitir-atestado` com `{licencaId, cnpjRaiz, competenciaDe, competenciaAte, vidas, hashes, versao}`. O servidor confere a licença e devolve um atestado assinado com esses mesmos campos, mais `emitido` e `validoAte` da licença. Como o atestado amarra os hashes, outra empresa não consegue reaproveitá-lo: os CSVs dela têm outro hash.

**Offline (fallback).** Muitos Protheus on-premise não têm saída para a internet. O cliente recebe `licenca.json` e o coloca em `\dbtz_aud\licenca.json` no servidor, ou a rotina importa pela tela de parâmetros. A rotina só copia esse arquivo para o ZIP. É mais fraco: o manifest pode ser editado. Mesmo assim, a pessoa teria que obter a licença de outra empresa **e** forjar o CNPJ.

Ordem: tenta o online (timeout de 10 s). Se falhar, usa o offline. Sem nenhum dos dois, gera o pacote mesmo assim, e a página abre em modo demonstração.

### 4.3 Esboço em ADVPL

```advpl
// Depois do fGerar montar os CSVs, antes do FZip
oManif["cnpjRaiz"] := Left(AllTrim(SM0->M0_CGC), 8)
oManif["vidas"]    := fContaVidas(cDir)          // {"202701": 812, ...}
oManif["hashes"]   := fHashes(cDir, aArqs)

cLic := fAtestadoOnline(oManif)                  // "" se nao conseguir
If Empty(cLic)
	cLic := fLicencaLocal()                      // le \dbtz_aud\licenca.json
EndIf
If !Empty(cLic)
	fGravar(cDir + Iif('"atestado"' $ cLic, "atestado.json", "licenca.json"), cLic)
	aAdd(aArqs, cDir + ...)
EndIf
```

- **Hash:** `SHA256(cTexto, 2)` devolve o hex (conferir na release do cliente). A SRD pode passar do tamanho máximo de string do AppServer. Por isso o hash é calculado em blocos de 1 MB, encadeados: `h := SHA256(h + SHA256(bloco, 2), 2)`. A página faz o mesmo cálculo.
- **HTTP:** `HttpPost` com HTTPS (depende de `[SSLConfigure]` no `appserver.ini`). URL e `licencaId` ficam em parâmetros `MV_DBTZURL` e `MV_DBTZLIC`.
- **Job** (`U_DBTZAUDJ`): mesmo fluxo, sem tela.
- A rotina **não bloqueia** a exportação por falta de licença. Ela só não assina. Assim o diagnóstico de venda (demonstração) usa a mesma rotina.

## 5. Na página

### 5.1 Verificação (em `expandirZips`, junto do manifest)
1. Ler `atestado.json` ou `licenca.json`.
2. Verificar a assinatura com WebCrypto: `crypto.subtle.verify("Ed25519", chavePublica, assinatura, dados)`. Chrome 137+, Firefox 129+ e Safari 17+ suportam. Para navegador antigo, embutir `@noble/ed25519` (~5 KB) como alternativa.
3. Conferir:
   - `cnpjRaiz` do manifest está na licença;
   - a data de geração do pacote está entre `validoDe` e `validoAte` + carência;
   - a maior quantidade de vidas cabe em `vidasMax`, com 10% de tolerância e aviso;
   - no atestado online: o SHA-256 de cada CSV do ZIP bate com `hashes` (mesmo esquema de blocos).
4. Resultado em `estado.licenca = { modo, cliente, plano, validoAte, avisos[] }`.

### 5.2 Modos
| Modo | Quando | O que libera |
|---|---|---|
| **Licenciado** | tudo confere | tudo; o quadro Pacote mostra cliente, plano e validade; o relatório PDF e o Excel saem com "Licenciado para ..." |
| **Carência** | vencida há até 30 dias, ou vidas acima do plano | tudo, com faixa amarela e o motivo |
| **Demonstração** | sem licença, assinatura inválida, CNPJ fora, hash divergente, ou CSV/XML subido à mão | auditoria completa até 30 vidas; acima disso, mostra o resumo e a quantidade de divergências por tipo, mas esconde o detalhe por funcionário, o PDF e o Excel |

O upload manual (Consulta Genérica) continua existindo como porta de entrada para a venda. Assim, a pessoa vê que **há** divergências antes de comprar.

### 5.3 Outros pontos
- O histórico local passa a guardar o `id` da licença usada.
- O "Reportar problema" inclui o `id` da licença, sem os dados.
- Minificar o `app.js` no deploy dificulta a edição casual. Não é proteção.

## 6. Servidor (Supabase)

Tabelas:
- `clientes` (id, razão social, contato comercial)
- `licencas` (id, cliente_id, cnpj_raiz[], plano, vidas_max, valido_de, valido_ate, carencia_dias, revogada, criada_em)
- `atestados` (id, licenca_id, cnpj_raiz, competencia_de, competencia_ate, vidas, hashes jsonb, emitido_em, ip). Serve para auditoria de uso e para conversa de upgrade de plano. **Não guarda nada da folha além disso.**

Edge Functions:
- `emitir-atestado`: valida a licença (ativa, não revogada, dentro da validade, CNPJ raiz confere), grava em `atestados`, assina e devolve. Tem limite de requisições por licença.
- `emitir-licenca` (admin, protegida): gera o `licenca.json` offline. No começo, pode ser um script local que lê a tabela e assina.

Chaves: um par Ed25519 por geração (`kid` no JSON). A página aceita uma lista de chaves públicas, o que permite trocar a chave sem invalidar as licenças vigentes.

## 7. O que sai do cliente

| Dado | Online | Offline |
|---|---|---|
| CNPJ raiz, competência, nº de vidas | sim | não |
| SHA-256 dos CSVs (irreversível) | sim | não |
| Nomes, CPF, salários, verbas | **nunca** | **nunca** |
| Usuário do Protheus que gerou | não (fica só no manifest, dentro do ZIP) | não |

Esse quadro entra no termo de uso e na página comercial.

## 8. Ataques e respostas

| Tentativa | Resultado |
|---|---|
| Empresa B usa o ZIP com atestado da empresa A | os hashes não batem com os CSVs de B → demonstração |
| Empresa B copia o `licenca.json` offline de A | o CNPJ raiz de B não está na licença → demonstração |
| B copia a licença de A e edita o CNPJ no manifest | passa (é o ponto fraco do offline); mitigação: o relatório sai com "Licenciado para A", e o modo online é o recomendado |
| Editar o JS para pular a verificação | passa; fora do escopo (ver premissas) |
| Licença vencida | carência de 30 dias, depois demonstração |
| Cliente cresce acima do plano | carência com aviso; o log de `atestados` mostra o crescimento para a renovação |

## 9. Etapas

1. **Página:** verificação da assinatura, modos e quadro da licença, com uma licença de teste assinada por um script local. Sem servidor ainda.
2. **Rotina:** CNPJ, vidas e hashes no manifest; cópia do `licenca.json` offline.
3. **Servidor:** tabelas, `emitir-atestado`, script de emissão de licença.
4. **Rotina:** modo online com fallback.
5. Termo de uso, quadro de privacidade e página de planos.

As etapas 1 e 2 já bastam para vender: a licença offline funciona sem servidor.

## 10. Decisões em aberto

- Limite do modo demonstração: 30 vidas? Só o resumo acima disso?
- Tolerância de vidas (10%?) e duração da carência (30 dias?).
- Uma licença por grupo econômico ou por CNPJ raiz (preço por raiz adicional)?
- Parceiros e consultorias: licença própria que atende vários CNPJs (`cnpjRaiz: ["*"]` com limite de clientes por mês contado em `atestados`)?

## 11. Reforços de segurança (guardados para depois)

A licença das seções 3 a 5 só impede o compartilhamento casual: quem editar o JS pula a verificação. Para ir além, o pirata precisa ficar sem algo que só o cliente pagante tem. As opções abaixo vão da mais simples à mais forte.

### 11.1 Código de autenticidade no relatório
- Ao gerar o PDF ou o Excel, a página calcula o SHA-256 do arquivo e manda **só o hash** ao servidor, junto com o atestado. O servidor grava hash, data e licença numa tabela `relatorios` e devolve um código curto (ex.: `DBTZ-7F3K-92QX`), que sai no rodapé.
- `dbtz.com.br/verificar`: a pessoa sobe o PDF, a página calcula o hash localmente e consulta o servidor, que responde se é autêntico, de qual empresa é e de quando.
- Efeito: cópia pirata roda, mas o relatório sai sem código válido. Também vira argumento de venda, como prova de que a conferência foi feita naquela data.
- Custo baixo; nenhum dado da folha sai do navegador.

### 11.2 Tabelas legais assinadas
- As tabelas de INSS, IRRF, salário-família, a redução da Lei 15.270 e as cotas passam a vir assinadas (Ed25519), no atestado ou na licença, com vigência.
- A edição em Parâmetros fica travada fora do modo licenciado; no licenciado, a edição manual aparece marcada no relatório.
- Efeito: cópia pirata fica desatualizada na virada do ano. É o que mais protege na prática.
- Custo baixo.

### 11.3 Motor de cálculo cifrado
- O `calc.js` é distribuído cifrado com AES-GCM, e a chave de cada versão só vem do servidor junto com o atestado online. Opcional: compilar o motor para WebAssembly.
- Efeito: sem licença não há cálculo. Para piratear, alguém com licença precisa extrair a chave da memória, e ela muda a cada versão.
- Custo médio; exige que a página (não o Protheus) tenha internet.

### 11.4 Cálculo no servidor com dados pseudonimizados
- A página troca nome, CPF e matrícula por códigos aleatórios, envia só verbas e valores, recebe o resultado e desfaz a troca localmente.
- Efeito: o algoritmo nunca é distribuído. É a única proteção forte de verdade.
- Contra: quebra a promessa de que "nada sai do navegador". Pela LGPD, dado pseudonimizado continua sendo pessoal, então a DBTZ vira operadora e precisa de contrato de tratamento. Tem custo de infraestrutura.
- Só como uma eventual "versão nuvem" separada.

### Ordem recomendada
1. 11.1 + 11.2 junto com as etapas 3 e 4 da seção 9 (servidor e modo online).
2. 11.3 quando houver clientes pagantes.
3. 11.4 só se aparecer pirataria de verdade.

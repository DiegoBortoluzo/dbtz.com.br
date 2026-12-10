# Auditoria de Folha · Protheus

Página estática em `dbtz.com.br/AuditoriaFolha/`. Confere INSS, IRRF e FGTS da folha mensal (SRC) recalculando a partir das verbas e incidências da SRV.

**Privacidade:** tudo roda no navegador. Nenhum arquivo é enviado a servidor; só os parâmetros (códigos de verba e tabelas legais) ficam salvos no `localStorage`.

## Arquivos
| Tabela | Uso | Campos usados |
|---|---|---|
| SRC | SRC ou SRD | RC_FILIAL, RC_MAT, RC_PD, RC_VALOR, RC_HORAS, RC_PERIODO ou RC_DATA, RC_ROTEIR |
| SRD | SRC ou SRD | RD_FILIAL, RD_MAT, RD_PD, RD_VALOR, RD_HORAS, RD_PERIODO ou RD_DATARQ, RD_ROTEIR, RD_TIPO2 "Origem" (meses fechados; histórico da 1ª parcela do 13º) |
| SRV | obrigatória | RV_FILIAL, RV_COD, RV_DESC, RV_TIPOCOD (1 prov, 2 desc, 3/4 base), RV_INSS, RV_IR, RV_FGTS, RV_CODFOL, "Ref. a Férias", "Ref. a 13º", "Média 13º", "Tipo Verba" (horas/dias/valor), "Percentual" |
| SRA | obrigatória | RA_FILIAL, RA_MAT, RA_NOME, RA_CIC, RA_DEPIR, RA_SITFOLH, RA_DEMISSA, RA_CATEFD (103 = aprendiz, FGTS 2%), RA_SALARIO, RA_CATFUNC, RA_HRSMES |
| SRB | opcional | RB_FILIAL, RB_MAT, RB_TIPIR (confere com RA_DEPIR) |
| SRR | opcional | RR_FILIAL, RR_MAT, RR_PD, RR_VALOR, RR_PERIODO ou RR_DATA, RR_ROTEIR (férias do mês e do mês anterior; rescisão marca "atenção") |
| SR8 | opcional (13º) | R8_FILIAL, R8_MAT, R8_DATAINI, R8_DATAFIM ou R8_DURACAO, R8_TIPOAFA (afastamentos que tiram avos) |
| SR3 | opcional (13º) | R3_FILIAL, R3_MAT, R3_DATA, R3_VALOR, R3_PD (salário de referência pelo histórico) |
| SRF | próxima versão | — |

O cabeçalho pode ter o nome do campo (`RA_NOME`) ou a descrição do SX3 ("Nome"), como na Consulta Genérica. Com descrição, a tabela é identificada pelo nome do arquivo (se contiver SRA, SRC...) ou pelas colunas, e as colunas são ligadas aos campos por títulos usuais; o botão **Colunas** de cada arquivo permite conferir e corrigir, e o mapa fica salvo no navegador para o mesmo cabeçalho. Combos exportados como texto ("Sim", "1-Provento", "Demitido", "01 - Matriz") são entendidos. Separador (; , tab |), codificação (UTF-8 ou ANSI), decimal (vírgula ou ponto) e datas (AAAAMMDD, DD/MM/AAAA) são detectados.

**Formato recomendado: XML** (Consulta Genérica › exportar XML). É a planilha XML do Excel 2003: cada célula vem tipada (texto, número, data), então zeros à esquerda (filial 01, matrícula 000004), decimais e datas chegam intactos, e o nome da tabela vem no arquivo. CSV também funciona, mas **não abra nem salve o CSV no Excel** antes de subir: o Excel tira zeros à esquerda e troca datas (ex.: "Jan-26"). O XML é maior (a SRD real tem ~36 MB contra ~1 MB do CSV), mas é lido em poucos segundos.

## Pacote ZIP (rotina U_DBTZAUD)
O fonte [protheus/DBTZAUD.prw](protheus/DBTZAUD.prw) exporta todas as tabelas de uma vez. Ele só faz SELECT e não grava nada nas tabelas do sistema. Compile no RPO (ou gere um `.ptm` pelo TDS/VS Code para o cliente aplicar) e coloque `U_DBTZAUD` no menu do SIGAGPE.
- **Parâmetros:** filial de/até, competência de/até (AAAAMM), pasta de destino na máquina do usuário e "exportar todos os campos" (desligado por padrão).
- **Janela de dados:** de dezembro do ano anterior à competência inicial até a competência final. Assim vêm o mês anterior (inclusive para janeiro), a 1ª parcela do 13º, as férias do mês anterior e as rescisões do ano. SRA traz ativos e desligados na janela; SR8, afastamentos que cruzam a janela; SR3, o histórico até o fim da janela; SRC, SRV, SRB e SRF, tudo das filiais.
- **Filial:** o filtro respeita o compartilhamento de cada tabela (xFilial), então a SRV compartilhada vem inteira.
- **Campos:** só os que o auditor usa, o que reduz dados pessoais. Os que não existem na release do cliente são pulados e listados no `manifest.json`.
- **Formato:** um CSV por tabela, com o nome do campo no cabeçalho, `;`, ponto decimal, datas AAAAMMDD e combos com o código gravado. Junto vai o `manifest.json` (empresa, competências, data de geração, release, banco, linhas e campos ausentes por tabela).
- **Acessos do usuário:** o pacote traz só o que o usuário que o gera pode ver no Protheus, conforme o Configurador:
  - **Filiais:** as permitidas ao usuário (`fValidFil`), dentro do intervalo informado.
  - **Funcionários:** a restrição de acesso do usuário para a SRA (`ChkRH`), aplicada também às tabelas filhas (SRB, SRC, SRD, SRR, SR8, SR3, SRF) pela matrícula.
  - **Campos:** fica de fora o campo com nível (`X3_NIVEL`) acima do nível do usuário e, com a LGPD ativa, o dado pessoal ou sensível a que ele não tem acesso (`FwProtectedDataUtil`). Sem acesso à filial ou à matrícula, a tabela não é exportada.
  - **Sem usuário identificado** (job sem login) ou sem as funções de acesso do SIGAGPE no RPO, a rotina não exporta nada.
  - O `manifest.json` registra quem gerou, as filiais permitidas, se havia restrição de funcionários e, por tabela, os campos e a quantidade de registros que ficaram de fora.
- **Saída:** o ZIP é montado em `\dbtz_aud\` no servidor e copiado para a pasta escolhida. Pelo Schedule do Configurador, use `U_DBTZAUDJ`: os acessos são os do usuário do agendamento, a competência é a do mês anterior e o ZIP fica no servidor.

Na página, arraste o ZIP: cada tabela é carregada como se fosse um arquivo separado, e o quadro **Pacote** mostra empresa, competência, quem gerou, as restrições de acesso e o que não veio. Sem a coluna de CPF, PIS ou nascimento (por exemplo, por falta de acesso), as conferências desses campos na aba Cadastro ficam de fora em vez de acusar "não informado". O ZIP é aberto no navegador (deflate nativo); ZIP64 e ZIP com senha não são aceitos.

## Regras do recálculo
- **Base INSS / FGTS:** proventos (tipo 1) com incidência − descontos (tipo 2) com incidência. Verbas de base (3/4) não somam; são mostradas como "base Protheus" para comparação.
- **INSS:** progressivo por faixa, limitado ao teto.
- **IRRF:** rendimento tributável − maior entre (INSS descontado + dependentes + pensão) e o desconto simplificado; tabela progressiva; redução da Lei 15.270/2025 sobre o rendimento tributável.
- **FGTS:** 8% (2% para aprendiz).
- Verbas de INSS/IRRF/FGTS calculadas pelo Protheus são achadas pelo RV_CODFOL (padrão 0064, 0066, 0018) ou por códigos informados em Parâmetros.
- **Férias no mês:** o INSS do mês é conferido sobre salário + férias (INSS 0064 + INSS férias 0065). O IR das férias é à parte: verbas com "Ref. a Férias = Sim" (ou IDs 0072/0073/0077/0078, ou que estejam na SRR FER do mês) saem do rendimento do IR da folha, inclusive o desconto "férias pagas mês anterior".
- **Férias do mês seguinte** (IDs 0073/0078) pagas na SRR do mês anterior entram na base de INSS/FGTS da competência atual, salvo se a folha já trouxer a compensação (ID 0164).
- **13º dentro da folha mensal** (ex.: 1ª parcela paga com as férias, "Ref. a 13º = Sim") é conferido à parte, fora das bases do mês.
- **Origem do lançamento** (coluna "Origem", RC/RD_TIPO2): se a verba de IR não tem origem C (calculado), o IRRF fica como "atenção" e não "divergente", porque o valor foi lançado/gerado fora do cálculo.
- **Diagnóstico do IRRF:** quando diverge, o sistema testa hipóteses (simplificado x deduções legais, sem a redução da Lei 15.270, outro nº de dependentes) e diz no alerta qual reproduz o valor do Protheus.

## SRC x SRD
Cada período aparece no filtro com a origem. Se o período existir na SRC (aberto), usa a SRC; senão, a SRD. Os dois nunca são somados no mesmo período.

## 13º salário (2ª parcela, roteiro 132)
Selecione "Cálculo: 13º salário · 2ª parcela" (abre sozinho se a SRC só tiver o roteiro 132).
- **INSS 13º:** progressivo sobre o 13º sozinho (não soma ao salário do mês).
- **IRRF 13º:** tributação exclusiva: 13º − INSS 13º − dependentes − pensão (ou desconto simplificado, parametrizável), tabela mensal e redução da Lei 15.270 sobre o valor do 13º.
- **FGTS 13º:** 8% sobre (13º total − 1ª parcela), porque o FGTS da 1ª parcela já foi depositado no mês do pagamento.
- **1ª parcela com a SRD:** a verba de desconto da 1ª parcela pode ter incidência de FGTS; nesse caso ela já reduz a base e não é abatida de novo.
- **1ª parcela paga (detalhe):** soma o que foi pago no ano (roteiro 131 e/ou junto com as férias, verba de provento "1A PARCELA 13...") e compara com o desconto na 2ª parcela; avisa se diferir ou se houver mais de um pagamento. O FGTS recalculado abate o valor efetivamente pago. SRR/SRC só entram para períodos que não estão na SRD.
- As verbas do 13º são achadas pela descrição na SRV (ex.: "INSS 13 SALARIO", "1A PARCELA 13 SALARIO") pelos IDs de cálculo padrão (INSS 0070, IR 0071, FGTS 0109, bases 0019/0020/0027/0108, desconto 1ª parcela 0183, 1ª parcela paga 0022) ou pelos códigos informados em Parâmetros › Verbas do 13º. O quadro "Verbas identificadas" mostra o que foi usado.

## Cadastro de verbas × eSocial (quadro no resultado)
Para as verbas com lançamento nos arquivos, compara as incidências da folha (INSS, IR, FGTS da SRV) com os códigos de incidência do eSocial (Cd.Inc.CP, Cd.Inc.IRRF, Cd.Inc.FGTS). Exporte a SRV com essas colunas.
- Divergente: a folha incide e o código eSocial não é base (ou o contrário). Como a DCTFWeb e o FGTS Digital vêm do eSocial, a guia deixa de bater com a folha.
- Em desconto que reduz a base do IR (previdência privada, INSS), o código esperado é de dedução (41 a 48).
- Pontos de natureza (informativos): prêmio/gratificação com incidência (art. 457 da CLT), desconto de multa/dano (art. 462) e ajuda de custo/diárias com incidência.

## Cadastro e limites legais (aba "Cadastro")
Por funcionário:
- CPF e PIS com dígito verificador inválido ou ausente.
- Idade:
  - aprendiz fora de 14 a 24 anos;
  - empregado com menos de 16 anos;
  - menor de 18 com adicional noturno, periculosidade ou insalubridade.
- Aprendiz com hora extra (art. 432).
- Desligado com movimento depois do desligamento.
- Salário abaixo do mínimo proporcional à jornada (RA_HRSMES ÷ 220).
- Dependente de IR "até 21" ou "até 24 anos" acima da idade (SRB).
- Salário-família:
  - pago sem direito, com valor diferente de dependentes × cota, ou com possível direito não pago;
  - valores de 2026: cota de R$ 67,54 e limite de R$ 1.980,38 (Portaria MPS/MF 13/2026), editáveis em Parâmetros.
- Consignado acima da margem (35% da remuneração disponível, editável).
- Vale-transporte acima de 6% do salário básico.

## Férias e rescisões (quadro no resultado)
- **Prazo de concessão (SRF):** período aquisitivo "Ativo" já completo, cujo prazo de concessão (12 meses após o fim) venceu (férias em dobro, art. 137) ou vence em até 90 dias. Também aponta programação marcada para depois do prazo. Só empregados (categoria eSocial 1xx).
- **Férias pagas no mês (SRR roteiro FER):**
  - 1/3 sobre as férias e sobre o abono;
  - abono de no máximo 10 dias;
  - prazo de pagamento até 2 dias antes do início (art. 145), conferido só com a SR8.
- **Rescisões do ano (SRR roteiro RES):**
  - pagamento em até 10 dias do desligamento (art. 477);
  - aviso prévio proporcional de 30 + 3 dias por ano completo, até 90 (Lei 12.506);
  - avos do 13º proporcional e da projeção do aviso;
  - férias proporcionais pela data-base da SRF;
  - 1/3 das férias.

## Folha × eSocial (aba "eSocial")
Suba os XMLs de retorno do eSocial com os totalizadores por trabalhador: **S-5001** (bases e contribuição do segurado) e **S-5003** (bases do FGTS). Podem ser vários arquivos, que se somam; o mesmo evento repetido não conta em dobro. O cruzamento é por CPF e período (AAAA-MM; no 13º, a apuração anual):
- Base de INSS sem teto (0013+0014 do Protheus) × soma das bases infoBaseCS do S-5001.
- INSS descontado × vrDescSeg.
- Base de FGTS mensal (tpValor 11; no 13º, 12) × remFGTS do S-5003.
- Funcionário sem evento, e CPF que está no eSocial e não na folha.

Os códigos tpValor seguem o leiaute S-1.2. Valide com os primeiros arquivos reais.

## Relatório, Excel e histórico
- **Relatório PDF:** abre uma página com o resumo, os totais das guias e as divergências de cada seção, pronta para imprimir ou salvar em PDF.
- **Excel completo:** arquivo .xls com abas Resumo, Funcionários, Guias, Percentuais, Verbas × eSocial, Prazo de férias, Rescisões, Férias do mês, Lançamentos por verba e Mudanças coletivas.
- **Histórico:** cada auditoria grava no navegador só os totais (período, modo, filial, diferenças, guias, quantidade de divergências), sem nomes nem CPFs. Fica no quadro "Histórico de auditorias", com botão para apagar.

## Lançamentos fora do cálculo (aba "Lançamentos manuais")
Lista tudo o que não foi calculado pela folha, pela coluna Origem do movimento (RC_TIPO2 / RD_TIPO2). Inclua essa coluna na exportação.
- **I (informado/digitado):** sempre aparece. Em verba de imposto (INSS/IRRF) ou de base (tipo 3/4, INSS/FGTS/IR, encargos), fica **divergente**; nas demais, **atenção**.
- **G (gerado por outra rotina):** lançamentos fixos, plano de saúde, consignado e integrações. É informativo, salvo em verba de IR/INSS (ex.: as correções de IR lançadas em junho), que pede atenção.
- **K, F, P, S, R (férias, 13º, rescisão):** rotinas padrão, informativas.
- Quadro por verba e origem com quantidade de funcionários e valor. As origens manuais, as rotinas padrão e verbas sensíveis extras são ajustáveis em Parâmetros.
- Os nomes das origens foram inferidos dos dados; confirme o combo do campo RC_TIPO2 na sua base.

## Comparação com o mês anterior (aba "Mês anterior", folha mensal)
Compara o movimento do período com o do mês anterior (SRC/SRD, mesmos roteiros e filial):
- **Por funcionário:** verbas novas, verbas que deixaram de ser pagas e valores que mudaram ao mesmo tempo acima do % e do valor mínimo (padrão 10% e R$ 50; em Parâmetros), com a referência (horas/dias) antes e depois. Também mostra a variação do líquido (proventos − descontos), e líquido zerado ou negativo fica divergente.
- **Fica de fora:** INSS e IRRF (já recalculados) e as verbas listadas em Parâmetros.
- **Informativas (não pesam no status):** verbas de férias e 13º, salário com dias reduzidos em mês de férias e todas as verbas de quem foi desligado no mês.
- **Quadro de mudanças coletivas:** verbas que mudaram para vários funcionários ao mesmo tempo (ex.: prêmio pago a todos, reajuste do plano de saúde), com o total antes e depois. Explica picos de totais como o de uma DCTFWeb.
- **Sem folha neste mês:** quem tinha folha no mês anterior e não tem neste (desligado ou não) e ativos no cadastro sem folha nos dois meses. Contribuinte individual (categoria eSocial 7xx) não fica marcado para conferir.
- Para comparar janeiro, suba a SRD com dezembro do ano anterior.
 (aba "Verbas por referência", folha mensal)
Recalcula cada verba que tem quantidade (horas/dias) ou percentual e compara com o valor do Protheus:
- **Salário (0031):** salário ÷ 30 × dias (ou horas × salário-hora quando a referência passa de 31). O salário vem da SR3 vigente no mês; sem SR3, do salário atual da SRA (fica "atenção" se não bater).
- **Faltas (0054, 0242) e atrasos (0055, 0243):** (salário + adicionais que integram) ÷ 30 × dias; horas × salário-hora.
- **Horas extras:** horas × salário-hora × percentual da verba (RV_PERC 150 = 50%; sem percentual, o da descrição). Identificadas pelo campo "Hora Extra" da SRV ou pela descrição.
- **Adicional noturno:** horas × salário-hora × 20% (ou RV_PERC).
- **Salário-hora:** (salário + verbas com "Incorp. Sal." = Sim, ex.: periculosidade) ÷ horas mensais (RA_HRSMES), como manda a Súmula 264 do TST.
- **DSR sobre horas extras (0035):** soma das verbas com "DSR H.Extra" = Sim ÷ dias úteis × domingos e feriados. Feriados nacionais (incluindo Sexta-feira Santa) já entram; estaduais/municipais em Parâmetros. Diferença aqui fica "atenção" (pode faltar feriado local).
- **Periculosidade:** 30% (ou RV_PERC) do salário. **Insalubridade:** percentual sobre o salário mínimo (ou sobre o salário, se "Base Cálculo" = Salário Base); fica "atenção" porque convenções usam piso.
- **Adicional por tempo de serviço (ATS):** períodos completos desde a admissão (anuênio, biênio, triênio, quadriênio, quinquênio, pela descrição) × % por período. O % vem de Parâmetros ou da conta reversa quando 3+ funcionários recebem a verba; com menos, fica "não conferido".
- Não conferidas: verbas de 13º, férias, abono, rescisão e diferenças (têm regras próprias).

## INSS parte empresa (aba "INSS empresa")
- Verbas do Protheus pelo ID de cálculo: INSS empresa 0148, terceiros 0149, RAT/FAP 0150 (editáveis em Parâmetros). Salário-família (0034) e salário-maternidade (0040, 0407) são somados como deduções.
- **Base:** remuneração com incidência de INSS, sem teto (inclui férias e o 13º pago na folha ou na rescisão). Base do Protheus para comparação: 0013 + 0014 (+ 0019 + 0020).
- **Percentuais (conta reversa):** sem parâmetro, o esperado é o percentual praticado na folha, ou seja, o mais frequente no centro de custo (RC/RD_CC; na falta, RA_CC) e, se não houver, na filial. Quem foge dele fica divergente, com o percentual aplicado e o esperado no alerta. O quadro "Percentuais praticados" mostra a conta reversa por filial e CC; o link "Fixar os percentuais" grava as regras.
- **Regras em Parâmetros:** `filial;cc;%empresa;%RAT ajustado;%terceiros` (`*` = qualquer; a mais específica vence). Ex.: `*;*;20;1;5,8` e `01;150;20;2;5,8`. Contribuinte individual (categoria eSocial 7xx) forma grupo próprio.
- Carga da RCC/CTT (percentuais cadastrados no Protheus) fica para uma próxima versão; enquanto isso, a conta reversa + regras cobrem lotações com percentual diferente.

## Totais da competência (DCTFWeb / FGTS Digital)
Para o período selecionado, soma por filial todos os roteiros da SRC/SRD (folha, 1ª parcela, 13º) e as rescisões da SRR que não estão no histórico (férias da SRR não entram: já estão na folha).
- **DCTFWeb mensal:** segurados (INSS descontado 0064+0065+0070) + INSS empresa + RAT/FAP + terceiros − salário-família − salário-maternidade.
- **DCTFWeb do 13º (anual):** o mesmo para o roteiro 132.
- **FGTS Digital:** FGTS mensal e do 13º (0018 + 0109). FGTS rescisório (0119 + 0214) e multa de 40% (0120) aparecem à parte (guia própria).
- Digite os valores do eCAC e do FGTS Digital para ver a diferença (não ficam salvos).

## Valor do 13º (aba "Valor do 13º", modo 13º)
Confere o valor da verba do 13º (ID 0024), não só os impostos.
- **Salário de referência:** último salário da SR3 até dezembro; sem SR3, o salário atual da SRA. Horista = salário-hora × horas mensais; diarista = × 30. Se o salário pago (30 dias) no último mês da SRD for diferente do cadastro, avisa.
- **Avos:** mês com 15 dias ou mais de trabalho dentro do contrato (admissão/desligamento) gera 1/12. Descontam: faltas lançadas na folha (IDs 0054 e 0242 em dias; 0203 vai para o mês anterior) e afastamentos da SR8. Doença/acidente: os 15 primeiros dias (pagos pela empresa) contam; o resto desconta. A classificação dos tipos de afastamento é pela descrição ou pelos códigos em Parâmetros; tipo sem classificação gera "atenção".
- **Sem SR8:** meses sem folha ou com salário pago com menos de 15 dias são sinalizados como possível afastamento (status "atenção"), sem descontar avo.
- **Avos do Protheus:** lidos do campo de horas da verba 0024. Divergência de avos ou de salário implícito (valor ÷ avos × 12) gera alerta explicando a diferença.
- **Médias:** verbas com "Média 13º = Sim" pagas na folha (FOL) de janeiro a novembro (ou dezembro), divididas pelos meses trabalhados (ou por 12). Verba em horas: média de horas × salário-hora × (percentual da verba). Comparadas com as verbas 0123/0124. Como as regras de média variam, diferença só em médias fica "atenção".
- Outras verbas de 13º do roteiro (ATS 13º, periculosidade 13º...) aparecem no detalhe, sem conferência.
- Os mapas de colunas salvos no navegador são completados automaticamente com campos novos.

## Estrutura
- `index.html`, `style.css`
- `js/calc.js`: motor de cálculo (sem DOM, testável no Node)
- `js/csv.js`: leitura de CSV e identificação da tabela
- `js/exemplo.js`: folha fictícia com erros plantados (botão "Carregar exemplo")
- `js/app.js`: interface
- `amostras/`: CSVs reais para teste local (ignorada pelo git)

## Reportar problema
O botão **Reportar problema** (no topo, e dentro do detalhe de cada funcionário) gera um arquivo `.json` para reproduzir o caso. O arquivo leva:
- a descrição, o tipo do problema e o contato, se informado;
- o período, o modo, os roteiros e os parâmetros;
- as colunas e o mapeamento de cada arquivo carregado (sem o conteúdo);
- o resumo da auditoria;
- os erros técnicos registrados na sessão;
- o resultado e o movimento dos funcionários indicados.

Anonimização (LGPD):
- **Removidos:** nomes, endereço, telefone, e-mail, documentos, dados bancários e colunas fora do dicionário do Protheus.
- **CPF e PIS:** trocados por números fictícios válidos. O mesmo CPF fictício é usado no eSocial, para o cruzamento continuar funcionando.
- **Data de nascimento:** só ano e mês.
- **Matrícula:** vira F001, F002… (opcionalmente fica a real).
- **Valores das verbas:** mantidos, porque são necessários para refazer o cálculo.

O conteúdo pode ser conferido na própria tela antes do envio. Nada é enviado automaticamente: "Baixar e abrir e-mail" baixa o arquivo e abre o e-mail para o suporte, e você anexa o arquivo.

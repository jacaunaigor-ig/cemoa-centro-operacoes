# Metodologia de Risco (IRE / IRG)

A metodologia de priorização e cálculo de risco do CEMOA estrutura os índices municipais na aba **Gestão de Risco** (`/risco`). A formulação analítica foi portada para TypeScript (`lib/metodologia.ts`) e é servida via endpoint `/api/risco` (`lib/metodologia-build.ts`).

## Componentes da Metodologia

O cálculo combina índices estruturais, fatores contextuais e fatores dinâmicos de alerta.

### 1. Índice de Vulnerabilidade Municipal (IVM)

O IVM expressa a vulnerabilidade intrínseca de cada município em quatro classes:

| Classe | Denominação | Faixa do IVM |
| --- | --- | --- |
| D | Muito Alta | ≥ 19,0 |
| C | Alta | 15,0 a 18,9 |
| B | Média | 10,0 a 14,9 |
| A | Baixa | 0,0 a 9,9 |

### 2. Índice de Risco por Evento (IRE)

O IRE quantifica a severidade do risco em seis tipologias de desastres: Estiagem, Inundação, Incêndio/QAr, Erosão, Movimento de Massa e Chuvas Intensas.

A formulação matemática para cada evento segue a expressão:

```text
IRE(evento) = ((IVM + Ameaça) × FS × FE × FA) + Agravo ponderado
```

O Fator de Alerta multiplica apenas a dinâmica atual (vulnerabilidade, ameaça, sensibilidade e exposição). O agravo entra como parcela aditiva externa. Na vazante, com FA = 0,30, o IRE de inundação permanece Baixo em todo o estado: o alerta prevalece e a estiagem segue como o desastre gradual predominante. O histórico de decretos só ordena o ranking dentro dessa faixa baixa.

O valor resultante de cada IRE é limitado ao teto de 60 pontos.

#### Fatores e Parâmetros

- **Ameaça Base**:
  - Estiagem, Inundação e Incêndio/QAr: valor base 8
  - Erosão: valor base 6
  - Movimento de Massa e Chuvas: valor base 5
  - Ameaça Capital (Manaus): Incêndio/QAr = 15, Chuvas = 15, Mov. Massa = 12
- **Bônus PIMF**: municípios prioritários do Plano Integrado de Manejo do Fogo recebem acréscimo de +8 pontos na ameaça para o evento Incêndio/QAr.
- **Fator de Sensibilidade (FS)**:
  - Estiagem, Incêndio/QAr e Erosão: 1,1
  - Inundação: 0,9 (fator sazonal)
  - Chuvas: 1,0
  - Movimento de Massa: 0,9
- **Agravo por Evento**: histórico e criticidade. Nos eventos que não são inundação, permanece a nota de 0 a 9 da base metodológica (`metodologia-cemoa.json`); na estiagem soma-se o Bônus Contextual (BC) de ruralidade e terras indígenas (teto de 9). Em inundação, o agravo ponderado escala o total de decretos para no máximo 11 pontos (proporção em relação ao município com mais decretos). Na vazante (FA = 0,30) o IRE permanece na faixa Baixo (< 20): o fator de alerta prevalece e a estiagem segue como o desastre gradual predominante. O histórico só ordena o ranking — quem decreta mais fica acima de quem decreta menos.
- **Fator de Exposição (FE)**: modela a concentração de população em áreas de risco R3 e R4, densidade demográfica, adensamento urbano e características de ruralidade/terras indígenas.
- **Fator de Alerta (FA)**: fator dinâmico baseado na classificação do operador no painel operacional:
  - Eventos graduais estáticos (Estiagem, Erosão): valor fixo 1,0.
  - Inundação (evento gradual de bacia, distinto de alagamento pluvial): considera FA da situação de enchente/cheia — na ausência de alerta de inundação (como no período de vazante/estiagem), adota Sem alerta = 0,30 sobre a dinâmica atual. O agravo ponderado continua somado integralmente. Havendo alerta de cheia, aplica Moderado = 0,70, Alto = 1,00 ou Severo = 1,30.
  - Eventos súbitos (Chuva, Movimento de Massa, Incêndio): Sem alerta = 0,30; Moderado = 0,70; Alto / Ruim = 1,00; Severo / Muito Ruim = 1,30; Extremo / Péssima = 1,60. *Nota*: Inundação (cheia lenta dos rios) é conceitualmente distinta de Alagamento (súbito, com relação direta com o volume de chuvas em 1 h).

### 3. Índice de Risco Global (IRG)

O IRG consolida a dinâmica dos eventos setoriais e a vulnerabilidade intrínseca municipal em um indicador ponderado único tripartite (teto de 60 pontos):

```text
IRG = 0,60 × maior(IRE) + 0,20 × média(IRE) + 0,20 × IVM_escalado
```

Onde:
- **`maior(IRE)`**: a tipologia crítica que mais pressiona o município (60% do índice).
- **`média(IRE)`**: a exposição média aos seis desastres monitorados (20% do índice).
- **`IVM_escalado`**: o Índice de Vulnerabilidade Municipal projetado na escala de 0 a 60 pontos (`(IVM / 21) × 60`), onde IVM 21 (vulnerabilidade máxima estadual) contribui com 60 pontos e IVM 8 (vulnerabilidade baixa) com 22,86 pontos (20% do índice).

Essa ponderação confere protagonismo à vulnerabilidade intrínseca das comunidades do interior (Classes D e C), impedindo que pressões pontuais puramente urbanas mascarem a fragilidade socioeconômica territorial.

## Classes e Níveis de Prioridade do IRG

Os municípios são classificados de acordo com a pontuação final do IRG:

| Nível | Prioridade | Faixa do IRG | Denominação | Cor Representativa |
| --- | --- | --- | --- | --- |
| 6 | P1 | ≥ 58,0 | Extremo | Roxo (`#8e44ad`) |
| 5 | P1 | 50,0 a 57,9 | Crítico | Vermelho (`#e74c3c`) |
| 4 | P2 | 40,0 a 49,9 | Alto | Laranja escuro (`#e67e22`) |
| 3 | P3 | 30,0 a 39,9 | Elevado | Laranja (`#f39c12`) |
| 2 | P4 | 20,0 a 29,9 | Moderado | Amarelo (`#f1c40f`) |
| 1 | P4 | 0,0 a 19,9 | Baixo | Verde (`#2ecc71`) |

### Regra de Confirmação de P1

A confirmação da prioridade P1 exige que o município apresente no mínimo 2 eventos em nível 5 ou superior (ou 1 evento em nível 5 associado a 1 evento em nível 4).

Em eventos súbitos, a atribuição de P1 depende de alerta ativo emitido pelo operador no painel. Municípios que atingem pontuação de P1 sem alerta correspondente do operador são rebaixados operacionalmente para a prioridade P2 (nível Alto).

O IRG e os índices da metodologia servem para ordenamento e priorização analítica de risco, não alterando automaticamente as cores dos produtos no Painel de Alertas ou no Boletim Hidrológico.

## Visualização Cartográfica e Exportação (PNG)

A tela inicial de Gestão de Risco traz um mapa temático em degradê contínuo cobrindo os 62 municípios do estado:

- **Seletores de Indicador**: permite alternar instantaneamente entre o **IRG (Geral)** e cada um dos seis **IREs setoriais** (Estiagem, Inundação, Incêndio/QAr, Erosão, Movimento de Massa e Chuvas).
- **Degradê Contínuo**: interpolação suave seguindo a escala cromática oficial da metodologia CEMOA (do verde ao roxo/extremo), com escala visual de 0 a 60 pontos e contagem de municípios por nível.
- **Exportação Institucional em Alta Resolução**: botão dedicado para gerar PNG cartográfico oficial (com cabeçalho institucional, legenda de níveis, ranking completo e notas metodológicas).

## Pessoas com comorbidades e qualidade do ar (IVS_QAr)

Quem tem doença crônica sofre mais com fumaça e ar ruim. O IVS_QAr (0–100) usa a prevalência municipal, da PNS 2019, de diabetes, hipertensão, obesidade, colesterol alto, doença cardiovascular (coração e AVC), doença renal crônica, doença pulmonar crônica (asma e DPOC) e câncer. Fórmula: `min_max(0,40·prev(1+ condição) + 0,30·prev(2+ condições) + 0,30·(% idosos + % crianças))`.

O painel Gestão de Risco mostra, por município, a prevalência de 1+ e 2+ condições e a **estimativa de pessoas** (população × prevalência). Aparece na ficha, na tabela de dados (coluna ordenável e CSV) e como temas do mapa na aba Território.

Limites: a PNS 2019 não cobre doenças hepáticas crônicas nem imunossupressão; o número de pessoas é estimativa e não substitui dado de atendimento do SUS.

## Equivalência do PM2,5 em cigarros (comunicação de risco)

A ficha de Incêndio/QAr traduz o PM2,5 em cigarros, só como ferramenta de comunicação. Fontes (únicas da base):

- **Berkeley Earth (2015), Muller & Muller:** 22 µg/m³ de PM2,5 em média de 24 h ≈ 1 cigarro ativo por dia. Ativo = PM2,5 ÷ 22.
- **Universidade de Utrecht (2016), Van der Zee et al.:** +10 µg/m³ de PM2,5 ≈ 5,5 cigarros passivos por dia. Passivo = (PM2,5 ÷ 10) × 5,5, tomando o aumento em relação ao ar limpo (0 µg/m³).
- **Arden Pope et al. (2009/2011):** base dose-resposta cardiovascular, citada como contexto, sem número próprio.

Regras: usa a média de 24 h quando existe; sem ela, a leitura atual do pior sensor entra como projeção ("mantida por 24 h"), dita na tela. Só PM2,5: o painel não mede NO₂ nem O₃ e não há fórmula para PM10, CO ou SO₂. Toda tela com a equivalência traz a ressalva de que não é equivalência química literal (sem nicotina nem compostos do tabaco industrializado).

## Análise de 24 h do ar e histórico (QAr_24h)

Na ficha de Incêndio/QAr, para **todo município com sensor operante**:

- **Teste de operação do sensor** (campos do PurpleAir, exige `PURPLEAIR_API_KEY`): canais A e B ativos; sem rebaixamento do PurpleAir (um canal rebaixado = atenção, os dois = fora); sem marcação manual de defeito; leitura de até 2 h; confiança de 70 ou mais (abaixo = atenção); e A/B sem discordância grande (|A−B| ≥ 5 µg/m³ e ≥ 61 % reprova, ≥ 30 % é atenção; critério Barkjohn/EPA). Sem a chave, o teste não existe e os sensores entram como "sem dado de qualidade".
- **Médias de 24 h, 6 h e 1 semana** só dos sensores que operam bem (se nenhum, dos em atenção). Tendência: 6 h contra 24 h, mais de 20 %. Comparação com o limite diário da OMS (15 µg/m³) e faixas de 24 h do informe de referência (CONAMA 2024: Boa até 15, Moderada até 50, Ruim até 75, Muito Ruim até 125, Péssima acima).
- **Manaus por zona:** cada sensor é localizado por zona e bairro (malhas em `public/geo`) e a média de 24 h é agrupada por zona.
- **Não muda a classificação do município.** A faixa em tempo real continua sendo a do pior sensor agora (faixas US AQI do PurpleAir). Quando esse pior sensor está fora da análise, a ficha avisa.
- **Equivalência em cigarros** usa a média de 24 h dos sensores que operam bem.

**Visão de 24 h no painel:** a faixa de qualidade do ar tem o alternador "Tempo real | 24 h" (parâmetro `ardados=24h`). Em 24 h, mapa, lista, contagens, filtros e fichas mostram a média de 24 h dos sensores operantes de cada município, com as faixas de 24 h (Boa até 15, Moderada até 50, Ruim até 75, Muito Ruim até 125, Péssima acima) e a média de 24 h de cada sensor no mapa; município sem média confiável fica sem leitura. O padrão continua sendo o tempo real (pior sensor agora). O botão 24 h só habilita com a chave do PurpleAir.

**Histórico (pasta QAr_24h):** `node scripts/preparar-qar-24h.mjs` lê os CSV de MP2,5 e gera `data/qar-historico.json` (médias diárias, estatísticas, dias por faixa, pior dia, perfil horário, meses; Manaus por sensor, zona e bairro). Só dias com 20 h ou mais; leituras acima de 500 µg/m³ são descartadas; para os demais municípios valem os canais definidos em `estacoes.json`. É um arquivo do período indicado e não atualiza sozinho.

### Fator de alerta de Incêndio/QAr usa a média de 24 h

Para o IRG, o nível do ar do município vem da **média de 24 h dos sensores que operam bem** (teste A/B do PurpleAir), nas faixas de 24 h (CONAMA 2024: 15 / 50 / 75 / 125 µg/m³). Se o município não tem média de 24 h (sem a chave `PURPLEAIR_API_KEY` no servidor, ou nenhum sensor aprovado), o fator volta à leitura atual do pior sensor, e a ficha informa qual base foi usada (`arBase`: `24h` ou `agora`). A classificação do operador continua valendo e o pior nível prevalece. A aba **Análise** da gestão de risco traz o ranking de 24 h e o histórico da pasta QAr_24h (série diária com pico, calendário de fumaça, estatísticas e Manaus por zona).

### Informe diário e boletim semanal no painel

A aba **Análise** (Gestão de Risco) calcula, para cada município com histórico, o informe diário e o boletim semanal no formato de `QAr_24h/gerar_boletins.py`: média do dia, dia anterior, pico, vezes o limite da OMS, resumo dos 7 dias, barras diárias com eixos e as recomendações à população. O botão "Copiar texto" gera a versão em texto. O cálculo está em `lib/qar-boletins.ts` e usa a série diária; indicadores por hora (horas acima da OMS, ciclo diurno) continuam só nos PNG da pasta.

## Decretos e situação de emergência por estiagem

Duas coisas diferentes: o **risco** da estiagem (Baixo, Moderado, Alto, Severo) e estar **sob situação de emergência**. No Boletim o risco continua no mapa e a emergência é marcação à parte.

- **Decretos de 2026** (`data/decretos-2026.json`): 107 ocorrências do COP (decreto municipal, validade) cruzadas com a lista de decretos reconhecidos (93, estadual e/ou federal). Gerado por `scripts/preparar-decretos-2026.mjs` a partir da pasta `metodologia_cemoa/dados`. Aparece na ficha do Boletim e na ficha de Origem da Gestão de Risco.
- **Decreto reconhecido** = decreto de estiagem de 2026 com reconhecimento estadual e/ou federal. Sem par na lista de reconhecidos = sem reconhecimento.
- **Peso no IRE de Estiagem:** município em emergência no painel pesa como **Severo** com decreto de estiagem reconhecido e como **Alto** sem reconhecimento. Alerta do painel pesa como Alto, Atenção como Moderado.
- **Histórico de decretos** (`decretos-estiagem.json` e `decretos-inundacao.json`, por ano) segue alimentando o agravo de inundação e a aba Decretos.

## Dados de Origem

- População total e proporção rural: IBGE Censo Demográfico 2022 (`data/demografia.json`).
- Pessoas em área de risco: maior valor entre o mapeamento R3/R4 original e o levantamento SGB/CPRM e Casa Civil NT 1/2023 (`data/risco-movimento.json`).
- Parâmetros estruturais: IVM, proporção de terras indígenas e matriz de agravos importados da base metodológica do projeto (`data/metodologia-cemoa.json`).
- Classificação ao vivo: fatores de alerta alimentados em tempo real pela atuação do operador no Painel de Alertas.

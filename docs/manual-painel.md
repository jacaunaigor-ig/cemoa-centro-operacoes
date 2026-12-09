# Manual do painel CEMOA

Guia de uso do Centro de Monitoramento do CEMOA (Defesa Civil do Amazonas): o que cada tela, botão e indicador faz. Foi escrito a partir do que aparece no painel e do código. Para as regras de cálculo e as fontes, veja os documentos de apoio no fim.

> O painel é de apoio à decisão. Leituras de sensores, cotas e modelos **não mudam o grau de alerta sozinhas**: quem classifica é o operador.

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Barra superior (todas as telas)](#2-barra-superior-todas-as-telas)
3. [Faixa de qualidade do ar](#3-faixa-de-qualidade-do-ar)
4. [Painel de Alertas](#4-painel-de-alertas)
5. [Boletim Hidrológico](#5-boletim-hidrológico)
6. [Meteorologia](#6-meteorologia)
7. [Gestão de Risco](#7-gestão-de-risco)
8. [Sala de situação, modo TV e rodízio](#8-sala-de-situação-modo-tv-e-rodízio)
9. [Edição pelo operador](#9-edição-pelo-operador)
10. [Plantão: jornada, passagem e aviso de 12 h](#10-plantão-jornada-passagem-e-aviso-de-12-h)
11. [Teclas de atalho](#11-teclas-de-atalho)
12. [Perguntas frequentes](#12-perguntas-frequentes)
13. [Documentos de apoio](#13-documentos-de-apoio)

---

## 1. Visão geral

O painel tem **quatro telas**, escolhidas na barra do topo:

| Tela | Endereço | Para que serve |
| --- | --- | --- |
| Painel de Alertas | `/` | Grau de alerta dos 62 municípios por tipo de risco (chuva, alagamento, movimento de massa, erosão, incêndio/qualidade do ar), fila do plantão e fichas. |
| Boletim Hidrológico | `/boletim` | Cotas dos rios e situação de **Estiagem** e **Inundação** por estação e calha. |
| Meteorologia | `/meteorologia` | Previsão CEMOA (ECMWF + ICON), radar de Manaus, chuva observada e temperatura. |
| Gestão de Risco | `/risco` | Índices IRE/IRG, análises, território, logística, decretos e dados dos 62 municípios. |

A antiga página `/sala` foi retirada e redireciona para `/`. A sala de situação agora é um modo de cada mapa (seção 8).

**Computador e celular.** No computador (largura a partir de 768 px) aparecem a lista lateral, o mapa, a fila do plantão, as legendas completas e as ferramentas de edição. A partir de 1024 px, lista e mapa ficam lado a lado. No celular o painel é compacto: cabeçalho enxuto, números dos graus e mapa em tela cheia. Tocar em um município abre a ficha, e as ferramentas de edição ficam ocultas.

**Atualização automática.** Com a aba aberta, o painel consulta as fontes sozinho: alertas a cada ~20 s, boletim hidrológico a cada ~25 s, avisos meteorológicos a cada ~20 s e qualidade do ar a cada ~60 s.

---

## 2. Barra superior (todas as telas)

| Controle | O que faz |
| --- | --- |
| **Brasão / título CEMOA** | Volta ao Painel de Alertas. |
| **Painel de Alertas · Boletim Hidrológico · Meteorologia · Gestão de Risco** | Trocam de tela. A tela ativa fica destacada. |
| **Claro / Escuro** | Alterna o tema. A escolha fica gravada no navegador; sem escolha, vale a preferência do sistema. |
| **Som** | Liga ou silencia o aviso sonoro de chuva severa e de alertas que vencem (só no computador). |
| **Entrar** | Abre o login do operador (seção 9). Depois de entrar, mostra o nome do operador e os botões **Edição**, **Sair** e, para quem administra, a equipe de operadores. |
| **Horário de Manaus** | Relógio de referência de todo o painel. |
| **Consulta · Ao vivo / Aguardando** | Estado da sincronização. O botão **Sobre a sincronização** explica de onde vêm os dados e quando foram lidos. |

**Rodapé "Exibir fontes".** Abre a saúde das fontes de dados: quantas estão em dia, com atraso ou com falha, e a lista de cada fonte. É o primeiro lugar para olhar quando um número parece parado.

---

## 3. Faixa de qualidade do ar

Quando há municípios com ar ruim, uma faixa aparece logo abaixo da barra superior em todas as telas, com o município de maior MP2,5 e os mais afetados.

| Controle | O que faz |
| --- | --- |
| **Abrir incêndio** | Vai ao Painel de Alertas no produto Incêndio/Qualidade do ar. |
| **Recolher / Expandir** | Esconde ou mostra a faixa. |

---

## 4. Painel de Alertas

### 4.1 Cabeçalho da tela

| Controle | O que faz |
| --- | --- |
| **Seletor de produto** | Escolhe o mapa e a lista: *Risco de Chuva Intensa*, *Risco de Alagamento*, *Risco de Movimento de Massa*, *Alerta de Erosão de Margem* ou *Incêndio/Qualidade do ar*. O produto fica no endereço (`?tipo=`). |
| **Resumo do que está acima de "baixo"** | Mostra o município com maior risco no produto, ou "Nenhum acima de baixo". |
| **Pico do produto** (chip, por exemplo "Última hora · município · mm") | O maior valor do produto agora e onde ele ocorre: chuva de 1 h em chuva, de 1 h em alagamento, de 24 h em movimento de massa ou o MP2,5 em incêndio. Erosão não tem pico. |
| **Passagem** | Abre a passagem de plantão (seção 10). |
| **Expediente 09–16** | Relógio do turno de trabalho: mostra quanto falta para acabar. Clique para ajustar o horário ou marcar "Sem turno hoje" / "Acionamento se preciso". |
| **Atualizar** | Força uma nova consulta de todas as fontes, sem esperar o intervalo automático. |

### 4.2 Indicadores por grau

Os cartões **Municípios (total)**, **Baixo**, **Moderada/Moderado**, **Alto**, **Severo** e **Extremo** contam os municípios em cada grau no produto atual. Clicar em um cartão **filtra o mapa e a lista** por aquele grau; clicar de novo remove o filtro. O cartão Baixo mostra também quantos estão **sem leitura**.

Os graus seguem a Portaria MIDR nº 2.458/2026, cada um com uma ação correspondente: *Baixo* – monitoramento, *Moderado* – atenção, *Alto* – preparação, *Severo* – ação iminente, *Extremo* – ação imediata. Em Incêndio/qualidade do ar a escala é *Boa → Péssima*.

### 4.3 Lista de municípios (lado esquerdo)

| Controle | O que faz |
| --- | --- |
| **Buscar município…** | Filtra por nome ou região. **Limpar** remove a busca e os filtros. |
| **Todas as regiões** | Filtra por região/bacia (Alto Solimões, Juruá, Purus, Madeira, Japurá, Rio Negro, Médio Solimões, Médio Amazonas e outras). |
| **Fila do plantão** | Abas **Todos · Vencido · Renovar · Emitir** (seção 4.4). |
| **Linha do município** | Mostra o grau, chuva de 1 h / 6 h / 24 h e quem classificou. Clicar abre a ficha. O link **Cota de …** abre o município no Boletim Hidrológico, e o botão **Resumo de cota e classificação** mostra a cota ali mesmo. |

### 4.4 Fila do plantão

A fila sugere uma ação por município. A sugestão **não reclassifica nada** até o operador agir.

| Aba | Significa |
| --- | --- |
| **Vencido** | O prazo do alerta acabou sem renovação. |
| **Renovar** | Faltam menos de 30 minutos, ou as leituras sugerem subir o grau. |
| **Emitir** | Um limiar de sensor foi atingido e não há alerta ativo. |

Em cada item, o botão **Emitir** grava o grau sugerido no município (exige login). As regras de sugestão:

- **Chuva/alagamento:** pela chuva de 1 h. Estado: 20–40 / 40–70 / >70 mm/h. Manaus: severo acima de 20 mm/h. Vigência de 6 h.
- **Movimento de massa:** pela chuva de 24 h. Estado: 50–85 / 85–140 / >140 mm. Manaus: severo acima de 30 mm. Vigência de 12 h. Só entram municípios com setores de risco mapeados.
- **Incêndio/qualidade do ar:** o MP2,5 sugere a ação.

Prazos de validade de cada grau: Moderado 6 h, Alto 4 h, Severo 2 h, Extremo 1 h. Cada alerta ativo tem um cronômetro regressivo; quando vence, toca o aviso sonoro (se ligado).

### 4.5 Mapa

Clicar em um município abre a ficha. Os botões do canto:

| Botão | O que faz |
| --- | --- |
| **Sala de situação** | Mapa em tela cheia (seção 8). |
| **Exportar mapa institucional em PNG de alta resolução** | Gera o mapa com rosa dos ventos, escala e legenda (5200×3400 px). |
| **Opções de visualização do mapa** | Abre o painel de camadas (4.6). |
| **Zoom +/−** | Aproxima e afasta. |
| **Níveis de risco / Legenda** | Mostra a legenda dos graus. **Ocultar legenda** recolhe, e o chip **Legenda** a traz de volta. Com a legenda aberta, cada grau é clicável e filtra o mapa. |
| **Desligar aviso meteorológico** | Esconde ou mostra o aviso INMET vigente no mapa. |

Faixa abaixo do mapa: avisos do INMET vigentes no Amazonas e, quando há, o **vento a 10 m** (traço no sentido em que sopra; azul até 10 km/h, laranja até 25 e vermelho acima).

### 4.6 Opções de visualização do mapa

| Opção | O que faz |
| --- | --- |
| **Sala de situação** | Igual ao botão do mapa. |
| **Somente risco / Amazonas inteiro** | Mostra só os municípios com grau ativo, ou todos. |
| **Ajustar ao Amazonas** | Recentra o mapa no estado inteiro. |
| **Mostrar / Ocultar nomes** | Liga ou desliga os nomes dos municípios. |
| **Mostrar / Ocultar rios** | Camada de rios. |
| **Zonas de influência da chuva** | Mostra o raio de influência dos pluviômetros; clicar abre a ficha da zona. |
| **Desligar / Ligar aviso meteorológico** | Aviso INMET no mapa. |
| **Mostrar / Ocultar vento** | Setas de vento a 10 m. |
| **Camadas: Sedes · Pluviômetros CEMADEN · Comunidades rurais · Comunidades indígenas** | Camadas de apoio. Clicar em um ponto abre a ficha correspondente. |
| **Opacidade** | Controla a transparência da cor do risco sobre o mapa. |

### 4.7 Ficha do município

A ficha abre ao clicar em um município (lista ou mapa) e muda conforme o produto. **Fechar detalhe** a fecha; **Esc** também.

- **Todos os produtos:** grau atual, quem classificou e até quando vale, chuva de 1 h / 6 h / 24 h / 72 h, histórico de classificações e links para a cota e o painel de chuva. A **trilha de classificação** (quem mudou o quê) aparece só no modo de edição.
- **Chuva e alagamento:** acumulados e gráfico de janelas de chuva, ranking, limiares de apoio e ficha do pluviômetro.
- **Movimento de massa:** setores de risco mapeados e limiar de 24 h.
- **Incêndio/qualidade do ar:**
  - MP2,5 em tempo real do pior sensor, com a classificação, e a **análise de 24 h** dos sensores que operam bem;
  - **duas classificações lado a lado**: *Agora (pior sensor)* e *24 h (média dos sensores operantes)*, e o motivo quando não há média de 24 h;
  - **equivalência em cigarros** (ativos e passivos), sempre com a ressalva metodológica;
  - **saúde**: população com 1+ e 2+ condições crônicas, posição entre os municípios e confiabilidade da estimativa (inclui estimativas de baixa confiabilidade);
  - **histórico** da pasta QAr_24h para os municípios que têm série, e, em Manaus, análise por zona e bairro;
  - focos de calor.

### 4.8 Qualidade do ar: tempo real e média de 24 h

No produto Incêndio/qualidade do ar há um seletor **Tempo real / Média 24 h**, na faixa de monitoramento e em um botão sobre o mapa (**Mapa do ar**).

| Modo | O que o mapa e os números mostram | Faixas (µg/m³) |
| --- | --- | --- |
| **Tempo real** | O pior sensor do município agora. | US AQI: 0–12 Boa, 12,1–35,4 Moderada, 35,5–55,4 Ruim, 55,5–150,4 Muito Ruim, acima Péssima. |
| **Média 24 h** | A média de 24 h dos sensores que operam bem. | CONAMA 2024: 0–15 Boa, 15,1–50 Moderada, 50,1–75 Ruim, 75,1–125 Muito Ruim, acima Péssima. |

Cada ponto do mapa mostra "(ao vivo)" ou "(média 24 h)" no balão. O limite diário da OMS é 15 µg/m³.

**Teste de operação do sensor.** Sensores com canais A e B discordantes, baixa confiança, sinalizados com falha ou sem leitura recente ficam de fora das médias. A média de 24 h exige a chave do PurpleAir no servidor (`PURPLEAIR_API_KEY`); sem ela o botão "Média 24 h" fica desativado e o painel explica o motivo.

---

## 5. Boletim Hidrológico

Mostra a situação dos rios por estação, para dois cenários que se alternam no seletor do topo: **Estiagem** e **Inundação**. Os graus são Baixo, Moderado, Alto e Severo, e *SL* é "sem leitura".

### 5.1 Indicadores e filtros

| Controle | O que faz |
| --- | --- |
| **Estiagem / Inundação** | Troca o cenário do boletim. |
| **Cartões** (Municípios, Baixo, Moderado, Alto, Severo, Com leitura, Sem leitura) | Contam as estações e **filtram o mapa**. "Com leitura" mostra o percentual e quantas foram lidas hoje. |
| **Todos · Severo · Alto · Moderado · Baixo · SL** | Filtro por grau na lista de estações. |
| **Calha** | Filtra por calha (Alto Solimões, Baixo Amazonas, Baixo Solimões, Juruá, Madeira, Médio Amazonas, Médio Solimões, Negro, Purus). |
| **Município ou estação** | Busca. **Limpar** remove os filtros. |

### 5.2 Mapa e botões

| Botão | O que faz |
| --- | --- |
| **Sala de situação** | Mapa em tela cheia (seção 8). |
| **Exportar mapa institucional em PNG** | PNG de alta resolução do cenário atual. |
| **Planilha do recorte atual (CSV)** | Baixa um CSV com as estações visíveis, pior situação primeiro. |
| **Alterações** | Abre a lista das alterações feitas por operadores nas últimas 24 h (só no computador, fora da sala de situação). |
| **Opções de visualização do mapa** | Camadas e **opacidade** da cor de risco. |
| **Linha do tempo** | Percorre os dias da série hidrológica no mapa. |
| **Legenda** | Graus e ações; clicável para filtrar. |

### 5.3 Ficha da estação

Ao escolher uma estação: cota atual, variação em 24 h, fonte da cota (ANA, Fabric, operador ou série do boletim), limiares de cada grau, gráfico da cota e **projeção linear de +3, +5 e +7 dias**. O gráfico mostra os últimos 30 dias e a projeção em tracejado. A ficha traz também decretos de estiagem e inundação do município e o link **Chuva no painel de alertas**.

Com o operador logado e a edição ligada, a ficha permite **lançar cota e data** e **alterar o grau**. Há também a classificação em lote e **Restaurar monitoramento**, que volta ao cenário do boletim. A última alteração pode ser desfeita.

---

## 6. Meteorologia

Quatro abas: **Previsão CEMOA**, **Radar Manaus**, **Chuva observada** e **Temperatura**. A barra do topo da tela mostra o **Aviso meteorológico** vigente (clique em "mostrar" para abrir).

### 6.1 Previsão CEMOA

Previsão de chuva para os 62 municípios com os modelos **ECMWF e ICON**, em rodadas de 7 dias.

| Controle | O que faz |
| --- | --- |
| **Hoje · QUI · SEX …** | Escolhe o dia da rodada. |
| **Consenso · ECMWF · ICON** | Mostra os dois modelos combinados ou cada um. O consenso é classificado em alto, médio ou baixo conforme a concordância entre eles. |
| **Variável do mapa** | *Chuva mais provável*, *Mais provável · 7 dias*, *Acumulado máximo*, *Chance de chuva* e *Temperatura*. |
| **Cores no mapa** | Liga ou desliga o preenchimento do mapa. |
| **Cartões** (Mais provável ≥ 10 mm, Maior mais provável, Acumulado máximo, Possível alerta, Já chovendo) | Contam e filtram os municípios. "Já chovendo" mostra onde a previsão e o pluviômetro apontam no mesmo sentido. |
| **Boletim do dia** | Abre o boletim com o que está no mais provável, o que só aparece no acumulado máximo e o que está perto do limiar. |
| **PNG consenso / PNG 7 dias** | Baixam o mapa do dia em consenso, ou a chuva mais provável acumulada nos 7 dias. |
| **Rodar ECMWF e ICON** | Roda uma nova rodada dos modelos (operador). Uma rodada vencida é sinalizada. |
| **Sala de situação** | Mapa em tela cheia (abaixo). |

**Sala de situação da previsão.** Mapa em tela cheia com o seletor **Chuva mais provável / Acumulado 7 dias**:

- **Chuva mais provável:** o mapa mostra a chuva mais provável em 24 h do dia escolhido nos botões de dia.
- **Acumulado 7 dias:** o mapa soma a chuva mais provável de todos os dias da rodada (os botões de dia ficam apagados, porque a soma cobre a semana). A legenda no canto traz as faixas (≥100, 50–100, 25–50, 10–25 e <10 mm) com o número de municípios em cada uma. A lista lateral ordena pelo acumulado.

Clicar em um município abre a ficha com a tabela dos 7 dias, chuva e chance por dia, pluviômetros próximos e a exposição.

### 6.2 Radar Manaus

Quadros do radar de Manaus com os pluviômetros.

| Controle | O que faz |
| --- | --- |
| **Quadro anterior / Próximo quadro** | Passa um quadro. |
| **Animar o deslocamento da chuva** | Reproduz os quadros em sequência; **0,5× · 1× · 2×** ajustam a velocidade. |
| **Horário do quadro do radar** | Escolhe um horário específico. |
| **Centralizar** | Volta o mapa para Manaus. |
| **Nomes** | Mostra ou esconde os nomes. |
| **Cobertura** | Mostra o alcance do radar. |
| **Opacidade** | Transparência do radar sobre o mapa. |

### 6.3 Chuva observada

Mapa e ranking de chuva medida pela rede CEMADEN (95 pluviômetros em 58 municípios). A **janela do acumulado** (1 h, 6 h, 24 h ou 72 h) muda o mapa e o ranking. O botão de PNG exporta o mapa.

### 6.4 Temperatura

Temperatura máxima prevista por município para cada dia (**Hoje · QUI · SEX …**), ranking dos mais quentes e município com maior máxima. Aponta a possível onda de calor. Tocar em um município mostra os 7 dias.

### 6.5 Aviso meteorológico (plantão e gráfico)

Veja a seção 10.

### 6.6 Comum às abas

**Atualizar** reconsulta as fontes. **Loop 1 h** mostra a última hora em quadros. **Vigente** indica se a rodada ou o dado está dentro da validade.

---

## 7. Gestão de Risco

Índices de risco dos 62 municípios: **IRE** (por evento: Estiagem, Inundação, Incêndio/QAr, Erosão, Mov. Massa e Chuvas) e **IRG** (geral). O índice **não altera o grau dos alertas nem do boletim**.

### 7.1 Cartões e filtros

| Controle | O que faz |
| --- | --- |
| **Municípios · N6 Extremo · N5 Crítico · P1 confirmado · Rebaixados** | Contam e filtram. *P1 confirmado* é prioridade 1 com alerta ativo. *Rebaixados* são os que ficaram em P2 porque o IRG indicou P1 sem alerta súbito. |
| **Buscar · Calha · Prioridade (P1–P4) · Classe IVM (A–D)** | Filtram o recorte. Valem para todas as abas. |

### 7.2 Abas

| Aba | O que mostra |
| --- | --- |
| **Operação** | Mapa colorido pelo índice escolhido (**IRG Geral**, **IRE Estiagem**, **IRE Inundação**, **IRE Incêndio/QAr**, **IRE Erosão**, **IRE Mov. Massa**, **IRE Chuvas**) com a escala do degradê. **Gerar PNG institucional** exporta o mapa. À direita, **Ranking** e **Ficha municipal**. |
| **Análise** | Gráficos do recorte (7.3). |
| **Território** | População, densidade, % rural, % crianças, % idosos, % indígena, % com 1+ e 2+ comorbidades e pessoas com comorbidade, por município e por calha. |
| **Logística** | Modais de acesso (hub aéreo e rodoviário, fluvial com aeródromo público, somente fluvial etc.), com abas **Calhas · Modal de acesso · Ranking**. |
| **Decretos** | Decretos de 2026 por município (**Estiagem** e **Inundação**). |
| **Dados** | Tabela completa com **Baixar CSV**: IRG, nível, IVM, população, IVS_QAr e pessoas com comorbidade. |

### 7.3 Aba Análise

- **Resumo do recorte:** número de municípios, IRG médio e P90, quantos em P1 e população em N4+.
- **Gráficos de risco:** IRG × IVM, distribuição do IRG, IRE por município e evento, top 15, evento crítico por nível, desvio da tendência, concentração da população em N4+, IRG por calha e saúde × risco (pessoas com comorbidade).
- **Qualidade do ar em 24 h · base do risco de Incêndio/QAr:** o fator de alerta de Incêndio/QAr usa a **média de 24 h dos sensores operantes**. Sem ela, usa a leitura atual do pior sensor, e a ficha diz qual base foi usada. A aba traz indicadores, o ranking dos 15 mais críticos (com eixos x e y) e um donut de municípios por faixa.
- **Histórico de MP2,5 (QAr_24h):** escolha o município (Autazes, Careiro da Várzea, Manaus, Maués, Parintins ou Presidente Figueiredo) e veja:
  - série diária com média e pico, e o calendário de fumaça por mês;
  - donut de dias por faixa e estatísticas do período;
  - em Manaus, a análise por sensor, zona e bairro;
  - **Informe diário** e **Boletim semanal**: média do dia, dia anterior, pico, vezes o limite da OMS, resumo dos 7 dias, barras diárias e recomendações à população. **Copiar texto** gera a versão em texto.
  Os dados do histórico são de um período fechado, não leitura ao vivo.

### 7.4 Ficha municipal

Mostra o IRG, o nível (N1–N6), a prioridade, o IVM, cada IRE e a origem dos números: fator de alerta usado por evento, saúde (IVS_QAr), decretos, chuva e cota do rio. Os números têm sempre a fonte e a data de cálculo.

---

## 8. Sala de situação, modo TV e rodízio

### 8.1 Sala de situação

O botão **Sala de situação** deixa o mapa em tela cheia, sem cabeçalho nem lista lateral, só com os totais e um painel flutuante. Existe nos mapas de Alertas, Boletim e Previsão. Para voltar, use **Operação** ou a tecla **Esc**.

O painel flutuante tem:

- **Em atenção:** municípios acima de "baixo", por produto (em Alertas, uma linha por produto, e o botão "Ver o mapa de …" troca o produto);
- **Previsão CEMOA:** resumo da previsão (escondido na própria tela de previsão);
- **Rodízio automático**, **tamanho das letras para TV** e **Recolher painel**;
- **ficha do município** ao clicar.

### 8.2 Modo TV

Amplia lista, ficha e barra do rodízio para leitura à distância. O botão **Tamanho das letras para TV** alterna entre normal, 1,35×, 1,7× e 2× (tecla **T**). Telas grandes (4K) ampliam sozinhas. O cursor some depois de 5 s parado.

### 8.3 Rodízio automático

Passa sozinho por sete cenas: Alertas (sala de situação), Boletim hidrológico, Previsão CEMOA, Radar Manaus, Chuva observada, Temperatura e Gestão de risco. Cada cena fica um tempo (15, 30, 45 ou 60 s, ajustável) proporcional à sua densidade, e em cada uma mostra o tempo restante. Em Alertas, ele abre as fichas dos municípios em risco, uma a uma.

| Controle | O que faz |
| --- | --- |
| **Rodízio** | Liga o rodízio (tecla **R**). **Parar rodízio** desliga. |
| **Cena anterior / Próxima cena** | Setas ← e →. |
| **Tempo por cena** | Muda a duração. |
| **Pausa** | Espaço pausa e retoma. Usar o painel (clique, tecla, rolagem ou toque) também pausa o rodízio, e ele volta sozinho depois de 90 s parado. |

---

## 9. Edição pelo operador

Disponível só no computador, depois de **Entrar**. Até 6 operadores podem estar conectados ao mesmo tempo; entrar com o mesmo usuário em outro terminal transfere a sessão. A sessão vale 8 horas.

| Controle | O que faz |
| --- | --- |
| **Entrar / Sair** | Abre e fecha a sessão. O login é por usuário e senha, ou por conta Google do Gmail cadastrado. |
| **Edição** | Liga e desliga os controles de edição do mapa sem encerrar a sessão. |
| **Equipe de operadores** (administrador) | Cria, remove operadores e troca senhas. |

### 9.1 Classificar municípios (Painel de Alertas)

Com a edição ligada aparece a barra de edição:

1. Escolha o **Grau de risco** e a **Duração do alerta** (2 h, 4 h, 6 h, 8 h, 10 h, 24 h ou 7 dias).
2. **Classificar no clique:** clique nos municípios do mapa. Cada clique grava na hora. **Esc** ou **Encerrar edição** finaliza.
3. **Mancha (polígono):** clique nos vértices e feche a mancha (**Fechar mancha** ou duplo clique). O grau vale só dentro do desenho. **Esc** cancela. Só existe no Painel de Alertas.
4. **Apagar mancha:** clique na mancha para apagar, ou use **Apagar todas**.
5. **Lote:** tecla **L** (ou o botão do editor) abre uma caixa para colar os nomes dos municípios, um por linha ou separados por vírgula. O painel mostra quantos reconheceu e pede confirmação antes de gravar.
6. **Restaurar monitoramento:** devolve o município ao nível basal.

A classificação vale até a próxima manual ou até **Restaurar monitoramento**. Passar o prazo de validade ou uma nova consulta de rede não reverte sozinho. **Ctrl+Z** desfaz a última ação (classificação ou mancha).

### 9.2 Cotas e graus no Boletim

Veja a seção 5.3.

---

## 10. Plantão: jornada, passagem e aviso de 12 h

| Recurso | O que é |
| --- | --- |
| **Expediente** | Relógio da jornada do operador (por padrão 09–16, horário de Manaus). Mostra quanto falta e permite ajustar o horário, ou marcar "Sem turno hoje" ou "Acionamento se preciso". |
| **Passagem de plantão** | Resumo do turno para quem assume: o que foi feito, os alertas ativos, o comentário do turno, intercorrências (falhas de fonte, municípios sem retorno) e avisos gerais para a equipe. Gera um **PDF interno** com a identificação do turno e a ciência de saída e assunção. |
| **Plantão 12 h** | Turnos de 07:00 às 19:00 e de 19:00 às 07:00. Falta 1 h para o fim: o cartão fica amarelo. Faltam 15 min ou venceu: pede a emissão. **Emitir Aviso Meteorológico** é feito pelo operador logado. |
| **Aviso 4 h (gráfico)** | **Montar aviso** gera o PNG institucional em retrato: código, cenário previsto, calhas atingidas, evolução e validade (janelas 02–06, 06–10, 10–14, 14–18, 18–22, 22–02). Usa a imagem GOES-19 (CPTEC/INPE) recortada no Amazonas; o painel avisa se a cena é antiga ou se o PNG sai sem satélite. |

---

## 11. Teclas de atalho

| Tecla | Faz |
| --- | --- |
| **Esc** | Sai da sala de situação, cancela o desenho da mancha, fecha a ficha e encerra a edição, nessa ordem. |
| **Ctrl + Z** | Desfaz a última classificação ou mancha (operador logado). |
| **L** | Abre a classificação em lote (operador logado). |
| **T** | Muda o tamanho do modo TV. |
| **R** | Liga ou para o rodízio. |
| **← / →** | Cena anterior / próxima, com o rodízio ligado. |
| **Espaço** | Pausa ou retoma o rodízio. |

As teclas não valem enquanto você digita em um campo de texto.

---

## 12. Perguntas frequentes

**Um município aparece "sem leitura". Isso é risco baixo?**
Não. Sem leitura quer dizer que a fonte não trouxe dado. O painel separa "sem leitura" de "0 mm" e de "cota zero".

**O botão "Média 24 h" está desativado.**
Falta a chave `PURPLEAIR_API_KEY` no servidor, ou o PurpleAir está fora do ar. A razão aparece na tela. Em um município sem sensor aprovado no teste, a média de 24 h não existe e a ficha explica por quê.

**Por que a classificação "Agora" e a de "24 h" são diferentes?**
São duas leituras. "Agora" usa o pior sensor em tempo real (faixas US AQI); "24 h" usa a média dos sensores operantes (faixas CONAMA 2024). Uma fumaça pontual pode estar Péssima agora e Moderada na média.

**O IRG não mudou depois de classificar um município.**
O IRG usa o fator de alerta de cada evento (classificação do operador, boletim, chuva e ar). Ele é recalculado nas consultas, mas não altera o grau do alerta.

**Atualizei, e o número continua igual.**
Abra o **Exibir fontes** no rodapé para ver se a fonte está em dia. Fontes com atraso ou falha seguram o último dado.

**Preciso exportar o que estou vendo.**
Cada mapa tem **PNG** (alta resolução). Boletim e Gestão de Risco têm **CSV**. A Previsão tem PNG de consenso e de 7 dias. A Análise de risco tem **Copiar texto** nos boletins de qualidade do ar.

---

## 13. Documentos de apoio

- [Operação do plantão](operacao.md): postos de trabalho, sala de situação, fila, cronômetros e edição.
- [Produtos de alerta](produtos-de-alerta.md): tipos, escalas, limiares, CEMADEN, qualidade do ar e focos.
- [Metodologia de risco](metodologia-risco.md): IRE, IRG, IVS_QAr, qualidade do ar em 24 h, cigarros e boletins de ar.
- [Fontes](fontes.md) e [APIs](apis.md): de onde vêm os dados.
- [Deploy](deploy.md): publicação e variáveis de ambiente (inclui `PURPLEAIR_API_KEY`).

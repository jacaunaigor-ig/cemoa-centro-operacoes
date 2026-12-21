# CEMOA — Centro de Monitoramento

Plataforma de monitoramento hidrometeorológico e gestão de riscos para os 62 municípios do Amazonas. Integra dados de chuva, rios, qualidade do ar, focos de calor e vulnerabilidade territorial em um painel único, para desktop e celular.

**Demonstração:** [cemoa-centro-operacoes.vercel.app](https://cemoa-centro-operacoes.vercel.app) · **Código:** este repositório · **Autor:** [Igor Jacaúna](https://www.linkedin.com/in/igor-jacauna), geólogo

## Sala pública

Recorte de divulgação, com dado público, em três escalas: município, estado e Brasil. A rota é [`/sala`](app/sala/page.tsx). O portfólio está em [`docs/index.html`](docs/index.html).

![Brasil na sala de monitoramento](docs/portfolio/brasil.png)

A sala lê pluviômetros do CEMADEN, avisos vigentes do INMET e a malha do IBGE. As cores são faixas de leitura. Não é alerta oficial e não substitui a Defesa Civil, o CEMADEN nem o INMET.

## Módulos

| Módulo | Rota | O que faz |
| --- | --- | --- |
| Painel de Alertas | `/` | Alertas de chuva intensa, alagamento, movimento de massa, erosão de margem e incêndio/qualidade do ar, com classificação no mapa por clique, lote ou polígono |
| Boletim Hidrológico | `/boletim` | Estiagem e inundação por município e calha, cotas dos rios, limiares ANA/SGB e projeção |
| Meteorologia | `/meteorologia` | Aviso meteorológico do plantão, chuva CEMADEN, imagem GOES-19 e análise climática (MERGE/CPTEC) |
| Gestão de Risco | `/risco` | Mapa em degradê do IRG e IREs com exportação em PNG, índices IVM, IRE e IRG, ranking, ficha municipal, território (Censo 2022) e decretos |
| Sala de situação | botão em Alertas e Hidrologia | Mapa em tela cheia com relógio, municípios em atenção, previsão CEMOA do dia e rodízio para telão (a antiga aba `/sala` foi retirada e redireciona para o início) |
| Rodízio automático | botão no cabeçalho (ícone de tela) | Passa sozinho pelos alertas de cada tipo, boletim hidrológico, meteorologia (previsão, radar, chuva) e gestão de risco, com barra de progresso, anterior/próxima, tempo por cena (15–60 s) e pausa de 90 s quando alguém usa o painel; mantém a tela acesa |

## Fontes de dados

CEMADEN, INMET, ANA/SGB, INPE (BDQueimadas e GOES-19/CPTEC), App SELVA, PurpleAir, IBGE (Censo 2022 e localidades) e levantamento SGB/CPRM com Casa Civil (áreas de risco).

## Tecnologias

Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, Leaflet e Supabase (Postgres, Auth e RLS).

## Como rodar

```bash
git clone https://github.com/jacaunaigor-ig/cemoa-centro-operacoes.git
cd cemoa-centro-operacoes
npm install
cp .env.example .env.local
npm run dev
```

Abra [http://127.0.0.1:43127](http://127.0.0.1:43127). O horário operacional é o de Manaus (UTC−4).

Sem as chaves do Supabase, o sistema roda em modo local (cookie e memória). Com as chaves, o login usa o Auth do Supabase e as classificações são gravadas no Postgres.

## Variáveis de ambiente

Veja `.env.example`. Nunca versione chaves reais.

## Documentação

- [Manual do painel (todos os botões e funções)](docs/manual-painel.md)
- [APIs consumidas pelo painel](docs/apis-consumidas.md)
- [Operação do plantão](docs/operacao.md)
- [Produtos de alerta e camadas do mapa](docs/produtos-de-alerta.md)
- [Metodologia de risco (IVM, IRE, IRG)](docs/metodologia-risco.md)
- [Rotas da API](docs/apis.md)
- [Deploy (Supabase e login Google)](docs/deploy.md)
- [Roadmap](docs/roadmap.md)

## Licença

MIT. O texto está em [`LICENSE`](LICENSE).

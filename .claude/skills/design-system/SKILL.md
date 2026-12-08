---
name: design-system
description: Paleta oficial e regras visuais do app do salão (Pearl, Ink, Magenta na proporção 60/30/10). Use SEMPRE antes de criar ou alterar qualquer tela, componente, estilo, cor, botão, ícone ou imagem do frontend em web/.
---

# Design system — Agenda do Salão

## Paleta oficial

| Nome | Hex | Papel | Participação |
|---|---|---|---|
| **Pearl** | `#EBE4E1` | Cor principal: fundos, superfícies, respiro | **60%** |
| **Ink** | `#1D1C25` | Cor secundária: texto, botões padrão, blocos de destaque escuros, navegação | **30%** |
| **Magenta** | `#F5138E` | Cor de acento: pontos de foco e ações mais importantes | **10%** |

Não existe nenhuma outra cor de marca. Marrom, nude, bege, dourado, azul etc. **não** devem ser introduzidos.

## Regra 60 / 30 / 10

Avalie a proporção olhando a tela inteira, como área de pixels.

- **60% Pearl.** O fundo da página e as superfícies (cards, inputs, barra inferior) são Pearl ou um tom claro/escuro dele. A tela deve parecer "clara e perolada".
- **30% Ink.** Todo texto, ícones, botões padrão, estados selecionados e blocos de destaque escuros (banner, hero) usam Ink. É o que dá estrutura e contraste.
- **10% Magenta.** Só onde o olho precisa ir primeiro:
  - **todo botão "Agendar"** (inclusive os pequenos de cards e listas: é a ação de negócio do app);
  - o **botão de ação principal** da tela ("Continuar", "Confirmar", "Entrar", "Criar conta", "Começar");
  - o item ativo da navegação (ícone);
  - pequenos indicadores (ponto de dia com horário, barra de progresso, logo, confirmação de sucesso);
  - links de texto importantes.

### Proibido com Magenta
- Fundo de página, de card ou de seções grandes.
- Mais de um botão magenta visível ao mesmo tempo, **exceto** os botões "Agendar" de listas e cards.
- Texto corrido ou títulos inteiros em magenta.
- Botões de ações destrutivas ou de admin rotineiras (Salvar, Novo, Concluir), que ficam em Ink.
- Gradientes magenta.

## Tokens (web/src/styles.scss)

Use sempre os tokens e nunca hex soltos nos componentes.

| Token | Valor | Uso |
|---|---|---|
| `--pearl` | `#EBE4E1` | base |
| `--ink` | `#1D1C25` | base |
| `--magenta` | `#F5138E` | base |
| `--bg` | `var(--pearl)` | fundo da página |
| `--surface` | `#F7F3F1` | cards, inputs, barras (Pearl clareado) |
| `--soft` | `#E2D9D5` | chips, segmentado, hover (Pearl escurecido) |
| `--border` | `#DDD3CF` | bordas |
| `--sand` | `#CBC0BB` | bordas mais fortes, desabilitado |
| `--text` | `var(--ink)` | texto |
| `--muted` | `#5E5B66` | texto secundário (Ink suavizado) |
| `--on-ink` | `var(--pearl)` | texto sobre fundo Ink |
| `--accent` | `var(--magenta)` | fundo de botão principal e indicadores |
| `--accent-hover` | `#D10F7A` | hover/pressionado do acento |
| `--accent-text` | `#C20A70` | magenta usado **como texto/ícone** sobre Pearl |
| `--accent-soft` | `#FCE3F0` | fundo leve de destaque (raro) |

Tokens legados (`--brown`, `--mocha`, `--blush`, `--primary`…) continuam existindo como apelidos para os tokens acima. Não use em código novo.

Cores de status (`--ok`, `--warn`, `--danger`) são funcionais e ficam fora da regra 60/30/10. Use só para status e erros.

## Contraste (WCAG)

| Combinação | Contraste | Regra |
|---|---|---|
| Ink sobre Pearl | 13.4 | ✅ texto em geral |
| `--muted` sobre Pearl | 5.3 | ✅ texto secundário |
| Branco sobre Magenta | 3.9 | ⚠️ só texto **bold ≥ 15px** (botões) |
| Magenta puro sobre Pearl | 3.1 | ❌ não usar para texto. Use `--accent-text` (4.7) |
| Pearl sobre Ink | 13.4 | ✅ banners/hero escuros |

## Componentes

- **Botão padrão** `.btn`: fundo Ink, texto Pearl/branco.
- **Botão principal** `.btn.accent`: fundo Magenta, texto branco. Um por tela, além dos "Agendar".
- **Agendar**: sempre `.btn.accent` (ou equivalente magenta), em qualquer tamanho.
- **Menu inferior**: vidro **desfocado** flutuante (`backdrop-filter: blur(22px) saturate(180%)`, cantos de 32px), com borda brilhante, reflexo `--shine` que desliza com a rolagem e sombras internas. **Tom adaptativo**: a classe `on-dark` deixa ícones e textos claros quando o que passa por trás é escuro. Some ao rolar para baixo e reaparece ao rolar para cima. Ordem do cliente: Início, Serviços, Agenda, Perfil. Item ativo: pílula clara com ícone Magenta. (A lente com distorção líquida foi testada e descartada: não ficava consistente no iPhone.)
- **Logo**: ilustração da mulher de perfil com **cabelo preto** ao vento. A flor de lótus (vitória-régia) continua proibida. (As versões antigas de cabelo vinho estão em `design/logo-vinho/` e não são mais usadas.)
  - `web/public/logo/logo.webp` (512 px, **sem fundo**): use dentro do site (páginas públicas como privacidade e termos; não vai na tela de login/abertura), sempre pequeno (64–96 px) e acima do nome do salão em texto.
  - `web/public/logo/logo-app.webp` (com fundo rosado): só onde precisa de um quadrado cheio.
  - Ícones do app (`icons/icon-*.png`, `apple-touch-icon.png`), `favicon.ico` e `favicon.svg` vêm do `Logo-app.png` (com fundo). O `Logo-app.png` atual é a figura de cabelo preto (recortada do `logo-png.png`) sobre o fundo do logo antigo (degradê pêssego→vinho, arco e onda).
  - Os originais (`Logo-app.png` e `logo-png.png`, 1254 px) são as fontes: não use direto nas telas (pesam ~2 MB). O `logo-png.png` original tem o xadrez de "transparência" desenhado na imagem; a versão sem fundo de verdade é a `logo.png`/`logo.webp`.
  - O logo não conta como Magenta na regra 60/30/10 (é ilustração), mas não o use como fundo nem em tamanho grande.
- **Botão secundário** `.btn.ghost`: superfície Pearl, borda `--sand`, texto Ink.
- **Selecionado** (horário, dia, profissional, aba): fundo ou borda Ink, nunca Magenta.
  - Exceção: **dia selecionado no calendário** fica com miolo Pearl preenchido (texto Ink). Dias com horário mostram só um anel: trilho `--sand` que vai ficando Magenta, no sentido horário, conforme as vagas do dia são reservadas.
  - Na **agenda da dona** (`[square]="true"`), os dias são retângulos de cantos arredondados (o anel segue a borda) e o dia selecionado fica Ink com número branco.
- **Busca da agenda da dona**: a lupa cresce no lugar até virar a barra, com o fundo embaçado. O botão ">" de buscar é verde (`--ok`), a pedido da dona: é a única exceção de cor fora da paleta.
- **Novo agendamento da dona** (botão "+" da agenda): painel que sobe de baixo com o fundo embaçado (`app-bottom-sheet` com `blur` e `tall`), em etapas Cliente → Serviço → Horário → Confirmar. Marcador de etapas no topo: feita = Ink com check, atual = Magenta, próximas = borda `--sand`. Rodapé fixo com "Voltar" (`.btn.ghost`) e "Próximo" (`.btn.accent`), que vira "Agendar" na última etapa. Ali os botões e os horários são retângulos de cantos levemente arredondados (12px e 9px), não pílulas.
- **WhatsApp no card da agenda**: tocar no ícone embaça a tela (o ícone fica nítido, em Ink) e abre opções flutuantes em `--surface` ao lado dele: Lembrete, Confirmação e Enviar mensagem. Sem Magenta.
- **Pagamento da cliente**: só depois de agendar, em um painel que sobe com o fundo embaçado. Copiar o código é `.btn.ghost` e "Anexar comprovante" é `.btn` (Ink), sem Magenta. Resultado da conferência: `--ok` no que confere, `--danger` no que não bate, `--muted` no que não deu para ler.
- **Foco de input**: sem mudança de borda nem anel (nem Ink, nem Magenta): o campo continua com `--border`.
- **Blocos de destaque** (banner da home, hero da abertura): fundo Ink com texto Pearl e no máximo um detalhe Magenta.
- **Placeholders de imagem**: gradiente entre tons de Pearl (`--soft` → `--sand`), ícone em Ink translúcido.
- `theme-color` e `background_color` do PWA: Pearl `#EBE4E1`.

## Checklist antes de entregar uma tela

1. O fundo dominante é Pearl?
2. Fora os "Agendar", há no máximo um botão Magenta visível? E todo "Agendar" está em Magenta?
3. Magenta ocupa só pequenas áreas de foco (~10%)?
4. Nenhum hex solto no componente (só tokens)?
5. Texto magenta usa `--accent-text`?

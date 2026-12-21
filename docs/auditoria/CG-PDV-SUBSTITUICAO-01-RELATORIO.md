# CG-PDV-SUBSTITUICAO-01 — Relatório

PDV real do CDS Gráfica montado a partir de `prototipo-pdv-aprovado.html`, ligado às APIs atuais.

Fontes usadas:
- `C:\Users\User\Downloads\pdv-referencia-visual.zip` (o anexo desta sprint; contém `prototipo-pdv-aprovado.html`)
- `C:\Users\User\Downloads\cdsinho-pacote.zip`
- Referência funcional já auditada do CDS Sistemas em `C:\Users\User\Desktop\CDS SISTMAS`. O arquivo `CDS SISTEMAS(8).zip` não estava em Downloads nem no Desktop.

Arquitetura preservada: Next.js, PostgreSQL `cds_Grafica`, Drizzle, Electron. Sem SQLite, sem Express, sem migration, sem exclusão de cadastro, sem TEF real e sem transmissão SEFAZ.

## Componentes do protótipo preservados

- Topo azul-marinho com onda dourada, marca, Aparência, Calculadora, pílula de caixa, botão âmbar de caixa, empresa, operador e relógio
- Busca grande com ícone de código de barras e botão Buscar
- Card Itens da Venda, faixa de empresa, faixa de origem, tabela, estado vazio e onda inferior
- Carrossel Promoções do dia
- Coluna Resumo, TOTAL, cliente, formas de pagamento e botões grandes
- Rodapé de atalhos F1/F2/F4/F7/F8/F9/F10/F11/ESC
- Barra de status
- Modais de dinheiro, pagamento, venda finalizada, cliente, empresa, cancelar, quantidade, calculadora e menu
- Cores, raios, hierarquia e medidas do CSS aprovado

## Componentes adaptados

- Marca: CDS Gráfica, empresa da sessão
- Catálogo, preços e carrossel: produtos reais do PDV, sem ofertas fictícias
- Terminal: seletor quando houver mais de um; aviso quando não houver terminal ativo
- Abertura de caixa: modal com valor, API real
- Fechar caixa: encaminha à conferência `/pdv/fechamento`; o fechamento financeiro continua indisponível
- F12: estado persistido do terminal, independente do ERP
- Pagamento Pix/Cartão: registro da forma, sem QR falso e sem TEF
- Venda por valor: modal preservado; item avulso com preço livre não entra no carrinho
- Desconto/acréscimo: campos preservados; o servidor ainda não aplica esses valores
- Tipo da venda e entrega: controles visuais preservados; entrega sem serviço real
- Botão de download do pacote CDSinho: removido, conforme a referência

## APIs e serviços conectados

- `GET /api/pdv/terminais?apenasAtivos=1`
- `GET /api/pdv/caixa/sessoes/aberta?terminalId=`
- `POST /api/pdv/caixa/sessoes`
- `GET /api/pdv/produtos`
- `POST /api/pdv/carrinho/calcular`
- `POST /api/pdv/vendas/finalizar`
- `GET/PUT /api/pdv/f12/estado`
- `GET /api/health`
- Clientes ativos da empresa, lidos no servidor da página
- Pacote oficial `public/pdv/cdsinho/` (`cdsinho.js`, `cdsinho.css`, assets)

## Funcionalidades operacionais

- Tela aprovada no PDV autenticado
- Busca real por nome (ex.: caderno → caderno escolar, R$ 15,90)
- Carrossel com produtos reais do catálogo (35 itens elegíveis)
- Relógio, aparência clara/escura, calculadora, menu de módulos
- Atalhos do modelo aprovado
- CDSinho oficial na tela, com sucesso/erro/fala ligados a eventos reais da UI
- Bloqueio operacional sem terminal ativo
- Totais somente após cálculo do servidor
- Finalização comercial pelo endpoint existente, com idempotência
- F12 ON continua bloqueando a finalização na UI (`F12_MOTOR_FISCAL_PENDENTE`)

## Funcionalidades pendentes

- Nenhum terminal ativo no banco oficial: carrinho, caixa aberto, quantidade e finalização completa não puderam ser exercidos ponta a ponta
- Motor fiscal / NFC-e: não alterado; CDSinho não chama `transmitindoNFCe` porque não há transmissão
- TEF e PIX externo: não processados
- Fechamento financeiro de caixa: conferência visual; botão Fechar Caixa da conferência segue desabilitado
- Desconto, acréscimo, venda por valor avulsa, entrega e impressão de cupom
- Promoções com preço “de/por”: não há motor de oferta; o carrossel mostra preço de cadastro
- Homologação Electron: `pnpm cds:start` falhou porque `/api/health` não respondeu em 120 s; a validação visual foi no Next em `http://127.0.0.1:3000/pdv`

## Testes executados e evidências

- `pnpm typecheck` — ok
- `pnpm test:pdv09` — 5/5
- `tests/pdv-ui-finalizacao.test.mjs` — 8/8
- Tela `/pdv` autenticada
- Viewport 1366×768: grade `1004px 332px`, resumo em x=1024, rodapé e status visíveis
- Viewport 1920×1080: resumo em x=1578, largura 332, rodapé e status visíveis
- Busca `caderno` retornou o produto real
- F11 alternou `pdv-app dark`
- Calculadora abriu
- F7 abriu o modal real de abertura de caixa
- Cliente abriu a lista com Consumidor final
- CDSinho presente (`cdsinho-ready`, 8 vídeos, 2 canvas)
- `GET /api/pdv/produtos` = 35; `GET /api/pdv/terminais?apenasAtivos=1` = 0

## Diferenças visuais em relação ao HTML aprovado

- Texto da marca: CDS Gráfica no lugar de CDS Sistemas
- Subtítulo: F12 OFF mostra “PDV – Frente de Caixa”; F12 ON mostra o subtítulo fiscal
- Carrossel sem selo de desconto fictício e sem fotos emoji; cards no estilo `no-photo` com preço de cadastro
- Pílula Pix/Cartão: “registro da forma” no lugar de “QR Code” / “maquininha”
- Botão de download do CDSinho ausente no rodapé
- Aviso de terminal ausente dentro do card de itens, porque o banco oficial não tem terminal ativo
- CDSinho vem do pacote oficial, não do mascote embutido no HTML do protótipo

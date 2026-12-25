# CG-NFCE pré-voo oficial — primeiro teste real

**Data:** 2026-12-25  
**Fonte da verdade:** banco oficial `cds_Grafica`  
**Resultado do pré-voo:** **BLOQUEADO**  
**Transmissão:** não executada  
**Produção:** permanece bloqueada

Nenhum banco temporário foi usado para determinar empresa, produtos ou pagamentos. CRT, cadastro dos produtos e mapa de pagamentos não foram alterados. Gates não foram abertos.

## 1. Conexão oficial

| Item | Valor confirmado |
| --- | --- |
| Banco da URL | `cds_Grafica` |
| `current_database()` | `cds_Grafica` |
| Usuário | `cds_grafica_app` |
| Servidor | `127.0.0.1` |
| Porta | `5432` |
| Journal | `0033_cg_nfce_cliente_id_anulavel.sql` (34 entradas) |

## 2. Empresa

| Campo | Valor oficial |
| --- | --- |
| Razão social | ESQUINAO DA ECONOMIA LTDA |
| CNPJ | `65.***.***/****-50` |
| IE | presente |
| UF / município / IBGE | CE / Juazeiro do Norte / `2307304` |
| Endereço | completo |
| Regime cadastrado | `simples_nacional` |
| CRT | **ausente** (`null`) |
| Ambiente | `homologacao` |
| Produção autorizada | `false` |
| Série NFC-e cadastrada | `1` |
| Próximo número cadastrado | `1000001` |
| Confirmação do contador da série/faixa | não registrada |

O regime `simples_nacional` não foi usado para inferir CRT.

## 3. Produtos do teste

### ID 42 — Grampeador pequeno para 20 folhas

| Campo | Valor |
| --- | --- |
| Código | `TESTE-CG-2026-PAP-15` |
| Ativo / revenda / venda direta | sim / sim / sim |
| Natureza | `mercadoria` |
| Unidade / preço | `un` / `14.90` |
| NCM | `84729040` |
| CFOP | `5102` |
| CSOSN | `102` |
| Origem | `0` |
| CST | ausente |
| CEST | ausente |
| Estoque fiscal disponível | `3.0000` |
| Estoque gerencial | linha ausente |

Com CRT de Simples (`1`, `2` ou `4`), a classificação deste item estaria completa. Sem CRT, a emissão continua recusada.

### ID 44 — Clips metálicos nº 2, pacote com 100

| Campo | Valor |
| --- | --- |
| Código | `TESTE-CG-2026-PAP-17` |
| Ativo / revenda / venda direta | sim / sim / sim |
| Natureza | `mercadoria` |
| Unidade / preço | `pct` / `10.00` |
| NCM | `83059000` |
| CFOP | `5102` |
| CSOSN | `102` |
| Origem | **ausente** |
| CST | ausente |
| CEST | ausente |
| Estoque fiscal disponível | `997.0000` |
| Estoque gerencial | `0.0000` |

Produtos ativos no oficial: 35. Com NCM: 2. Com CFOP: 2. Com origem: 1. Com CSOSN: 2. Com CST: 0.

## 4. Mapa de pagamentos

O mapa do CDS Sistemas (`xmlBuilder.js`) foi conferido. Nenhum código foi criado ou alterado.

| Forma CDS Sistemas | tPag |
| --- | --- |
| dinheiro | `01` |
| pix / pix_tef | `17` |
| cartao_debito | `04` |
| cartao_credito | `03` |
| prazo | `99` |
| transferencia | `18` |
| boleto | `15` |

A Gráfica já replica os códigos operacionais de Dinheiro, PIX, débito, crédito e A Prazo. Isso **não** constitui aprovação formal.

No banco oficial:

- `empresas.config` não possui mapa fiscal aprovado
- formas comerciais cadastradas: Dinheiro, PIX, Cartão de crédito, Cartão de débito, Transferência, Boleto
- a transmissão do PDV ainda envia mapa `aprovado: false` e `codigos: {}`

A última venda oficial (id 19) usou PIX `5.00` + Dinheiro `5.00`. Sem aprovação formal, a pré-emissão recusa.

## 5. PDV e estoque

| Item | Valor oficial |
| --- | --- |
| Terminal operacional | id 6, `PDV -02`, ativo, estação vinculada |
| F12 do terminal | `true` |
| Política `empresas.config.f12` | ausente; padrão `OPERADOR` |
| F12 efetivo | terminal `PDV -02` = Fiscal |
| Caixa aberto | sessão 7, terminal 6, desde 2026-12-23 |
| F12 gravado na abertura da sessão | `false` (a finalização usa o F12 efetivo do servidor, não esse snapshot de abertura) |
| Vendas | 11 |
| Última venda | id 19 / número 11 / `10.00` / F12 ON / fiscal `pendente` / sem cliente |
| Documentos fiscais | 0 |
| `nfce_numeracao` | 0 linhas |
| Tentativas / histórico | 0 / 0 |

Estoque suficiente para uma venda unitária de teste com F12 ON: produto 42 tem 3 no fiscal; produto 44 tem 997 no fiscal.

## 6. Certificado, CSC e endpoints

| Item | Situação |
| --- | --- |
| A1 | `validado`, vigente até 2027-03-28, CNPJ confere |
| CSC homologação | `validado`; identificador e token presentes; valores não exibidos |
| CSC produção | `pendente_validacao`; não usado |
| Endpoints em `fiscal_ambiente_comunicacao` | **nenhuma linha** |
| `documentos_fiscais.cliente_id` | anulável |

## 7. Etapa E e o banco oficial

A recusa vinha de `exigirBancoDescartavelNfce65`: qualquer URL cujo banco fosse `cds_Grafica` lançava `MODULO_ETAPA_POSTERIOR` com a mensagem `A Etapa E não persiste no banco oficial cds_Grafica.`

Essa trava existia para impedir que testes e o fluxo local gravassem no oficial. A composição do PDV já lia `cds_Grafica` com `permitirBancoOficial: true`. O schema oficial `0032`/`0033` já está aplicado. A incompatibilidade comprovada era a ausência de uma guarda própria para persistência oficial.

Correção aplicada:

- testes e `fluxo-teste` continuam recusando `cds_Grafica`
- `exigirBancoOficialHomologacaoNfce65` exige exatamente `cds_Grafica`
- `criarRepositorioEmissaoOficialNfce65` só abre o repositório depois dessa guarda
- produção continua bloqueada
- gates continuam fechados
- nenhuma numeração e nenhum documento foram gravados no oficial

A primeira reserva oficial, quando autorizada, ainda precisa conciliar `nfce_numeracao` vazia com o próximo número cadastrado `1000001`. Essa conciliação não foi feita nesta sprint porque a série/faixa segue sem confirmação do contador.

## 8. Pré-voo da última venda oficial

Leitura da venda 19 em `cds_Grafica`:

- classificação comercial/fiscal da venda: ok (`10.00` fiscal, F12 ON)
- composição do XML: recusada
- código: `CLASSIFICACAO_FISCAL_INCOMPLETA`
- mensagem: `CRT ausente. A emissão não infere o código a partir do regime cadastrado.`

Mesmo com CRT, a origem ausente do produto 44, o mapa não aprovado, os endpoints não persistidos e os gates fechados ainda impediriam a transmissão.

## 9. Impedimentos

1. CRT oficial ausente.
2. Origem da mercadoria ausente no produto 44.
3. Mapa fiscal de pagamentos sem aprovação formal persistida.
4. Série `1` e próximo número `1000001` sem confirmação registrada do contador.
5. `nfce_numeracao` vazia; a semente atual do repositório inicia em `1` se a primeira reserva ocorrer sem conciliar o cadastro.
6. Endpoints de homologação não persistidos.
7. PDV ainda entrega mapa não aprovado na tentativa de transmissão.
8. `emitirNfce65Oficial` continua com `EMISSAO_OFICIAL_NAO_LIBERADA`.
9. Gates fechados: `comunicacaoHomologacaoLiberada = false`, `cadastrarEndpointsReais = false`, `transmitir = false`.

## 10. O que não foi feito

- nenhuma venda nova
- nenhuma transmissão à SEFAZ/SVRS
- nenhum XML oficial gravado
- nenhum gate aberto
- CRT, produtos e mapa de pagamentos inalterados
- produção permanece bloqueada

## 11. Conclusão

**BLOQUEADO**

O procedimento controlado da venda real de teste e da transmissão em homologação **não** foi apresentado como executável. Falta, no banco oficial:

1. CRT informado pelo contador
2. origem do produto 44
3. aprovação formal do mapa de pagamentos, com os mesmos códigos do CDS Sistemas
4. confirmação da série e da numeração de homologação
5. persistência dos endpoints de homologação, com autorização do PO
6. autorização do PO para abrir os três gates só em homologação, depois de novo pré-voo completo

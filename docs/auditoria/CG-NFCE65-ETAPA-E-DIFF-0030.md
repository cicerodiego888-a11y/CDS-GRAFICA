# CG-NFCE65-ETAPA-E — Diff e justificativa da migration 0030

**Data:** 2026-12-23  
**Status:** proposta revisada. Arquivo fora de `src/db/migrations`. Não aplicada no banco oficial.

## 1. Schema real conferido em somente leitura

Banco `cds_Grafica`, PostgreSQL 19.0, journal com 30 entradas, última `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`.

| Objeto | Estado oficial |
| --- | --- |
| `documentos_fiscais` | existe; 0 linhas |
| `venda_id` | existe, anulável, FK para `vendas(id)` |
| `cliente_id` | `NOT NULL`, FK para `clientes(id)` |
| `docfiscal_idemp_idx` | único em `idempotencia_chave` |
| `documentos_fiscais_venda_idx` | índice não único |
| `nfce_numeracao` | inexistente |
| `nfce_emissao_tentativas` | inexistente |
| `empresas.config.fiscal.serieNfce` | ausente |
| vendas / clientes | 0 / 0 |
| empresas | 1 |

A 0030 anterior não colidia com tabelas já criadas. Os riscos eram de desenho, não de dado legado: hoje não há documento fiscal oficial para migrar.

## 2. Diff em relação à proposta da Etapa A

| Tema | Proposta anterior | Revisão da Etapa E | Motivo |
| --- | --- | --- | --- |
| PK de `nfce_numeracao` | `(empresa_id, ambiente)` | `(empresa_id, ambiente, serie)` | A série faz parte da numeração fiscal. Sem ela, duas séries no mesmo ambiente colidem e a troca de série sobrescreve o contador. |
| Protocolo | só `protocolo` / `nfce_emissao_tentativas.protocolo` | `n_prot` no documento e na tentativa; `protocolo` continua espelhando `nProt` | Recibo (`nRec`) e protocolo (`nProt`) precisam de colunas distintas. |
| Recibo | `n_recibo` | mantido e separado de `n_prot` | `cStat` 103 não pode gravar protocolo. |
| Histórico | só tentativas | `nfce_emissao_historico` | Rastreabilidade de estado, recibo, protocolo e reconciliação. |
| Unicidade por venda | `(empresa_id, venda_id, ambiente)` oficial | mantida | Rejeição reprocessa o mesmo documento; o índice impede segundo documento oficial da mesma venda no mesmo ambiente. |
| Unicidade de número | `(empresa, ambiente, serie, numero)` oficial | mantida | Número rejeitado ou incerto permanece no mesmo documento. |
| Unicidade de chave | chave oficial única | mantida | Reprocessamento conserva a chave do mesmo documento. |
| Idempotência | índice global já existente | mantido | A chave `nfce65:empresa:venda:ambiente` já cabe no índice atual. |
| `atualizado_em` | ausente em `documentos_fiscais` | incluído | Datas de alteração. |
| Rollback | recusa se houver documento/XML/protocolo | recusa também se houver tentativa, histórico, `n_recibo` ou `n_prot` | Rollback nunca apaga material fiscal produzido. |
| `cliente_id NOT NULL` | inalterado | inalterado | Compatível com o schema atual. A persistência copia `vendas.cliente_id`. Tornar a coluna anulável exigiria decisão própria. |
| `eventos_fiscais` `ON DELETE CASCADE` | inalterado | inalterado | A persistência oficial não apaga documento. |

## 3. Índices únicos e reprocessamento

Os índices oficiais são parciais (`natureza_emissao = 'oficial'`). A simulação antiga, se existir no futuro, fica fora deles.

Rejeição não cria segundo documento: atualiza o mesmo `id`, conserva série, número e chave, e grava nova linha em `nfce_emissao_tentativas`. Por isso os únicos de venda, número e chave continuam válidos no reprocessamento.

## 4. Concorrência

A reserva abre transação, faz `INSERT ... ON CONFLICT DO NOTHING` na linha de numeração e `SELECT ... FOR UPDATE`. Duas caixas da mesma empresa/ambiente/série serializam no lock. Duas reservas da mesma venda devolvem o documento já existente, pela chave de idempotência e pelo único `(empresa_id, venda_id, ambiente)`.

## 5. Arquivos da proposta

- `docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.proposta.sql`
- `docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.rollback.proposta.sql`

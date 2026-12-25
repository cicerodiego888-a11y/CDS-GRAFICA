# CG-NFCE65-ETAPA-B — XML NFC-e 65 leiaute 4.00 e validação XSD

**Data:** 2026-12-23  
**Status:** Etapa B concluída. Sem assinatura, sem transmissão, sem migration 0030.

## 1. Pacote oficial de schemas

| Campo | Valor |
|-------|--------|
| Fonte | Portal Nacional da NF-e |
| Listagem | https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=BMPFMBoln3w= |
| Download | https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=2ZYbFrRFKL8= |
| Pacote | PL_010i v1.03 |
| Publicação | 21/12/2026 |
| Arquivo | `PL_010i_v1.03.zip` |
| SHA-256 do ZIP | `DCC86A2234395C6BB8EF8D45CA78ADADC41BC384893C96DBF6100BAFA134CE61` |

Hashes SHA-256 dos XSD oficiais de NF-e/NFC-e:

| Arquivo | SHA-256 |
|---------|---------|
| `nfe_v4.00.xsd` | `ADCE3646C13CEB54922EC3142FC1DC45BD4FB839AC35AD583E86C733C07D27DF` |
| `leiauteNFe_v4.00.xsd` | `9C7F07D42F2887C1869ABD28322A9CF80A9EA48975F1D983BAC251731C620091` |
| `tiposBasico_v4.00.xsd` | `772619C85723E598840667CA66E7298A250442DF47EEB94B397D2A333CE62047` |
| `DFeTiposBasicos_v1.00.xsd` | `D3BC7D2C8D99AA0B64559A4FF20211DB0019CD8837C4DCE91975FD2148D31944` |
| `xmldsig-core-schema_v1.01.xsd` | `F56744A5F51C03F027DE13F39F869307091781A9EF1D91B1EBE14719CE28E1AC` |

Os arquivos oficiais estão em `src/lib/nfce65/schemas/oficial/`. A cópia de validação da Etapa B em `src/lib/nfce65/schemas/etapa-b/` apenas torna `Signature` opcional, porque a assinatura pertence à Etapa C.

## 2. Validação XSD efetivamente executada

Validador: `scripts/nfce65/validar-xsd-nfce65.ps1` (XmlSchemaSet do .NET).

XML válido sem destinatário, schema da Etapa B:

```
OK
```

O mesmo XML no schema oficial `nfe_v4.00.xsd`:

```
ERRO 1:1893 O elemento 'NFe' ... conteúdo incompleto. Esperados: 'infNFeSupl' ... bem como 'Signature'
```

XML com NCM inválido:

```
ERRO 1:1025 O elemento '...NCM' é inválido ... Falha na restrição Pattern.
```

## 3. XMLs de teste

- `docs/auditoria/nfce65-etapa-b/valido-homologacao-sem-dest.xml`
- `docs/auditoria/nfce65-etapa-b/valido-homologacao-com-dest.xml`
- `docs/auditoria/nfce65-etapa-b/invalido-ncm.xml`
- `docs/auditoria/nfce65-etapa-b/invalido-sem-pag.xml`
- `docs/auditoria/nfce65-etapa-b/invalido-simulacao.xml`

Os XMLs válidos usam fixtures controladas: modelo 65, `tpAmb=2`, emitente de fixture, NCM/CFOP/CSOSN/origem/tPag informados. Não leem nem gravam o banco oficial.

## 4. Testes

- `npm run test:nfce65b` — 16/16
- `npm run test:nfce65a` — 19/19
- `npm run typecheck` — ok

## 5. Restrições cumpridas

- Migration 0030 não criada nem executada
- Banco oficial não alterado
- Endpoints SVRS não cadastrados
- Sem assinatura e sem transmissão
- Gate de homologação fechado
- PDV, TEF e pagamentos inalterados
- Simulação permanece em `nfce-puro` / `nfce-simulacao`

## 6. Pendências fiscais

1. Cadastro oficial ainda sem NCM/CFOP/CSOSN/origem nos itens; a Etapa B não completa esses campos.
2. Mapa fiscal de pagamentos do PDV ainda não possui aprovação formal no banco oficial.
3. Snapshot de PIS/COFINS não tem CST; o grupo foi omitido porque o XSD o torna opcional e nenhum CST foi inventado.
4. CSOSN fora de 102/103/300/400 exige valores de ICMS ainda não persistidos.
5. IBS/CBS do Simples fora do regime regular só se torna obrigatório em 2027-03-01; bases e alíquotas não foram inventadas.
6. `infNFeSupl` (QR Code) e `Signature` ficam para as etapas seguintes.
7. Série e próximo número NFC-e continuam ausentes no cadastro oficial.
8. Regras de autorização da SVRS (além do XSD) só poderão ser exercitadas depois da abertura do gate.
9. Migration 0030 permanece separada, aguardando autorização específica do PO.

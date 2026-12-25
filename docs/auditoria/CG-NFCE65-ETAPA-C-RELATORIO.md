# CG-NFCE65-ETAPA-C — Assinatura XMLDSig A1 e QR Code NFC-e 65

**Data:** 2026-12-23  
**Status:** Etapa C concluída. Sem transmissão, sem consulta SEFAZ e sem migration 0030.

## 1. Diff dos schemas

Ver `docs/auditoria/CG-NFCE65-ETAPA-C-DIFF-SCHEMAS.md`.

Única alteração da cópia da Etapa B: `ds:Signature` de obrigatório para `minOccurs="0"`. `infNFeSupl` já era `minOccurs="0"` no XSD oficial. Os schemas oficiais permaneceram intactos.

## 2. Arquivos criados

- `src/lib/nfce65/c14n.ts`
- `src/lib/nfce65/assinatura.ts`
- `src/lib/nfce65/qrcode.ts`
- `src/lib/nfce65/servidor-a1.ts`
- `tests/fixtures/nfce65-etapa-c-a1.mjs`
- `tests/nfce65-etapa-c.test.mjs`
- `tests/nfce65-etapa-c-arquitetura.test.mjs`
- `docs/auditoria/CG-NFCE65-ETAPA-C-DIFF-SCHEMAS.md`
- `docs/auditoria/CG-NFCE65-ETAPA-C-RELATORIO.md`
- `docs/auditoria/nfce65-etapa-c/valido-assinado-qrcode.xml`
- `docs/auditoria/nfce65-etapa-c/invalido-assinatura-adulterada.xml`

## 3. Arquivos alterados

- `src/lib/nfce65/contratos.ts`
- `src/lib/nfce65/erros.ts`
- `src/lib/nfce65/motor.ts`
- `src/lib/nfce65/xsd.ts`
- `src/lib/nfce65/index.ts`
- `package.json`

## 4. Algoritmos e especificações

Assinatura, conforme MOC 7.0 e `xmldsig-core-schema_v1.01.xsd` do PL 010i v1.03:

- elemento assinado: `infNFe` (`URI="#NFe"+chave`)
- C14N 1.0: `http://www.w3.org/TR/2001/REC-xml-c14n-20010315`
- SignatureMethod: `rsa-sha1`
- DigestMethod: `sha1`
- Transforms: enveloped-signature + C14N
- KeyInfo: somente `X509Certificate` (EndCertOnly)

QR Code, conforme Manual DANFE NFC-e versão 6.1 (dez/2026), versão 2.00 online, mantida para emitente CNPJ e exigida pelo PO por usar CSC:

- `chave|2|tpAmb|idCSC|hash`
- hash SHA-1 hexadecimal, CSC concatenado sem `|`
- URLs oficiais SEFAZ-CE:
  - homologação QR: `http://nfceh.sefaz.ce.gov.br/pages/ShowNFCe.html`
  - homologação chave: `http://nfceh.sefaz.ce.gov.br/pages/consultaChaveAcesso.jsf`

## 5. Evidências

Assinatura de fixture: `DigestValue=NxunGsAjq5kabvPpWi2Souv4M8s=`  
Verificação independente: ok. XML adulterado: falhou.

QR Code:

```
http://nfceh.sefaz.ce.gov.br/pages/ShowNFCe.html?p=23261211222333000181650010000000071123456783|2|2|1|B8324D54370AC6311A7D08963221BD57EE54B6E8
```

Hash recalculado de forma independente: `B8324D54370AC6311A7D08963221BD57EE54B6E8`.

XSD oficial original do XML completo:

```
OK
```

## 6. Testes

- `npm run test:nfce65c` — 11/11
- `npm run test:nfce65b` — 16/16
- `npm run test:nfce65a` — 19/19
- `npm run typecheck` — ok

Testes usaram A1 e CSC de fixture. Não houve leitura nem gravação no banco oficial e não se usou o certificado real.

## 7. Pendências e riscos

1. Certificado de fixture não é ICP-Brasil; a cadeia oficial só entra com autorização para o A1 real.
2. CSC real de homologação não foi lido nesta etapa.
3. QR Code versão 3.00 não foi adotado; o emitente é CNPJ e o PO exigiu CSC.
4. Contingência offline (`tpEmis=9`) não foi implementada.
5. URLs de consulta CE foram gravadas no XML, sem chamada HTTP.
6. Pendências fiscais da Etapa B (NCM/CFOP/pagamentos/série) permanecem.
7. Migration 0030 continua separada.
8. Gate de homologação permanece fechado.

# CG-NFCE65-ETAPA-C — Diff dos schemas da Etapa B

**Data:** 2026-12-23  
**Schemas oficiais:** intactos. Nenhum arquivo em `schemas/oficial/` foi alterado.

## 1. Arquivos comparados

| Arquivo | Oficial SHA-256 | Etapa B SHA-256 | Resultado |
|---------|-----------------|-----------------|-----------|
| `nfe_v4.00.xsd` | `ADCE3646C13CEB54922EC3142FC1DC45BD4FB839AC35AD583E86C733C07D27DF` | idêntico | sem alteração |
| `tiposBasico_v4.00.xsd` | `772619C85723E598840667CA66E7298A250442DF47EEB94B397D2A333CE62047` | idêntico | sem alteração |
| `DFeTiposBasicos_v1.00.xsd` | `D3BC7D2C8D99AA0B64559A4FF20211DB0019CD8837C4DCE91975FD2148D31944` | idêntico | sem alteração |
| `xmldsig-core-schema_v1.01.xsd` | `F56744A5F51C03F027DE13F39F869307091781A9EF1D91B1EBE14719CE28E1AC` | idêntico | sem alteração |
| `leiauteNFe_v4.00.xsd` | `9C7F07D42F2887C1869ABD28322A9CF80A9EA48975F1D983BAC251731C620091` | `2630D5B9EE8602ACCA56721E05912081030355CCA1F41F325C3AC465F0C2FD9C` | única diferença |

## 2. Diff exato

Único arquivo diferente: `leiauteNFe_v4.00.xsd`.

```diff
--- schemas/oficial/PL_010i_v1.03/NFe/leiauteNFe_v4.00.xsd
+++ schemas/etapa-b/validacao-sem-assinatura/leiauteNFe_v4.00.xsd
@@ -6919,7 +6919,8 @@
 					</xs:sequence>
 				</xs:complexType>
 			</xs:element>
-			<xs:element ref="ds:Signature"/>
+			<!-- Etapa B: Signature permanece no leiaute oficial e só é exigida após a assinatura da Etapa C. -->
+			<xs:element ref="ds:Signature" minOccurs="0"/>
 		</xs:sequence>
 	</xs:complexType>
```

## 3. Alterações de restrição

| Item | Oficial | Cópia Etapa B |
|------|---------|----------------|
| `minOccurs` de `ds:Signature` em `TNFe` | implícito `1` (obrigatório) | `0` (opcional) |
| `maxOccurs` | inalterado (`1`) | inalterado (`1`) |
| tipos | nenhum | nenhum |
| patterns, enumerations, namespaces | nenhum | nenhum |
| `infNFeSupl` | `minOccurs="0"` no oficial | o mesmo, sem alteração |
| demais `minOccurs`/`maxOccurs` | nenhum | nenhum |

Não houve remoção de grupo, tipo ou regra de conteúdo. A única flexibilização foi tornar `Signature` opcional na cópia intermediária.

## 4. Por que o XML sem `infNFeSupl` passou na Etapa B

No leiaute oficial PL 010i v1.03, `infNFeSupl` já é opcional no XSD:

```xml
<xs:element name="infNFeSupl" minOccurs="0">
```

A obrigatoriedade de `infNFeSupl` na NFC-e é regra de autorização, não restrição do XSD. Por isso o XML da Etapa B, sem QR Code e sem assinatura, passou na cópia que só relaxou `Signature`. No XSD oficial original, o mesmo XML falhou porque `TNFe` exige `Signature`.

## 5. Uso na Etapa C

A Etapa C valida o XML completo (`infNFe` + `infNFeSupl` + `Signature`) no XSD oficial original, sem flexibilização. Os arquivos oficiais permanecem com os hashes acima.

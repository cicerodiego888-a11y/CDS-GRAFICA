# CG-FISCAL-04A — Auditoria e contrato do fluxo de emissão NFC-e

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Data:** 2026-12-08  
**Status:** Auditoria concluída; aguardando aprovação do Tech Lead  
**Escopo:** Diagnóstico e contrato técnico. Nenhuma emissão fiscal real implementada.

## Conclusão executiva

Há uma simulação local de NFC-e que valida parte dos dados da venda/pedido, produz XML explicitamente não fiscal e persiste resultado idempotente. Ela não usa a série nem o próximo número NFC-e configurados, não assina com A1 e não transmite. A infraestrutura de segredos e comunicação fiscal é reutilizável, mas ainda não existe uma orquestração que conecte a emissão NFC-e ao certificado, CSC, ambiente, protocolo SEFAZ e impressão DANFE NFC-e.

Nesta auditoria não houve alteração de código operacional, actions, módulos comerciais/PDV, migrations ou banco de dados. A CG-FISCAL-04B não foi iniciada.

## Diagnóstico da estrutura atual

### Cadastro e configuração fiscal

- O cadastro oficial do emitente está em `empresas` e inclui razão social, CNPJ, IE, IM, regime tributário, endereço, município, código IBGE e UF. A tela fiscal lê esses dados, sem duplicá-los na configuração.
- `EmpresaConfig.fiscal` mantém parâmetros editáveis, incluindo ambiente, `serieNfce` e `proximoNumeroNfce`. A validação limita série NFC-e a 1–3 dígitos e número a 1–999999999.
- A configuração técnica de comunicação por ambiente aceita modelo `65`, mas seu default no schema é `55`; essa configuração ainda não está ligada ao fluxo NFC-e.
- A configuração avançada mantém produção desabilitada e força homologação. A tela informa que série e próximo número NFC-e estão preparados, mas não são consumidos pelo fluxo de simulação.
- `configFiscal()` não projeta série nem próximo número NFC-e; o fluxo simulado tem defaults próprios e usa a numeração do pedido.

### Dados fiscais dos produtos e da venda

- `itens` possui NCM, CFOP, unidade comercial e natureza fiscal. Não foram encontrados campos de produto para CST/CSOSN, origem, CEST ou tributação detalhada de ICMS/PIS/COFINS.
- `venda_itens` possui snapshots de descrição, quantidade, unidade, preço, total e atributos fiscais como NCM, CFOP e natureza fiscal.
- A simulação existente parte de `pedidos`/`pedido_itens` e consulta os dados fiscais atuais de `itens`; não consome os snapshots de venda. A seleção da fonte imutável dos dados deve ser definida no contrato de implementação.
- `nfce-puro.ts` valida CNPJ, UF, destinatário opcional, mercadoria, NCM, quantidades e coerência de valores. Isso é validação da simulação, não validação fiscal completa de produção.

### Numeração e documentos

- A configuração e a validação de série/próximo número NFC-e existem, mas `emitirNfceSimulada()` persiste `serie = "SIM"`, usa `pedido.numero` como número e chave não fiscal `SIMULADA-NÃO-FISCAL`.
- A simulação usa transação, bloqueia o pedido (`FOR UPDATE`) e uma chave idempotente por empresa/pedido/fluxo simulado. O schema tem unicidade para `idempotencia_chave`, mas não foi identificado índice único para empresa + modelo + série + número.
- O fluxo atual não reserva nem incrementa `proximoNumeroNfce`; portanto, esses campos não são evidência de controle de duplicidade para emissão real.
- `documentos_fiscais` já oferece campos para tipo, ambiente, série, número, chave, protocolo, XML, status e valores. `eventos_fiscais` guarda eventos e payloads. A simulação persiste documento e eventos, sem protocolo fiscal.

### A1, CSC e separação de ambientes

- O A1 e sua senha são armazenados em envelopes AES-256-GCM, com contexto associado à empresa/finalidade. O inspector PKCS#12 verifica senha, certificado, chave correspondente, CNPJ e datas; os status públicos não retornam senha, arquivo nem chave privada.
- O CSC e seu identificador são criptografados separadamente para homologação e produção. A API recebe ambiente explícito; não há fallback entre ambientes.
- O resolvedor de ambiente carrega configuração, CSC e metadados do certificado para um único ambiente, valida CNPJ monoempresa e não retorna material privado.
- A camada de comunicação verifica expiração e CNPJ do certificado fornecido e exige CSC do ambiente correto quando `requerCsc` é solicitado. Entretanto, `requerCertificado: false` é aceito explicitamente pelo serviço; a futura orquestração de emissão deverá tornar A1 válido obrigatório e não expor esse bypass.
- O serviço de comunicação ainda não exige, por si só, status persistido `validado` do certificado. A composição da validação operacional do A1 deve fazer parte da próxima etapa.

### Motor de comunicação e XML

- `FiscalCommunicationService` e `FiscalConnectionManager` implementam POST HTTPS, TLS/mTLS opcional via PFX, timeout, validação sintática de XML e auditoria redigida. Não interpretam o leiaute semântico de retorno SEFAZ nem extraem cStat, chave/protocolo de autorização ou motivo de rejeição.
- `FiscalEndpointRegistry` mantém endpoints por ambiente e bloqueia URLs que correspondem aos padrões conhecidos de hosts SEFAZ reais. Os endpoints placeholder são documentais; a comunicação não está conectada ao motor NFC-e.
- O bloqueio atual de SEFAZ e o comentário `bloquearSefazReal` não substituem uma política de allowlist explícita na configuração futura. Nenhuma chamada real foi feita nesta auditoria.
- `nfce-puro.ts` gera XML proprietário marcado `SIMULACAO_LOCAL`, com aviso não fiscal, e uma assinatura hash didática. Não é XML NFC-e conforme leiaute oficial, não é assinatura XML A1 e não deve ser enviado.
- `nfe-xml.ts` valida/importa XML de NF-e modelo 55; não é gerador de NFC-e modelo 65. Não foi encontrado XML NFC-e fiscal válido.

### Impressão

- A rota DANFE existente renderiza representação HTML para NF-e modelo 55 e NFS-e. O detalhe do documento não oferece impressão para registros NFC-e simulados.
- Não existe renderizador DANFE NFC-e (modelo 65) conectado a documento autorizado.

## Componentes reutilizáveis

| Componente | Responsabilidade aproveitável | Limite atual |
|---|---|---|
| `fiscal-secret-preparation.ts` | Criptografia autenticada e serviço de armazenamento privado | Não assina XML |
| `fiscal-pkcs12-inspector.ts` / `fiscal-certificate-server.ts` | Inspeção, CNPJ, validade e status do A1 | Não integra emissão NFC-e |
| `fiscal-csc-server.ts` / `fiscal-csc-storage.ts` | CSC criptografado e isolado por ambiente | Não calcula QR Code ou hash de NFC-e |
| `fiscal-environment-resolver.ts` / `fiscal-communication-guards.ts` | Monoempresa, ambiente explícito e prevenção de mistura | Não controla ciclo de emissão |
| `fiscal-communication-service.ts` / `fiscal-connection-manager.ts` | Transporte HTTPS/mTLS genérico, timeout e erros de comunicação | Não implementa protocolo/autorização SEFAZ |
| `fiscal-communication-audit.ts` | Auditoria técnica com redação de dados sensíveis | Não persiste resultado fiscal do documento |
| `documentos_fiscais` / `eventos_fiscais` | Persistência atual de XML, status, protocolo e eventos | Não garantem unicidade de série/número |
| `nfce-simulacao.ts` / `nfce-puro.ts` | Regras e fluxo explicitamente locais da simulação | Não reutilizar XML, assinatura ou número como emissão fiscal |

## Lacunas e riscos a fechar antes da implementação

1. Fonte e snapshot imutável da venda: decidir como relacionar venda, itens e documento sem depender de cadastro de produto que possa mudar.
2. Validação fiscal de emitente, destinatário, itens, CFOP, NCM, tributação e totais compatível com modelo 65 e regras estaduais aplicáveis; revisão contábil necessária para as regras tributárias.
3. Reserva concorrente e não reutilização de número por ambiente/série/modelo, com tratamento explícito de falha após reserva e de duplicidade.
4. Geração do XML oficial modelo 65 e assinatura XMLDSig real com A1, sem reutilizar assinatura demonstrativa.
5. Validação obrigatória de A1 efetivamente válido e compatível com o CNPJ, CSC do ambiente certo e configuração completa antes de permitir transmissão.
6. Adapter SEFAZ homologado, com protocolo e endpoint específicos, sem fallback ou mistura entre homologação e produção. A comunicação genérica atual não constitui autorização SEFAZ.
7. Interpretação semântica da resposta, estados/rejeições, persistência de protocolo/resultado e auditoria sem segredos.
8. Definição de política explícita para produção: habilitação autorizada, configuração isolada, sem dados de teste/fictícios e bloqueios seguros.
9. Renderização e impressão DANFE NFC-e derivada apenas do documento autorizado e conforme o leiaute aplicável.
10. Avaliar persistência e unicidade da numeração, versão de leiaute e demais requisitos somente em etapa aprovada; nenhuma migration foi alterada nesta auditoria.

## Contrato proposto para emissão NFC-e

O fluxo deve ser uma operação de servidor autenticada, com ambiente explícito e sem acesso a material privado no cliente. Cada etapa deve retornar erro tipado e impedir avanço quando uma pré-condição falhar.

| Etapa | Entrada / pré-condição | Responsabilidade e saída |
|---|---|---|
| 1. Receber dados da venda | Venda finalizada, empresa autenticada, itens e valores persistidos | Criar comando interno com referência à venda e snapshot fiscal imutável; rejeitar venda inexistente, inelegível ou de outra empresa |
| 2. Validar emitente | Cadastro oficial da instalação monoempresa | Confirmar CNPJ/UF/IE, regime, endereço e demais campos exigidos para modelo 65; reportar erros sem expor segredos |
| 3. Validar itens e tributação | Snapshot dos itens; somente mercadorias | Validar dados fiscais item a item, códigos e regras aplicáveis; não inferir nem inventar classificação/tributação ausente |
| 4. Calcular totais | Itens validados e valores decimais exatos | Calcular produtos, descontos, acréscimos, tributos e total; reconciliar totais da venda e do documento |
| 5. Reservar numeração e ambiente | Ambiente selecionado explicitamente e configuração daquele ambiente | Reservar número sem duplicidade para modelo 65/série; associar ambiente e instalação à operação, sem defaults cruzados |
| 6. Gerar XML NFC-e | Dados validados, número reservado, leiaute e ambiente conhecidos | Gerar XML oficial modelo 65; validar estrutura e regras do leiaute antes de assinar |
| 7. Assinar com A1 | Certificado persistido, status válido, não expirado e CNPJ compatível | Carregar A1 somente no servidor e assinar XML com chave privada; nunca retornar ou registrar senha/chave/material privado |
| 8. Transmitir | XML assinado, certificado válido, CSC do mesmo ambiente e endpoint autorizado | Enviar exclusivamente ao adapter e ambiente explicitamente selecionados; sem chamada quando qualquer pré-condição faltar |
| 9. Interpretar e persistir resposta | Resposta do adapter/SEFAZ | Distinguir autorizado, rejeitado, contingência/erro técnico conforme escopo aprovado; persistir XML, protocolo, ambiente, status e evento de forma consistente |
| 10. Disponibilizar DANFE NFC-e | Documento autorizado e dados persistidos | Expor impressão apropriada ao modelo 65; não apresentar simulação, rascunho ou rejeição como documento autorizado |

**Invariantes de segurança do contrato**

- Senha, chave privada, PFX, CSC e envelopes nunca aparecem em UI, resposta pública, XML de log ou auditoria.
- O ambiente é fixado no início e propagado por configuração, certificado/CSC, endpoint, documento, evento e resultado. Nenhum fallback entre homologação e produção.
- Transmissão requer certificado A1 válido e compatível, CSC do ambiente quando aplicável e endpoints aprovados. Não existe opção de bypass para uma emissão.
- A numeração é reservada atomicamente e não pode ser reutilizada por duas operações concorrentes.
- Produção só pode receber dados reais, consistentes e validados; fixtures, respostas simuladas e XML demonstrativo permanecem fora do caminho de produção.
- Não tratar resposta HTTP/XML sintaticamente válida como autorização fiscal: o status semântico e protocolo devem ser validados.

## Dependências para uma próxima etapa

- Aprovação do Tech Lead deste diagnóstico e contrato; CG-FISCAL-04B não foi iniciada.
- Definição contábil das regras fiscais e dos dados obrigatórios por cenário/UF.
- Definição técnica aprovada de leiaute 65, assinatura, comunicação SEFAZ e tratamento de contingência, rejeição e timeout.
- Escolha da fonte transacional da venda e dos snapshots fiscais, e decisão autorizada sobre persistência/garantia de unicidade da numeração.
- Configuração operacional segura de chave de criptografia, A1 e CSC por ambiente; testes isolados com simulador e dados sintéticos, sem serviços reais nesta etapa.
- Contrato de impressão DANFE NFC-e e critérios de autorização antes da disponibilização ao usuário.

## Testes executados

| Verificação | Resultado |
|---|---|
| `pnpm exec tsc --noEmit` | **PASS**, exit 0 |
| `pnpm test:fiscal012` | **PASS**, 10/10 |
| `pnpm test:fiscal02` | **PASS**, 13/13 |
| `pnpm test:fiscal03` | **PASS**, 18/18; comunicação apenas com simulador HTTPS local |
| `tests/nfce-simulada.test.ts` via Node 26 com `--experimental-strip-types` | **Casos não executados**: falha ao carregar o módulo porque o import relativo sem extensão (`../src/lib/nfce-puro`) não é resolvido pelo runner. A tentativa com `--experimental-specifier-resolution=node` teve o mesmo resultado |
| `tests/nfce-e2e.test.ts` | **Não executado**: exige banco PostgreSQL temporário validado e contém `TRUNCATE` das tabelas de fixture; nenhum banco de teste foi acessado nesta auditoria |

Avisos de depreciação/module type emitidos por Node nas suítes fiscais não afetaram os resultados. Nenhum teste desta auditoria consumiu serviços fiscais reais, transmitiu documentos ou executou eventos fiscais.

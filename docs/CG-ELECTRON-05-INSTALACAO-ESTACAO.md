# CG-ELECTRON-05 — Instalação / atualização / desinstalação (estação Windows)

Arquitetura: **Electron na estação → Next.js central → PostgreSQL no servidor**.  
O pacote da estação **não** inclui Next.js, PostgreSQL, `DATABASE_URL` nem chaves fiscais.

## Pré-requisitos

- Windows 10/11 x64 na estação.
- Next.js central já publicado e acessível na LAN (mesma porta já aprovada do projeto; não alterar).
- URL do servidor conhecida (ex.: `http://192.168.x.x:3000`).

## Gerar o instalador (homologação / build)

No repositório de desenvolvimento (não na estação do usuário final):

```bat
pnpm install
pnpm electron:pack
```

Artefatos em `release/station/`:

| Artefato | Uso |
|----------|-----|
| `CDS Grafica Estacao-<versão>-win-x64.exe` | Instalador NSIS |
| `win-unpacked/` | Pasta portátil para smoke sem instalar |

Comandos de desenvolvimento **preservados**: `pnpm electron:dev`, `electron:open`, `electron:station`.

## Instalação na estação

1. Copie o instalador NSIS gerado em homologação.
2. Execute o `.exe` e escolha o diretório (NSIS com escolha de pasta).
3. Configure a URL do Next central (**obrigatório** em produção):

### Opção A — variável de ambiente (preferida)

Variável de usuário ou de máquina:

```text
CDS_ELECTRON_URL=http://<host-do-servidor>:3000
```

Reinicie o atalho / faça logoff-logon se a variável for de usuário.

### Opção B — arquivo ao lado do executável

Crie `cds-station.json` no mesmo diretório do `CDS Grafica Estacao.exe`:

```json
{
  "serverOrigin": "http://192.168.0.10:3000"
}
```

Modelo: `electron/cds-station.example.json`.

### Opção C — userData

Após a primeira execução, também é aceito:

`%APPDATA%\CDS Grafica Estacao\cds-station.json`

(mesmo formato JSON).

**Precedência:** `CDS_ELECTRON_URL` → JSON ao lado do `.exe` → JSON em userData.

**Produção (instalador):** a configuração é **obrigatória**. Sem env/JSON válidos a estação mostra a tela de configuração (sem fallback para `127.0.0.1:3000`). Após corrigir o arquivo ou a variável, use **Tentar novamente**.

**Desenvolvimento:** sem variável, o shell de dev ainda usa o default `http://127.0.0.1:3000`.

## Uso

1. Abra **CDS Grafica** pelo atalho.
2. Se faltar configuração, ajuste `CDS_ELECTRON_URL` ou `cds-station.json` e clique em **Tentar novamente**.
3. Com URL válida, a estação consulta `GET /api/health` na origem configurada.
4. Se o Next estiver online (ou degradado mas alcançável), carrega a UI web.
5. Se inacessível, mostra a página offline com “Tentar novamente”.

Não há spawn de Next nem conexão direta ao PostgreSQL na estação.

## Atualização

1. Gere novo instalador com `pnpm electron:pack` (versão em `package.json`).
2. Na estação, execute o novo NSIS sobre a instalação existente (ou desinstale e reinstale).
3. Preserve `CDS_ELECTRON_URL` / `cds-station.json` — não fazem parte do artefato.

Auto-update / assinatura de código: **fora desta sprint**.

## Desinstalação

1. Windows → Aplicativos → **CDS Grafica Estacao** → Desinstalar  
   ou use o desinstalador NSIS gerado.
2. `deleteAppDataOnUninstall` está **desligado**: userData (incluindo `cds-station.json` local) pode permanecer; remova manualmente se desejado.
3. Remova a variável `CDS_ELECTRON_URL` se não for mais necessária.

## O que não fazer

- Não colocar `DATABASE_URL`, senhas PostgreSQL ou certificados fiscais na estação.
- Não instalar o serviço WinSW / Next central a partir deste pacote.
- Não expor a porta 5432 às estações.
- Não alterar a porta oficial do Next sem autorização de arquitetura.

## Segurança do shell (preservada)

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- Preload mínimo (`cdsDesktop` allowlisted)

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function ler(caminho) {
  return readFile(new URL(`../${caminho}`, import.meta.url), "utf8");
}

test("preload e IPC não expõem o segredo da estação", async () => {
  const preload = await ler("electron/preload.ts");
  const ipc = await ler("electron/ipc.ts");
  const tipos = await ler("src/types/cds-desktop.d.ts");
  assert.match(preload, /getEstacaoStatus/);
  assert.match(preload, /autenticarEstacao/);
  assert.doesNotMatch(preload, /segredoProtegido|carregarSegredoEstacao|protegerSegredo|dpapi|userData/i);
  assert.doesNotMatch(preload, /ipcRenderer\.invoke\([^)]*segredo/i);
  assert.doesNotMatch(ipc, /segredoProtegido|carregarSegredoEstacao/);
  assert.doesNotMatch(tipos, /segredo/);
  assert.match(ipc, /cds:estacao:status/);
  assert.match(ipc, /cds:estacao:autenticar/);
});

test("processo principal comprova a estação e o PDV operacional permanece intacto", async () => {
  const main = await ler("electron/main.ts");
  const http = await ler("electron/estacao-http.ts");
  const pdv = await ler("src/components/pdv-operacao.tsx");
  assert.match(main, /inicializarIdentidadeEstacao/);
  assert.match(main, /executarOperacaoEstacao/);
  assert.match(http, /\/api\/pdv\/estacao\/desafio/);
  assert.match(http, /criarProvaEstacao/);
  assert.doesNotMatch(http, /localStorage/);
  assert.doesNotMatch(pdv, /segredoProtegido|estacaoSegredoHash/);
  assert.match(pdv, /Nome deste PDV/);
});

test("rotas da estação exigem sessão, empresa da sessão e SUPER_ADMIN no vínculo", async () => {
  const desafio = await ler("src/app/api/pdv/estacao/desafio/route.ts");
  const vincular = await ler("src/app/api/pdv/estacao/vincular/route.ts");
  const autenticar = await ler("src/app/api/pdv/estacao/autenticar/route.ts");
  const revogar = await ler("src/app/api/pdv/estacao/revogar/route.ts");
  const renovar = await ler("src/app/api/pdv/estacao/renovar/route.ts");
  const dominio = await ler("src/lib/pdv-estacao.ts");
  for (const rota of [desafio, vincular, autenticar, revogar, renovar]) {
    assert.match(rota, /getSessao|sessaoEstacao/);
  }
  assert.match(vincular, /empresaId: sessao\.empresa\.id/);
  assert.match(autenticar, /empresaId: sessao\.empresa\.id/);
  assert.doesNotMatch(vincular, /empresaId:\s*corpo\.body\.empresaId/);
  assert.match(dominio, /ehSuperAdmin/);
  assert.match(dominio, /ESTACAO_NAO_VINCULADA/);
  assert.match(dominio, /VINCULO_DUPLICADO/);
  assert.match(dominio, /hashSegredoEstacao/);
  assert.doesNotMatch(dominio, /insert\(pdvTerminais\)/);
});

test("DPAPI CurrentUser protege o segredo da estação", async () => {
  const dpapi = await ler("electron/estacao-dpapi.ts");
  const identidade = await ler("electron/estacao-identidade.ts");
  assert.match(dpapi, /CurrentUser/);
  assert.match(dpapi, /cds-grafica-estacao-v1/);
  assert.match(identidade, /não será regenerada automaticamente/);
  assert.match(identidade, /cds-estacao/);
});

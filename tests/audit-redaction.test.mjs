import assert from "node:assert/strict";
import test from "node:test";
import { redigirDadosAuditoria, redigirTextoAuditoria } from "../src/lib/audit-redaction.ts";

test("redige segredos por nome de campo, inclusive objetos aninhados e binários", () => {
  const dados = redigirDadosAuditoria({
    senha: "segredo",
    fiscal: {
      cscId: "id-csc",
      csc: "valor-csc",
      accessToken: "token-secreto",
      privateKeyPem: "chave-privada",
      chavePrivada: "chave-privada-pt",
      certificadoPfx: "certificado",
      certificadoA1: "pfx-a1",
      certificadoValidade: "2030-01-01",
      certificadoConfigurado: false,
    },
    arquivo: new Uint8Array([1, 2, 3]),
  });

  assert.deepEqual(dados, {
    senha: "[REDACTED]",
    fiscal: {
      cscId: "[REDACTED]",
      csc: "[REDACTED]",
      accessToken: "[REDACTED]",
      privateKeyPem: "[REDACTED]",
      chavePrivada: "[REDACTED]",
      certificadoPfx: "[REDACTED]",
      certificadoA1: "[REDACTED]",
      certificadoValidade: "2030-01-01",
      certificadoConfigurado: false,
    },
    arquivo: "[REDACTED]",
  });
});

test("redige segredos em texto livre, PEM, JWT e URL com credencial", () => {
  const texto = [
    "senha: aberta",
    "CSC=\"segredo-csc\"",
    "{\"senha\":\"json-segredo\"}",
    "chave privada: conteudo-chave",
    "-----BEGIN PRIVATE KEY-----conteudo-----END PRIVATE KEY-----",
    "https://usuario:senha@host.local/callback",
    "eyJabcdefghijk.abcdefghijk.abcdefgh",
  ].join(" ");

  const redigido = redigirTextoAuditoria(texto);
  assert.doesNotMatch(redigido, /aberta|segredo-csc|json-segredo|conteudo|usuario:senha|eyJabcdefghijk/);
  assert.match(redigido, /\[REDACTED\]/);
});

test("trata referências circulares sem serializar conteúdo recursivo", () => {
  const circular = { visivel: "ok" };
  circular.self = circular;
  assert.deepEqual(redigirDadosAuditoria(circular), { visivel: "ok", self: "[Circular]" });
});

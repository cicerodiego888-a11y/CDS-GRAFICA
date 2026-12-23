"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type TerminalVinculado = {
  codigo: string;
  nome: string;
};

type TerminalOpcao = { id: number; codigo: string; nome: string; ativo: boolean };

type SituacaoEstacao =
  | "carregando"
  | "erro"
  | "vinculada"
  | "pendente"
  | "rejeitada"
  | "livre";

type ResultadoDesktop = { ok: boolean; codigo?: string; message: string; dados?: unknown };

const INTERVALO_CONSULTA_MS = 5000;

async function lerJson(resposta: Response) {
  return (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
}

function dadosDe(resultado: ResultadoDesktop) {
  return (resultado.dados ?? {}) as Record<string, unknown>;
}

export function PdvNomeEstacao({
  aberto,
  onFechar,
  podeGerenciar,
}: {
  aberto: boolean;
  onFechar: () => void;
  podeGerenciar: boolean;
}) {
  const [situacao, setSituacao] = useState<SituacaoEstacao>("carregando");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [vinculado, setVinculado] = useState<TerminalVinculado | null>(null);
  const [nomeSolicitadoAprovado, setNomeSolicitadoAprovado] = useState("");
  const [nomePendente, setNomePendente] = useState("");
  const [motivoRejeicao, setMotivoRejeicao] = useState("");
  const [nome, setNome] = useState("");
  const [terminais, setTerminais] = useState<TerminalOpcao[]>([]);
  const [terminalEscolhido, setTerminalEscolhido] = useState<number | "">("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const pararPoll = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const aplicarSituacao = useCallback((dados: Record<string, unknown>) => {
    const situacaoEstacao = dados.situacao;
    if (situacaoEstacao === "vinculada") {
      const terminal = dados.terminal as (TerminalVinculado & { id?: number }) | undefined;
      if (terminal) {
        setVinculado({ codigo: terminal.codigo, nome: terminal.nome });
        setNome(terminal.nome);
        setNomeSolicitadoAprovado(
          typeof dados.nomeSolicitado === "string" && dados.nomeSolicitado.trim()
            ? dados.nomeSolicitado
            : "",
        );
      }
      setSituacao("vinculada");
      return;
    }
    if (situacaoEstacao === "pendente") {
      setNomePendente(typeof dados.nomeSolicitado === "string" ? dados.nomeSolicitado : "");
      setSituacao("pendente");
      return;
    }
    if (situacaoEstacao === "rejeitada") {
      setMotivoRejeicao(typeof dados.motivo === "string" ? dados.motivo : "");
      setSituacao("rejeitada");
      return;
    }
    setSituacao("livre");
  }, []);

  const consultar = useCallback(async (): Promise<boolean> => {
    const desktop = window.cdsDesktop;
    if (!desktop?.consultarEstacao) return false;
    const resultado = await desktop.consultarEstacao();
    if (!resultado.ok) {
      setErro(resultado.message || "Não foi possível consultar a estação.");
      setSituacao("erro");
      return false;
    }
    aplicarSituacao(dadosDe(resultado));
    return true;
  }, [aplicarSituacao]);

  const carregarTerminais = useCallback(async () => {
    const resposta = await fetch("/api/pdv/terminais?apenasAtivos=1", { cache: "no-store" });
    const corpo = await lerJson(resposta);
    if (!resposta.ok) {
      setErro(String(corpo.erro ?? "Não foi possível listar os terminais."));
      return;
    }
    const dados = Array.isArray(corpo.dados) ? (corpo.dados as TerminalOpcao[]) : [];
    setTerminais(dados.filter((item) => item.ativo));
  }, []);

  useEffect(() => {
    if (!aberto) return;
    let cancelado = false;
    pararPoll();
    setSituacao("carregando");
    setErro("");
    setAviso("");
    setVinculado(null);
    setNomeSolicitadoAprovado("");
    setNomePendente("");
    setMotivoRejeicao("");
    setNome("");
    setTerminais([]);
    setTerminalEscolhido("");
    (async () => {
      try {
        const desktop = window.cdsDesktop;
        if (!desktop?.consultarEstacao) {
          if (!cancelado) {
            setErro("A identificação deste PDV exige o aplicativo da estação.");
            setSituacao("erro");
          }
          return;
        }
        const ok = await consultar();
        if (cancelado || !ok) return;
        if (podeGerenciar) void carregarTerminais();
      } catch {
        if (!cancelado) {
          setErro("Falha ao consultar a identificação deste PDV.");
          setSituacao("erro");
        }
      }
    })();
    return () => {
      cancelado = true;
      pararPoll();
    };
  }, [aberto, consultar, carregarTerminais, pararPoll, podeGerenciar]);

  useEffect(() => {
    if (!aberto || situacao !== "pendente") {
      pararPoll();
      return;
    }
    pollRef.current = setInterval(() => {
      void consultar();
    }, INTERVALO_CONSULTA_MS);
    return pararPoll;
  }, [aberto, situacao, consultar, pararPoll]);

  async function solicitar() {
    if (!window.cdsDesktop?.solicitarEstacao) return;
    setSalvando(true);
    setErro("");
    setAviso("");
    try {
      const resultado = await window.cdsDesktop.solicitarEstacao(nome);
      if (!resultado.ok) {
        setErro(resultado.message || "Não foi possível enviar a solicitação.");
        return;
      }
      const dados = dadosDe(resultado);
      const solicitacao = dados.solicitacao as { nomeSolicitado?: string } | undefined;
      setNomePendente(solicitacao?.nomeSolicitado ?? nome.trim());
      setSituacao("pendente");
      setAviso("Solicitação enviada. Aguardando validação do administrador no ERP.");
    } catch {
      setErro("Falha ao enviar a solicitação deste PDV.");
    } finally {
      setSalvando(false);
    }
  }

  async function vincular() {
    if (terminalEscolhido === "" || !window.cdsDesktop?.vincularEstacao) return;
    setSalvando(true);
    setErro("");
    setAviso("");
    try {
      const resultado = await window.cdsDesktop.vincularEstacao(terminalEscolhido);
      if (!resultado.ok) {
        setErro(resultado.message || "Não foi possível vincular o terminal.");
        return;
      }
      setAviso("Estação vinculada ao terminal selecionado.");
      await consultar();
    } catch {
      setErro("Falha ao vincular esta estação.");
    } finally {
      setSalvando(false);
    }
  }

  async function salvarNome() {
    if (!window.cdsDesktop?.nomearEstacao) return;
    setSalvando(true);
    setErro("");
    setAviso("");
    try {
      const resultado = await window.cdsDesktop.nomearEstacao(nome);
      if (!resultado.ok) {
        setErro(resultado.message || "Não foi possível gravar o nome deste PDV.");
        return;
      }
      const dados = dadosDe(resultado);
      if (typeof dados.nome === "string" && vinculado) {
        setVinculado({ ...vinculado, nome: dados.nome });
        setNome(dados.nome);
      }
      setAviso("Nome deste PDV atualizado.");
    } catch {
      setErro("Falha ao gravar o nome deste PDV.");
    } finally {
      setSalvando(false);
    }
  }

  if (!aberto) return null;

  return (
    <div className="overlay open" id="nomePdvOverlay" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="modal" style={{ maxWidth: 460 }}>
        <h3 id="nomePdvTitle">Nome deste PDV</h3>
        <p className="sub">Identificação desta estação no caixa e no ERP.</p>
        {situacao === "carregando" ? <p className="sub">Consultando a estação…</p> : null}
        {erro ? <p className="sub" role="alert">{erro}</p> : null}
        {aviso ? <p className="sub">{aviso}</p> : null}

        {situacao === "vinculada" && vinculado ? (
          <div>
            <p><strong>Código:</strong> {vinculado.codigo}</p>
            <p><strong>Nome atual:</strong> {vinculado.nome}</p>
            {nomeSolicitadoAprovado && nomeSolicitadoAprovado !== vinculado.nome ? (
              <p><strong>Nome solicitado:</strong> {nomeSolicitadoAprovado}</p>
            ) : null}
            <p><strong>Situação:</strong> Estação vinculada — terminal liberado para uso no caixa.</p>
            {podeGerenciar ? (
              <>
                <label className="sub" htmlFor="nomePdvInput">Novo nome amigável</label>
                <input
                  id="nomePdvInput"
                  value={nome}
                  maxLength={120}
                  onChange={(e) => setNome(e.target.value)}
                  style={{ width: "100%", margin: "8px 0 12px" }}
                />
                <div className="row-btns">
                  <button type="button" className="btn" onClick={onFechar}>Fechar</button>
                  <button type="button" className="btn primary" disabled={salvando} onClick={() => void salvarNome()}>
                    {salvando ? "Salvando…" : "Salvar nome"}
                  </button>
                </div>
              </>
            ) : (
              <p className="sub">Somente o SUPER_ADMIN pode alterar o nome deste PDV.</p>
            )}
          </div>
        ) : null}

        {situacao === "pendente" ? (
          <div>
            <p><strong>Nome solicitado:</strong> {nomePendente || "—"}</p>
            <p><strong>Situação:</strong> Aguardando validação do administrador no ERP.</p>
            <p className="sub">Esta estação não opera como terminal liberado enquanto a solicitação estiver pendente.</p>
            <div className="row-btns">
              <button type="button" className="btn primary" onClick={onFechar}>Fechar</button>
            </div>
          </div>
        ) : null}

        {situacao === "rejeitada" ? (
          <div>
            <p><strong>Situação:</strong> Solicitação rejeitada pelo administrador.</p>
            {motivoRejeicao ? <p className="sub">Motivo: {motivoRejeicao}</p> : null}
            <p className="sub">Você pode enviar uma nova solicitação abaixo.</p>
          </div>
        ) : null}

        {situacao === "livre" || situacao === "rejeitada" ? (
          <div>
            <label className="sub" htmlFor="nomePdvSolicitar">Nome desejado para este PDV</label>
            <input
              id="nomePdvSolicitar"
              value={nome}
              maxLength={120}
              onChange={(e) => setNome(e.target.value)}
              style={{ width: "100%", margin: "8px 0 12px" }}
              placeholder="Ex.: PDV-01"
            />
            <div className="row-btns">
              <button type="button" className="btn" onClick={onFechar}>Fechar</button>
              <button
                type="button"
                className="btn primary"
                disabled={salvando || !nome.trim()}
                onClick={() => void solicitar()}
              >
                {salvando ? "Enviando…" : situacao === "rejeitada" ? "Reenviar solicitação" : "Solicitar identificação"}
              </button>
            </div>
          </div>
        ) : null}

        {situacao === "livre" && podeGerenciar && terminais.length > 0 ? (
          <div>
            <label className="sub" htmlFor="nomePdvTerminal">Ou vincular terminal já cadastrado</label>
            <select
              id="nomePdvTerminal"
              value={terminalEscolhido}
              onChange={(e) => setTerminalEscolhido(e.target.value ? Number(e.target.value) : "")}
              style={{ width: "100%", margin: "8px 0 12px" }}
            >
              <option value="">Selecione o terminal</option>
              {terminais.map((terminal) => (
                <option key={terminal.id} value={terminal.id}>
                  {terminal.codigo} · {terminal.nome}
                </option>
              ))}
            </select>
            <div className="row-btns">
              <button
                type="button"
                className="btn"
                disabled={salvando || terminalEscolhido === ""}
                onClick={() => void vincular()}
              >
                {salvando ? "Vinculando…" : "Vincular terminal"}
              </button>
            </div>
          </div>
        ) : null}

        {situacao === "livre" && podeGerenciar && terminais.length === 0 ? (
          <p className="sub">Nenhum terminal ativo cadastrado. Envie a solicitação acima para o administrador criar e ativar um.</p>
        ) : null}

        {situacao === "erro" ? (
          <div className="row-btns">
            <button type="button" className="btn primary" onClick={onFechar}>Fechar</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

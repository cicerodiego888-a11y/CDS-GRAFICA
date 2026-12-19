import type {
  NovaVersaoParametroRtc,
  RepositorioParametrosRtc,
  VersaoParametroRtc,
} from "./parametros-rtc-repositorio.ts";

function clonar(versao: VersaoParametroRtc): VersaoParametroRtc {
  return { ...versao };
}

export class RepositorioParametrosRtcMemoria implements RepositorioParametrosRtc {
  private sequencia = 1;
  private versoes = new Map<number, VersaoParametroRtc>();
  private filas = new Map<number, Promise<void>>();
  private emCurso = false;

  falharNaProximaEscrita = false;

  async emTransacao<T>(empresaId: number, trabalho: (repo: RepositorioParametrosRtc) => Promise<T>): Promise<T> {
    const anterior = this.filas.get(empresaId) ?? Promise.resolve();
    let liberar!: () => void;
    const atual = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    this.filas.set(empresaId, anterior.then(() => atual));
    await anterior;

    const snapshot = new Map([...this.versoes.entries()].map(([id, versao]) => [id, clonar(versao)]));
    const sequenciaAnterior = this.sequencia;
    this.emCurso = true;
    try {
      const resultado = await trabalho(this);
      return resultado;
    } catch (erro) {
      this.versoes = snapshot;
      this.sequencia = sequenciaAnterior;
      throw erro;
    } finally {
      this.emCurso = false;
      liberar();
    }
  }

  async listarDaEmpresa(empresaId: number): Promise<VersaoParametroRtc[]> {
    return [...this.versoes.values()].filter((versao) => versao.empresaId === empresaId).map(clonar);
  }

  async obterDaEmpresa(empresaId: number, id: number): Promise<VersaoParametroRtc | null> {
    const versao = this.versoes.get(id);
    if (!versao || versao.empresaId !== empresaId) return null;
    return clonar(versao);
  }

  async inserir(versao: NovaVersaoParametroRtc): Promise<VersaoParametroRtc> {
    this.exigirTransacao();
    this.falharSeSolicitado();
    const gravada = { ...versao, id: this.sequencia++ };
    this.versoes.set(gravada.id, gravada);
    return clonar(gravada);
  }

  async atualizar(versao: VersaoParametroRtc): Promise<VersaoParametroRtc> {
    this.exigirTransacao();
    this.falharSeSolicitado();
    const atual = this.versoes.get(versao.id);
    if (!atual || atual.empresaId !== versao.empresaId) {
      throw new Error("Versão inexistente na empresa da transação.");
    }
    this.versoes.set(versao.id, clonar(versao));
    return clonar(versao);
  }

  private exigirTransacao() {
    if (!this.emCurso) {
      throw new Error("Escrita de parâmetro RTC exige transação.");
    }
  }

  private falharSeSolicitado() {
    if (!this.falharNaProximaEscrita) return;
    this.falharNaProximaEscrita = false;
    throw new Error("Falha simulada antes de concluir a persistência.");
  }
}

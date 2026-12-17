"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FocusEvent } from "react";
import { Field, input } from "@/components/ui";

export type EnderecoEmpresaValores = {
  cep: string;
  endereco: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
  codigoMunicipioIbge: string;
};

type EnderecoEmpresaProps = EnderecoEmpresaValores & {
  onChange?: (valores: EnderecoEmpresaValores) => void;
};

type RespostaViaCep = {
  erro?: boolean;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  ibge?: string;
};

export function EnderecoEmpresa(props: EnderecoEmpresaProps) {
  const [cep, setCep] = useState(props.cep);
  const [endereco, setEndereco] = useState(props.endereco);
  const [numero, setNumero] = useState(props.numero);
  const [bairro, setBairro] = useState(props.bairro);
  const [cidade, setCidade] = useState(props.cidade);
  const [uf, setUf] = useState(props.uf);
  const [codigoMunicipioIbge, setCodigoMunicipioIbge] = useState(props.codigoMunicipioIbge);
  const [status, setStatus] = useState("");
  const [buscando, setBuscando] = useState(false);
  const consultaAtual = useRef<AbortController | null>(null);
  const ultimoCepConsultado = useRef("");
  const onChangeRef = useRef(props.onChange);
  onChangeRef.current = props.onChange;
  const sincronizandoProps = useRef(false);

  useEffect(() => {
    sincronizandoProps.current = true;
    setCep(props.cep);
    setEndereco(props.endereco);
    setNumero(props.numero);
    setBairro(props.bairro);
    setCidade(props.cidade);
    setUf(props.uf);
    setCodigoMunicipioIbge(props.codigoMunicipioIbge);
  }, [props.cep, props.endereco, props.numero, props.bairro, props.cidade, props.uf, props.codigoMunicipioIbge]);

  useEffect(() => {
    if (sincronizandoProps.current) {
      sincronizandoProps.current = false;
      return;
    }
    onChangeRef.current?.({
      cep,
      endereco,
      numero,
      bairro,
      cidade,
      uf,
      codigoMunicipioIbge,
    });
  }, [cep, endereco, numero, bairro, cidade, uf, codigoMunicipioIbge]);

  async function consultarCep(valor: string, forcar = false) {
    if (!forcar && ultimoCepConsultado.current === valor) return;
    consultaAtual.current?.abort();
    const controller = new AbortController();
    consultaAtual.current = controller;
    ultimoCepConsultado.current = valor;
    setBuscando(true);
    setStatus("Buscando endereço...");

    try {
      const response = await fetch(`https://viacep.com.br/ws/${valor}/json/`, { signal: controller.signal });
      if (!response.ok) throw new Error("Falha na consulta ao ViaCEP.");

      const dados = (await response.json()) as RespostaViaCep;
      if (dados.erro) {
        setStatus("CEP não encontrado. Verifique o número e tente novamente.");
        return;
      }

      setEndereco(dados.logradouro ?? "");
      setBairro(dados.bairro ?? "");
      setCidade(dados.localidade ?? "");
      setUf(dados.uf ?? "");
      setCodigoMunicipioIbge(dados.ibge ?? "");
      setStatus("Endereço preenchido pelo CEP. Confira o número do imóvel.");
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error("Erro ao consultar CEP:", error);
      setStatus("Não foi possível consultar o CEP. Verifique a conexão e tente novamente.");
    } finally {
      if (consultaAtual.current === controller) setBuscando(false);
    }
  }

  function alterarCep(event: ChangeEvent<HTMLInputElement>) {
    const digitos = event.target.value.replace(/\D/g, "").slice(0, 8);
    const valor = digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;
    setCep(valor);
    consultaAtual.current?.abort();
    setBuscando(false);
    ultimoCepConsultado.current = "";
    setStatus("");

    if (digitos.length === 8) void consultarCep(digitos);
  }

  function consultarAoSair(event: FocusEvent<HTMLInputElement>) {
    const digitos = event.target.value.replace(/\D/g, "").slice(0, 8);
    setCep(digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos);
    if (digitos.length === 8) void consultarCep(digitos);
  }

  return (
    <>
      <Field rotulo="CEP">
        <input name="cep" value={cep} onChange={alterarCep} onBlur={consultarAoSair} maxLength={9} inputMode="numeric" autoComplete="postal-code" className={input} />
        <button type="button" onClick={() => {
          const digitos = cep.replace(/\D/g, "");
          if (digitos.length === 8) void consultarCep(digitos, true);
          else setStatus("Digite os 8 números do CEP para buscar.");
        }} disabled={buscando} className="mt-1 text-xs font-medium text-indigo-600 underline disabled:opacity-50">
          {buscando ? "Buscando..." : "Buscar CEP"}
        </button>
        <span aria-live="polite" className="mt-1 block text-xs text-slate-500">{status}</span>
      </Field>
      <Field rotulo="Rua" className="md:col-span-2">
        <input name="endereco" value={endereco} onChange={(event) => setEndereco(event.target.value)} autoComplete="address-line1" className={input} />
      </Field>
      <Field rotulo="Número">
        <input name="numero" value={numero} onChange={(event) => setNumero(event.target.value)} className={input} />
      </Field>
      <Field rotulo="Bairro" className="md:col-span-2">
        <input name="bairro" value={bairro} onChange={(event) => setBairro(event.target.value)} autoComplete="address-level3" className={input} />
      </Field>
      <Field rotulo="Cidade" className="md:col-span-2">
        <input name="cidade" required value={cidade} onChange={(event) => setCidade(event.target.value)} autoComplete="address-level2" className={input} />
      </Field>
      <Field rotulo="UF">
        <input name="uf" required maxLength={2} value={uf} onChange={(event) => setUf(event.target.value.toUpperCase())} autoComplete="address-level1" className={input} />
      </Field>
      <Field rotulo="Código IBGE do município">
        <input name="codigoMunicipioIbge" value={codigoMunicipioIbge} onChange={(event) => setCodigoMunicipioIbge(event.target.value)} className={input} />
      </Field>
    </>
  );
}

import { useState } from "react";
import { chamarApi } from "../api.js";
import {
    ETAPAS,
    Erro,
    Etiquetas,
    Seletor,
    TEMPERATURAS,
    Temperatura,
    formatarDinheiro,
    montarBusca,
    useDados,
    useEspera,
} from "./comum.jsx";

export default function Funil({ versao, onContato, onAbrirFicha }) {
    const [texto, setTexto] = useState("");
    const [temperatura, setTemperatura] = useState("");
    const [sobre, setSobre] = useState(null); // coluna embaixo do cartão arrastado
    const [falha, setFalha] = useState("");
    const busca = useEspera(texto.trim());
    const {
        dados: colunas,
        erro,
        recarregar,
    } = useDados(`/api/funil?${montarBusca({ busca, temperatura })}`, versao);

    async function mover(id, etapa) {
        try {
            onContato(
                await chamarApi(`/api/contacts/${id}`, {
                    method: "PATCH",
                    body: { stage: etapa },
                }),
            );
            setFalha("");
        } catch (e) {
            setFalha(`Não foi possível mover: ${e.message}`);
        }
        recarregar();
    }

    function soltar(evento, etapa) {
        evento.preventDefault();
        setSobre(null);
        const [id, origem] = evento.dataTransfer
            .getData("text/plain")
            .split("|");
        if (/^\d+$/.test(id) && origem !== etapa) mover(id, etapa);
    }

    return (
        <section className="tela">
            <header className="tela-topo">
                <h2>Funil de vendas</h2>
            </header>
            <div className="tela-filtros">
                <input
                    type="search"
                    aria-label="Buscar no funil"
                    placeholder="Buscar nome, telefone, e-mail ou empresa..."
                    maxLength={100}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                />
                <Seletor
                    rotulo="Filtrar por temperatura"
                    vazio="Toda temperatura"
                    valor={temperatura}
                    opcoes={TEMPERATURAS}
                    onMudar={setTemperatura}
                />
            </div>
            <Erro mensagem={falha || erro} />

            <div className="funil">
                {colunas?.map((col) => (
                    <div
                        key={col.etapa}
                        className={`funil-coluna ${sobre === col.etapa ? "sobre" : ""}`}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setSobre(col.etapa);
                        }}
                        onDragLeave={(e) =>
                            !e.currentTarget.contains(e.relatedTarget) &&
                            setSobre(null)
                        }
                        onDrop={(e) => soltar(e, col.etapa)}
                    >
                        <header>
                            <strong>{col.rotulo}</strong>
                            <span>{col.total}</span>
                            <small>{formatarDinheiro(col.valor)}</small>
                        </header>
                        <ul>
                            {col.contatos.map((c) => (
                                <li
                                    key={c.id}
                                    className="funil-cartao"
                                    draggable
                                    onDragStart={(e) =>
                                        e.dataTransfer.setData(
                                            "text/plain",
                                            `${c.id}|${c.stage}`,
                                        )
                                    }
                                    onDragEnd={() => setSobre(null)}
                                >
                                    <button
                                        type="button"
                                        className="lead-link"
                                        onClick={() => onAbrirFicha(c.id)}
                                    >
                                        {c.name}
                                    </button>
                                    {c.company && <span>{c.company}</span>}
                                    {c.deal_value > 0 && (
                                        <b>{formatarDinheiro(c.deal_value)}</b>
                                    )}
                                    <Temperatura valor={c.temperature} />
                                    <Etiquetas tags={c.tags} />
                                    <Seletor
                                        rotulo={`Mover ${c.name} para`}
                                        valor={c.stage}
                                        opcoes={ETAPAS}
                                        onMudar={(etapa) => mover(c.id, etapa)}
                                    />
                                </li>
                            ))}
                            {col.total > col.contatos.length && (
                                <li className="funil-resto">
                                    Mais {col.total - col.contatos.length} em
                                    Contatos
                                </li>
                            )}
                        </ul>
                    </div>
                ))}
            </div>
        </section>
    );
}

import { useState } from "react";
import { chamarApi } from "../api.js";
import { Erro, formatarDataHora, useDados } from "./comum.jsx";

export function ItemTarefa({ tarefa, onMudou, onAbrir }) {
    const [erro, setErro] = useState("");
    const atrasada = !tarefa.done_at && new Date(tarefa.due_at) < new Date();

    async function executar(opcoes) {
        try {
            await chamarApi(`/api/tarefas/${tarefa.id}`, opcoes);
            onMudou();
        } catch (e) {
            setErro(e.message);
        }
    }

    return (
        <li className={`tarefa ${tarefa.done_at ? "feita" : ""}`}>
            <input
                type="checkbox"
                aria-label={`Concluir: ${tarefa.title}`}
                checked={Boolean(tarefa.done_at)}
                onChange={(e) =>
                    executar({
                        method: "PATCH",
                        body: { done: e.target.checked },
                    })
                }
            />
            <div>
                <p>{tarefa.title}</p>
                <span className={atrasada ? "atrasada" : ""}>
                    {atrasada && "Atrasada: "}
                    {formatarDataHora(tarefa.due_at)}
                </span>
                {onAbrir && (
                    <button
                        type="button"
                        className="lead-link"
                        onClick={() => onAbrir(tarefa.contact_id)}
                    >
                        {tarefa.contact_name}
                    </button>
                )}
                <Erro mensagem={erro} />
            </div>
            <button
                type="button"
                className="tarefa-apagar"
                aria-label={`Apagar tarefa: ${tarefa.title}`}
                onClick={() =>
                    window.confirm("Apagar esta tarefa?") &&
                    executar({ method: "DELETE" })
                }
            >
                ✕
            </button>
        </li>
    );
}

function agrupar(tarefas) {
    const agora = new Date();
    const fimDeHoje = new Date();
    fimDeHoje.setHours(23, 59, 59, 999);
    const grupos = { Atrasadas: [], Hoje: [], Próximas: [] };
    for (const t of tarefas) {
        const prazo = new Date(t.due_at);
        if (prazo < agora) grupos.Atrasadas.push(t);
        else if (prazo <= fimDeHoje) grupos.Hoje.push(t);
        else grupos.Próximas.push(t);
    }
    return Object.entries(grupos).filter(([, lista]) => lista.length);
}

export default function Tarefas({ versao, onAbrirFicha }) {
    const [concluidas, setConcluidas] = useState(false);
    const { dados, erro, recarregar } = useDados(
        `/api/tarefas${concluidas ? "?concluidas=1" : ""}`,
        versao,
    );
    // Ao trocar de aba, a lista antiga ainda está na tela por um instante
    const tarefas = dados?.filter((t) => Boolean(t.done_at) === concluidas);
    const grupos = concluidas
        ? [["Concluídas", tarefas ?? []]]
        : agrupar(tarefas ?? []);

    return (
        <section className="tela">
            <header className="tela-topo">
                <h2>Tarefas</h2>
                <nav className="crm-filtros">
                    {[false, true].map((v) => (
                        <button
                            key={String(v)}
                            type="button"
                            className={concluidas === v ? "ativo" : ""}
                            onClick={() => setConcluidas(v)}
                        >
                            {v ? "Concluídas" : "Abertas"}
                        </button>
                    ))}
                </nav>
            </header>
            <div className="tela-corpo tarefa-grupos">
                <Erro mensagem={erro} />
                {dados && tarefas.length === 0 && (
                    <p className="crm-vazio">
                        {concluidas
                            ? "Nenhuma tarefa concluída ainda."
                            : "Nenhuma tarefa aberta. Crie uma na ficha de um contato."}
                    </p>
                )}
                {grupos.map(
                    ([titulo, lista]) =>
                        lista.length > 0 && (
                            <div key={titulo}>
                                <h3>
                                    {titulo} ({lista.length})
                                </h3>
                                <ul className="tarefa-lista">
                                    {lista.map((t) => (
                                        <ItemTarefa
                                            key={t.id}
                                            tarefa={t}
                                            onMudou={recarregar}
                                            onAbrir={onAbrirFicha}
                                        />
                                    ))}
                                </ul>
                            </div>
                        ),
                )}
            </div>
        </section>
    );
}

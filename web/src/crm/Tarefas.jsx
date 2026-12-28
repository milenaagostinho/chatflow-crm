import { useState } from "react";
import { Button, Card, Checkbox, Tabs } from "@heroui/react";
import { chamarApi } from "../api.js";
import { Icone } from "../icones.jsx";
import { confirmar } from "./Confirmacao.jsx";
import { Erro, Tela, Vazio, formatarDataHora, useDados } from "./comum.jsx";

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

    async function apagar() {
        const texto = `"${tarefa.title}" será apagada.`;
        if (await confirmar({ titulo: "Apagar esta tarefa?", texto }))
            executar({ method: "DELETE" });
    }

    return (
        <li className="flex items-start gap-2 border-b border-separator py-2.5 last:border-0">
            <Checkbox
                variant="secondary"
                className="mt-0.5"
                aria-label={`Concluir: ${tarefa.title}`}
                isSelected={Boolean(tarefa.done_at)}
                onChange={(done) => executar({ method: "PATCH", body: { done } })}
            >
                <Checkbox.Content>
                    <Checkbox.Control className="border border-border-tertiary">
                        <Checkbox.Indicator />
                    </Checkbox.Control>
                </Checkbox.Content>
            </Checkbox>
            <div className="min-w-0 flex-1 text-sm">
                <p
                    className={`wrap-anywhere ${tarefa.done_at ? "text-muted line-through" : ""}`}
                >
                    {tarefa.title}
                </p>
                <p className="flex flex-wrap gap-x-3 text-xs text-muted">
                    <span
                        className={
                            atrasada
                                ? "font-medium text-danger-soft-foreground"
                                : ""
                        }
                    >
                        {atrasada && "Atrasada: "}
                        {formatarDataHora(tarefa.due_at)}
                    </span>
                    {onAbrir && (
                        <button
                            type="button"
                            className="cursor-pointer font-medium text-accent-soft-foreground hover:underline"
                            onClick={() => onAbrir(tarefa.contact_id)}
                        >
                            {tarefa.contact_name}
                        </button>
                    )}
                </p>
                <Erro mensagem={erro} />
            </div>
            <Button
                isIconOnly
                size="sm"
                variant="ghost"
                aria-label={`Apagar tarefa: ${tarefa.title}`}
                onPress={apagar}
            >
                <Icone nome="lixeira" />
            </Button>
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
        <Tela
            titulo="Tarefas"
            acoes={
                <Tabs
                    selectedKey={concluidas ? "concluidas" : "abertas"}
                    onSelectionChange={(aba) =>
                        setConcluidas(aba === "concluidas")
                    }
                >
                    <Tabs.ListContainer>
                        <Tabs.List aria-label="Situação das tarefas">
                            <Tabs.Tab id="abertas">
                                Abertas
                                <Tabs.Indicator />
                            </Tabs.Tab>
                            <Tabs.Tab id="concluidas">
                                Concluídas
                                <Tabs.Indicator />
                            </Tabs.Tab>
                        </Tabs.List>
                    </Tabs.ListContainer>
                </Tabs>
            }
        >
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-px">
                <Erro mensagem={erro} />
                {dados && tarefas.length === 0 && (
                    <Vazio>
                        {concluidas
                            ? "Nenhuma tarefa concluída ainda."
                            : "Nenhuma tarefa aberta. Crie uma na ficha de um contato."}
                    </Vazio>
                )}
                {grupos.map(
                    ([titulo, lista]) =>
                        lista.length > 0 && (
                            <Card key={titulo} className="max-w-3xl shrink-0">
                                <Card.Header>
                                    <Card.Title>
                                        {titulo} ({lista.length})
                                    </Card.Title>
                                </Card.Header>
                                <Card.Content>
                                    <ul>
                                        {lista.map((t) => (
                                            <ItemTarefa
                                                key={t.id}
                                                tarefa={t}
                                                onMudou={recarregar}
                                                onAbrir={onAbrirFicha}
                                            />
                                        ))}
                                    </ul>
                                </Card.Content>
                            </Card>
                        ),
                )}
            </div>
        </Tela>
    );
}

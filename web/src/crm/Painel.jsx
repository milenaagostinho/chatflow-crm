import { Card } from "@heroui/react";
import {
    ETAPAS,
    Erro,
    ORIGENS,
    TEMPERATURAS,
    Tela,
    formatarDinheiro,
    useDados,
} from "./comum.jsx";

export default function Painel({ versao }) {
    const { dados, erro } = useDados("/api/painel", versao);
    const fechados = dados ? dados.ganhos + dados.perdidos : 0;

    return (
        <Tela titulo="Painel">
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-px">
                <Erro mensagem={erro} />
                {dados && (
                    <>
                        <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
                            <Numero
                                rotulo="Contatos"
                                valor={dados.contatos}
                                detalhe={`${dados.novos} nos últimos 7 dias`}
                            />
                            <Numero
                                rotulo="Conversas não lidas"
                                valor={dados.sem_resposta}
                            />
                            <Numero
                                rotulo="Negócios em aberto"
                                valor={formatarDinheiro(dados.em_aberto)}
                            />
                            <Numero
                                rotulo="Vendas ganhas"
                                valor={formatarDinheiro(dados.ganho)}
                                detalhe={
                                    fechados
                                        ? `${dados.ganhos} de ${fechados} negócios encerrados (${Math.round((dados.ganhos / fechados) * 100)}%)`
                                        : "Nenhum negócio encerrado ainda"
                                }
                            />
                            <Numero
                                rotulo="Tarefas abertas"
                                valor={dados.tarefas.abertas}
                                detalhe={
                                    dados.tarefas.atrasadas === 1
                                        ? "1 atrasada"
                                        : `${dados.tarefas.atrasadas} atrasadas`
                                }
                            />
                        </div>
                        <div className="grid items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                            <Barras
                                titulo="Leads por etapa"
                                opcoes={ETAPAS}
                                totais={dados.etapas}
                            />
                            <Barras
                                titulo="Leads por temperatura"
                                opcoes={[
                                    ...TEMPERATURAS,
                                    { valor: null, rotulo: "Sem classificação" },
                                ]}
                                totais={dados.temperaturas}
                            />
                            <Barras
                                titulo="Leads por origem"
                                opcoes={ORIGENS}
                                totais={dados.origens}
                            />
                        </div>
                    </>
                )}
            </div>
        </Tela>
    );
}

function Numero({ rotulo, valor, detalhe }) {
    return (
        <Card>
            <Card.Header>
                <Card.Description>{rotulo}</Card.Description>
                <p className="text-2xl font-semibold tracking-tight">{valor}</p>
                {detalhe && <p className="text-xs text-muted">{detalhe}</p>}
            </Card.Header>
        </Card>
    );
}

function Barras({ titulo, opcoes, totais }) {
    const linhas = opcoes.map((o) => ({
        ...o,
        total: totais.find((t) => t.chave === o.valor)?.total ?? 0,
    }));
    const soma = linhas.reduce((s, l) => s + l.total, 0) || 1;
    const maior = Math.max(1, ...linhas.map((l) => l.total));
    return (
        <Card>
            <Card.Header>
                <Card.Title>{titulo}</Card.Title>
            </Card.Header>
            <Card.Content>
                <ul className="text-sm">
                    {linhas.map((l) => (
                        <li
                            key={l.rotulo}
                            className="group grid grid-cols-[128px_1fr_36px] items-center gap-3 py-1.5"
                            title={`${l.rotulo}: ${l.total} (${Math.round((l.total / soma) * 100)}%)`}
                        >
                            <span className="text-muted">{l.rotulo}</span>
                            <span className="h-3.5">
                                <span
                                    className="block h-full rounded-r bg-accent group-hover:bg-accent-hover"
                                    style={{
                                        width: `${(l.total / maior) * 100}%`,
                                    }}
                                />
                            </span>
                            <b className="text-right font-medium tabular-nums">
                                {l.total}
                            </b>
                        </li>
                    ))}
                </ul>
            </Card.Content>
        </Card>
    );
}

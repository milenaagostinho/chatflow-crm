import {
    ETAPAS,
    Erro,
    ORIGENS,
    TEMPERATURAS,
    formatarDinheiro,
    useDados,
} from "./comum.jsx";

export default function Painel({ versao }) {
    const { dados, erro } = useDados("/api/painel", versao);
    const fechados = dados ? dados.ganhos + dados.perdidos : 0;

    return (
        <section className="tela">
            <header className="tela-topo">
                <h2>Painel</h2>
            </header>
            <div className="tela-corpo">
                <Erro mensagem={erro} />
                {dados && (
                    <>
                        <dl className="numeros">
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
                        </dl>
                        <div className="graficos">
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
        </section>
    );
}

function Numero({ rotulo, valor, detalhe }) {
    return (
        <div>
            <dt>{rotulo}</dt>
            <dd>{valor}</dd>
            {detalhe && <dd className="detalhe">{detalhe}</dd>}
        </div>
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
        <figure className="barras">
            <figcaption>{titulo}</figcaption>
            <ul>
                {linhas.map((l) => (
                    <li
                        key={l.rotulo}
                        title={`${l.rotulo}: ${l.total} (${Math.round((l.total / soma) * 100)}%)`}
                    >
                        <span>{l.rotulo}</span>
                        <div>
                            <i style={{ width: `${(l.total / maior) * 100}%` }} />
                        </div>
                        <b>{l.total}</b>
                    </li>
                ))}
            </ul>
        </figure>
    );
}

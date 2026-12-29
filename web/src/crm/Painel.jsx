// Painel: o que aconteceu no período escolhido e como as coisas estão agora
import { useState } from "react";
import { Card, Chip } from "@heroui/react";
import { Icone } from "../icones.jsx";
import {
    Barras,
    Contador,
    FunilDeEtapas,
    Legenda,
    Linhas,
    MapaDeCalor,
    MiniLinha,
    Rosca,
} from "./graficos.jsx";
import {
    Avatar,
    ETAPAS,
    Erro,
    ORIGENS,
    Seletor,
    TEMPERATURAS,
    Tela,
    useDados,
} from "./comum.jsx";

const PERIODOS = [
    { valor: "7", rotulo: "Últimos 7 dias" },
    { valor: "30", rotulo: "Últimos 30 dias" },
    { valor: "90", rotulo: "Últimos 90 dias" },
];
const SERIES = [
    { chave: "recebidas", rotulo: "Recebidas" },
    { chave: "enviadas", rotulo: "Enviadas" },
];
const FUSO = Intl.DateTimeFormat().resolvedOptions().timeZone;

const reais = (valor) =>
    valor.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: 0,
    });

function formatarEspera(segundos) {
    if (segundos < 60) return `${Math.round(segundos)} s`;
    if (segundos < 3600) return `${Math.round(segundos / 60)} min`;
    const horas = segundos / 3600;
    return horas < 48
        ? `${horas.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`
        : `${Math.round(horas / 24)} dias`;
}

function saudar() {
    const hora = new Date().getHours();
    return hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
}

const curto = (dia) =>
    new Date(`${dia}T12:00`).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
    });

// Em 90 dias, um ponto por semana: dia a dia viraria um borrão
function agrupar(porDia) {
    const tamanho = porDia.length > 31 ? 7 : 1;
    const grupos = [];
    // De trás para a frente, para a última semana ser completa
    for (let fim = porDia.length; fim > 0; fim -= tamanho) {
        const dias = porDia.slice(Math.max(0, fim - tamanho), fim);
        const somar = (chave) => dias.reduce((s, d) => s + d[chave], 0);
        grupos.unshift({
            rotulo: curto(dias[0].dia),
            titulo:
                dias.length > 1
                    ? `${curto(dias[0].dia)} a ${curto(dias.at(-1).dia)}`
                    : curto(dias[0].dia),
            recebidas: somar("recebidas"),
            enviadas: somar("enviadas"),
            leads: somar("leads"),
        });
    }
    return grupos;
}

const totalDe = (totais, chave) => totais.find((t) => t.chave === chave)?.total ?? 0;

export default function Painel({ versao, usuario }) {
    const [dias, setDias] = useState("30");
    const { dados, erro } = useDados(
        `/api/painel?dias=${dias}&fuso=${encodeURIComponent(FUSO)}`,
        versao,
    );
    const carregando = dados && dados.porDia.length !== Number(dias);

    return (
        <Tela
            titulo={`${saudar()}, ${usuario.name.split(/\s+/)[0]}`}
            acoes={
                <Seletor
                    className="w-44"
                    rotulo="Período"
                    valor={dias}
                    opcoes={PERIODOS}
                    onMudar={setDias}
                />
            }
        >
            <div
                className={`painel -mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 pb-2 scrollbar transition-opacity ${carregando ? "opacity-60" : ""}`}
            >
                <Erro mensagem={erro} />
                {dados && <Conteudo dados={dados} />}
            </div>
        </Tela>
    );
}

function Conteudo({ dados }) {
    const { leads, recebidas, vendas, resposta, agora, tarefas } = dados;
    const pontos = agrupar(dados.porDia);
    const encerrados = vendas.ganhos + vendas.perdidos;
    const origens = ORIGENS.map((o) => ({
        chave: o.valor,
        rotulo: o.rotulo,
        total: totalDe(dados.origens, o.valor),
    }))
        .filter((o) => o.total)
        .sort((a, b) => b.total - a.total);

    return (
        <>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-3">
                <Numero
                    ordem={0}
                    rotulo="Leads novos"
                    valor={leads.atual}
                    variacao={leads}
                    grafico={<MiniLinha valores={pontos.map((p) => p.leads)} />}
                />
                <Numero
                    ordem={1}
                    rotulo="Mensagens recebidas"
                    valor={recebidas.atual}
                    variacao={recebidas}
                    grafico={<MiniLinha valores={pontos.map((p) => p.recebidas)} />}
                />
                <Numero
                    ordem={2}
                    rotulo="Vendas ganhas"
                    valor={vendas.atual}
                    formatar={reais}
                    variacao={vendas}
                    detalhe={
                        encerrados
                            ? `${vendas.ganhos} de ${encerrados} encerrados`
                            : "Nenhum negócio encerrado"
                    }
                />
                <Numero
                    ordem={3}
                    rotulo="Tempo até responder"
                    valor={resposta.atual}
                    formatar={formatarEspera}
                    variacao={resposta}
                    menosEhMelhor
                    detalhe={
                        resposta.atual === null
                            ? "Nenhuma resposta ainda"
                            : "Mediana do período"
                    }
                />
            </div>

            <div className="grid gap-3 xl:grid-cols-[2fr_1fr]">
                <Quadro ordem={4} titulo="Mensagens" lado={<Legenda series={SERIES} />}>
                    <Linhas
                        series={SERIES}
                        dados={pontos}
                        descricao="Mensagens recebidas e enviadas no período"
                    />
                </Quadro>
                <Quadro ordem={5} titulo="Quando os clientes escrevem">
                    <MapaDeCalor celulas={dados.horarios} />
                </Quadro>
            </div>

            <h2 className="mt-3 px-1 text-lg font-semibold tracking-tight">Agora</h2>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-3">
                <Atalho
                    ordem={6}
                    para="conversas"
                    icone="conversas"
                    rotulo="Conversas não lidas"
                    valor={agora.nao_lidas}
                    alerta={agora.nao_lidas > 0}
                />
                <Atalho
                    ordem={7}
                    para="funil"
                    icone="funil"
                    rotulo={`Em aberto, em ${agora.negocios} ${agora.negocios === 1 ? "negócio" : "negócios"}`}
                    valor={agora.em_aberto}
                    formatar={reais}
                />
                <Atalho
                    ordem={8}
                    para="tarefas"
                    icone="tarefas"
                    rotulo={
                        tarefas.atrasadas
                            ? `Tarefas abertas, ${tarefas.atrasadas} ${tarefas.atrasadas === 1 ? "atrasada" : "atrasadas"}`
                            : "Tarefas abertas"
                    }
                    valor={tarefas.abertas}
                    alerta={tarefas.atrasadas > 0}
                />
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
                <Quadro ordem={9} titulo="Funil">
                    <FunilDeEtapas
                        linhas={ETAPAS.map((e) => ({
                            chave: e.valor,
                            rotulo: e.rotulo,
                            apagada: e.valor === "perdido",
                            total: totalDe(dados.etapas, e.valor),
                            detalhe: reais(
                                dados.etapas.find((t) => t.chave === e.valor)?.valor ?? 0,
                            ),
                        }))}
                    />
                </Quadro>
                <Quadro ordem={10} titulo="Temperatura dos leads" centro>
                    <Rosca
                        rotulo={agora.contatos === 1 ? "lead" : "leads"}
                        partes={[
                            ...TEMPERATURAS.map((t) => ({
                                rotulo: t.rotulo,
                                total: totalDe(dados.temperaturas, t.valor),
                                cor: `var(--${t.valor})`,
                            })),
                            {
                                rotulo: "Sem classificação",
                                total: totalDe(dados.temperaturas, null),
                                cor: "color-mix(in oklab, var(--muted) 55%, var(--surface))",
                            },
                        ]}
                    />
                </Quadro>
                <Quadro ordem={11} titulo="De onde vêm os leads">
                    {origens.length ? (
                        <Barras linhas={origens} />
                    ) : (
                        <p className="py-6 text-center text-sm text-muted">
                            Nenhum lead ainda.
                        </p>
                    )}
                </Quadro>
                <Quadro ordem={12} titulo="Conversas por atendente">
                    <Barras
                        linhas={dados.equipe.map((a) => ({
                            chave: a.id,
                            rotulo: a.name,
                            total: a.total,
                            antes: (
                                <Avatar
                                    contato={{ name: a.name, phone: a.id }}
                                    tamanho="sm"
                                />
                            ),
                        }))}
                    />
                </Quadro>
            </div>
        </>
    );
}

function Quadro({ ordem, titulo, lado, centro, children }) {
    return (
        <Card className="entra min-w-0" style={{ "--ordem": ordem }}>
            <Card.Header className="flex-row flex-wrap items-center justify-between gap-2">
                <Card.Title>{titulo}</Card.Title>
                {lado}
            </Card.Header>
            <Card.Content className={centro ? "flex-1 justify-center" : ""}>
                {children}
            </Card.Content>
        </Card>
    );
}

function Numero({
    ordem,
    rotulo,
    valor,
    formatar,
    variacao,
    menosEhMelhor,
    detalhe,
    grafico,
}) {
    return (
        <Card className="entra" style={{ "--ordem": ordem }}>
            <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-muted">{rotulo}</p>
                <Variacao {...variacao} menosEhMelhor={menosEhMelhor} />
            </div>
            <div className="flex items-end justify-between gap-3">
                <p className="text-3xl font-semibold tracking-tight">
                    {valor === null ? "–" : <Contador valor={valor} formatar={formatar} />}
                </p>
                {grafico}
                {detalhe && (
                    <p className="pb-1 text-right text-xs text-balance text-muted">
                        {detalhe}
                    </p>
                )}
            </div>
        </Card>
    );
}

// Comparação com o período anterior, do mesmo tamanho
function Variacao({ atual, anterior, menosEhMelhor }) {
    if (!anterior || atual === null) return null;
    const mudou = Math.round(((atual - anterior) / anterior) * 100);
    const bom = menosEhMelhor ? mudou < 0 : mudou > 0;
    return (
        <Chip
            size="sm"
            variant="soft"
            color={mudou === 0 ? "default" : bom ? "success" : "danger"}
            title="Comparado com o período anterior"
        >
            {mudou > 0 ? "↑" : mudou < 0 ? "↓" : "="}{" "}
            {Math.min(999, Math.abs(mudou))}%
            <span className="sr-only"> em relação ao período anterior</span>
        </Chip>
    );
}

function Atalho({ ordem, para, icone, rotulo, valor, formatar, alerta }) {
    return (
        <a
            href={`#${para}`}
            className="entra group flex items-center gap-3.5 rounded-3xl bg-surface p-4 shadow-surface outline-none focus-visible:ring-2 focus-visible:ring-focus"
            style={{ "--ordem": ordem }}
        >
            <span
                className={`grid size-11 shrink-0 place-items-center rounded-2xl ${alerta ? "bg-warning-soft text-warning-soft-foreground" : "bg-accent-soft text-accent-soft-foreground"}`}
            >
                <Icone nome={icone} />
            </span>
            <span className="min-w-0 flex-1">
                <b className="block text-xl font-semibold tracking-tight">
                    <Contador valor={valor} formatar={formatar} />
                </b>
                <span className="block truncate text-sm text-muted">{rotulo}</span>
            </span>
            <span className="rotate-180 text-muted transition-transform group-hover:translate-x-1">
                <Icone nome="voltar" />
            </span>
        </a>
    );
}

// Gráficos do painel, desenhados em SVG, sem biblioteca. As cores e animações ficam em graficos.css
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./graficos.css";

const semMovimento = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Conta do valor que estava na tela até o novo
export function Contador({ valor, formatar = (v) => Math.round(v).toLocaleString("pt-BR") }) {
    const [mostrado, setMostrado] = useState(semMovimento() ? valor : 0);
    const atual = useRef(mostrado);

    useEffect(() => {
        const de = atual.current;
        if (de === valor) return;
        if (semMovimento()) {
            atual.current = valor;
            return setMostrado(valor);
        }
        const inicio = performance.now();
        let quadro;
        const andar = (agora) => {
            const t = Math.min(1, (agora - inicio) / 800);
            atual.current = de + (valor - de) * (1 - (1 - t) ** 3);
            setMostrado(atual.current);
            if (t < 1) quadro = requestAnimationFrame(andar);
        };
        quadro = requestAnimationFrame(andar);
        return () => cancelAnimationFrame(quadro);
    }, [valor]);

    return formatar(mostrado);
}

function useLargura() {
    const caixa = useRef(null);
    const [largura, setLargura] = useState(0);
    useLayoutEffect(() => {
        const observador = new ResizeObserver(([e]) =>
            setLargura(Math.round(e.contentRect.width)),
        );
        observador.observe(caixa.current);
        return () => observador.disconnect();
    }, []);
    return [caixa, largura];
}

const caminho = (pontos) =>
    pontos.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

// Topo "redondo" para o eixo: 7 vira 8, 23 vira 40...
function topoDoEixo(maior) {
    const passo = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000].find(
        (p) => p * 4 >= maior,
    );
    return (passo ?? Math.ceil(maior / 4)) * 4;
}

/* ---------- Mini linha dos números grandes ---------- */

export function MiniLinha({ valores }) {
    const maior = Math.max(1, ...valores);
    const pontos = valores.map((v, i) => [
        2 + (i / Math.max(1, valores.length - 1)) * 92,
        30 - (v / maior) * 26,
    ]);
    return (
        <svg className="mini-linha" viewBox="0 0 100 34" width="100" height="34" aria-hidden="true">
            <path className="lavagem s1" d={`${caminho(pontos)}L94 32L2 32Z`} />
            <path key={valores.join()} className="linha s1 desenha" pathLength="1" d={caminho(pontos)} />
            <circle className="ponta s1" cx={pontos.at(-1)[0]} cy={pontos.at(-1)[1]} r="4" />
        </svg>
    );
}

/* ---------- Linhas com área ---------- */

// series: [{ chave, rotulo }]; dados: [{ rotulo, titulo, [chave]: número }]
export function Linhas({ series, dados, descricao }) {
    const [caixa, largura] = useLargura();
    const [foco, setFoco] = useState(null);
    const altura = 240;
    const [topo, base, esquerda] = [12, altura - 28, 34];
    const direita = largura - 10;
    const maximo = topoDoEixo(Math.max(1, ...dados.flatMap((d) => series.map((s) => d[s.chave]))));
    const x = (i) => esquerda + ((direita - esquerda) * i) / Math.max(1, dados.length - 1);
    const y = (v) => base - ((base - topo) * v) / maximo;
    const salto = Math.ceil(dados.length / Math.max(2, Math.floor(largura / 64)));

    function apontar(evento) {
        const { left } = evento.currentTarget.getBoundingClientRect();
        const i = Math.round(
            ((evento.clientX - left - esquerda) / (direita - esquerda)) * (dados.length - 1),
        );
        setFoco(Math.max(0, Math.min(dados.length - 1, i)));
    }

    function teclar(evento) {
        const passo = { ArrowRight: 1, ArrowLeft: -1 }[evento.key];
        if (!passo) return;
        evento.preventDefault();
        setFoco((f) => Math.max(0, Math.min(dados.length - 1, (f ?? dados.length - 1) + passo)));
    }

    return (
        <div ref={caixa} className="grafico relative">
            {largura > 0 && (
                <svg
                    width={largura}
                    height={altura}
                    role="img"
                    aria-label={descricao}
                    tabIndex={0}
                    className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    onPointerMove={apontar}
                    onPointerLeave={() => setFoco(null)}
                    onKeyDown={teclar}
                    onBlur={() => setFoco(null)}
                >
                    {[0, 1, 2, 3, 4].map((n) => (
                        <g key={n}>
                            <line className="grade" x1={esquerda} x2={direita} y1={y((maximo * n) / 4)} y2={y((maximo * n) / 4)} />
                            <text className="eixo" x={esquerda - 8} y={y((maximo * n) / 4) + 4} textAnchor="end">
                                {((maximo * n) / 4).toLocaleString("pt-BR")}
                            </text>
                        </g>
                    ))}
                    {dados.map(
                        (d, i) =>
                            (dados.length - 1 - i) % salto === 0 && (
                                <text
                                    key={d.titulo}
                                    className="eixo"
                                    x={x(i)}
                                    y={altura - 6}
                                    textAnchor={i === dados.length - 1 ? "end" : i === 0 ? "start" : "middle"}
                                >
                                    {d.rotulo}
                                </text>
                            ),
                    )}
                    {foco !== null && <line className="mira" x1={x(foco)} x2={x(foco)} y1={topo} y2={base} />}
                    {series.map((s, n) => {
                        const linha = caminho(dados.map((d, i) => [x(i), y(d[s.chave])]));
                        return (
                            <g key={`${s.chave}-${dados.length}-${dados[0]?.titulo}`} className={`s${n + 1}`}>
                                <path className="lavagem surge" d={`${linha}L${x(dados.length - 1)} ${base}L${x(0)} ${base}Z`} />
                                <path className="linha desenha" pathLength="1" d={linha} />
                                {foco !== null && (
                                    <circle className="ponta" cx={x(foco)} cy={y(dados[foco][s.chave])} r="5" />
                                )}
                            </g>
                        );
                    })}
                </svg>
            )}
            {foco !== null && (
                <Dica
                    x={x(foco)}
                    y={topo}
                    largura={largura}
                    titulo={dados[foco].titulo}
                    linhas={series.map((s, n) => ({
                        rotulo: s.rotulo,
                        valor: dados[foco][s.chave].toLocaleString("pt-BR"),
                        classe: `s${n + 1}`,
                    }))}
                />
            )}
            <table className="sr-only">
                <caption>{descricao}</caption>
                <thead>
                    <tr>
                        <th>Período</th>
                        {series.map((s) => <th key={s.chave}>{s.rotulo}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {dados.map((d) => (
                        <tr key={d.titulo}>
                            <th>{d.titulo}</th>
                            {series.map((s) => <td key={s.chave}>{d[s.chave]}</td>)}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function Dica({ x, y, largura, titulo, linhas }) {
    const virar = x > largura / 2;
    return (
        <div
            className="pointer-events-none absolute z-10 rounded-xl bg-overlay px-3 py-2 text-xs whitespace-nowrap shadow-overlay"
            style={{ top: y, left: x, transform: `translateX(${virar ? "calc(-100% - 12px)" : "12px"})` }}
        >
            <p className="mb-1 text-muted">{titulo}</p>
            {linhas.map((l) => (
                <p key={l.rotulo} className="flex items-center gap-2">
                    <span className={`chave ${l.classe}`} />
                    <b className="font-semibold tabular-nums">{l.valor}</b>
                    <span className="text-muted">{l.rotulo}</span>
                </p>
            ))}
        </div>
    );
}

export function Legenda({ series }) {
    return (
        <ul className="flex gap-4 text-xs text-muted">
            {series.map((s, n) => (
                <li key={s.chave} className="flex items-center gap-1.5">
                    <span className={`chave s${n + 1}`} />
                    {s.rotulo}
                </li>
            ))}
        </ul>
    );
}

/* ---------- Mapa de calor: dia da semana e horário ---------- */

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const FAIXAS = [2, 3, 4, 5, 6, 7]; // de 3 em 3 horas, das 6h à meia-noite. A madrugada entra só se houver

export function MapaDeCalor({ celulas }) {
    const totais = new Map(celulas.map((c) => [`${c.dia}-${c.faixa}`, c.total]));
    const maior = Math.max(1, ...celulas.map((c) => c.total));
    const faixas = celulas.some((c) => c.faixa < 2) ? [0, 1, ...FAIXAS] : FAIXAS;
    return (
        <table className="mapa-calor w-full table-fixed text-xs">
            <thead>
                <tr>
                    <td className="w-9" />
                    {faixas.map((f) => (
                        <th key={f} scope="col" className="pb-1.5 text-left font-normal text-muted">
                            {f * 3}h
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {[1, 2, 3, 4, 5, 6, 0].map((dia, linha) => (
                    <tr key={dia}>
                        <th scope="row" className="text-left font-normal text-muted">{SEMANA[dia]}</th>
                        {faixas.map((f, coluna) => {
                            const total = totais.get(`${dia}-${f}`) ?? 0;
                            const texto = `${SEMANA[dia]}, das ${f * 3}h às ${f * 3 + 3}h: ${total} ${total === 1 ? "mensagem" : "mensagens"}`;
                            return (
                                <td key={f} className="p-0" title={texto}>
                                    <span
                                        className="celula"
                                        style={{
                                            "--forca": total ? 0.18 + 0.82 * (total / maior) : 0,
                                            animationDelay: `${(linha + coluna) * 25}ms`,
                                        }}
                                    >
                                        <span className="sr-only">{total}</span>
                                    </span>
                                </td>
                            );
                        })}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/* ---------- Rosca ---------- */

// partes: [{ rotulo, total, cor }]
export function Rosca({ partes, rotulo }) {
    const [foco, setFoco] = useState(null);
    const [pronta, setPronta] = useState(semMovimento());
    useEffect(() => {
        const espera = setTimeout(() => setPronta(true), 60);
        return () => clearTimeout(espera);
    }, []);

    const soma = partes.reduce((s, p) => s + p.total, 0);
    const raio = 58;
    const volta = 2 * Math.PI * raio;
    const comValor = partes.filter((p) => p.total > 0);
    const espaco = comValor.length > 1 ? 3 : 0; // separa as fatias
    let andado = 0;
    const emFoco = partes.find((p) => p.rotulo === foco);

    return (
        <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-4">
            <div className="relative size-40 shrink-0">
                <svg viewBox="0 0 160 160" className="size-full -rotate-90" aria-hidden="true">
                    <circle className="trilho" cx="80" cy="80" r={raio} strokeWidth="20" />
                    {comValor.map((p) => {
                        const tamanho = (p.total / soma) * volta;
                        const inicio = andado;
                        andado += tamanho;
                        return (
                            <circle
                                key={p.rotulo}
                                className="fatia"
                                cx="80"
                                cy="80"
                                r={raio}
                                stroke={p.cor}
                                strokeWidth={foco === p.rotulo ? 25 : 20}
                                opacity={foco && foco !== p.rotulo ? 0.35 : 1}
                                strokeDasharray={`${pronta ? Math.max(1, tamanho - espaco) : 0} ${volta}`}
                                strokeDashoffset={-inicio}
                                onPointerEnter={() => setFoco(p.rotulo)}
                                onPointerLeave={() => setFoco(null)}
                            />
                        );
                    })}
                </svg>
                <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                    <b className="text-2xl font-semibold">
                        <Contador valor={emFoco ? emFoco.total : soma} />
                    </b>
                    <span className="text-xs text-muted">{emFoco ? emFoco.rotulo : rotulo}</span>
                </div>
            </div>
            <ul className="min-w-40 flex-1 text-sm">
                {partes.map((p) => (
                    <li
                        key={p.rotulo}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors data-[foco=true]:bg-default"
                        data-foco={foco === p.rotulo}
                        onPointerEnter={() => setFoco(p.total ? p.rotulo : null)}
                        onPointerLeave={() => setFoco(null)}
                    >
                        <span className="size-2.5 rounded-full" style={{ background: p.cor }} />
                        <span className="flex-1 text-muted">{p.rotulo}</span>
                        <b className="font-medium tabular-nums">{p.total}</b>
                        <span className="w-10 text-right text-xs text-muted tabular-nums">
                            {soma ? Math.round((p.total / soma) * 100) : 0}%
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/* ---------- Barras deitadas ---------- */

// linhas: [{ chave, rotulo, total, detalhe, antes }]. "antes" fica à esquerda do nome (foto, por exemplo)
export function Barras({ linhas }) {
    const maior = Math.max(1, ...linhas.map((l) => l.total));
    return (
        <ul className="flex flex-col gap-3 text-sm">
            {linhas.map((l, i) => (
                <li key={l.chave} className="barra-linha" title={`${l.rotulo}: ${l.total}`}>
                    <div className="mb-1.5 flex items-center gap-2">
                        {l.antes}
                        <span className="flex-1 truncate">{l.rotulo}</span>
                        {l.detalhe && <span className="text-xs text-muted tabular-nums">{l.detalhe}</span>}
                        <b className="min-w-6 text-right font-medium tabular-nums">
                            <Contador valor={l.total} />
                        </b>
                    </div>
                    <div className="trilho-barra">
                        <span
                            className="barra-cheia"
                            style={{ width: `${(l.total / maior) * 100}%`, animationDelay: `${i * 70}ms` }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
}

/* ---------- Funil ---------- */

export function FunilDeEtapas({ linhas }) {
    const maior = Math.max(1, ...linhas.map((l) => l.total));
    return (
        <ul className="flex flex-col gap-1.5 text-sm">
            {linhas.map((l, i) => (
                <li
                    key={l.chave}
                    className="grid grid-cols-[minmax(92px,1fr)_minmax(0,2.2fr)_minmax(76px,auto)] items-center gap-3"
                    title={`${l.rotulo}: ${l.total}`}
                >
                    <span className="truncate text-muted">{l.rotulo}</span>
                    <span className="flex h-8 justify-center">
                        <span
                            className="etapa-funil"
                            data-vazia={l.total === 0}
                            data-apagada={l.apagada}
                            style={{
                                width: `${l.total ? Math.max(9, (l.total / maior) * 100) : 100}%`,
                                animationDelay: `${i * 80}ms`,
                            }}
                        >
                            {l.total}
                        </span>
                    </span>
                    <span className="text-right text-xs text-muted tabular-nums">{l.detalhe}</span>
                </li>
            ))}
        </ul>
    );
}

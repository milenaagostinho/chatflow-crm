import { useEffect, useState } from "react";
import { chamarApi } from "../api.js";
import { formatarTelefone } from "../telefone.js";
import {
    Avatar,
    ETAPAS,
    Erro,
    Etiquetas,
    ORIGENS,
    Seletor,
    TEMPERATURAS,
    Temperatura,
    formatarDinheiro,
    formatarQuando,
    montarBusca,
    rotuloDe,
    useDados,
    useEspera,
} from "./comum.jsx";

const POR_PAGINA = 25;
const SEM_FILTRO = { etapa: "", temperatura: "", etiqueta: "" };

// O nome vem do cliente: sem isso, a planilha poderia executar um texto como "=..."
function celula(valor) {
    let texto = String(valor ?? "");
    if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
    return `"${texto.replaceAll('"', '""')}"`;
}

async function exportarCsv(filtros) {
    const contatos = [];
    for (let pagina = 1; ; pagina++) {
        const dados = await chamarApi(
            `/api/leads?${montarBusca({ ...filtros, limite: 100, pagina })}`,
        );
        contatos.push(...dados.contatos);
        if (dados.contatos.length < 100) break;
    }
    const linhas = [
        "Nome;Telefone;E-mail;Empresa;Origem;Responsável;Temperatura;Etapa;Valor;Etiquetas",
        ...contatos.map((c) =>
            [
                c.name,
                formatarTelefone(c.phone),
                c.email,
                c.company,
                rotuloDe(ORIGENS, c.source),
                c.owner,
                rotuloDe(TEMPERATURAS, c.temperature),
                rotuloDe(ETAPAS, c.stage),
                c.deal_value.toFixed(2).replace(".", ","),
                c.tags.join(", "),
            ]
                .map(celula)
                .join(";"),
        ),
    ];
    const url = URL.createObjectURL(
        new Blob(["\uFEFF" + linhas.join("\r\n")], { type: "text/csv" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "contatos.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Contatos({ versao, onAbrirFicha, onAbrirConversa }) {
    const [texto, setTexto] = useState("");
    const [filtro, setFiltro] = useState(SEM_FILTRO);
    const [pagina, setPagina] = useState(1);
    const [criando, setCriando] = useState(false);
    const [exportando, setExportando] = useState(false);
    const busca = useEspera(texto.trim());

    const filtros = { busca, ...filtro };
    const { dados, erro, recarregar } = useDados(
        `/api/leads?${montarBusca({ ...filtros, pagina, limite: POR_PAGINA })}`,
        versao,
    );
    const { dados: etiquetas } = useDados("/api/tags", versao);
    const paginas = Math.max(1, Math.ceil((dados?.total ?? 0) / POR_PAGINA));

    useEffect(() => setPagina(1), [busca, filtro]);
    // A última página pode sumir quando contatos são apagados
    useEffect(() => {
        if (dados && pagina > paginas) setPagina(paginas);
    }, [dados, pagina, paginas]);

    const mudar = (nome) => (valor) =>
        setFiltro((f) => ({ ...f, [nome]: valor }));

    async function exportar() {
        setExportando(true);
        try {
            await exportarCsv(filtros);
        } catch (e) {
            window.alert(`Não foi possível exportar: ${e.message}`);
        } finally {
            setExportando(false);
        }
    }

    return (
        <section className="tela">
            <header className="tela-topo">
                <h2>Contatos{dados && ` (${dados.total})`}</h2>
                <button
                    type="button"
                    className="botao"
                    onClick={exportar}
                    disabled={exportando || !dados?.total}
                >
                    {exportando ? "Exportando..." : "Exportar CSV"}
                </button>
                <button
                    type="button"
                    className="botao principal"
                    onClick={() => setCriando(true)}
                >
                    Novo contato
                </button>
            </header>

            <div className="tela-filtros">
                <input
                    type="search"
                    aria-label="Buscar contato"
                    placeholder="Buscar nome, telefone, e-mail ou empresa..."
                    maxLength={100}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                />
                <Seletor
                    rotulo="Filtrar por temperatura"
                    vazio="Toda temperatura"
                    valor={filtro.temperatura}
                    opcoes={TEMPERATURAS}
                    onMudar={mudar("temperatura")}
                />
                <Seletor
                    rotulo="Filtrar por etapa"
                    vazio="Toda etapa"
                    valor={filtro.etapa}
                    opcoes={ETAPAS}
                    onMudar={mudar("etapa")}
                />
                <Seletor
                    rotulo="Filtrar por etiqueta"
                    vazio="Toda etiqueta"
                    valor={filtro.etiqueta}
                    opcoes={(etiquetas ?? []).map((t) => ({
                        valor: t,
                        rotulo: t,
                    }))}
                    onMudar={mudar("etiqueta")}
                />
            </div>

            <div className="tela-corpo">
                <Erro mensagem={erro} />
                {dados?.total === 0 && (
                    <p className="crm-vazio">Nenhum contato encontrado.</p>
                )}
                {dados?.total > 0 && (
                    <table className="contatos">
                        <thead>
                            <tr>
                                <th>Contato</th>
                                <th>Classificação</th>
                                <th>Etapa</th>
                                <th className="numero">Valor</th>
                                <th>Etiquetas</th>
                                <th>Responsável</th>
                                <th>Última msg.</th>
                                <th>
                                    <span className="so-leitor">Ações</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {dados.contatos.map((c) => (
                                <tr key={c.id} onClick={() => onAbrirFicha(c.id)}>
                                    <td>
                                        <div className="contatos-nome">
                                            <Avatar contato={c} />
                                            <div>
                                                <button
                                                    type="button"
                                                    className="lead-link"
                                                >
                                                    {c.name}
                                                </button>
                                                <span>
                                                    {formatarTelefone(c.phone)}
                                                    {c.company &&
                                                        `, ${c.company}`}
                                                </span>
                                            </div>
                                        </div>
                                    </td>
                                    <td>
                                        <Temperatura valor={c.temperature} />
                                    </td>
                                    <td>{rotuloDe(ETAPAS, c.stage)}</td>
                                    <td className="numero">
                                        {c.deal_value > 0 &&
                                            formatarDinheiro(c.deal_value)}
                                    </td>
                                    <td>
                                        <Etiquetas tags={c.tags} />
                                    </td>
                                    <td>{c.owner}</td>
                                    <td>{formatarQuando(c.last_message_at)}</td>
                                    <td>
                                        <button
                                            type="button"
                                            className="botao"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onAbrirConversa(c);
                                            }}
                                        >
                                            Conversar
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {paginas > 1 && (
                <footer className="tela-paginas">
                    <button
                        type="button"
                        className="botao"
                        disabled={pagina === 1}
                        onClick={() => setPagina(pagina - 1)}
                    >
                        Anterior
                    </button>
                    <span>
                        Página {pagina} de {paginas}
                    </span>
                    <button
                        type="button"
                        className="botao"
                        disabled={pagina >= paginas}
                        onClick={() => setPagina(pagina + 1)}
                    >
                        Próxima
                    </button>
                </footer>
            )}

            {criando && (
                <NovoContato
                    onFechar={() => setCriando(false)}
                    onCriado={(contato) => {
                        setCriando(false);
                        recarregar();
                        onAbrirFicha(contato.id);
                    }}
                />
            )}
        </section>
    );
}

function NovoContato({ onFechar, onCriado }) {
    const [erro, setErro] = useState("");
    const [salvando, setSalvando] = useState(false);

    async function criar(evento) {
        evento.preventDefault();
        const campos = Object.fromEntries(new FormData(evento.currentTarget));
        setSalvando(true);
        try {
            onCriado(
                await chamarApi("/api/contacts", {
                    method: "POST",
                    body: { ...campos, temperature: campos.temperature || null },
                }),
            );
        } catch (e) {
            setErro(e.message);
            setSalvando(false);
        }
    }

    return (
        <dialog
            className="novo-contato"
            ref={(d) => d && !d.open && d.showModal()}
            onClose={onFechar}
        >
            <form onSubmit={criar}>
                <h3>Novo contato</h3>
                <label className="ficha-campo">
                    Nome
                    <input name="name" required maxLength={100} />
                </label>
                <label className="ficha-campo">
                    Telefone
                    <input
                        name="phone"
                        required
                        inputMode="tel"
                        placeholder="(11) 98888-7777"
                    />
                </label>
                <label className="ficha-campo">
                    E-mail
                    <input name="email" type="email" maxLength={200} />
                </label>
                <label className="ficha-campo">
                    Empresa
                    <input name="company" maxLength={100} />
                </label>
                <label className="ficha-campo">
                    Origem
                    <select name="source" defaultValue="outro">
                        {ORIGENS.map((o) => (
                            <option key={o.valor} value={o.valor}>
                                {o.rotulo}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="ficha-campo">
                    Temperatura
                    <select name="temperature">
                        <option value="">Sem classificação</option>
                        {TEMPERATURAS.map((t) => (
                            <option key={t.valor} value={t.valor}>
                                {t.rotulo}
                            </option>
                        ))}
                    </select>
                </label>
                <Erro mensagem={erro} />
                <footer className="ficha-acoes">
                    <button type="button" className="botao" onClick={onFechar}>
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        className="botao principal"
                        disabled={salvando}
                    >
                        Criar contato
                    </button>
                </footer>
            </form>
        </dialog>
    );
}

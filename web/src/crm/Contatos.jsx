import { useEffect, useState } from "react";
import {
    Button,
    Input,
    Label,
    Modal,
    Pagination,
    Table,
    TextField,
    toast,
} from "@heroui/react";
import { chamarApi } from "../api.js";
import { Icone } from "../icones.jsx";
import { formatarTelefone } from "../telefone.js";
import {
    Avatar,
    ETAPAS,
    Erro,
    Etiquetas,
    ORIGENS,
    Seletor,
    TEMPERATURAS,
    Tela,
    Temperatura,
    Vazio,
    formatarDinheiro,
    formatarQuando,
    montarBusca,
    rotuloDe,
    useDados,
    useEspera,
} from "./comum.jsx";
import { Busca } from "./Busca.jsx";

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
            toast.danger(`Não foi possível exportar: ${e.message}`);
        } finally {
            setExportando(false);
        }
    }

    return (
        <Tela
            titulo={`Contatos${dados ? ` (${dados.total})` : ""}`}
            acoes={
                <>
                    <Button
                        variant="outline"
                        onPress={exportar}
                        isPending={exportando}
                        isDisabled={!dados?.total}
                    >
                        <Icone nome="baixar" />
                        {exportando ? "Exportando..." : "Exportar CSV"}
                    </Button>
                    <Button onPress={() => setCriando(true)}>
                        <Icone nome="mais" />
                        Novo contato
                    </Button>
                </>
            }
            filtros={
                <>
                    <Busca rotulo="Buscar contato" valor={texto} onMudar={setTexto} />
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
                </>
            }
        >
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-px">
                <Erro mensagem={erro} />
                {dados?.total === 0 && <Vazio>Nenhum contato encontrado.</Vazio>}
                {dados?.total > 0 && (
                    <TabelaDeContatos
                        contatos={dados.contatos}
                        onAbrirFicha={onAbrirFicha}
                        onAbrirConversa={onAbrirConversa}
                    />
                )}
            </div>

            {paginas > 1 && (
                <Pagination className="justify-center">
                    <Pagination.Content>
                        <Pagination.Item>
                            <Pagination.Previous
                                isDisabled={pagina === 1}
                                onPress={() => setPagina(pagina - 1)}
                            >
                                <Pagination.PreviousIcon />
                                Anterior
                            </Pagination.Previous>
                        </Pagination.Item>
                        <Pagination.Item>
                            <span className="px-3 text-sm text-muted tabular-nums">
                                Página {pagina} de {paginas}
                            </span>
                        </Pagination.Item>
                        <Pagination.Item>
                            <Pagination.Next
                                isDisabled={pagina >= paginas}
                                onPress={() => setPagina(pagina + 1)}
                            >
                                Próxima
                                <Pagination.NextIcon />
                            </Pagination.Next>
                        </Pagination.Item>
                    </Pagination.Content>
                </Pagination>
            )}

            <NovoContato
                aberto={criando}
                onFechar={() => setCriando(false)}
                onCriado={(contato) => {
                    setCriando(false);
                    recarregar();
                    onAbrirFicha(contato.id);
                }}
            />
        </Tela>
    );
}

function TabelaDeContatos({ contatos, onAbrirFicha, onAbrirConversa }) {
    return (
        <Table className="shrink-0">
            <Table.ScrollContainer>
                <Table.Content
                    aria-label="Contatos"
                    className="min-w-[980px]"
                    onRowAction={onAbrirFicha}
                >
                    <Table.Header>
                        <Table.Column isRowHeader>Contato</Table.Column>
                        <Table.Column>Classificação</Table.Column>
                        <Table.Column>Etapa</Table.Column>
                        <Table.Column className="text-right">Valor</Table.Column>
                        <Table.Column>Etiquetas</Table.Column>
                        <Table.Column>Responsável</Table.Column>
                        <Table.Column>Última msg.</Table.Column>
                        <Table.Column>Ações</Table.Column>
                    </Table.Header>
                    <Table.Body>
                        {contatos.map((c) => (
                            <Table.Row
                                key={c.id}
                                id={c.id}
                                textValue={c.name}
                                className="cursor-pointer"
                            >
                                <Table.Cell>
                                    <div className="flex items-center gap-3">
                                        <Avatar contato={c} />
                                        <div className="min-w-0">
                                            <p className="font-medium wrap-anywhere">
                                                {c.name}
                                            </p>
                                            <p className="text-xs text-muted">
                                                {formatarTelefone(c.phone)}
                                                {c.company && `, ${c.company}`}
                                            </p>
                                        </div>
                                    </div>
                                </Table.Cell>
                                <Table.Cell>
                                    <Temperatura valor={c.temperature} />
                                </Table.Cell>
                                <Table.Cell>{rotuloDe(ETAPAS, c.stage)}</Table.Cell>
                                <Table.Cell className="text-right whitespace-nowrap tabular-nums">
                                    {c.deal_value > 0 &&
                                        formatarDinheiro(c.deal_value)}
                                </Table.Cell>
                                <Table.Cell>
                                    <Etiquetas tags={c.tags} />
                                </Table.Cell>
                                <Table.Cell>{c.owner}</Table.Cell>
                                <Table.Cell>
                                    {formatarQuando(c.last_message_at)}
                                </Table.Cell>
                                <Table.Cell>
                                    <Button
                                        size="sm"
                                        variant="tertiary"
                                        onPress={() => onAbrirConversa(c)}
                                    >
                                        Conversar
                                    </Button>
                                </Table.Cell>
                            </Table.Row>
                        ))}
                    </Table.Body>
                </Table.Content>
            </Table.ScrollContainer>
        </Table>
    );
}

function NovoContato({ aberto, onFechar, onCriado }) {
    return (
        <Modal.Backdrop
            isOpen={aberto}
            onOpenChange={(abre) => !abre && onFechar()}
        >
            <Modal.Container scroll="inside">
                <Modal.Dialog className="sm:max-w-[440px]">
                    <Modal.CloseTrigger aria-label="Fechar" />
                    <Modal.Header>
                        <Modal.Heading>Novo contato</Modal.Heading>
                    </Modal.Header>
                    <FormularioDeContato
                        onFechar={onFechar}
                        onCriado={onCriado}
                    />
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    );
}

// Montado só com a janela aberta: cada contato novo começa em branco
function FormularioDeContato({ onFechar, onCriado }) {
    const [origem, setOrigem] = useState("outro");
    const [temperatura, setTemperatura] = useState("");
    const [erro, setErro] = useState("");
    const [salvando, setSalvando] = useState(false);

    async function criar(evento) {
        evento.preventDefault();
        const { name, phone, email, company } = Object.fromEntries(
            new FormData(evento.currentTarget),
        );
        setSalvando(true);
        try {
            onCriado(
                await chamarApi("/api/contacts", {
                    method: "POST",
                    body: {
                        name,
                        phone,
                        email,
                        company,
                        source: origem,
                        temperature: temperatura || null,
                    },
                }),
            );
        } catch (e) {
            setErro(e.message);
            setSalvando(false);
        }
    }

    return (
        <form className="flex min-h-0 flex-col" onSubmit={criar}>
            <Modal.Body className="flex flex-col gap-4 p-1">
                <TextField name="name" variant="secondary" isRequired>
                    <Label>Nome</Label>
                    <Input maxLength={100} />
                </TextField>
                <TextField name="phone" variant="secondary" isRequired>
                    <Label>Telefone</Label>
                    <Input inputMode="tel" placeholder="(11) 98888-7777" />
                </TextField>
                <TextField name="email" type="email" variant="secondary">
                    <Label>E-mail</Label>
                    <Input maxLength={200} />
                </TextField>
                <TextField name="company" variant="secondary">
                    <Label>Empresa</Label>
                    <Input maxLength={100} />
                </TextField>
                <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                        <Label>Origem</Label>
                        <Seletor
                            rotulo="Origem"
                            variante="secondary"
                            valor={origem}
                            opcoes={ORIGENS}
                            onMudar={setOrigem}
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <Label>Temperatura</Label>
                        <Seletor
                            rotulo="Temperatura"
                            variante="secondary"
                            vazio="Sem classificação"
                            valor={temperatura}
                            opcoes={TEMPERATURAS}
                            onMudar={setTemperatura}
                        />
                    </div>
                </div>
                <Erro mensagem={erro} />
            </Modal.Body>
            <Modal.Footer>
                <Button variant="tertiary" onPress={onFechar}>
                    Cancelar
                </Button>
                <Button type="submit" isPending={salvando}>
                    Criar contato
                </Button>
            </Modal.Footer>
        </form>
    );
}

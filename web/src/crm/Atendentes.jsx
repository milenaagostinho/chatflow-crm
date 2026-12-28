// Equipe, só para administradores: cadastrar, mudar a permissão e remover atendentes
import { useState } from "react";
import {
    Button,
    Chip,
    Input,
    Label,
    Modal,
    TextField,
    toast,
} from "@heroui/react";
import { chamarApi } from "../api.js";
import { Icone } from "../icones.jsx";
import {
    Avatar,
    Erro,
    PERMISSOES,
    Seletor,
    Tela,
    Vazio,
    formatarDataHora,
    useDados,
} from "./comum.jsx";
import { CampoSenha } from "./CampoSenha.jsx";
import { NovaSenha } from "./TrocarSenha.jsx";
import { confirmar } from "./Confirmacao.jsx";

export default function Atendentes({ usuario, versao }) {
    const { dados, erro, recarregar } = useDados("/api/atendentes", versao);
    const [novo, setNovo] = useState(false);
    const [senhaDe, setSenhaDe] = useState(null);
    const lista = dados ?? [];

    async function salvar(caminho, opcoes) {
        try {
            await chamarApi(caminho, opcoes);
        } catch (e) {
            toast.danger(`Não foi possível salvar: ${e.message}`);
        }
        recarregar();
    }

    async function mudarPermissao({ id, name }, role) {
        if (
            id === usuario.id &&
            !(await confirmar({
                titulo: "Deixar de ser administrador?",
                texto: "Você perde o acesso a esta tela. Só outro administrador pode devolver.",
                botao: "Deixar de ser",
            }))
        )
            return;
        await salvar(`/api/atendentes/${id}`, { method: "PATCH", body: { role } });
        if (id !== usuario.id)
            toast.success(
                `${name} agora é ${role === "admin" ? "administrador" : "atendente"}`,
            );
    }

    async function remover({ id, name, conversas }) {
        const texto = conversas
            ? `O acesso acaba agora e ${conversas === 1 ? "1 conversa fica" : `${conversas} conversas ficam`} sem responsável.`
            : "O acesso acaba agora.";
        if (
            await confirmar({
                titulo: `Remover ${name} da equipe?`,
                texto,
                botao: "Remover",
            })
        )
            salvar(`/api/atendentes/${id}`, { method: "DELETE" });
    }

    return (
        <Tela
            titulo="Atendentes"
            acoes={
                <Button onPress={() => setNovo(true)}>
                    <Icone nome="mais" />
                    Novo atendente
                </Button>
            }
        >
            <Erro mensagem={erro} />
            <ul className="flex min-h-0 flex-col divide-y divide-separator overflow-y-auto rounded-3xl bg-surface px-2 shadow-surface scrollbar md:px-4">
                {lista.map((a) => (
                    <li
                        key={a.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3.5"
                    >
                        <Avatar contato={{ name: a.name, phone: a.id }} />
                        <div className="min-w-44 flex-1">
                            <strong className="flex items-center gap-2 font-medium wrap-anywhere">
                                {a.name}
                                {a.id === usuario.id && (
                                    <Chip size="sm" variant="soft">
                                        você
                                    </Chip>
                                )}
                            </strong>
                            <span className="text-sm wrap-anywhere text-muted">
                                {a.username}
                            </span>
                        </div>
                        <span className="w-40 text-sm text-muted max-lg:hidden">
                            {a.last_login_at
                                ? `Entrou em ${formatarDataHora(a.last_login_at)}`
                                : a.tem_senha
                                  ? "Ainda não entrou"
                                  : "Sem senha"}
                        </span>
                        <span className="w-24 text-sm text-muted tabular-nums max-md:hidden">
                            {a.conversas === 1
                                ? "1 conversa"
                                : `${a.conversas} conversas`}
                        </span>
                        <Seletor
                            className="w-44"
                            variante="secondary"
                            rotulo={`Permissão de ${a.name}`}
                            valor={a.role}
                            opcoes={PERMISSOES}
                            onMudar={(role) =>
                                role !== a.role && mudarPermissao(a, role)
                            }
                        />
                        <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            className="-mr-3 text-muted"
                            aria-label={`Definir nova senha para ${a.name}`}
                            isDisabled={a.id === usuario.id}
                            onPress={() => setSenhaDe(a)}
                        >
                            <Icone nome="cadeado" />
                        </Button>
                        <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            className="text-muted hover:bg-danger-soft hover:text-danger-soft-foreground"
                            aria-label={`Remover ${a.name}`}
                            isDisabled={a.id === usuario.id}
                            onPress={() => remover(a)}
                        >
                            <Icone nome="lixeira" />
                        </Button>
                    </li>
                ))}
            </ul>
            <p className="text-sm text-muted">
                Todos atendem e repassam conversas. Só administradores gerenciam a
                equipe e apagam conversas e contatos.
            </p>
            {dados && lista.length === 1 && (
                <Vazio>Cadastre a equipe para poder repassar conversas.</Vazio>
            )}

            {senhaDe && (
                <NovaSenha
                    atendente={senhaDe}
                    onFechar={() => setSenhaDe(null)}
                />
            )}
            <Modal.Backdrop isOpen={novo} onOpenChange={setNovo}>
                <Modal.Container>
                    <Modal.Dialog className="sm:max-w-[420px]">
                        <Modal.CloseTrigger aria-label="Fechar" />
                        <Modal.Header>
                            <Modal.Heading>Novo atendente</Modal.Heading>
                        </Modal.Header>
                        <NovoAtendente
                            onFechar={() => setNovo(false)}
                            onCriado={() => {
                                setNovo(false);
                                recarregar();
                            }}
                        />
                    </Modal.Dialog>
                </Modal.Container>
            </Modal.Backdrop>
        </Tela>
    );
}

function NovoAtendente({ onFechar, onCriado }) {
    const [role, setRole] = useState("atendente");
    const [erro, setErro] = useState("");
    const [salvando, setSalvando] = useState(false);

    async function criar(evento) {
        evento.preventDefault();
        const campos = Object.fromEntries(new FormData(evento.currentTarget));
        setSalvando(true);
        setErro("");
        try {
            const novo = await chamarApi("/api/atendentes", {
                method: "POST",
                body: { ...campos, role },
            });
            toast.success(`${novo.name} já pode entrar com o usuário ${novo.username}`);
            onCriado();
        } catch (e) {
            setErro(e.message);
            setSalvando(false);
        }
    }

    return (
        <form onSubmit={criar}>
            <Modal.Body className="flex flex-col gap-4 p-1">
                <TextField name="name" variant="secondary" isRequired>
                    <Label>Nome</Label>
                    <Input maxLength={100} />
                </TextField>
                <TextField name="username" variant="secondary" isRequired>
                    <Label>Usuário</Label>
                    <Input
                        maxLength={60}
                        autoComplete="off"
                        autoCapitalize="none"
                        placeholder="ana.souza"
                    />
                </TextField>
                <CampoSenha
                    name="password"
                    rotulo="Senha inicial"
                    autoComplete="new-password"
                    nova
                />
                <div className="flex flex-col gap-1">
                    <Label>Permissão</Label>
                    <Seletor
                        rotulo="Permissão"
                        variante="secondary"
                        valor={role}
                        opcoes={PERMISSOES}
                        onMudar={setRole}
                    />
                </div>
                <Erro mensagem={erro} />
            </Modal.Body>
            <Modal.Footer>
                <Button variant="tertiary" onPress={onFechar}>
                    Cancelar
                </Button>
                <Button type="submit" isPending={salvando}>
                    Cadastrar
                </Button>
            </Modal.Footer>
        </form>
    );
}

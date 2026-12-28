// Janelas de senha: trocar a própria ou, sendo admin, definir a de um atendente
import { useState } from "react";
import { Button, Modal, toast } from "@heroui/react";
import { chamarApi } from "../api.js";
import { CampoSenha } from "./CampoSenha.jsx";
import { Erro } from "./comum.jsx";

function Janela({ titulo, texto, sucesso, onEnviar, onFechar, children }) {
    const [erro, setErro] = useState("");
    const [salvando, setSalvando] = useState(false);

    async function salvar(evento) {
        evento.preventDefault();
        const campos = Object.fromEntries(new FormData(evento.currentTarget));
        setSalvando(true);
        setErro("");
        try {
            await onEnviar(campos);
            toast.success(sucesso);
            onFechar();
        } catch (e) {
            setErro(e.message);
            setSalvando(false);
        }
    }

    return (
        <Modal.Backdrop isOpen onOpenChange={(abre) => !abre && onFechar()}>
            <Modal.Container>
                <Modal.Dialog className="sm:max-w-[420px]">
                    <Modal.CloseTrigger aria-label="Fechar" />
                    <Modal.Header>
                        <Modal.Heading>{titulo}</Modal.Heading>
                    </Modal.Header>
                    <form onSubmit={salvar}>
                        <Modal.Body className="flex flex-col gap-4 p-1">
                            <p className="text-sm text-muted">{texto}</p>
                            {children}
                            <Erro mensagem={erro} />
                        </Modal.Body>
                        <Modal.Footer>
                            <Button variant="tertiary" onPress={onFechar}>
                                Cancelar
                            </Button>
                            <Button type="submit" isPending={salvando}>
                                Salvar senha
                            </Button>
                        </Modal.Footer>
                    </form>
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    );
}

export function TrocarSenha({ onFechar }) {
    return (
        <Janela
            titulo="Trocar senha"
            texto="Você continua conectado aqui e sai dos outros aparelhos."
            sucesso="Senha trocada"
            onEnviar={(campos) =>
                chamarApi("/api/senha", { method: "PUT", body: campos })
            }
            onFechar={onFechar}
        >
            <CampoSenha
                name="atual"
                rotulo="Senha atual"
                autoComplete="current-password"
                autoFocus
            />
            <CampoSenha
                name="nova"
                rotulo="Nova senha"
                autoComplete="new-password"
                nova
            />
        </Janela>
    );
}

export function NovaSenha({ atendente, onFechar }) {
    return (
        <Janela
            titulo={`Nova senha para ${atendente.name}`}
            texto="Quem estiver usando esta conta sai agora e entra com a senha nova."
            sucesso={`Senha de ${atendente.name} definida`}
            onEnviar={({ password }) =>
                chamarApi(`/api/atendentes/${atendente.id}/senha`, {
                    method: "PUT",
                    body: { password },
                })
            }
            onFechar={onFechar}
        >
            <CampoSenha
                name="password"
                rotulo="Nova senha"
                autoComplete="new-password"
                autoFocus
                nova
            />
        </Janela>
    );
}

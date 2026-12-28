// Pergunta "tem certeza?" de qualquer lugar do CRM: if (await confirmar({...})) ...
import { useEffect, useState } from "react";
import { AlertDialog, Button } from "@heroui/react";

let abrir = null;

export const confirmar = (pergunta) =>
    new Promise((responder) => abrir({ ...pergunta, responder }));

// Montado uma vez só, em Crm.jsx
export function Confirmacao() {
    const [pergunta, setPergunta] = useState(null);
    const [aberta, setAberta] = useState(false);

    useEffect(() => {
        abrir = (nova) => {
            setPergunta(nova);
            setAberta(true);
        };
    }, []);

    function fechar(resposta) {
        setAberta(false); // o texto fica até a animação de saída terminar
        pergunta?.responder(resposta);
    }

    return (
        <AlertDialog.Backdrop
            isOpen={aberta}
            onOpenChange={(abre) => !abre && fechar(false)}
        >
            <AlertDialog.Container>
                <AlertDialog.Dialog className="sm:max-w-[420px]">
                    <AlertDialog.Header>
                        <AlertDialog.Icon status="danger" />
                        <AlertDialog.Heading>
                            {pergunta?.titulo}
                        </AlertDialog.Heading>
                    </AlertDialog.Header>
                    {pergunta?.texto && (
                        <AlertDialog.Body>
                            <p>{pergunta.texto}</p>
                        </AlertDialog.Body>
                    )}
                    <AlertDialog.Footer>
                        <Button
                            variant="tertiary"
                            autoFocus
                            onPress={() => fechar(false)}
                        >
                            Cancelar
                        </Button>
                        <Button variant="danger" onPress={() => fechar(true)}>
                            {pergunta?.botao ?? "Apagar"}
                        </Button>
                    </AlertDialog.Footer>
                </AlertDialog.Dialog>
            </AlertDialog.Container>
        </AlertDialog.Backdrop>
    );
}

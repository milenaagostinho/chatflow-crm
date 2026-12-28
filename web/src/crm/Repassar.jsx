// Menu para escolher quem atende a conversa. Quem recebe é avisado no sininho
import { Dropdown, Label } from "@heroui/react";
import { Icone } from "../icones.jsx";

const NINGUEM = "ninguem";

export function Repassar({ contato, equipe, usuario, onRepassar, children }) {
    // Eu primeiro, para assumir a conversa rápido
    const opcoes = [...equipe].sort(
        (a, b) => (b.id === usuario.id) - (a.id === usuario.id),
    );
    return (
        <Dropdown>
            {children}
            <Dropdown.Popover placement="bottom end">
                <Dropdown.Menu
                    aria-label="Repassar a conversa para"
                    className="max-h-80 overflow-y-auto"
                    disabledKeys={[contato.assigned_to ?? NINGUEM]}
                    onAction={(id) => onRepassar(id === NINGUEM ? null : id)}
                >
                    {opcoes.map((a) => (
                        <Dropdown.Item key={a.id} id={a.id} textValue={a.name}>
                            <Label className="flex-1">
                                {a.id === usuario.id ? `${a.name} (você)` : a.name}
                            </Label>
                            {a.id === contato.assigned_to && <Icone nome="check" />}
                        </Dropdown.Item>
                    ))}
                    <Dropdown.Item id={NINGUEM} textValue="Sem responsável">
                        <Label className="flex-1">Sem responsável</Label>
                        {!contato.assigned_to && <Icone nome="check" />}
                    </Dropdown.Item>
                </Dropdown.Menu>
            </Dropdown.Popover>
        </Dropdown>
    );
}

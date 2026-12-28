// Sininho ao lado do título "Conversas": conversas que alguém repassou para mim
import { useState } from "react";
import { Button, Popover } from "@heroui/react";
import { Icone } from "../icones.jsx";
import { formatarDataHora } from "./comum.jsx";

export function Sininho({ avisos, naoLidas, onAbrir, onMarcarTodas }) {
    const [aberto, setAberto] = useState(false);
    const rotulo = naoLidas
        ? `Notificações: ${naoLidas} ${naoLidas === 1 ? "nova" : "novas"}`
        : "Notificações";

    return (
        <Popover isOpen={aberto} onOpenChange={setAberto}>
            <Button
                isIconOnly
                size="sm"
                variant="ghost"
                className="anima-icone relative overflow-visible"
                aria-label={rotulo}
            >
                {/* A chave refaz a animação a cada aviso novo */}
                <span key={naoLidas} className={naoLidas ? "sino-tocando" : ""}>
                    <Icone nome="sino" />
                </span>
                {naoLidas > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-danger-foreground">
                        {naoLidas > 99 ? "99+" : naoLidas}
                    </span>
                )}
            </Button>
            <Popover.Content placement="bottom start" className="w-80 p-0">
                <Popover.Dialog className="p-0">
                    <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
                        <Popover.Heading className="font-semibold">
                            Notificações
                        </Popover.Heading>
                        {naoLidas > 0 && (
                            <Button
                                size="sm"
                                variant="ghost"
                                onPress={onMarcarTodas}
                            >
                                Marcar como lidas
                            </Button>
                        )}
                    </header>
                    {avisos.length === 0 && (
                        <p className="px-4 pt-3 pb-7 text-center text-sm text-balance text-muted">
                            As conversas repassadas para você aparecem aqui.
                        </p>
                    )}
                    <ul className="max-h-80 overflow-y-auto p-1.5 pt-0 scrollbar">
                        {avisos.map((a) => (
                            <li key={a.id}>
                                <button
                                    type="button"
                                    className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm outline-none hover:bg-default focus-visible:ring-2 focus-visible:ring-focus"
                                    onClick={() => {
                                        setAberto(false);
                                        onAbrir(a);
                                    }}
                                >
                                    <span
                                        className={`mt-1.5 size-2 shrink-0 rounded-full ${a.read_at ? "" : "bg-accent"}`}
                                    />
                                    <span className="min-w-0 wrap-anywhere">
                                        {a.from_name} repassou para você a
                                        conversa com <b>{a.contact_name}</b>
                                        <span className="mt-0.5 block text-xs text-muted">
                                            {formatarDataHora(a.created_at)}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </Popover.Dialog>
            </Popover.Content>
        </Popover>
    );
}

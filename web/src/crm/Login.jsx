// Entrada no CRM com usuário e senha. No primeiro acesso, cria o administrador
import { useState } from "react";
import { Button, Input, Label, TextField } from "@heroui/react";
import { chamarApi } from "../api.js";
import { Icone } from "../icones.jsx";
import { CampoSenha } from "./CampoSenha.jsx";
import { Erro } from "./comum.jsx";

export default function Login({ primeiroAcesso, onEntrar }) {
    const [ocupado, setOcupado] = useState(false);
    const [erro, setErro] = useState("");

    async function entrar(evento) {
        evento.preventDefault();
        const campos = Object.fromEntries(new FormData(evento.currentTarget));
        setOcupado(true);
        setErro("");
        try {
            const { usuario } = await chamarApi(
                primeiroAcesso ? "/api/primeiro-acesso" : "/api/login",
                { method: "POST", body: campos },
            );
            onEntrar(usuario);
        } catch (e) {
            setErro(`${e.message[0].toUpperCase()}${e.message.slice(1)}.`);
            setOcupado(false);
        }
    }

    return (
        <div className="crm grid min-h-dvh place-items-center bg-background p-4 text-foreground">
            <main className="flex w-full max-w-[400px] flex-col gap-6 rounded-3xl bg-surface p-7 shadow-surface sm:p-8">
                <header className="flex flex-col gap-4">
                    <span className="grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground [&_.icone]:size-6">
                        <Icone nome="conversas" />
                    </span>
                    <div className="flex flex-col gap-1.5">
                        <h1 className="text-2xl font-semibold tracking-tight">
                            {primeiroAcesso
                                ? "Crie o acesso de administrador"
                                : "Entre no ChatFlow CRM"}
                        </h1>
                        <p className="text-sm text-muted">
                            {primeiroAcesso
                                ? "Você é a primeira pessoa a entrar. Depois, é você quem cadastra os atendentes."
                                : "Esqueceu a senha? Peça uma nova a um administrador."}
                        </p>
                    </div>
                </header>

                <form className="flex flex-col gap-4" onSubmit={entrar}>
                    {primeiroAcesso && (
                        <TextField name="name" variant="secondary" isRequired>
                            <Label>Seu nome</Label>
                            <Input autoComplete="name" maxLength={100} autoFocus />
                        </TextField>
                    )}
                    <TextField name="username" variant="secondary" isRequired>
                        <Label>Usuário</Label>
                        <Input
                            autoComplete="username"
                            autoCapitalize="none"
                            maxLength={60}
                            autoFocus={!primeiroAcesso}
                        />
                    </TextField>
                    <CampoSenha
                        name="password"
                        rotulo="Senha"
                        autoComplete={
                            primeiroAcesso ? "new-password" : "current-password"
                        }
                        nova={primeiroAcesso}
                    />
                    <Erro mensagem={erro} />
                    <Button type="submit" fullWidth isPending={ocupado}>
                        {primeiroAcesso ? "Criar e entrar" : "Entrar"}
                    </Button>
                </form>
            </main>
        </div>
    );
}

// Campo de senha com o botão de mostrar
import { useState } from "react";
import { Button, Description, Input, Label, TextField } from "@heroui/react";
import { Icone } from "../icones.jsx";

export function CampoSenha({ rotulo, nova, autoComplete, autoFocus, ...campo }) {
    const [visivel, setVisivel] = useState(false);
    return (
        <TextField
            {...campo}
            type={visivel ? "text" : "password"}
            variant="secondary"
            isRequired
            minLength={nova ? 8 : undefined}
        >
            <Label>{rotulo}</Label>
            <div className="relative">
                <Input
                    className="w-full pr-11"
                    maxLength={200}
                    autoComplete={autoComplete}
                    autoFocus={autoFocus}
                />
                <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    className="absolute top-1/2 right-1 -translate-y-1/2 text-muted"
                    aria-label={visivel ? "Esconder senha" : "Mostrar senha"}
                    onPress={() => setVisivel(!visivel)}
                >
                    <Icone nome={visivel ? "olhoFechado" : "olho"} />
                </Button>
            </div>
            {nova && <Description>Pelo menos 8 caracteres.</Description>}
        </TextField>
    );
}

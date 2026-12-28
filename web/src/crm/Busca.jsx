import { SearchField } from "@heroui/react";

export function Busca({
    rotulo,
    valor,
    onMudar,
    placeholder = "Buscar nome, telefone, e-mail ou empresa...",
    className = "min-w-56 flex-1",
    variante,
}) {
    return (
        <SearchField
            aria-label={rotulo}
            className={className}
            variant={variante}
            value={valor}
            onChange={onMudar}
        >
            <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input
                    className="w-full"
                    placeholder={placeholder}
                    maxLength={100}
                />
                <SearchField.ClearButton />
            </SearchField.Group>
        </SearchField>
    );
}

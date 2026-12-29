import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizarTelefone } from "../src/phone.js";

test("telefone com DDD ganha o código do Brasil", () => {
    assert.equal(normalizarTelefone("(11) 98888-7777"), "5511988887777");
    assert.equal(normalizarTelefone("11 3333-4444"), "551133334444");
});

test("telefone que já tem o código do Brasil não muda", () => {
    assert.equal(normalizarTelefone("+55 11 98888-7777"), "5511988887777");
});

test("telefone incompleto ou longo demais é recusado", () => {
    for (const invalido of ["", "98888-7777", "abc", "55119888877776666"])
        assert.equal(normalizarTelefone(invalido), null, invalido);
});

// Contexto da requisição: a empresa aberta e o caminho atual, para o layout montar o menu da empresa
// em todas as telas sem precisar receber isso de cada página.
import { AsyncLocalStorage } from "node:async_hooks";
import type { Empresa } from "./dados";

export interface Contexto {
  emp: Empresa;
  caminho: string;
}

export const contexto = new AsyncLocalStorage<Contexto>();

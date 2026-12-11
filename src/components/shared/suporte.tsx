"use client";

import { createContext, useContext } from "react";

/** WhatsApp comercial do Balcão PDV (já com 55), para as telas de erro. */
const SuporteContext = createContext<string | null>(null);

export const SuporteProvider = SuporteContext.Provider;

export function useWhatsappSuporte(): string | null {
  return useContext(SuporteContext);
}

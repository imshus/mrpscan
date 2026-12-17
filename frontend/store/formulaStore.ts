import { create } from 'zustand';

import { registerScopeResetCallback } from '@/utils/userScopedStorage';

export type ActiveFormula = 'F1' | 'F2';

/** Masters → Sales Invoice: how gold and its making print on an invoice. */
export type InvoiceLayout = 'SEPARATE' | 'GOLD_WITH_LABOUR' | 'GOLD_WITH_WASTAGE';

interface FormulaState {
  activeFormula: ActiveFormula;
  formula2Rules: string[];
  salesInvoiceLayout: InvoiceLayout;
  setSalesInvoiceLayout: (layout: InvoiceLayout) => void;
  setActiveFormula: (formula: ActiveFormula) => void;
  setFormula2Rules: (rules: string[]) => void;
  updateFormula2Rule: (index: number, karat: string) => void;
  addFormula2Rule: (karat: string) => void;
  removeFormula2Rule: (index: number) => void;
}

export const useFormulaStore = create<FormulaState>((set) => ({
  activeFormula: 'F1',
  formula2Rules: ['14K'],
  salesInvoiceLayout: 'SEPARATE',
  setSalesInvoiceLayout: (layout) => set({ salesInvoiceLayout: layout }),
  setActiveFormula: (formula) => set({ activeFormula: formula }),
  setFormula2Rules: (rules) => set({ formula2Rules: rules }),
  updateFormula2Rule: (index, karat) =>
    set((state) => ({
      formula2Rules: state.formula2Rules.map((rule, i) => (i === index ? karat : rule)),
    })),
  addFormula2Rule: (karat) =>
    set((state) => ({
      formula2Rules: [...state.formula2Rules, karat],
    })),
  removeFormula2Rule: (index) =>
    set((state) => ({
      formula2Rules: state.formula2Rules.filter((_, i) => i !== index),
    })),
}));

/**
 * The active formula and its karat rules are the signed-in account's own —
 * the server keeps them per user — and they decide what a scan is priced at.
 *
 * It lives in memory, so nothing on disk carries it over, but the app is not
 * restarted between accounts on a shared phone: what one person left behind
 * must not be waiting for the next.
 */
registerScopeResetCallback(() => {
  useFormulaStore.setState(useFormulaStore.getInitialState(), true);
});

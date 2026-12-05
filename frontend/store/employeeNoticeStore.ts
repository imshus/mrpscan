import { create } from 'zustand';

/**
 * A one-off notice for Employee Management: set by Set Permissions when an
 * employee has just been created, shown once as a toast on the list it
 * returns to, then cleared (owner, 5 Dec 2026). In memory only.
 */
interface EmployeeNoticeState {
  justCreated: boolean;
  markCreated: () => void;
  clear: () => void;
}

export const useEmployeeNoticeStore = create<EmployeeNoticeState>((set) => ({
  justCreated: false,
  markCreated: () => set({ justCreated: true }),
  clear: () => set({ justCreated: false }),
}));

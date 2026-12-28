type Picked<T extends { id: string }> = (value: T) => void;
export const pick = null as Picked<{ id: string }> | null;

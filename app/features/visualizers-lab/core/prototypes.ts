import type { LabPrototype } from './labTypes';

// The lab's concepts, in switcher order. The first one is shown when ?p= names none of them.
export const LAB_PROTOTYPES: readonly LabPrototype[] = [];

// The prototype `id` names, or the first one; undefined only while the list is empty.
export function findPrototype(prototypes: readonly LabPrototype[], id: string | null): LabPrototype | undefined {
    return prototypes.find((prototype) => prototype.id === id) ?? prototypes[0];
}

import { cathedralPrototype } from '../cathedral/cathedralPrototype';
import { mercuryFoundryPrototype } from '../mercury-foundry/mercuryFoundryPrototype';
import { pinWallPrototype } from '../pin-wall/pinWallPrototype';
import { tidepoolLoomPrototype } from '../tidepool-loom/tidepoolLoomPrototype';
import type { LabPrototype } from './labTypes';

// The lab's concepts, in switcher order. The first one is shown when ?p= names none of them.
export const LAB_PROTOTYPES: readonly LabPrototype[] = [
    cathedralPrototype,
    tidepoolLoomPrototype,
    pinWallPrototype,
    mercuryFoundryPrototype,
];

// The prototype `id` names, or the first one; undefined only while the list is empty.
export function findPrototype(prototypes: readonly LabPrototype[], id: string | null): LabPrototype | undefined {
    return prototypes.find((prototype) => prototype.id === id) ?? prototypes[0];
}

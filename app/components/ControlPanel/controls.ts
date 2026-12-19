interface ControlBase {
    key: string;
    label: string;
    section: string;
    // The key of a checkbox this control depends on: shown while it is on, or while it is off with a leading '!'.
    shownWhen?: string;
    // One short line under the label, such as a warning. It is the control's accessible description too.
    hint?: string;
}

export interface RangeControl extends ControlBase {
    type: 'range';
    min: number;
    max: number;
    step: number;
    default: number;
}

export interface CheckboxControl extends ControlBase {
    type: 'checkbox';
    default: boolean;
}

export interface ColorControl extends ControlBase {
    type: 'color';
    default: string; // hex value
}

export interface SelectOption {
    value: string;
    label: string;
}

export interface SelectControl extends ControlBase {
    type: 'select';
    options: readonly SelectOption[];
    default: string; // one of options[].value
}

export type ControlDefinition = RangeControl | CheckboxControl | ColorControl | SelectControl;
export type ControlValue = ControlDefinition['default'];

type ValueOf<C extends ControlDefinition> = C extends RangeControl
    ? number
    : C extends CheckboxControl
      ? boolean
      : string;

export type ControlValues<T extends readonly ControlDefinition[]> = {
    [C in T[number] as C['key']]: ValueOf<C>;
};

export interface ControlSection {
    name: string;
    controls: ControlDefinition[];
}

export function defaultValues<T extends readonly ControlDefinition[]>(definitions: T): ControlValues<T> {
    return Object.fromEntries(
        definitions.map((definition) => [definition.key, definition.default]),
    ) as ControlValues<T>;
}

export function isModified(definition: ControlDefinition, value: ControlValue): boolean {
    return value !== definition.default;
}

export function isShown(definition: ControlDefinition, values: Readonly<Record<string, ControlValue>>): boolean {
    const when = definition.shownWhen;
    if (!when) return true;
    return when.startsWith('!') ? !values[when.slice(1)] : Boolean(values[when]);
}

// Groups controls by section, keeping the order in which each section first appears.
export function groupBySection(definitions: readonly ControlDefinition[]): ControlSection[] {
    const sections = new Map<string, ControlDefinition[]>();
    for (const definition of definitions) {
        const controls = sections.get(definition.section) ?? [];
        controls.push(definition);
        sections.set(definition.section, controls);
    }
    return [...sections].map(([name, controls]) => ({ name, controls }));
}

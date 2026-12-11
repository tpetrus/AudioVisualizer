// Builds an explicit bone map (the shape of assets/characters/wario/bone-map.json) from the shared Mixamo preset and the
// rig's own bone names, so the committed map names exactly the bones that were converted.

export interface Preset {
    id: string;
    source: string;
    map: Record<string, string | string[]>;
}

export interface GeneratedMap {
    id: string;
    source: string;
    map: Record<string, string | string[]>;
    skin_material?: string;
}

// A bone's name as the preset writes it: without any prefix up to the last ":" (or a colon-less "mixamorig"), and
// without one trailing "_<digits>", which Sketchfab appends to keep names unique.
export function presetName(boneName: string): string {
    return boneName
        .replace(/^.*:/, '')
        .replace(/^mixamorig(?=[A-Z])/, '')
        .replace(/_\d+$/, '');
}

export function isMixamoRig(bones: readonly { name: string }[]): boolean {
    return bones.some((bone) => presetName(bone.name) === 'Hips');
}

const PINKY = /^(Left|Right)HandPinky/;

// Throws when a required bone is missing or two bones fit one preset name. A missing pinky falls back to the ring chain.
export function generateBoneMap(
    preset: Preset,
    bones: readonly { name: string }[],
    id: string,
    source: string,
    skinMaterial?: string,
): GeneratedMap {
    if (!isMixamoRig(bones)) {
        throw new Error(
            'this rig has no Hips bone, so it is not Mixamo-style: write a bone map by hand with --map (see ' +
                'app/features/visualizers/dancing-character/assets/characters/wario/bone-map.json) or re-rig the model in Mixamo',
        );
    }
    const byPreset = new Map<string, string[]>();
    for (const { name } of bones) {
        const key = presetName(name);
        byPreset.set(key, [...(byPreset.get(key) ?? []), name]);
    }
    const errors: string[] = [];
    const find = (name: string): string | undefined => {
        const found = byPreset.get(name);
        if (found && found.length > 1) errors.push(`${name} fits ${found.length} bones: ${found.join(', ')}`);
        return found?.[0];
    };

    const map: Record<string, string | string[]> = {};
    for (const [target, value] of Object.entries(preset.map)) {
        if (value === 'dummy') {
            map[target] = 'dummy';
            continue;
        }
        let names = Array.isArray(value) ? value : [value];
        // Optional names (a leading "?") that the rig lacks are dropped; a missing required name is an error, except that
        // a hand without a pinky uses its ring finger as the fifth finger.
        const required = names[0];
        if (target.startsWith('finger5-1') && PINKY.test(required) && find(required) === undefined) {
            const ring = names.filter((n) => /Ring/.test(n)).map((n) => n.replace(/^\?/, ''));
            names = ring;
        }
        const resolved: string[] = [];
        names.forEach((raw, index) => {
            const optional = raw.startsWith('?') && index > 0;
            const actual = find(raw.replace(/^\?/, ''));
            if (actual !== undefined) resolved.push(actual);
            else if (!optional) errors.push(`${target}: the rig has no bone ${raw.replace(/^\?/, '')}`);
        });
        map[target] = Array.isArray(value) || resolved.length > 1 ? resolved : resolved[0];
    }
    if (errors.length > 0) throw new Error(`bone map: ${[...new Set(errors)].join('; ')}`);
    return { id, source, map, ...(skinMaterial === undefined ? {} : { skin_material: skinMaterial }) };
}

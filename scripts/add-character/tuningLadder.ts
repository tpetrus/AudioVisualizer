// The tunings the dance build is tried with, from the least to the most adjusted. The first that passes the build's hard
// rules wins, so a character gets the lightest tuning that works.

export type DanceTuningJson = Record<string, { amplitude?: { group: string; scale: number; restBlend?: number }[] }>;

export interface Candidate {
    label: string;
    // null: no tuning.json at all.
    tuning: DanceTuningJson | null;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// The twist's legs at a smaller share (Mr Incredible's has 0.92), which cuts the foot skate of a short-legged figure.
export function withTwistLegs(tuning: DanceTuningJson, scale: number): DanceTuningJson {
    const copy = clone(tuning);
    const twist = (copy.twist ??= {});
    const amplitude = (twist.amplitude ??= []);
    const legs = amplitude.find((entry) => entry.group === 'legs');
    if (legs) legs.scale = scale;
    else amplitude.push({ group: 'legs', scale });
    return copy;
}

// Every dance's arms at this scale, for a figure whose arms still reach through the body.
export function withArms(tuning: DanceTuningJson, scale: number): DanceTuningJson {
    const copy = clone(tuning);
    for (const dance of Object.values(copy)) {
        const amplitude = (dance.amplitude ??= []);
        const arms = amplitude.find((entry) => entry.group === 'arms');
        if (arms) arms.scale = scale;
        else amplitude.push({ group: 'arms', scale });
    }
    return copy;
}

// The conversions tried in turn until one fits --max-mb: the mesh is simplified before the textures shrink, then both. A
// step with texturePx keeps textures at that many pixels on the longest side instead of the default 1024.
export interface ConvertStep {
    decimate?: number;
    texturePx?: number;
}

export const CONVERT_LADDER: ConvertStep[] = [
    {},
    { decimate: 0.7 },
    { decimate: 0.5 },
    { decimate: 0.5, texturePx: 512 },
    { decimate: 0.4, texturePx: 512 },
    { decimate: 0.3, texturePx: 512 },
];

export function buildLadder(wario: DanceTuningJson, mrIncredible: DanceTuningJson): Candidate[] {
    const legs = withTwistLegs(mrIncredible, 0.85);
    return [
        { label: 'none', tuning: null },
        { label: "Wario's", tuning: clone(wario) },
        { label: "Mr Incredible's", tuning: clone(mrIncredible) },
        { label: "Mr Incredible's with twist legs 0.85", tuning: legs },
        { label: "Mr Incredible's with twist legs 0.85 and arms 0.5", tuning: withArms(legs, 0.5) },
    ];
}

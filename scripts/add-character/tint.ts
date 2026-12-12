// Decides which material the Skin tint colors. A character painted with one texture atlas must not be tinted: the tint
// would repaint the clothes too.

export interface TintChoice {
    // False means bodyMaterialNames is [] in the registry.
    tinted: boolean;
    // The source material convert.py renames "Skin" (written to the bone map as skin_material).
    skinMaterial?: string;
    note?: string;
}

export function chooseTint(options: {
    noTint: boolean;
    skinMaterial?: string;
    materials: readonly string[];
}): TintChoice {
    const { noTint, skinMaterial, materials } = options;
    if (noTint) return { tinted: false, note: 'not tinted (--no-tint)' };
    if (skinMaterial !== undefined) {
        if (!materials.includes(skinMaterial)) {
            throw new Error(
                `--skin-material ${skinMaterial} is not one of the model's materials: ${materials.join(', ')}`,
            );
        }
        return { tinted: true, skinMaterial };
    }
    if (materials.length === 1)
        return { tinted: false, note: `not tinted: one material (${materials[0]}) paints the figure` };
    const skinLike = materials.filter((name) => /skin|body/i.test(name));
    if (skinLike.length === 1) return { tinted: true, skinMaterial: skinLike[0] };
    return {
        tinted: false,
        note: `not tinted: no single skin or body material among ${materials.join(', ') || '(none)'}; pass --skin-material to tint one`,
    };
}

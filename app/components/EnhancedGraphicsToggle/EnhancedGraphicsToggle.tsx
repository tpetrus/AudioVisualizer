import { useId } from 'react';
import { Badge, SettingRow, SettingsGroup, settingHintId, Switch } from '~/components/ui';
import { setEnhancedGraphics } from '~/features/settings/enhancedGraphicsStore';
import { useCapabilityHint } from '~/features/settings/useCapabilityHint';
import { useEnhancedGraphics } from '~/features/settings/useEnhancedGraphics';
import { ENHANCED_GRAPHICS_STRINGS } from './strings';

export type EnhancedGraphicsStatus = 'loading' | 'ready' | 'error';

export interface EnhancedGraphicsToggleProps {
    // Only the dancer panel passes it; the landing page has no scene to report on.
    status?: EnhancedGraphicsStatus;
    className?: string;
    // Replaces the short hint and drops the info disclosure, for a page that explains the look in its own words.
    // Absent: ENHANCED_GRAPHICS_STRINGS.hint with the long description behind "More".
    description?: string;
}

export interface EnhancedGraphicsRowProps extends EnhancedGraphicsToggleProps {
    // Raises the switch to a 44px touch target, for the landing card.
    large?: boolean;
}

// Only the row, for a parent that already has a settings group (the landing card), so groups never nest.
export function EnhancedGraphicsRow({ status, className, description, large = false }: EnhancedGraphicsRowProps) {
    const enhanced = useEnhancedGraphics();
    const capable = useCapabilityHint(!enhanced);
    const controlId = useId();

    return (
        <div className={className}>
            <SettingRow
                label={ENHANCED_GRAPHICS_STRINGS.label}
                controlId={controlId}
                hint={description ?? ENHANCED_GRAPHICS_STRINGS.hint}
                info={description ? undefined : ENHANCED_GRAPHICS_STRINGS.description}
            >
                {/* Wraps, so in the 340px panel the badge drops under the switch instead of squeezing it. */}
                <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                    {capable && <Badge tone="accent">{ENHANCED_GRAPHICS_STRINGS.recommended}</Badge>}
                    {/* The row's label is the visible name, so the switch keeps its own only for screen readers. */}
                    <Switch
                        id={controlId}
                        label={<span className="sr-only">{ENHANCED_GRAPHICS_STRINGS.label}</span>}
                        checked={enhanced}
                        onCheckedChange={setEnhancedGraphics}
                        aria-describedby={settingHintId(controlId)}
                        className={large ? 'min-h-11 min-w-20 justify-center' : undefined}
                    />
                </div>
            </SettingRow>
            <p aria-live="polite" className="text-xs text-text">
                {status ? ENHANCED_GRAPHICS_STRINGS.status[status] : ''}
            </p>
        </div>
    );
}

// The standalone toggle of a visualizer's panel header: the row in its own flush group.
export function EnhancedGraphicsToggle({ status, className, description }: EnhancedGraphicsToggleProps) {
    return (
        <SettingsGroup
            title={ENHANCED_GRAPHICS_STRINGS.sectionTitle}
            variant="flush"
            headingLevel={3}
            className={className}
        >
            <EnhancedGraphicsRow status={status} description={description} />
        </SettingsGroup>
    );
}

import { useId } from 'react';
import { Badge, InfoTip, SettingRow, SettingsGroup, Switch } from '~/components/ui';
import { setEnhancedGraphics } from '~/features/settings/enhancedGraphicsStore';
import { useCapabilityHint } from '~/features/settings/useCapabilityHint';
import { useEnhancedGraphics } from '~/features/settings/useEnhancedGraphics';
import { ENHANCED_GRAPHICS_STRINGS } from './strings';

export type EnhancedGraphicsStatus = 'loading' | 'ready' | 'error';

export interface EnhancedGraphicsToggleProps {
    // Only the dancer panel passes it; the landing page has no scene to report on.
    status?: EnhancedGraphicsStatus;
    className?: string;
    // Replaces the text of the info icon's tip, for a page that explains its look in its own words. The short hint
    // under the name stays, so the panel never shows a paragraph. Absent: ENHANCED_GRAPHICS_STRINGS.description.
    description?: string;
}

const STATUS_CLASSES: Record<EnhancedGraphicsStatus, string> = {
    loading: 'text-xs text-text',
    ready: 'sr-only',
    error: 'mt-2 rounded-ui bg-danger/20 p-2 text-xs text-text',
};

// Only the row, inside the standalone toggle's flush group.
function EnhancedGraphicsRow({ status, description }: Omit<EnhancedGraphicsToggleProps, 'className'>) {
    const enhanced = useEnhancedGraphics();
    const capable = useCapabilityHint(!enhanced);
    const controlId = useId();

    return (
        <div>
            <SettingRow
                label={ENHANCED_GRAPHICS_STRINGS.label}
                controlId={controlId}
                plainLabel
                info={description ?? ENHANCED_GRAPHICS_STRINGS.description}
                // Under the name, so the badge never squeezes the switch in the 340px panel.
                labelExtra={capable && <Badge tone="accent">{ENHANCED_GRAPHICS_STRINGS.recommended}</Badge>}
            >
                {/* The row's text is plain, so the switch keeps its own name, hidden, for screen readers. */}
                <Switch
                    id={controlId}
                    label={ENHANCED_GRAPHICS_STRINGS.label}
                    hideLabel
                    checked={enhanced}
                    onCheckedChange={setEnhancedGraphics}
                />
            </SettingRow>
            {/* Loading and failure are shown, because they explain a wait or a fallback; a failure gets the red error
                card errors use elsewhere. "On" is only announced: the switch already shows it. */}
            <p aria-live="polite" className={STATUS_CLASSES[status ?? 'loading']}>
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

// The landing page's compact form: the name with the Recommended badge under it when this device can take it, the switch,
// and an info icon whose tip holds the full description (including that it needs a strong GPU), so no help text sits
// on the page itself.
export function EnhancedGraphicsInline() {
    const enhanced = useEnhancedGraphics();
    const capable = useCapabilityHint(!enhanced);
    const controlId = useId();

    return (
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
            {/* Plain text rather than a <label>, so hovering or clicking the words does nothing; only the switch does.
                The switch carries the same name for screen readers. The badge sits under the words. */}
            <span className="flex flex-col items-start gap-1">
                <span className="text-sm text-text">{ENHANCED_GRAPHICS_STRINGS.label}</span>
                {capable && <Badge tone="accent">{ENHANCED_GRAPHICS_STRINGS.recommended}</Badge>}
            </span>
            <Switch
                id={controlId}
                label={ENHANCED_GRAPHICS_STRINGS.label}
                hideLabel
                checked={enhanced}
                onCheckedChange={setEnhancedGraphics}
            />
            <InfoTip label={ENHANCED_GRAPHICS_STRINGS.infoLabel}>{ENHANCED_GRAPHICS_STRINGS.description}</InfoTip>
        </div>
    );
}

// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '~/test/renderWithProviders';
import { SyncOffsetSetting } from './SyncOffsetSetting';

describe('SyncOffsetSetting', () => {
    it('has a labelled range input with the contract limits and a neutral reading', () => {
        renderWithProviders(<SyncOffsetSetting />);

        const slider = screen.getByLabelText('Visual timing');
        expect(slider).toHaveAttribute('type', 'range');
        expect(slider).toHaveAttribute('min', '-200');
        expect(slider).toHaveAttribute('max', '200');
        expect(slider).toHaveAttribute('step', '5');
        expect(slider).toHaveValue('0');
        expect(screen.getByText('0 ms')).toBeInTheDocument();
        expect(
            screen.getByText(/Raise it if the visuals feel ahead of the sound; lower it if they feel behind/),
        ).toBeInTheDocument();
    });

    it('sends the value as a number to the engine and spells out the direction', () => {
        const { engine } = renderWithProviders(<SyncOffsetSetting />);
        const slider = screen.getByLabelText('Visual timing');

        fireEvent.change(slider, { target: { value: '40' } });
        expect(engine.setSyncOffsetMs).toHaveBeenCalledWith(40);
        expect(screen.getByText('40 ms later')).toBeInTheDocument();
        expect(slider).toHaveAttribute('aria-valuetext', '40 ms later');

        fireEvent.change(slider, { target: { value: '-25' } });
        expect(engine.setSyncOffsetMs).toHaveBeenCalledWith(-25);
        expect(screen.getByText('25 ms earlier')).toBeInTheDocument();
    });

    it('marks a changed offset and resets it to 0 through the engine', async () => {
        const { engine, user } = renderWithProviders(<SyncOffsetSetting />);
        const reset = screen.getByLabelText('Reset Visual timing to default');
        expect(reset).toHaveStyle({ visibility: 'hidden' });

        fireEvent.change(screen.getByLabelText('Visual timing'), { target: { value: '40' } });
        expect(reset).toHaveStyle({ visibility: 'visible' });
        expect(screen.getByText('1 changed')).toBeInTheDocument();

        await user.click(reset);
        expect(engine.setSyncOffsetMs).toHaveBeenLastCalledWith(0);
        expect(screen.getByLabelText('Visual timing')).toHaveValue('0');
        expect(screen.queryByText('1 changed')).not.toBeInTheDocument();
    });

    it('moves by keyboard focus and a step change, updating the engine value and aria-valuetext', async () => {
        const { engine, user } = renderWithProviders(<SyncOffsetSetting />);

        // The info icon beside the label is the first tab stop and the slider the second.
        await user.tab();
        expect(screen.getByRole('button', { name: 'About Visual timing' })).toHaveFocus();
        await user.tab();
        const slider = screen.getByLabelText('Visual timing');
        expect(slider).toHaveFocus();

        // jsdom does not turn arrow keys into range changes, so the browser's one-step result is sent as a change.
        fireEvent.change(slider, { target: { value: '5' } });
        expect(engine.getSyncOffsetMs()).toBe(5);
        expect(slider).toHaveAttribute('aria-valuetext', '5 ms later');

        fireEvent.change(slider, { target: { value: '-200' } });
        expect(engine.getSyncOffsetMs()).toBe(-200);
        expect(slider).toHaveAttribute('aria-valuetext', '200 ms earlier');
    });

    it('has no disclosure of its own, because Advanced in the dialog hides it', () => {
        const { container } = renderWithProviders(<SyncOffsetSetting />);

        expect(container.querySelector('details[data-settings-disclosure="advanced"]')).toBeNull();
        expect(screen.queryByText('Sync')).not.toBeInTheDocument();
        // Longer help is in the info icon, not a disclosure.
        expect(container.querySelectorAll('details')).toHaveLength(0);
        expect(screen.getByRole('tooltip', { hidden: true })).toHaveTextContent(/earlier or later/);
    });

    it('points the slider at its hint', () => {
        renderWithProviders(<SyncOffsetSetting />);

        const slider = screen.getByLabelText('Visual timing');
        const hintId = slider.getAttribute('aria-describedby') ?? '';
        expect(document.getElementById(hintId)).toHaveTextContent(/feel ahead of the sound/);
    });
});

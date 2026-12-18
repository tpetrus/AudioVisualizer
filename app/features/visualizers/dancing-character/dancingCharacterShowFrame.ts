import { CLUB_CONE_SWEEP_ANGLE } from './dancingCharacterConfig';

// Contract C2 of docs/plans/dancing-character-intensity: what the music's intensity asks of the club, the rig, the drop
// effects and the camera this frame. One preallocated object per scene, written only by the choreography
// (dancingCharacterShow.ts); everything else reads it.
//
// The rest values are the look without any intensity: multipliers are 1 and added terms are 0.
export interface ShowFrame {
    // Multiplies how fast the beams sweep.
    sweepRate: number;
    // How far the sweep swings the beams either way, in radians.
    sweepAngle: number;
    // 0..1: how far the beams are drawn together onto the dancer.
    converge: number;
    // The beams' formations (SHOW_FORMATION in dancingCharacterFormations.ts) and how far the change has come, 0..1 and
    // already eased. With no change running both are the same and the blend is 1.
    formationFrom: number;
    formationTo: number;
    formationBlend: number;
    // Multiplies the resting brightness of the floor, the spill lights and the room. The flash level is not touched, but
    // on a dimmed floor a flash is dimmer too.
    dim: number;
    // 0..1 brightness of the extra moving heads and of the laser fans. At 0 they are not drawn.
    rigGain: number;
    laserGain: number;
    // Seconds since the drop, Infinity when no drop is playing. It only moves forward while one plays.
    dropAge: number;
    // Asks the flash limiter for a flash: 1 on the frame of a drop, 0 otherwise.
    burst: number;
    // 0..1 brightness of the opt-in strobe now, and whether a strobe burst is running (also true between its flashes, so
    // the flash limiter can hold back meanwhile).
    strobe: number;
    strobeActive: boolean;
    // Multiplies the speed of an orbit that is switched on.
    orbitGain: number;
    // Added to the camera's elevation in radians (negative is lower), and the share of the fitted distance it moves in.
    elevationOffset: number;
    pushFraction: number;
}

export function createShowFrame(): ShowFrame {
    return {
        sweepRate: 1,
        sweepAngle: CLUB_CONE_SWEEP_ANGLE,
        converge: 0,
        formationFrom: 0,
        formationTo: 0,
        formationBlend: 1,
        dim: 1,
        rigGain: 0,
        laserGain: 0,
        dropAge: Infinity,
        burst: 0,
        strobe: 0,
        strobeActive: false,
        orbitGain: 1,
        elevationOffset: 0,
        pushFraction: 0,
    };
}

export const REST_SHOW_FRAME: Readonly<ShowFrame> = Object.freeze(createShowFrame());

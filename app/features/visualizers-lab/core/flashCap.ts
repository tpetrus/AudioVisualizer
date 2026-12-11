// The lab's photosensitivity rule (AC9), the same one bass-ink's BrightnessGovernor keeps: no more than `maxPerSecond`
// global flashes in any one-second window, however busy the music is. A copy rather than an import, so the lab does
// not depend on another visualizer's folder.
export class FlashCap {
    private readonly grants: Float64Array;
    private readonly maxPerSecond: number;
    private head = 0;
    private size = 0;

    constructor(maxPerSecond: number) {
        this.maxPerSecond = Math.max(1, Math.floor(maxPerSecond));
        this.grants = new Float64Array(this.maxPerSecond);
    }

    // Returns the granted strength (clamped to 0..1), or 0 when the window is full. A zero or invalid request uses no
    // slot, so silence never blocks a later real flash.
    request(strength: number, nowSeconds: number): number {
        if (!Number.isFinite(strength) || !Number.isFinite(nowSeconds)) {
            return 0;
        }
        const amount = Math.min(1, Math.max(0, strength));
        if (amount <= 0) {
            return 0;
        }
        this.expire(nowSeconds);
        if (this.size >= this.maxPerSecond) {
            return 0;
        }
        this.grants[this.head] = nowSeconds;
        this.head = (this.head + 1) % this.grants.length;
        this.size++;
        return amount;
    }

    // Grants still available in the window that ends at `nowSeconds`.
    remaining(nowSeconds: number): number {
        if (Number.isFinite(nowSeconds)) {
            this.expire(nowSeconds);
        }
        return this.maxPerSecond - this.size;
    }

    reset(): void {
        this.head = 0;
        this.size = 0;
    }

    // Drops grants that left the sliding window; the ring is ordered oldest first.
    private expire(nowSeconds: number): void {
        while (this.size > 0) {
            const oldest = (this.head - this.size + this.grants.length) % this.grants.length;
            if (nowSeconds - this.grants[oldest] < 1) {
                return;
            }
            this.size--;
        }
    }
}

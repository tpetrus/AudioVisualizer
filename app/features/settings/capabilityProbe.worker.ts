import { probeOffscreen } from './capabilityProbe';

// Creating a WebGL 2 context is a synchronous call into the GPU process and blocks whichever thread makes it, so it
// happens here instead of on the page's main thread. The worker answers one message: the page asks only once it has
// attached its listeners, so the reply cannot be missed.
self.onmessage = () => {
    self.postMessage(probeOffscreen(navigator));
};

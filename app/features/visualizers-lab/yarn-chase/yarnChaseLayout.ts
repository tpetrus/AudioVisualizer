// Where things sit in the picture, in world units on the z = 0 plane. The thread's path, the mapper and the shaders all
// read these, so the paw and the eyes find the thread where it is drawn.

// The rectangle the camera always keeps in view, centered on the origin: the cat from ear tips to paw.
export const YARN_CHASE_FRAME = { width: 6, height: 6.4 };
export const YARN_CHASE_FOV = 35;

export const YARN_CHASE_HEAD = { x: 0, y: 0.65 };
// The middle between the eyes, relative to the head.
export const YARN_CHASE_EYE_LIFT = 0.22;
// Where the arm leaves the body, and the column of the thread the paw plays with.
export const YARN_CHASE_SHOULDER = { x: 2.35, y: -3.1 };
export const YARN_CHASE_PAW_X = 1.35;

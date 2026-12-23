import { newState } from '../agent/index.js';

// A call in progress with these facts already tapped.
export const callWith = (facts, status = 'active') => Object.assign(newState(), { facts, status });
export const fire = { emergency_type: 'fire' };

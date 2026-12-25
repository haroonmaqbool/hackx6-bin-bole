// The family link: someone who cannot speak cannot phone home either. Once help is approved they can send a link that
// shows how far help is, and nothing else: not what happened, not where, not what they answered.

// Never in danger from a person: the attacker may be family, or be holding a relative's phone.
export const mayTellFamily = ({ status, facts }) => status === 'approved' && facts.emergency_type !== 'violence';

// What the link shows: { step, elapsed?, duration? }. A link that was sent stays careful when the call changes.
//   checking: help is not confirmed at the moment   approved: a human approved it
//   coming: the (simulated) ambulance is driving    arrived: the operator marked it so
//   ended: the call closed and nobody said that help arrived
export function familyCard(state, now, outcome) {
  if (outcome) return { step: outcome === 'resolved' ? 'arrived' : 'ended' };
  if (!mayTellFamily(state)) return { step: 'checking' };
  if (!state.help) return { step: 'approved' };
  return { step: 'coming', elapsed: now - state.help.startedAt, duration: state.help.duration };
}

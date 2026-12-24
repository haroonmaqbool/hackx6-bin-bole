// What may be written in the server's log. A host keeps logs long after the call is gone, so nobody's words
// go in them: no speech, no typed question, no AI reply.
// A parser quotes what it could not read, and that can be those words, so only the kind of error is kept.
const one = (e) => (e instanceof SyntaxError || /pars|JSON/i.test(e.message) ? 'unreadable data' : e.message);
export const problem = (e) => (e.errors ?? [e]).map(one).join('; ');

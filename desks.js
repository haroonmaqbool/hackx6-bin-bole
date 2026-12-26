// The operators' desks: who is on duty, which call each one has, and which calls nobody has.
// A call without an operator is offered on every free desk. Pressing Accept claims it, and only the first one gets it.
// It stays with that desk until it ends, or until the operator is gone while someone else is on duty (giveBack).

// line: every open call, the most urgent first. empty: makes the call that stands for "no call".
export function makeDesks({ line, empty, goneMs, silentMs, now = Date.now }) {
  const desks = new Map(); // by key: the operator's email, or a name from the address where nobody signs in
  const holders = new WeakMap(); // by call: the desk that has it
  const dropped = new WeakSet(); // calls whose operator disappeared

  const holderOf = (call) => holders.get(call) ?? null;
  const holds = (desk) => holderOf(desk.call) === desk;
  // A dropped call goes first: its caller was already talking to someone. Not when help is approved: that one can wait.
  const isFirst = (call) => dropped.has(call) && call.status !== 'approved';
  // Calls nobody has, in the order to answer them. With a desk: its own call too, in its place.
  const free = (desk = null) => {
    const calls = line().filter((call) => [null, desk].includes(holderOf(call)));
    return [...calls.filter(isFirst), ...calls.filter((call) => !isFirst(call))];
  };

  // name: what the other operators see.
  function open(key, name) {
    if (!desks.has(key)) {
      const desk = {
        key,
        name,
        call: empty(),
        pages: new Set(),
        leftAt: now(),
        beatAt: null,
        moved: null,
        lastProof: null,
      };
      desks.set(key, desk);
      seat();
    }
    return desks.get(key);
  }

  // Every desk whose call ended or went to someone else gets the next one. A desk that shows a call keeps it, however
  // urgent the next caller is: Accept must answer the call it was pressed for.
  function seat() {
    const open = new Set(line());
    for (const desk of desks.values()) {
      const holder = holderOf(desk.call);
      if (open.has(desk.call) && (!holder || holder === desk)) continue;
      if (holder && holder !== desk) desk.moved = { id: desk.call.id, by: holder.name };
      desk.call = free()[0] ?? empty();
    }
  }

  // On duty: a page is open and still checks in. A frozen laptop's connection can look open for many minutes, so the
  // check-ins count, but only for a page that has sent one.
  const isHere = (desk) =>
    desk.pages.size ? !desk.beatAt || now() - desk.beatAt < silentMs : now() - desk.leftAt < goneMs;
  const onDuty = () => [...desks.values()].filter((desk) => desk.pages.size && isHere(desk));

  return {
    open,
    seat,
    free,
    holderOf,
    holds,
    isHere,
    onDuty,
    all: () => [...desks.values()],
    find: (key) => desks.get(key) ?? null,
    wasDropped: (call) => dropped.has(call),
    // False when another desk has it.
    claim(desk, call) {
      if (holderOf(call)) return holderOf(call) === desk;
      holders.set(call, desk);
      dropped.delete(call);
      Object.assign(desk, { call, moved: null });
      seat();
      return true;
    },
    // Calls whose operator is gone while someone else could take over. With nobody else on duty the call waits for them.
    giveBack() {
      const left = [...desks.values()].filter(
        (desk) => holds(desk) && !isHere(desk) && onDuty().some((other) => other !== desk),
      );
      for (const { call } of left) {
        holders.delete(call);
        dropped.add(call);
      }
      return left.map(({ call }) => call);
    },
  };
}

// V3.2 browser playtest policy. Only reads the route and requests lane changes.
export function chooseLane(sim) {
  if (sim.boss && sim.boss.alive && sim.boss.active && sim.boss.telegraph) {
    return 1 - sim.boss.telegraph.lane;
  }
  const obs = sim.obstacles.filter(o => !o.hit && o.z > sim.distance + 1 && o.z - sim.distance < 26).sort((a,b)=>a.z-b.z)[0];
  if (obs) return 1 - obs.lane;
  const gates = sim.gates.filter(g => !g.triggered && !g.pairLocked && g.z > sim.distance + 0.5 && g.z - sim.distance < 52).sort((a,b)=>a.z-b.z);
  if (gates.length > 0) {
    const pair = gates.filter(g => g.pairId === gates[0].pairId);
    if (pair.length === 2) {
      const evalVal = (g) => {
        const a = sim.player.army;
        if (g.op === 'buff') return a + 14;
        if (g.op === 'add') return g.shootable ? a + Math.min(g.maxValue, g.value + 14) : a + g.value;
        if (g.op === 'sub') return Math.max(0, a - g.value);
        if (g.op === 'mul') return a * g.value;
        if (g.op === 'div') return Math.floor(a / g.value);
        if (g.op === 'pct') return Math.round(a * (1 + g.value / 100));
        if (g.op === 'mul_add') return a * g.value + g.value2;
        if (g.op === 'add_mul') return (a + g.value) * g.value2;
        return a;
      };
      return evalVal(pair[0]) >= evalVal(pair[1]) ? pair[0].lane : pair[1].lane;
    }
    return pair[0].lane;
  }
  const crate = sim.crates.filter(c => !c.broken && !c.missed && c.z > sim.distance + 4 && c.z - sim.distance < 48).sort((a,b)=>a.z-b.z)[0];
  if (crate) return crate.lane;
  return sim.getActiveLane();
}

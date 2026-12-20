import { test } from "node:test";
import assert from "node:assert/strict";
import { getExplodeOffset, isPartInPowertrain, PARTS, PART_MAP } from "../app/studio/parts.ts";
import { getInternalBasePositions } from "../app/studio/internals.ts";

test("catalog has 99 unique parts across ICE, Hybrid, and EV with complete RU/KK/EN metadata", () => {
  assert.equal(PARTS.length, 99);
  const ids = new Set(PARTS.map((p) => p.id));
  assert.equal(ids.size, PARTS.length, "All part IDs must be unique");

  const iceCount = PARTS.filter((p) => isPartInPowertrain(p, "ice")).length;
  const hybridCount = PARTS.filter((p) => isPartInPowertrain(p, "hybrid")).length;
  const evCount = PARTS.filter((p) => isPartInPowertrain(p, "ev")).length;
  assert.equal(iceCount, 91, "ICE should expose 91 parts");
  assert.ok(hybridCount >= 80 && hybridCount <= 94, `Unexpected Hybrid part count: ${hybridCount}`);
  assert.ok(evCount >= 58 && evCount <= 72, `Unexpected EV part count: ${evCount}`);

  // EV must not have combustion engine/exhaust/fuel tank, and must have HV battery + dual e-motors
  assert.equal(isPartInPowertrain(PART_MAP.engine, "ev"), false);
  assert.equal(isPartInPowertrain(PART_MAP.exhaust, "ev"), false);
  assert.equal(isPartInPowertrain(PART_MAP.fuel_tank, "ev"), false);
  assert.equal(isPartInPowertrain(PART_MAP.hv_battery, "ev"), true);
  assert.equal(isPartInPowertrain(PART_MAP.electric_motor_front, "ev"), true);
  assert.equal(isPartInPowertrain(PART_MAP.electric_motor_rear, "ev"), true);
  assert.equal(isPartInPowertrain(PART_MAP.inverter, "ev"), true);
  assert.equal(isPartInPowertrain(PART_MAP.chassis, "ev"), true);

  // Hybrid must have BOTH ICE core + hybrid HV battery + inverter + e-motors
  assert.equal(isPartInPowertrain(PART_MAP.engine, "hybrid"), true);
  assert.equal(isPartInPowertrain(PART_MAP.hybrid_battery, "hybrid"), true);
  assert.equal(isPartInPowertrain(PART_MAP.hv_battery, "hybrid"), false);
  assert.equal(isPartInPowertrain(PART_MAP.inverter, "hybrid"), true);
  assert.equal(isPartInPowertrain(PART_MAP.electric_motor_front, "hybrid"), true);

  for (const p of PARTS) {
    assert.ok(p.name.ru.trim().length > 0, `Missing RU name for ${p.id}`);
    assert.ok(p.name.kk.trim().length > 0, `Missing KK name for ${p.id}`);
    assert.ok(p.name.en.trim().length > 0, `Missing EN name for ${p.id}`);
    assert.ok(p.typicalIssues.ru.trim().length > 0, `Missing RU issues for ${p.id}`);
    assert.ok(p.symptomDraft.ru.trim().length > 0, `Missing RU draft for ${p.id}`);
  }
});

test("all CAD internal & chassis assemblies stay above floor and collision-free in ICE, Hybrid, and EV", () => {
  const base = getInternalBasePositions({ axles: [1.42, -1.43], track: 0.8 });
  assert.ok(base.chassis, "Sculpted CAD chassis must have a base position");

  for (const pt of ["ice", "hybrid", "ev"]) {
    const activeInternals = PARTS.filter(
      (p) => (p.internal || p.id === "chassis") && isPartInPowertrain(p, pt),
    );
    const explodedCenters = [];

    for (const spec of activeInternals) {
      const b = base[spec.id];
      assert.ok(b, `Missing base position for ${spec.id}`);
      const [bx, by, bz] = b;
      const [ex, ey, ez] = getExplodeOffset(spec, pt);
      const pos = [bx + ex, by + ey, bz + ez];
      assert.ok(
        pos[1] + 0.62 > 0.12,
        `[${pt}] ${spec.id} sinks too close to floor at exploded Y=${(pos[1] + 0.62).toFixed(2)}`,
      );
      explodedCenters.push({ id: spec.id, pos });
    }

    for (let i = 0; i < explodedCenters.length; i++) {
      for (let j = i + 1; j < explodedCenters.length; j++) {
        const a = explodedCenters[i];
        const b = explodedCenters[j];
        const dist = Math.hypot(
          a.pos[0] - b.pos[0],
          a.pos[1] - b.pos[1],
          a.pos[2] - b.pos[2],
        );
        assert.ok(
          dist >= 0.24,
          `[${pt}] Collision risk between ${a.id} and ${b.id}: exploded center distance=${dist.toFixed(3)}m`,
        );
      }
    }
  }
});

test("wheel radial layers strictly increase outward without overlap", () => {
  for (const c of ["fl", "fr", "rl", "rr"]) {
    const sus = Math.abs(PART_MAP[`suspension_${c}`].explode[2]);
    const cal = Math.abs(PART_MAP[`caliper_${c}`].explode[2]);
    const rot = Math.abs(PART_MAP[`rotor_${c}`].explode[2]);
    const whl = Math.abs(PART_MAP[`wheel_${c}`].explode[2]);
    const tyr = Math.abs(PART_MAP[`tyre_${c}`].explode[2]);
    assert.ok(sus < cal && cal < rot && rot < whl && whl < tyr, `Wheel layers out of order for ${c}`);
  }
});

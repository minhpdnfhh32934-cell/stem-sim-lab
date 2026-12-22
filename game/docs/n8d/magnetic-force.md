# N8d — magnetic-force (batch `magnetic-force`)

The force on a current in a magnetic field: a U-magnet on an electronic balance, a wire loop hung
into its gap, a current-controlled supply and an ammeter. Model `magnetism.current-balance`.

## 1. Mistakes modelled (`src/simulation/models/magnetism.ts`)

Three optional setup inputs, in the experiment's `initialConditions` (absent = as it should be;
tests in `magnetism.test.ts`, "set up wrong"). Hand calculation: the right run is
F = B·I·L·sin α = 0.06 · 2 · 0.04 · 1 = 4.8 mN, Δm = F/g = 4.8e-3/9.81 = 0.48930 g.

| Input            | Mistake                                                                           | Effect                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `tareOffset` kg  | balance not tared with the magnet on (the knob left off its zero)                 | every reading is raised by the zero error; 3° of the knob × 0.02 g/° = 0.06 g → Δm reads 0.5493 g; the force is the true one |
| `fieldDirection` | magnet stood with its poles the other way (1, −1)                                 | the field reverses, so the force on the wire and on the magnet: the reading falls by 0.4893 g, equal in size                 |
| `supplyLead`     | supply's leads plugged right (1), crossed (−1) or not plugged in (0), on the loop | −1 reverses the current like the magnet; 0: no current, no force, the balance stays on its zero                              |

`predict` stays the right setup's theory, so a wrong run disagrees with it (as the pendulum's gate
does). Out of domain: |tareOffset| > 1 kg, a direction that is not ±1, a lead not 1/0/−1 are refused.

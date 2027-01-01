import type { ReactNode } from "react";
import gps from "../assets/rooms/diagram-gps-relativity.webp";
import mercury from "../assets/rooms/diagram-mercury-orbit.webp";
import neutron from "../assets/rooms/diagram-neutron-star.webp";
import photon from "../assets/rooms/diagram-solar-photon.webp";
import Term from "./Term.tsx";

export type Curiosity = {
  id: string;
  name: string;
  field: string;
  question: ReactNode;
  answer: ReactNode;
  diagram?: { src: string; alt: string; left: string; right: string };
};

/** The welcome page's five cards: a question worth a second look, a short answer, a drawing. */
export const CURIOSITIES: Curiosity[] = [
  {
    id: "photon",
    name: "Photon",
    field: "Astrophysics",
    question: (
      <>
        Why does a solar photon take <strong>~100,000 years</strong> to leave the Sun, yet 8 minutes
        to reach Earth?
      </>
    ),
    answer: (
      <>
        Inside the dense{" "}
        <Term note="The inner 70% of the Sun, so dense that a photon travels less than a millimetre before it scatters.">
          radiative zone
        </Term>
        , photons scatter trillions of times in a <mark>random walk</mark>. From the surface, the
        flight through vacuum takes <code>8m 20s</code>.
      </>
    ),
    diagram: {
      src: photon,
      alt: "A photon's zigzag path inside the Sun and its straight path to Earth",
      left: "Random walk inside (~10⁵ yr)",
      right: "Free flight in vacuum (8m 20s)",
    },
  },
  {
    id: "neutron",
    name: "Neutron star",
    field: "Quantum astrophysics",
    question: (
      <>
        Why does one teaspoon of a{" "}
        <Term note="The collapsed core of a massive star: about 20 km wide, yet heavier than our whole Sun.">
          neutron star
        </Term>{" "}
        weigh as much as a mountain?
      </>
    ),
    answer: (
      <>
        Collapse crushes the empty space in atoms down to <code>4 × 10¹⁷ kg/m³</code>. Only{" "}
        <Term note="A quantum effect: two neutrons cannot be in the same state, so they push back.">
          <mark>neutron degeneracy pressure</mark>
        </Term>{" "}
        halts it.
      </>
    ),
    diagram: {
      src: neutron,
      alt: "A mostly empty atom beside a teaspoon of neutron star",
      left: "Atom (almost all empty)",
      right: "A teaspoon: billions of tonnes",
    },
  },
  {
    id: "mercury",
    name: "Mercury",
    field: "Orbital mechanics",
    question: (
      <>
        Why is <strong>Mercury</strong>, not Venus, Earth’s closest planet on average?
      </>
    ),
    answer: (
      <>
        Planets spend half their time across the Sun, so the{" "}
        <Term note="The mean distance over many orbits (Stockman, Monroe and Cordner, 2019).">
          <mark>average distance</mark>
        </Term>{" "}
        shrinks with the inner orbit’s radius (<code>0.39 AU</code>). Mercury is nearest to{" "}
        <em>every</em> planet.
      </>
    ),
    diagram: {
      src: mercury,
      alt: "The orbits of Mercury, Venus and Earth around the Sun",
      left: "Mercury hugs the Sun (0.39 AU)",
      right: "Venus swings wide across it",
    },
  },
  {
    id: "gps",
    name: "GPS",
    field: "Relativity",
    question: (
      <>
        How much faster do{" "}
        <Term note="GPS satellites orbit 20,200 km up at about 14,000 km/h, with atomic clocks on board.">
          GPS clocks
        </Term>{" "}
        tick, and what breaks without Einstein?
      </>
    ),
    answer: (
      <>
        Speed slows them by <code>−7 µs/day</code>, weaker gravity speeds them by{" "}
        <code>+45 µs/day</code>: a net <mark>+38 µs/day</mark>, or <strong>~11 km a day</strong> of
        navigation drift.
      </>
    ),
    diagram: {
      src: gps,
      alt: "A clock on Earth and a faster clock on a GPS satellite",
      left: "Earth’s gravity slows clocks",
      right: "+38 µs/day → 11 km/day",
    },
  },
  {
    id: "floats",
    name: "0.1 + 0.2",
    field: "Computer science",
    question: (
      <>
        Why is <code>0.1 + 0.2 == 0.3</code> <strong>false</strong> in JavaScript, Python and C?
      </>
    ),
    answer: (
      <>
        Numbers are{" "}
        <Term note="64 bits: 1 for the sign, 11 for the exponent, 52 for the fraction. Exact only for sums of powers of two.">
          IEEE 754
        </Term>{" "}
        binary fractions. As <code>1/3</code> never ends in base 10, <code>1/10</code> never ends in
        base 2, which leaves a tiny error.
        <pre>
          <code>
            {
              "0.1 + 0.2                  // 0.30000000000000004\nMath.abs(a - b) < 1e-12    // true"
            }
          </code>
        </pre>
      </>
    ),
  },
];

// Demo picker: scenarios A–F from PLAN.md. The intake text is what
// "Play demo intake" types and what live mode sends to the agent.
// No names, no unit numbers, no landlord: the tenant is "the tenant".
import { SCENARIOS } from "./adapter/brief-adapter.js";

const META = {
  A: {
    geoid: "36005040502",
    title: "Mold and leak, child coughing",
    where: "Bronx · 2700 Block Decatur Ave",
    intake:
      "The tenant says there is mold on the bathroom ceiling and water leaking from the apartment upstairs. The tenant's child has been coughing for weeks. Address is the 2700 block of Decatur Avenue in the Bronx. Household income is at or below 200% of the poverty level. Nonpayment hearing is Monday at 9am.",
  },
  B: {
    geoid: "36081086500",
    title: "No heat, never called 311",
    where: "Queens · tract 36081086500",
    intake:
      "The tenant says there has been no heat in the apartment for two weeks. The tenant has never called 311. They live in Queens, census tract 36081086500. Two children at home. Household income is at or below 200% of the poverty level.",
  },
  C: {
    geoid: "36061026100",
    title: "No hot water, boiler room locked",
    where: "Manhattan · 1300 Block St Nicholas Ave",
    intake:
      "No hot water in the building, and the boiler room is locked. The tenant lives on the 1300 block of St Nicholas Avenue in Manhattan. Household income is at or below 200% of the poverty level.",
  },
  D: {
    title: "No block given",
    where: "Block unknown",
    intake: "Emergency boiler shutdown, ceiling leak.",
  },
  E: {
    geoid: "36005040502",
    title: "Commercial tenant (negative case)",
    where: "Bronx · 2700 Block Decatur Ave",
    intake:
      "The client rents a ground-floor shop on the 2700 block of Decatur Avenue in the Bronx on a commercial lease. There is a leak from the floor above.",
  },
  F: {
    geoid: "36005040502",
    title: "3-day rent notice, hearing in 48h",
    where: "Bronx · 2700 Block Decatur Ave",
    intake:
      "The tenant received a rent demand giving 3 days to pay, in a nonpayment case. The hearing is in 48 hours. No repair problems. Address is the 2700 block of Decatur Avenue in the Bronx. Household income is at or below 200% of the poverty level.",
  },
};

export const DEMO = SCENARIOS.map((s) => ({ ...s, ...META[s.letter] }));
export const byLetter = (l) => DEMO.find((s) => s.letter === l);

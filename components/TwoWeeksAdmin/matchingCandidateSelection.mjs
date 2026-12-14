/**
 * Select opposite-sex candidates based on the last explicitly selected member.
 * The UI supplies the existing pair eligibility policy, so both directions use
 * exactly the same restrictions (round, history, company).
 * No database writes or automatic match creation happen here.
 */
export function getMatchingCandidateSelection({
  males = [],
  females = [],
  selectedSide = "male",
  selectedMaleId = "",
  selectedFemaleId = "",
  canPair,
  preferPair = () => true,
} = {}) {
  const isAllowed = typeof canPair === "function" ? canPair : () => false;
  const selectedMale = males.find((item) => item.id === selectedMaleId);
  const selectedFemale = females.find((item) => item.id === selectedFemaleId);

  // If the previously selected anchor is no longer eligible, fall back to an
  // existing member; do not keep stale application objects in the UI.
  const anchorSide = selectedSide === "female" && selectedFemale
    ? "female"
    : (males.length ? "male" : "female");

  if (anchorSide === "female") {
    const female = selectedFemale || females[0] || null;
    const visibleMales = female ? males.filter((male) => isAllowed(male, female)) : males;
    const male = visibleMales.find((item) => item.id === selectedMaleId) || visibleMales.find((item) => preferPair(item, female)) || visibleMales[0] || null;
    return { anchorSide, male, female, visibleMales, visibleFemales: females };
  }

  const male = selectedMale || males[0] || null;
  const visibleFemales = male ? females.filter((female) => isAllowed(male, female)) : females;
  const female = visibleFemales.find((item) => item.id === selectedFemaleId) || visibleFemales.find((item) => preferPair(male, item)) || visibleFemales[0] || null;
  return { anchorSide, male, female, visibleMales: males, visibleFemales };
}

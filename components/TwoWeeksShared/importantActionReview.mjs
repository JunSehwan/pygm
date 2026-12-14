/** Pure UI validation: the server independently authorizes every schedule write. */
export const placeChoiceId = (choice = {}) => choice.placeId || choice.cafeId || choice.id || "";

export function prepareFirstScheduleReview({ selectedTimeIds = [], options = [], selectedPlaces = [] } = {}) {
  if (!Array.isArray(selectedTimeIds) || !Array.isArray(selectedPlaces) ||
      selectedTimeIds.length !== 3 || selectedPlaces.length !== 3) {
    return { ok: false, error: "일시 후보 3개와 장소 후보 3개를 선택해주세요." };
  }
  const timeIds = selectedTimeIds.map((id) => String(id || ""));
  const placeIds = selectedPlaces.map(placeChoiceId);
  if (timeIds.some((id) => !id || id.includes("/")) || placeIds.some((id) => typeof id !== "string" || !id || id.includes("/")) ||
      new Set(timeIds).size !== 3 || new Set(placeIds).size !== 3) {
    return { ok: false, error: "서로 다른 일시와 장소를 각각 3개씩 선택해주세요." };
  }
  const timeChoices = timeIds.map((id) => options.find((option) => option.id === id));
  if (timeChoices.some((choice) => !choice)) return { ok: false, error: "현재 선택할 수 없는 일시가 포함되어 있습니다. 다시 선택해주세요." };
  return { ok: true, timeIds, placeIds, timeChoices, placeChoices: selectedPlaces.map((place) => ({ ...place })) };
}

export function prepareFinalScheduleReview({ finalTimeId = "", finalPlaceId = "", timeChoices = [], placeChoices = [] } = {}) {
  const timeChoice = timeChoices.find((choice) => choice.id === finalTimeId);
  const placeChoice = placeChoices.find((choice) => placeChoiceId(choice) === finalPlaceId);
  if (!timeChoice || !placeChoice || typeof finalTimeId !== "string" || typeof finalPlaceId !== "string" ||
      finalTimeId.includes("/") || finalPlaceId.includes("/")) {
    return { ok: false, error: "상대가 제안한 일시 1개와 장소 1개를 선택해주세요." };
  }
  return { ok: true, timeIds: [finalTimeId], placeIds: [finalPlaceId], timeChoice: { ...timeChoice }, placeChoice: { ...placeChoice } };
}

export function sameScheduleReviewSelection(a, b) {
  if (!a?.ok || !b?.ok) return false;
  return a.timeIds.length === b.timeIds.length && a.placeIds.length === b.placeIds.length &&
    a.timeIds.every((id, i) => id === b.timeIds[i]) && a.placeIds.every((id, i) => id === b.placeIds[i]);
}

import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "firebaseConfig";

// Existing, owner-provided reviews from LandingEditorialSections.js; keep the wording.
export const CURATED_MEETING_REVIEWS = [
  { id: "curated-kim-34", displayLabel: "김○○님", age: 34, content: "장소나 일정 부담 없이 알아서 선택까지 해줘서 만남이 편합니다." },
  { id: "curated-park-37", displayLabel: "박○○님", age: 37, content: "괜찮은 분과 만남이 즐거웠어요. 지금까지 안 본 새로운 매칭 구조인 것 같은데, 알아서 한 번씩 소개해주니까 편했어요." },
  { id: "curated-choi-31", displayLabel: "최○○님", age: 31, content: "괜찮은 사람이랑 만나서 재밌었어요! 1시간 만남이라 부담도 크게 없고, 약속 간 김에 근처 카페에서 만나 즐겁게 대화 나눴네요." },
  { id: "curated-jeong-29", displayLabel: "정○○님", age: 29, content: "기분 좋게 만났네요 ㅋㅋㅋ 계속 소개 한 번 받아보려고요 ㅋㅋ 그리고 운영자님이 굉장히 친절해서 좋았어요." },
];
const normalize = text => String(text || "").replace(/[\s.,!?…"'“”]/g, "");
// Operator reconfirmed these four anonymized excerpts for the landing on 2026-11-25.
const curatedContents = new Set(CURATED_MEETING_REVIEWS.map(review => normalize(review.content)));

export default function useLandingReviews() {
  const [published, setPublished] = useState([]);
  useEffect(() => {
    let alive = true;
    getDocs(query(collection(db, "twoweeksPublicReviews"),where("privacyPolicyVersion","==","private_org_v1")))
      .then(snapshot => {
        if (!alive) return;
        const unique = new Set(curatedContents);
        const approved = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
          .filter(review => review.verified === true && review.privacyPolicyVersion === "private_org_v1" && String(review.content || "").trim())
          .sort((a, b) => String(b.publishedAtClient || "").localeCompare(String(a.publishedAtClient || "")))
          .filter(review => { const key = normalize(review.content); if (unique.has(key)) return false; unique.add(key); return true; })
          .slice(0, 8);
        setPublished(approved);
      })
      .catch(error => console.warn("[2WEEKS] public testimonials unavailable", error?.code || error?.message));
    return () => { alive = false; };
  }, []);
  return [...CURATED_MEETING_REVIEWS, ...published];
}

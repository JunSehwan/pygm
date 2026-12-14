import {useEffect,useState} from 'react';
import {MATCHING_FEE,DEPOSIT_MALE,DEPOSIT_FEMALE} from '../../constants/pricing';
export const STANDARD_PUBLIC_PRICING=Object.freeze({fee:MATCHING_FEE,maleDeposit:DEPOSIT_MALE,femaleDeposit:DEPOSIT_FEMALE});
export default function useTwoWeeksPublicPricing() {
  const [pricing,setPricing]=useState(STANDARD_PUBLIC_PRICING);
  useEffect(()=>{
    const project=process.env.NEXT_PUBLIC_FIREBASE_PROJECTID;
    if(!project)return;
    const abort=new AbortController();
    fetch(`https://asia-northeast3-${project}.cloudfunctions.net/getTwoWeeksPublicPricing`,{signal:abort.signal})
      .then(async r=>{if(!r.ok)return;const p=await r.json();if(p.source==='server_quote_v1'&&p.fee===MATCHING_FEE&&p.maleDeposit===DEPOSIT_MALE&&p.femaleDeposit===DEPOSIT_FEMALE)setPricing(p);})
      .catch(()=>{});
    return()=>abort.abort();
  },[]);
  return pricing;
}

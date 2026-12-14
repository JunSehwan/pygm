const AREAS=new Set(['강남구','서초구','동작구','관악구','영등포구']);
const TIMES=new Set(['금요일 저녁','토요일 낮','토요일 저녁','일요일 낮','일요일 저녁']);
export function safeLocalDraft(payload={}) {
  const form=payload.form || {};
  return {flowVersion:payload.flowVersion || '',screenName:['meeting','availability'].includes(payload.screenName)?payload.screenName:'identity',updatedAt:Number(payload.updatedAt || Date.now()),form:{selectionDefaultsVersion:2,
    activityAreas:Array.isArray(form.activityAreas)?form.activityAreas.filter(x=>AREAS.has(x)).slice(0,5):[],preferredArea:AREAS.has(form.preferredArea)?form.preferredArea:'',
    availableTimeSlots:Array.isArray(form.availableTimeSlots)?form.availableTimeSlots.filter(x=>TIMES.has(x)).slice(0,5):[]}};
}

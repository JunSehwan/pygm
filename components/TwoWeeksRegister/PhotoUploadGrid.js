import { useMemo, useRef, useState } from "react";
import { FiAlertCircle, FiCamera, FiCheck, FiPlus, FiStar, FiTrash2 } from "react-icons/fi";
import { FieldError, useObjectUrl } from "./FormControls";
import { cx } from "./helpers";
import {
  TWOWEEKS_MAX_PROFILE_PHOTOS,
  TWOWEEKS_MIN_PROFILE_PHOTOS,
} from "../TwoWeeksShared/profilePhotoPolicy";

function PhotoCard({ file, isMain = false, onRemove, onMakeMain, onDragStart, onDrop }) {
  const previewUrl = useObjectUrl(file);
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => { event.preventDefault(); onDrop(); }}
      className={cx(
        "group relative overflow-hidden rounded-2xl bg-[#e8edf4]",
        isMain ? "aspect-[4/5] w-full shadow-[0_8px_24px_rgba(20,42,64,.12)]" : "aspect-[4/5] w-full"
      )}
    >
      {previewUrl ? <img src={previewUrl} alt={isMain ? "대표 프로필 사진" : "추가 프로필 사진"} className="absolute inset-0 h-full w-full object-contain" /> : null}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />
      {isMain ? (
        <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#ff821f] px-3 py-1.5 text-xs font-extrabold text-white shadow-sm">
          <FiStar /> 대표사진
        </div>
      ) : null}
      <button
        type="button"
        onClick={onRemove}
        aria-label={isMain ? "대표사진 삭제" : "추가사진 삭제"}
        className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80"
      >
        <FiTrash2 size={16} />
      </button>
      {!isMain ? (
        <button
          type="button"
          onClick={onMakeMain}
          className="absolute bottom-2 left-2 right-2 rounded-full bg-white/95 px-2 py-2 text-xs font-extrabold text-[#24486f] shadow-sm transition hover:bg-white"
        >
          대표로 설정
        </button>
      ) : null}
    </div>
  );
}

function CompactPhoto({ file, index, onRemove, onMakeMain }) {
  const preview=useObjectUrl(file);
  return <div className="tw-compact-photo"><img src={preview||undefined} alt={index===0?"내 대표사진":"내 추가사진"}/><button type="button" onClick={onRemove} className="tw-photo-remove" aria-label={index===0?"대표사진 삭제":`${index+1}번째 사진 삭제`}><FiTrash2/></button>{index===0?<span className="tw-photo-main"><FiStar/> 대표</span>:<button type="button" className="tw-photo-make-main" onClick={onMakeMain}>대표로 설정</button>}</div>;
}

function GuidePill({ tone = "good", children }) {
  const styles = tone === "good"
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : "border-amber-200 bg-amber-50 text-amber-800";
  return <div className={`rounded-2xl border px-4 py-3 text-[13px] font-semibold leading-6 ${styles}`}>{children}</div>;
}

export default function PhotoUploadGrid({ representativePhoto, additionalPhotos = [], setForm, error, compact = false }) {
  const inputRef = useRef(null);
  const [dragIndex, setDragIndex] = useState(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const photos = useMemo(
    () => [representativePhoto, ...(additionalPhotos || [])].filter(Boolean).slice(0, TWOWEEKS_MAX_PROFILE_PHOTOS),
    [representativePhoto, additionalPhotos]
  );
  const commitPhotos = (nextPhotos) => {
    const compact = nextPhotos.filter(Boolean).slice(0, TWOWEEKS_MAX_PROFILE_PHOTOS);
    setForm((prev) => ({ ...prev, representativePhoto: compact[0] || null, additionalPhotos: compact.slice(1) }));
  };
  const appendFiles = (files) => {
    const selected = Array.from(files || []).filter(Boolean);
    if (selected.length) commitPhotos([...photos, ...selected]);
  };
  const makeMain = (index) => {
    if (index === 0) return;
    const next = [...photos];
    const [selected] = next.splice(index, 1);
    commitPhotos([selected, ...next]);
  };
  const removePhoto = (index) => commitPhotos(photos.filter((_, i) => i !== index));
  const dropPhoto = (targetIndex) => {
    if (dragIndex === null || dragIndex === targetIndex) return;
    const next = [...photos];
    const [selected] = next.splice(dragIndex, 1);
    next.splice(targetIndex, 0, selected);
    commitPhotos(next);
    setDragIndex(null);
  };
  const hasEnough = photos.length >= TWOWEEKS_MIN_PROFILE_PHOTOS;

  if(compact) return <div data-tw-field="true" className="tw-compact-photos">
    <input ref={inputRef} type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" onChange={event=>{appendFiles(event.target.files);event.target.value="";}}/>
    <div className="tw-photo-count"><strong>사진 {photos.length}장 · 최소 {TWOWEEKS_MIN_PROFILE_PHOTOS}장 {hasEnough?<FiCheck aria-label="등록 완료"/>:null}</strong><button type="button" onClick={()=>setGuideOpen(v=>!v)} aria-expanded={guideOpen}>📷 사진 가이드</button></div>
    {guideOpen?<div className="tw-photo-compact-guide"><img src="/images/twoweeks/photo-guide-good.jpg" alt="밝고 얼굴이 잘 보이는 사진 예시"/><p>최근 모습이 잘 보이는 사진을 골라주세요.<br/>얼굴 가림·과한 보정은 피해주세요.</p></div>:null}
    <div className="tw-compact-photo-grid">{Array.from({length:Math.max(TWOWEEKS_MIN_PROFILE_PHOTOS,photos.length)},(_,index)=>photos[index]?<CompactPhoto key={`${photos[index].name}_${photos[index].size}_${index}`} file={photos[index]} index={index} onRemove={()=>removePhoto(index)} onMakeMain={()=>makeMain(index)}/>:<button type="button" key={`empty_${index}`} onClick={()=>inputRef.current?.click()} className="tw-photo-empty"><FiPlus/><strong>{index===0?"대표사진":"사진 추가"}</strong></button>)}</div>
    {photos.length>=TWOWEEKS_MIN_PROFILE_PHOTOS&&photos.length<TWOWEEKS_MAX_PROFILE_PHOTOS?<button type="button" className="tw-photo-add" onClick={()=>inputRef.current?.click()}><FiPlus/> 사진 더 추가하기 · 최대 {TWOWEEKS_MAX_PROFILE_PHOTOS}장</button>:null}
    <p className="tw-register-hint">큰 사진은 제출할 때 자동으로 줄여요. 원본은 파일당 50MB까지 선택할 수 있어요.</p><FieldError>{error}</FieldError>
  </div>;

  return (
    <div data-tw-field="true">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.heic,.heif"
        className="hidden"
        onChange={(event) => { appendFiles(event.target.files); event.target.value = ""; }}
      />

      <div className="mb-4 rounded-md border-solid border border-[#e2e6eb] bg-[#f6f7f9] p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#627f9d]"><FiCamera size={20}/></span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-black leading-6 text-[#1f3b56]">호감이 느껴지는 사진이 더 좋은 소개로 이어질 수 있어요.</p>
            <p className="mt-1 break-keep text-sm font-semibold leading-6 text-[#71869b]">얼굴 사진 1장 + 전신 사진 1장 + 일상 사진 1장, 이렇게 추천해요.</p>
          </div>
        </div>
        <button type="button" aria-expanded={guideOpen} onClick={()=>setGuideOpen(v=>!v)}
          className="mt-3 inline-flex min-h-10 items-center shadow hover:shadow-inner rounded-xl border border-[#d8e1ea] bg-white px-4 text-sm font-bold text-[#456680] hover:border-[#aebfd1] hover:bg-[#fbfcfe]">
          {guideOpen ? "가이드 접기 −" : "프로필사진 가이드"}
        </button>
        {guideOpen ? <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
            <img src="/images/twoweeks/photo-guide-good.jpg" alt="예시 이미지: 밝고 얼굴이 잘 보이는 단독 인물 사진" className="aspect-[4/4] w-full object-cover"/>
            <div className="px-3 py-3"><strong className="text-sm text-emerald-700">✓ 이런 사진이 좋아요</strong><p className="mt-1 break-keep text-xs leading-5 text-slate-600">밝은 얼굴 · 자연스러운 표정 · 최근 모습</p></div>
          </div>
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
            <img src="/images/twoweeks/photo-guide-bad.jpg" alt="예시 이미지: 선글라스와 마스크로 얼굴이 가려진 어두운 사진" className="aspect-[4/4] w-full object-cover"/>
            <div className="px-3 py-3"><strong className="text-sm text-amber-800">! 피해주세요</strong><p className="mt-1 break-keep text-xs leading-5 text-slate-600">얼굴 가림 · 과한 보정 · 어두운 사진</p></div>
          </div>
          <p className="col-span-2 text-xs font-semibold leading-5 text-[#7b8793]">이미지는 촬영 방식만 보여주는 가상 예시이며 실제 회원 사진이 아니에요.</p>
        </div> : null}
      </div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="text-sm font-bold text-[#36536d]">등록한 사진 {photos.length}장 <span className="font-medium text-[#8a9aa9]">/ 최소 {TWOWEEKS_MIN_PROFILE_PHOTOS}장</span></span>
        <span className={cx(
          "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold",
          hasEnough ? "bg-emerald-50 text-emerald-700" : "bg-[#eff4ff] text-[#3268d9]"
        )}>{hasEnough ? <><FiCheck /> 등록 완료</> : "최대 5장"}</span>
      </div>
      <p className="mb-3 text-[12px] font-medium leading-5 text-[#657c96]">가로 사진도 전체가 보이며, 소개받는 분이 눌러 확대할 수 있어요.</p>
      <div className="mx-auto w-full max-w-[340px]">
        {photos[0] ? (
          <PhotoCard file={photos[0]} isMain onRemove={() => removePhoto(0)} onDragStart={() => setDragIndex(0)} onDrop={() => dropPhoto(0)} />
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex aspect-[4/5] w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#cad8eb] bg-[#f6f9ff] px-4 text-[#3268d9] transition hover:border-[#3268d9]"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-sm"><FiCamera size={27} /></span>
            <span className="mt-4 text-base font-extrabold">대표사진 등록하기</span>
            <span className="mt-1 text-xs text-[#8293aa]">여기를 눌러 사진 선택하기</span>
          </button>
        )}
      </div>
      {photos.length > 0 ? (
        <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {photos.slice(1).map((file, index) => (
            <PhotoCard
              key={`${file.name}_${file.size}_${index}`}
              file={file}
              onRemove={() => removePhoto(index + 1)}
              onMakeMain={() => makeMain(index + 1)}
              onDragStart={() => setDragIndex(index + 1)}
              onDrop={() => dropPhoto(index + 1)}
            />
          ))}
          {photos.length < TWOWEEKS_MAX_PROFILE_PHOTOS ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex aspect-[4/5] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#d5e0ec] bg-white text-[#8293a7] transition hover:border-[#3268d9] hover:text-[#3268d9]"
            >
              <FiPlus size={26} />
              <span className="mt-2 text-xs font-bold">사진 선택하기</span>
            </button>
          ) : null}
        </div>
      ) : null}
      {photos.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-start justify-between gap-2 text-xs leading-5 text-[#8293a7]">
          <span>추가사진 아래 ‘대표로 설정’을 누르면 대표사진이 바뀌어요. 사진 순서는 드래그로도 바꿀 수 있어요.</span>
          <span className="inline-flex items-center gap-1 text-[#637b98]"><FiAlertCircle /> 첫 사진이 상대에게 가장 먼저 보입니다.</span>
        </div>
      ) : null}
      <FieldError>{error}</FieldError>
    </div>
  );
}
